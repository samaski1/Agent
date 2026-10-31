const assert = require('node:assert/strict');
const { randomUUID } = require('crypto');
const nativeFetch = global.fetch;
process.env.NODE_ENV = 'test';
process.env.OUTLOOK_ENABLED = 'true';
process.env.OUTLOOK_APPROVAL_ONLY = 'false';
process.env.OUTLOOK_TASK_ASSIGNMENT_EMAILS = 'false';
process.env.OUTLOOK_TENANT_ID = 'test-tenant';
process.env.OUTLOOK_CLIENT_ID = 'test-client';
process.env.OUTLOOK_CLIENT_SECRET = 'test-secret';
process.env.OUTLOOK_PMO_MAILBOX = 'pmo@example.test';
process.env.OUTLOOK_INTAKE_ENABLED = 'true';
process.env.OUTLOOK_ACTION_FOLDER_ID = 'action-folder';

const { sequelize, User, Workspace, WorkspaceMember, Notification, ExternalDelivery, OutlookIntake, OutlookIntakeCopy, ExpenseClaim, Project, PmoReport, Task } = require('../models/index');
const { processDeliveries, notificationChannel, nextDigestAt, recipientAllowed } = require('../services/externalDelivery');
const { syncActionInbox } = require('../services/outlookIntake');

let sends = [];
let messageId = 'message-one';
let tokenFails = true;
let deltaMessages = null;
let sendStatus = 202;
global.fetch = async (input, options = {}) => {
  const url = String(input);
  if (url.includes('/oauth2/v2.0/token')) {
    if (tokenFails) throw new Error('Token network unavailable');
    return new Response(JSON.stringify({ access_token: 'test-token', expires_in: 3600 }), { status: 200 });
  }
  if (url.includes('/sendMail')) {
    sends.push(JSON.parse(options.body));
    return new Response(null, { status: sendStatus });
  }
  if (url.includes('/messages/delta')) return new Response(JSON.stringify({
    value: deltaMessages || [{ id: messageId, internetMessageId: '<one@example.test>', subject: 'Check launch',
      from: { emailAddress: { address: 'sender@example.test' } }, receivedDateTime: new Date(Date.now() + 1000).toISOString(), bodyPreview: 'Action required' }],
    '@odata.deltaLink': 'https://graph.microsoft.com/v1.0/users/pmo%40example.test/mailFolders/action-folder/messages/delta?token=done'
  }), { status: 200 });
  if (url.startsWith('http://127.0.0.1:')) return nativeFetch(input, options);
  throw new Error(`Unexpected request: ${url}`);
};

async function main() {
  assert.equal(notificationChannel({ recipientId: 'worker-one', type: 'pmo_follow_up', priority: 'High' }), 'immediate');
  assert.equal(notificationChannel({ recipientId: 'worker-one', type: 'pmo_follow_up', priority: 'Medium' }), 'digest');
  assert.equal(nextDigestAt(new Date('2026-10-27T03:00:00Z'), 'Asia/Kolkata').toISOString(), '2026-10-27T03:30:00.000Z');
  await sequelize.sync({ force: true });
  await User.create({ id: 'worker-one', name: 'Worker One', email: 'worker@example.test', role: 'user', status: 'active' });
  const workspace = await Workspace.create({ name: 'Test workspace', workspace_code: 'TEST-OUTLOOK', created_by: 'worker-one' });
  await WorkspaceMember.create({ workspace_id: workspace.id, user_id: 'worker-one', status: 'active' });

  await Notification.create({ id: 'urgent-one', title: 'New task assigned', message: 'Review the task', recipientId: 'worker-one', workspace_id: workspace.id, type: 'task_update', category: 'action', navigateTo: '/tasks' });
  assert.equal(await ExternalDelivery.count(), 1, 'A single urgent email is queued');
  await processDeliveries();
  let initialDelivery = await ExternalDelivery.findOne();
  assert.equal(initialDelivery.status, 'queued', 'Token network failure remains retryable');
  assert.equal(initialDelivery.errorCode, 'token_unavailable');
  tokenFails = false;
  await initialDelivery.update({ scheduledAt: new Date(Date.now() - 1000) });
  await processDeliveries();
  assert.equal(sends.length, 1);
  assert.equal(sends[0].message.toRecipients[0].emailAddress.address, 'worker@example.test');
  assert.match(sends[0].message.body.content, new RegExp(`workspaceId=${workspace.id}`));
  assert.equal((await ExternalDelivery.findOne()).status, 'accepted');
  await processDeliveries();
  assert.equal(sends.length, 1, 'Accepted email is not sent twice');

  const user = await User.findByPk('worker-one');
  await user.update({ notificationPreferences: { emailImmediate: false } });
  await Notification.create({ id: 'urgent-opt-out', title: 'Task assigned', recipientId: user.id, workspace_id: workspace.id, type: 'task_update', category: 'action' });
  assert.equal(await ExternalDelivery.count(), 1, 'Opted-out recipient receives no queued mail');
  await user.update({ notificationPreferences: {} });
  await Notification.create({ id: 'urgent-membership', title: 'Task assigned', recipientId: user.id, workspace_id: workspace.id, type: 'task_update', category: 'action' });
  await WorkspaceMember.destroy({ where: { workspace_id: workspace.id, user_id: user.id } });
  await processDeliveries();
  assert.equal(sends.length, 1, 'Mail is suppressed when workspace access is removed');
  assert.equal((await ExternalDelivery.findOne({ where: { notificationId: 'urgent-membership' } })).status, 'skipped');

  await syncActionInbox();
  assert.equal(await OutlookIntake.count(), 1);
  await syncActionInbox();
  assert.equal(await OutlookIntake.count(), 1, 'Delta resync does not duplicate suggestions');
  const received = new Date(Date.now() + 1000).toISOString();
  deltaMessages = [{ id: 'message-two', internetMessageId: '<one@example.test>', subject: 'Check launch',
    from: { emailAddress: { address: 'sender@example.test' } }, receivedDateTime: received, bodyPreview: 'Same email' }];
  await syncActionInbox();
  assert.equal(await OutlookIntake.count(), 1, 'Two Outlook copies of one email produce one suggestion');
  assert.equal(await OutlookIntakeCopy.count(), 2);
  deltaMessages = [{ id: 'message-one', '@removed': { reason: 'deleted' } }];
  await syncActionInbox();
  assert.equal((await OutlookIntake.findOne()).status, 'pending', 'Another active copy keeps suggestion pending');
  deltaMessages = [{ id: 'message-two', '@removed': { reason: 'deleted' } }];
  await syncActionInbox();
  assert.equal((await OutlookIntake.findOne()).status, 'withdrawn', 'Moving final copy out withdraws suggestion');
  deltaMessages = [{ id: 'message-two', internetMessageId: '<one@example.test>', subject: 'Check launch',
    from: { emailAddress: { address: 'sender@example.test' } }, receivedDateTime: received, bodyPreview: 'Returned' }];
  await syncActionInbox();
  assert.equal((await OutlookIntake.findOne()).status, 'pending', 'Returning email restores suggestion');
  const express = require('express');
  const jwt = require('jsonwebtoken');
  await User.bulkCreate([
    { id: 'pmo-one', name: 'PMO', email: 'pmo-user@example.test', role: 'pmo', status: 'active' },
    { id: 'manager-one', name: 'Manager', email: 'manager@example.test', role: 'manager', status: 'active' },
    { id: 'manager-two', name: 'Other Manager', email: 'other-manager@example.test', role: 'Manager', status: 'active' },
    { id: 'outsider-one', name: 'Outsider', email: 'outsider@example.test', role: 'user', status: 'active' }
  ]);
  await WorkspaceMember.bulkCreate(['pmo-one', 'manager-one', 'manager-two', 'worker-one'].map(user_id => ({ workspace_id: workspace.id, user_id, status: 'active' })));
  await Project.create({ id: 'outlook-project', name: 'Delivery', code: 'OUTLOOK', status: 'Active', workspace_id: workspace.id, managerId: 'manager-one' });
  assert.equal(await recipientAllowed({ type: 'budget', projectId: 'outlook-project', workspace_id: workspace.id }, await User.findByPk('manager-two')), false,
    'Uppercase Manager cannot receive another manager project finance email');
  await ExpenseClaim.create({ id: 'expense-one', claimNumber: 'EXP-TEST-1', workspaceId: workspace.id, projectId: 'outlook-project',
    claimantId: 'worker-one', claimantRole: 'user', title: 'Taxi', category: 'TRAVEL', amountPaise: 1000,
    spendDate: '2026-10-27', merchantName: 'Taxi' });
  await Notification.create({ id: 'expense-decision', title: 'Expense approved', recipientId: 'worker-one',
    workspace_id: workspace.id, projectId: 'outlook-project', type: 'expense', category: 'decision',
    entityType: 'expense_claim', entityId: 'expense-one' });
  assert.equal(await ExternalDelivery.count({ where: { notificationId: 'expense-decision' } }), 1,
    'Claimant receives own expense decision');
  assert.equal(await recipientAllowed({ type: 'expense', workspace_id: workspace.id, projectId: 'outlook-project',
    entityType: 'expense_claim', entityId: 'expense-one' }, await User.findByPk('outsider-one')), false);
  await PmoReport.create({ id: 'approved-report', workspace_id: workspace.id, periodStart: '2026-10-19', periodEnd: '2026-10-25', generatedAt: new Date(), generatedBy: 'pmo-one', status: 'Approved', signedOffAt: new Date(), snapshot: { workspace: { name: 'Test workspace' }, totals: { projects: 1, budget: 100 }, projects: [{ id: 'outlook-project', name: 'Delivery', budget: 100 }], milestones: [], risks: [], actions: [], decisions: [] } });
  const app = express(); app.use(express.json());
  app.use('/api/pmo', require('../routes/pmo'));
  app.use('/api/outlook', require('../routes/outlook'));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  async function request(path, method = 'GET', body, user = 'pmo-one') {
    const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + jwt.sign({ id: user }, require('../middleware/auth').JWT_SECRET) }, body: body == null ? undefined : JSON.stringify(body) });
    return { status: response.status, data: response.headers.get('content-type')?.includes('application/json') ? await response.json() : await response.arrayBuffer() };
  }
  try {
    const prefix = `/pmo/workspaces/${workspace.id}`;
    assert.equal((await request(`${prefix}/reports/approved-report/pdf`, 'GET', null, 'worker-one')).status, 403);
    const pdf = await request(`${prefix}/reports/approved-report/pdf`);
    assert.equal(pdf.status, 200);
    assert.equal(Buffer.from(pdf.data).subarray(0, 4).toString(), '%PDF');
    assert.equal((await request(`${prefix}/reports/approved-report/send`, 'POST', { recipientIds: ['manager-one'] }, 'worker-one')).status, 403);
    assert.equal((await request(`${prefix}/reports/approved-report/send`, 'POST', { recipientIds: ['outsider-one'] }, 'manager-one')).status, 400);
    assert.equal((await request(`${prefix}/reports/approved-report/send`, 'POST', { recipientIds: ['manager-one'] }, 'manager-one')).status, 202);
    const eligible = await request(`${prefix}/report-recipients`);
    assert.ok(eligible.data.some(item => item.id === 'manager-two'), 'Legacy uppercase Manager appears as report recipient');
    assert.equal((await request(`${prefix}/reports/approved-report/send`, 'POST', { recipientIds: ['manager-two'] })).status, 202);
    await processDeliveries();
    assert.equal(sends.length, 4, 'Expense decision and approved reports are sent to eligible members');
    assert.equal(sends[2].message.toRecipients[0].emailAddress.address, 'manager@example.test');
    assert.ok(sends[2].message.attachments[0].contentBytes, 'Report PDF is attached');
    assert.equal(sends[3].message.toRecipients[0].emailAddress.address, 'other-manager@example.test');
    const sentReport = await ExternalDelivery.findOne({ where: { reportId: 'approved-report', recipientId: 'manager-one' } });
    await sentReport.update({ status: 'failed', errorCode: 'graph_401' });
    assert.equal((await request(`${prefix}/reports/approved-report/send`, 'POST', { recipientIds: ['manager-one'] })).status, 202);
    await sentReport.reload();
    assert.equal(sentReport.status, 'queued', 'Explicit resend requeues failed report');
    assert.equal(sentReport.attemptCount, 0);
    await processDeliveries();
    assert.equal(sentReport.id, (await ExternalDelivery.findOne({ where: { reportId: 'approved-report', recipientId: 'manager-one' } })).id);
    assert.equal(sends.length, 5, 'Failed report sends once after explicit retry');
    const acceptedAgain = await request(`${prefix}/reports/approved-report/send`, 'POST', { recipientIds: ['manager-one'] });
    assert.equal(acceptedAgain.data.deliveries[0].status, 'accepted', 'Already accepted report is reported accurately');
    await processDeliveries();
    assert.equal(sends.length, 5, 'Accepted report is not sent again');

    const dueAt = new Date(Date.now() - 86400000);
    await Notification.bulkCreate(Array.from({ length: 101 }, (_, i) => ({ id: `digest-${i}`, title: `Follow-up ${i}`,
      message: 'Check progress', recipientId: 'manager-one', workspace_id: workspace.id,
      type: 'pmo_follow_up', category: 'reminder' })));
    await ExternalDelivery.bulkCreate(Array.from({ length: 101 }, (_, i) => ({ id: randomUUID(),
      dedupeKey: `notification:digest-${i}:email`, channel: 'email', kind: 'digest',
      notificationId: `digest-${i}`, workspaceId: workspace.id, recipientId: 'manager-one', scheduledAt: dueAt })));
    await processDeliveries();
    assert.equal(sends.length, 6, '101 due items produce one digest');
    assert.equal(await ExternalDelivery.count({ where: { kind: 'digest', status: 'accepted' } }), 101);
    await processDeliveries();
    assert.equal(sends.length, 6, 'Digest is not split on the next worker tick');
    assert.equal((await request('/outlook/intake', 'GET', null, 'worker-one')).status, 403);
    const suggestion = await OutlookIntake.findOne();
    const details = { workspaceId: workspace.id, projectId: 'outlook-project', assigneeId: 'manager-one', title: 'Check launch', dueDate: '2026-10-30', priority: 'High' };
    assert.equal((await request(`/outlook/intake/${suggestion.id}/convert`, 'POST', details, 'worker-one')).status, 403);
    assert.equal((await request(`/outlook/intake/${suggestion.id}/convert`, 'POST', { ...details, projectId: 'wrong-project' })).status, 404);
    assert.equal((await request(`/outlook/intake/${suggestion.id}/convert`, 'POST', details)).status, 201);
    assert.equal((await request(`/outlook/intake/${suggestion.id}/convert`, 'POST', details)).status, 409);
    assert.equal(await Task.count({ where: { title: 'Check launch' } }), 1, 'One suggestion creates one task');
  } finally { server.close(); }
  await processDeliveries();
  const sendsBeforeApproval = sends.length;
  await User.create({ id: 'approved-applicant', name: 'Approved Applicant', email: 'applicant@outlook.com', role: 'manager', status: 'active',
    notificationPreferences: { emailImmediate: false } });
  await Notification.create({ id: 'approval-confirmation', title: 'Account request approved',
    message: 'Your account request was approved.', recipientId: 'approved-applicant', type: 'account_request',
    category: 'decision', entityType: 'account_request', entityId: 'approved-applicant' });
  assert.equal(await ExternalDelivery.count({ where: { notificationId: 'approval-confirmation' } }), 1,
    'Applicant email queues without workspace membership or notification preferences');
  await processDeliveries();
  assert.equal(sends.length, sendsBeforeApproval + 1);
  assert.equal(sends[sendsBeforeApproval].message.toRecipients[0].emailAddress.address, 'applicant@outlook.com');
  assert.match(sends[sendsBeforeApproval].message.body.content, /approved as <strong>Manager<\/strong>/);
  assert.match(sends[sendsBeforeApproval].message.body.content, /Sign in with Microsoft/);
  await processDeliveries();
  assert.equal(sends.length, sendsBeforeApproval + 1, 'Account approval is not emailed twice');

  await User.create({ id: 'legacy-applicant', name: 'Legacy Applicant', email: 'legacy@outlook.com', role: 'user', status: 'active' });
  await Notification.create({ id: 'legacy-approval', title: 'Account request approved',
    recipientId: 'legacy-applicant', type: 'account_request', category: 'decision',
    entityType: 'account_request', entityId: 'legacy-applicant' });
  await ExternalDelivery.update({ kind: 'immediate', channel: 'auto' }, { where: { notificationId: 'legacy-approval' } });
  await Notification.create({ id: 'legacy-task', title: 'Task assigned', recipientId: 'manager-one',
    workspace_id: workspace.id, type: 'task_update', category: 'action' });
  await ExternalDelivery.create({ id: randomUUID(), dedupeKey: 'legacy-report:approval-only-test',
    channel: 'email', kind: 'report', reportId: 'approved-report', recipientId: 'manager-one',
    workspaceId: workspace.id, scheduledAt: new Date() });
  process.env.OUTLOOK_APPROVAL_ONLY = 'true';
  assert.equal(require('../services/outlookIntake').intakeConfigured(), false, 'Approval-only disables inbox polling');
  assert.equal((await syncActionInbox()).disabled, true);
  const beforeRestrictedSend = sends.length;
  await processDeliveries();
  assert.equal(sends.length, beforeRestrictedSend + 1, 'Only the legacy approval is sent');
  assert.equal(sends[beforeRestrictedSend].message.toRecipients[0].emailAddress.address, 'legacy@outlook.com');
  assert.equal((await ExternalDelivery.findOne({ where: { notificationId: 'legacy-approval' } })).status, 'accepted');
  for (const notificationId of ['legacy-task']) {
    const delivery = await ExternalDelivery.findOne({ where: { notificationId } });
    assert.equal(delivery.status, 'skipped');
    assert.equal(delivery.errorCode, 'approval_only_rollout');
  }
  assert.equal((await ExternalDelivery.findOne({ where: { dedupeKey: 'legacy-report:approval-only-test' } })).status, 'skipped');
  await Notification.create({ id: 'new-restricted-task', title: 'Task assigned', recipientId: 'manager-one',
    workspace_id: workspace.id, type: 'task_update', category: 'action' });
  assert.equal(await ExternalDelivery.count({ where: { notificationId: 'new-restricted-task' } }), 0);
  const reportToBlock = await PmoReport.findByPk('approved-report');
  const reportRecipient = await User.findByPk('manager-one');
  const reportSender = await User.findByPk('pmo-one');
  await assert.rejects(() => require('../services/externalDelivery').queueReport({
    report: reportToBlock, recipients: [reportRecipient], sender: reportSender
  }), error => error.status === 503);

  await User.create({ id: 'failed-applicant', name: 'Failed Applicant', email: 'failed@outlook.com', role: 'user', status: 'active' });
  await Notification.create({ id: 'failed-approval', title: 'Account request approved',
    recipientId: 'failed-applicant', type: 'account_request', category: 'decision',
    entityType: 'account_request', entityId: 'failed-applicant' });
  sendStatus = 403;
  await processDeliveries();
  const failure = await ExternalDelivery.findOne({ where: { notificationId: 'failed-approval' } });
  assert.equal(failure.status, 'failed');
  assert.equal(failure.errorCode, 'graph_403');

  process.env.OUTLOOK_ENABLED = 'false';
  await User.create({ id: 'waiting-applicant', name: 'Waiting Applicant', email: 'waiting@outlook.com', role: 'user', status: 'active' });
  await Notification.create({ id: 'waiting-approval', title: 'Account request approved',
    recipientId: 'waiting-applicant', type: 'account_request', category: 'decision',
    entityType: 'account_request', entityId: 'waiting-applicant' });
  assert.equal((await processDeliveries()).disabled, true, 'Approval waits for Outlook credentials');
  assert.equal((await ExternalDelivery.findOne({ where: { notificationId: 'waiting-approval' } })).status, 'queued');
  process.env.OUTLOOK_ENABLED = 'true';
  sendStatus = 202;
  await processDeliveries();
  assert.equal((await ExternalDelivery.findOne({ where: { notificationId: 'waiting-approval' } })).status, 'accepted');
  assert.equal(sends.at(-1).message.toRecipients[0].emailAddress.address, 'waiting@outlook.com');
  console.log('Outlook outbox and intake checks passed.');
}

main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => sequelize.close());
