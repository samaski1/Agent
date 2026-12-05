const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { renderTaskAssignmentEmail } = require('../services/taskAssignmentEmail');
const { capturedMail } = require('./mailAssertions');

const sampleAssignment = renderTaskAssignmentEmail({
  name: 'Sachin <Maski>', title: 'Testing & QA', projectName: 'KRC Testing',
  deadline: '2026-11-01', priority: 'High', taskUrl: 'https://pmo.example.test/tasks?taskId=1&workspaceId=2'
});
assert.match(sampleAssignment, /Sachin &lt;Maski&gt;/);
assert.match(sampleAssignment, /Testing &amp; QA/);
assert.match(sampleAssignment, /01 Nov 2026/);
assert.match(sampleAssignment, /Action required/);
assert.match(sampleAssignment, /High/);
assert.match(sampleAssignment, /https:\/\/pmo\.example\.test\/tasks\?taskId=1&amp;workspaceId=2/);
assert.doesNotMatch(sampleAssignment, /This link opens on the computer/);

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pmo-outlook-personal-'));
process.env.NODE_ENV = 'test';
process.env.OUTLOOK_APPROVAL_ONLY = 'true';
process.env.OUTLOOK_PERSONAL_ENABLED = 'true';
process.env.OUTLOOK_PERSONAL_TOKEN_KEY = crypto.randomBytes(32).toString('hex');
process.env.OUTLOOK_PERSONAL_TEST_STORE_PATH = path.join(temp, 'connection.json');

const sender = require('../services/outlookPersonal');
const originalFetch = global.fetch;
const appId = '5d395a0b-2b8b-470b-a68f-8d3669319881';
let sent = [];
let refreshes = 0;
let sendStatus = 202;
let retryAfter = null;

global.fetch = async (url, options = {}) => {
  const address = String(url);
  if (address.endsWith('/devicecode')) {
    assert.match(String(options.body), /Mail.Send/);
    return new Response(JSON.stringify({ device_code: 'private-code', user_code: 'PUBLIC-CODE',
      verification_uri: 'https://microsoft.com/devicelogin', interval: 5, expires_in: 900 }), { status: 200 });
  }
  if (address.endsWith('/token')) {
    const form = new URLSearchParams(options.body);
    if (form.get('grant_type') === 'urn:ietf:params:oauth:grant-type:device_code') {
      return new Response(JSON.stringify({ access_token: 'first-token', refresh_token: 'first-refresh', expires_in: 3600 }), { status: 200 });
    }
    refreshes++;
    assert.equal(form.get('refresh_token'), 'first-refresh');
    return new Response(JSON.stringify({ access_token: 'second-token', refresh_token: 'second-refresh', expires_in: 3600 }), { status: 200 });
  }
  if (address.includes('/me?$select=')) {
    return new Response(JSON.stringify({ id: 'sender-id', mail: 'sender@outlook.com' }), { status: 200 });
  }
  if (address.endsWith('/me/sendMail')) {
    sent.push(capturedMail(options));
    if (sendStatus === 'network') throw new Error('Connection lost after send');
    return new Response(null, { status: sendStatus, headers: retryAfter ? { 'Retry-After': String(retryAfter) } : {} });
  }
  if (address.startsWith('http://127.0.0.1:')) return originalFetch(url, options);
  throw new Error(`Unexpected request: ${address}`);
};

(async () => {
  assert.equal(sender.config().connected, false);
  const challenge = await sender.beginDeviceCode(appId);
  assert.equal(challenge.user_code, 'PUBLIC-CODE');
  const result = await sender.pollDeviceCode(appId, challenge.device_code);
  assert.equal(result.status, 'authorized');
  await assert.rejects(() => sender.finishDeviceCode(appId, 'someone-else@outlook.com', result.token), error => error.status === 403);
  assert.equal(sender.config().connected, false, 'Wrong Outlook account cannot connect');
  await sender.finishDeviceCode(appId, 'sender@outlook.com', result.token);
  assert.equal(sender.config().connected, true);
  assert.equal(fs.readFileSync(process.env.OUTLOOK_PERSONAL_TEST_STORE_PATH, 'utf8').includes('first-refresh'), false,
    'Refresh token is encrypted at rest');
  await sender.sendMail({ to: 'approved@example.com', subject: 'Approval', html: '<p>Approved</p>' });
  assert.equal(refreshes, 1);
  assert.equal(sent[0].message.toRecipients[0].emailAddress.address, 'approved@example.com');
  assert.equal(sender.loadConnection().refreshToken, 'second-refresh');
  await sender.sendMail({ to: 'approved@example.com', subject: 'Approval', html: '<p>Approved</p>' });
  assert.equal(refreshes, 1, 'Cached access token avoids repeat refresh');
  const { sequelize, User, Workspace, WorkspaceMember, Project, Task, Notification, ExternalDelivery,
    BillingAllocation, BillingEvent, LeaveRequest, PmoReport, ExpenseClaim } = require('../models/index');
  await sequelize.sync({ force: true });
  await User.create({ id: 'personal-applicant', name: 'Personal Applicant', email: 'recipient@outlook.com',
    role: 'user', status: 'active' });
  await Notification.create({ id: 'personal-approval', title: 'Account request approved',
    recipientId: 'personal-applicant', type: 'account_request', category: 'decision',
    entityType: 'account_request', entityId: 'personal-applicant' });
  await require('../services/externalDelivery').processDeliveries();
  assert.equal((await ExternalDelivery.findOne({ where: { notificationId: 'personal-approval' } })).status, 'queued',
    'Approval email must wait for a configured public sign-in link');
  process.env.PUBLIC_APP_URL = 'http://localhost:5173';
  await require('../services/externalDelivery').processDeliveries();
  assert.equal((await ExternalDelivery.findOne({ where: { notificationId: 'personal-approval' } })).status, 'queued');
  process.env.PUBLIC_APP_URL = 'https://pmo.example.test';
  await require('../services/externalDelivery').processDeliveries();
  assert.equal((await ExternalDelivery.findOne({ where: { notificationId: 'personal-approval' } })).status, 'accepted');
  assert.equal(sent.at(-1).message.toRecipients[0].emailAddress.address, 'recipient@outlook.com');
  process.env.OUTLOOK_TASK_ASSIGNMENT_EMAILS = 'true';
  process.env.APP_URL = 'http://localhost:5173';
  const workspace = await Workspace.create({ name: 'Personal mail workspace', workspace_code: 'PERSONAL-MAIL', created_by: 'personal-applicant' });
  await WorkspaceMember.create({ workspace_id: workspace.id, user_id: 'personal-applicant', status: 'active' });
  await Project.create({ id: 'personal-project', name: 'Client delivery', code: 'PERSONAL', status: 'Active', workspace_id: workspace.id });
  await Task.create({ id: 'personal-task', projectId: 'personal-project', title: 'Review the plan', status: 'To Do',
    assigneeId: 'personal-applicant', deadline: '2026-10-31' });
  process.env.PUBLIC_APP_URL = '';
  await Notification.create({ id: 'personal-task-assignment', title: 'Task Assigned', type: 'task_update',
    category: 'action', entityType: 'task_assignment', entityId: 'personal-task', taskId: 'personal-task',
    projectId: 'personal-project', workspace_id: workspace.id, recipientId: 'personal-applicant',
    navigateTo: '/daily-plan' });
  const taskDelivery = await ExternalDelivery.findOne({ where: { notificationId: 'personal-task-assignment' } });
  assert.equal(taskDelivery.kind, 'task_assignment');
  const sendsBeforeTask = sent.length;
  await require('../services/externalDelivery').processDeliveries();
  assert.equal(sent.length, sendsBeforeTask + 1);
  assert.equal((await taskDelivery.reload()).status, 'accepted');
  assert.match(sent.at(-1).message.subject, /Deloitte PMO \| New task: Review the plan/);
  assert.equal(sent.at(-1).message.body.contentType, 'HTML');
  assert.match(sent.at(-1).message.body.content, /Deloitte<span style="color:#86bc25;">\.<\/span> PMO/);
  assert.match(sent.at(-1).message.body.content, /A new task has been assigned to you/);
  assert.match(sent.at(-1).message.body.content, /Review the plan/);
  assert.match(sent.at(-1).message.body.content, /Client delivery/);
  assert.match(sent.at(-1).message.body.content, /31 Oct 2026/);
  assert.doesNotMatch(sent.at(-1).message.body.content, /localhost|href=/,
    'The local pilot does not email links that recipients on other computers cannot open');
  assert.match(sent.at(-1).text, /Open the PMO application on its configured computer/);
  process.env.PUBLIC_APP_URL = 'https://pmo.example.test';
  await require('../services/externalDelivery').processDeliveries();
  assert.equal(sent.length, sendsBeforeTask + 1, 'Accepted task assignment is not emailed twice');
  await Notification.create({ id: 'not-an-assignment', title: 'Task updated', type: 'task_update',
    category: 'action', taskId: 'personal-task', projectId: 'personal-project', workspace_id: workspace.id,
    recipientId: 'personal-applicant' });
  assert.equal(await ExternalDelivery.count({ where: { notificationId: 'not-an-assignment' } }), 0,
    'Other task notifications stay outside the restricted email rollout');
  await Notification.create({ id: 'reassigned-task-notice', title: 'Task Assigned', type: 'task_update',
    category: 'action', entityType: 'task_assignment', entityId: 'personal-task', taskId: 'personal-task',
    projectId: 'personal-project', workspace_id: workspace.id, recipientId: 'personal-applicant' });
  await User.create({ id: 'different-user', name: 'Different User', email: 'different@outlook.com',
    role: 'user', status: 'active' });
  await Task.update({ assigneeId: 'different-user' }, { where: { id: 'personal-task' } });
  await require('../services/externalDelivery').processDeliveries();
  assert.equal((await ExternalDelivery.findOne({ where: { notificationId: 'reassigned-task-notice' } })).status, 'skipped',
    'Reassigned tasks cannot email the old assignee');
  assert.equal(sent.length, sendsBeforeTask + 1);

  const historicalRows = await ExternalDelivery.count();
  process.env.OUTLOOK_APPROVAL_ONLY = 'false';
  process.env.OUTLOOK_PERSONAL_FULL_DELIVERY = 'true';
  process.env.OUTLOOK_TASK_ASSIGNMENT_EMAILS = 'false';
  process.env.PUBLIC_APP_URL = '';
  assert.equal(sender.config().fullDelivery, true);
  assert.equal(await ExternalDelivery.count(), historicalRows, 'Enabling full delivery does not backfill old notifications');
  await User.create({ id: 'pilot-leader', name: 'Pilot Leader', email: 'leader@outlook.com',
    role: 'leadership', status: 'active' });
  await WorkspaceMember.create({ workspace_id: workspace.id, user_id: 'pilot-leader', status: 'active' });
  await Notification.create({ id: 'forged-report', title: 'PMO report signed off', message: 'Unverified report claim',
    type: 'report', category: 'action', workspace_id: workspace.id, recipientId: 'pilot-leader' });
  assert.equal(await ExternalDelivery.count({ where: { notificationId: 'forged-report' } }), 0,
    'A caller-supplied report notification cannot send an official report email');
  await User.create({ id: 'declined-applicant', name: 'Declined Applicant', email: 'declined@outlook.com',
    status: 'declined' });
  await Notification.create({ id: 'declined-decision', title: 'Account request declined',
    message: 'Your request was declined. Contact the access administrator.',
    type: 'account_request', category: 'decision', entityType: 'account_request', entityId: 'declined-applicant',
    recipientId: 'declined-applicant' });
  const beforeDecision = sent.length;
  await require('../services/externalDelivery').processDeliveries();
  assert.equal(sent.length, beforeDecision + 1, 'A declined applicant receives their account decision without workspace access');
  assert.equal(sent.at(-1).message.toRecipients[0].emailAddress.address, 'declined@outlook.com');
  assert.doesNotMatch(sent.at(-1).message.body.content, /href=/, 'A declined account is not given a sign-in action');
  await Notification.create({ id: 'personal-full-update', title: 'Action needed',
    message: 'Budget & scope <private> changed.\nReview it today.', type: 'task_update', category: 'action',
    projectId: 'personal-project', workspace_id: workspace.id, recipientId: 'personal-applicant' });
  const fullDelivery = await ExternalDelivery.findOne({ where: { notificationId: 'personal-full-update' } });
  assert.equal(fullDelivery.kind, 'immediate');
  const beforeFull = sent.length;
  await require('../services/externalDelivery').processDeliveries();
  assert.equal(sent.length, beforeFull + 1);
  assert.equal(sent.at(-1).message.toRecipients[0].emailAddress.address, 'recipient@outlook.com');
  assert.match(sent.at(-1).message.body.content, /Budget &amp; scope &lt;private&gt; changed/);
  assert.match(sent.at(-1).text, /changed\.\nReview it today\./);
  assert.doesNotMatch(sent.at(-1).message.body.content, /localhost|127\.0\.0\.1|href=/);
  assert.equal((await fullDelivery.reload()).status, 'accepted');
  await require('../services/externalDelivery').processDeliveries();
  assert.equal(sent.length, beforeFull + 1, 'Accepted notification does not send twice');

  const { processDeliveries, queueNotification } = require('../services/externalDelivery');
  const beforeWorkflowAlerts = sent.length;
  const scope = { projectId: 'personal-project', workspace_id: workspace.id };
  const activeLeader = 'pilot-leader';
  const member = 'personal-applicant';
  await User.create({ id: 'pilot-manager', name: 'Pilot Manager', email: 'manager@outlook.com', role: 'manager', status: 'active' });
  await WorkspaceMember.create({ workspace_id: workspace.id, user_id: 'pilot-manager', status: 'active' });
  for (const recipientId of [activeLeader, 'pilot-manager']) {
    const taskId = `task-for-${recipientId}`;
    await Task.create({ id: taskId, projectId: scope.projectId, assigneeId: recipientId, title: 'Review delivery',
      status: 'To Do', deadline: '2025-01-01' });
    await Notification.create({ ...scope, id: `assignment-${recipientId}`, recipientId, taskId,
      type: 'task_update', title: 'Task Assigned', category: 'action', entityId: taskId, entityType: 'task_assignment' });
    await Notification.create({ ...scope, id: `overdue-${recipientId}`, recipientId, taskId,
      type: 'task_overdue', title: 'Task overdue', category: 'action' });
    assert.equal(await queueNotification({ ...scope, recipientId: member, taskId,
      type: 'task_overdue', title: 'Task overdue', category: 'action' }), null, 'Only the current assignee can receive a task reminder');
  }
  const leave = await LeaveRequest.create({ workspaceId: workspace.id, userId: member, reviewerId: activeLeader,
    startDate: '2026-11-17', endDate: '2026-11-17' });
  const leaveAlert = { workspace_id: workspace.id, entityType: 'leave_request', entityId: leave.id, type: 'leave',
    category: 'action', title: 'Expected leave needs review' };
  await Notification.create({ ...leaveAlert, id: 'leave-leader', recipientId: activeLeader });
  assert.equal(await queueNotification({ ...leaveAlert, recipientId: 'pilot-manager' }), null);

  const allocation = await BillingAllocation.create({ workspaceId: workspace.id, projectId: scope.projectId, userId: member,
    month: '2026-11', status: 'CONFIRMED', termsId: crypto.randomUUID(), levelCode: 'A', wbsCode: 'WBS-1',
    netRatePaise: 98765, costRatePaise: 43210, updatedById: 'pilot-manager' });
  const allocationAlert = { ...scope, type: 'billing', category: 'update', entityType: 'billing_allocation', entityId: allocation.id,
    title: 'Monthly project allocation confirmed', message: 'Client delivery: 8 hours' };
  await Notification.create({ ...allocationAlert, id: 'allocation-confirmed', recipientId: member });
  assert.equal(await queueNotification({ ...allocationAlert, recipientId: activeLeader }), null);

  await processDeliveries();
  const workflowAlerts = sent.slice(beforeWorkflowAlerts);
  assert.equal(workflowAlerts.length, 6);
  for (const address of ['leader@outlook.com', 'manager@outlook.com']) {
    const alerts = workflowAlerts.filter(item => item.message.toRecipients[0].emailAddress.address === address);
    assert.ok(alerts.some(item => /New task/.test(item.message.subject)));
    assert.ok(alerts.some(item => /Task overdue/.test(item.message.subject)));
  }
  assert.ok(workflowAlerts.some(item => /leave needs review/.test(item.message.subject) && item.message.toRecipients[0].emailAddress.address === 'leader@outlook.com'));
  const allocationMail = workflowAlerts.find(item => /allocation confirmed/.test(item.message.subject));
  assert.equal(allocationMail.message.toRecipients[0].emailAddress.address, 'recipient@outlook.com');
  assert.doesNotMatch(allocationMail.text, /98765|43210|987\.65|432\.10/);

  await leave.update({ status: 'CONFIRMED' });
  await Notification.create({ ...leaveAlert, id: 'leave-confirmed', recipientId: member, category: 'decision', title: 'Expected leave confirmed' });
  assert.equal(await queueNotification({ ...leaveAlert, recipientId: activeLeader }), null, 'Decided leave is no longer actionable');
  await allocation.update({ status: 'DRAFT' });
  await Notification.create({ ...allocationAlert, id: 'allocation-reopened', recipientId: member, title: 'Monthly project allocation reopened' });
  await processDeliveries();
  assert.equal(await ExternalDelivery.count({ where: { notificationId: ['leave-confirmed', 'allocation-reopened'], status: 'accepted' } }), 2);

  await allocation.update({ status: 'CONFIRMED' });
  await allocation.destroy();
  await BillingEvent.create({ projectId: scope.projectId, entityType: 'allocation', entityId: allocation.id,
    action: 'REMOVED', actorId: 'pilot-manager', detail: { userId: member, previousStatus: 'CONFIRMED' } });
  await Notification.create({ ...allocationAlert, id: 'allocation-removed', recipientId: member, title: 'Monthly project allocation removed' });
  await processDeliveries();
  assert.equal(await ExternalDelivery.count({ where: { notificationId: 'allocation-removed', status: 'accepted' } }), 1);

  const encryptedConnection = fs.readFileSync(process.env.OUTLOOK_PERSONAL_TEST_STORE_PATH);
  fs.unlinkSync(process.env.OUTLOOK_PERSONAL_TEST_STORE_PATH);
  await Notification.create({ id: 'personal-temporarily-disconnected', title: 'Action during outage',
    message: 'This action waits for Outlook.', type: 'task_update', category: 'action', workspace_id: workspace.id,
    recipientId: 'personal-applicant' });
  const waiting = await ExternalDelivery.findOne({ where: { notificationId: 'personal-temporarily-disconnected' } });
  assert.equal(waiting.status, 'queued', 'New notifications queue while the personal sender is disconnected');
  assert.equal((await require('../services/externalDelivery').processDeliveries()).disabled, true);
  fs.writeFileSync(process.env.OUTLOOK_PERSONAL_TEST_STORE_PATH, encryptedConnection);
  sendStatus = 429;
  await processDeliveries();
  assert.equal((await waiting.reload()).errorCode, 'graph_429', 'Personal Outlook retries are labeled as Graph even when queued offline');
  await waiting.update({ scheduledAt: new Date(Date.now() - 1000) });
  sendStatus = 202;
  await require('../services/externalDelivery').processDeliveries();
  assert.equal((await waiting.reload()).status, 'accepted', 'Queued notification sends after reconnection');
  assert.equal(waiting.errorCode, null, 'Successful retry clears the previous error');

  const recipient = await User.findByPk('personal-applicant');
  await recipient.update({ notificationPreferences: { emailImmediate: false } });
  await Notification.create({ id: 'personal-opt-out', title: 'Routine update', type: 'task_update',
    workspace_id: workspace.id, recipientId: recipient.id });
  assert.equal(await ExternalDelivery.count({ where: { notificationId: 'personal-opt-out' } }), 0);
  await recipient.update({ notificationPreferences: {} });
  await Notification.create({ id: 'personal-revoked', title: 'Action update', type: 'task_update', category: 'action',
    workspace_id: workspace.id, recipientId: recipient.id });
  await WorkspaceMember.destroy({ where: { workspace_id: workspace.id, user_id: recipient.id } });
  await require('../services/externalDelivery').processDeliveries();
  assert.equal((await ExternalDelivery.findOne({ where: { notificationId: 'personal-revoked' } })).status, 'skipped');
  await WorkspaceMember.create({ workspace_id: workspace.id, user_id: recipient.id, status: 'active' });

  sendStatus = 429;
  retryAfter = 120;
  await Notification.create({ id: 'personal-throttled', title: 'Follow-up', type: 'task_update', category: 'action',
    workspace_id: workspace.id, recipientId: recipient.id });
  await require('../services/externalDelivery').processDeliveries();
  const throttled = await ExternalDelivery.findOne({ where: { notificationId: 'personal-throttled' } });
  assert.equal(throttled.status, 'queued');
  assert.equal(throttled.errorCode, 'graph_429');
  assert.ok(new Date(throttled.scheduledAt).getTime() >= Date.now() + 119000, 'Graph Retry-After controls the next attempt');
  sendStatus = 202;
  retryAfter = null;
  await throttled.update({ scheduledAt: new Date(Date.now() - 1000) });
  await require('../services/externalDelivery').processDeliveries();
  assert.equal((await throttled.reload()).status, 'accepted');

  sendStatus = 'network';
  await Notification.create({ id: 'personal-unknown', title: 'Another update', type: 'task_update', category: 'action',
    workspace_id: workspace.id, recipientId: recipient.id });
  await require('../services/externalDelivery').processDeliveries();
  const unknown = await ExternalDelivery.findOne({ where: { notificationId: 'personal-unknown' } });
  assert.equal(unknown.status, 'uncertain');
  const afterUnknown = sent.length;
  sendStatus = 202;
  await require('../services/externalDelivery').processDeliveries();
  assert.equal(sent.length, afterUnknown, 'Unknown send outcome is not automatically retried');
  const pmo = await User.create({ id: 'pilot-pmo', name: 'Pilot PMO', email: 'pmo@outlook.com', role: 'pmo', status: 'active' });
  const admin = await User.create({ id: 'pilot-admin', name: 'Pilot Admin', email: 'admin@outlook.com',
    role: 'access_admin', status: 'active', is_access_approver: true });
  await WorkspaceMember.create({ workspace_id: workspace.id, user_id: pmo.id, status: 'active' });
  await Project.update({ managerId: 'pilot-manager' }, { where: { id: scope.projectId } });
  const beforeRoleAlerts = sent.length;
  await Notification.create({ ...scope, id: 'pmo-risk', title: 'Risk needs review', type: 'risk',
    category: 'action', priority: 'High', recipientId: pmo.id });
  await require('../services/workflowNotifications').notifyAccessAdmins({
    applicantId: 'next-applicant', applicantName: 'Next applicant', requestedRole: 'user'
  });
  const expense = await ExpenseClaim.create({ id: 'pilot-expense', claimNumber: 'OUTLOOK-01', workspaceId: workspace.id,
    projectId: scope.projectId, claimantId: 'pilot-manager', claimantRole: 'manager', status: 'ESCALATED',
    title: 'Taxi', category: 'TRAVEL', amountPaise: 1000, spendDate: '2026-11-18', merchantName: 'Taxi' });
  const expenseAlert = { ...scope, type: 'expense', category: 'decision', entityType: 'expense_claim', entityId: expense.id };
  await Notification.create({ ...expenseAlert, id: 'expense-escalated-approval', title: 'Expense escalated for approval', recipientId: activeLeader });
  await Notification.create({ ...expenseAlert, id: 'expense-escalated-owner', title: 'Expense escalated to Leadership', recipientId: 'pilot-manager' });
  await Notification.create({ ...scope, id: 'booking-review-after-leave', type: 'billing',
    title: 'Monthly billing allocation needs review', recipientId: 'pilot-manager' });
  assert.equal(await queueNotification({ ...expenseAlert, title: 'Expense escalated for approval', recipientId: member }), null);
  await processDeliveries();
  assert.deepEqual(new Set(sent.slice(beforeRoleAlerts).map(item => item.message.toRecipients[0].emailAddress.address)),
    new Set([pmo.email, admin.email, 'manager@outlook.com', 'leader@outlook.com']));
  assert.ok(sent.slice(beforeRoleAlerts).some(mail => /allocation needs review/.test(mail.message.subject)
    && mail.message.toRecipients[0].emailAddress.address === 'manager@outlook.com'));

  const app = require('express')();
  app.use(require('express').json());
  app.use('/pmo', require('../routes/pmo'));
  app.use('/outlook', require('../routes/outlook'));
  const server = app.listen(0, '127.0.0.1');
  await require('node:events').once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const request = (path, userId, body) => originalFetch(base + path, { method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + require('jsonwebtoken').sign({ id: userId }, require('../middleware/auth').JWT_SECRET) },
    body: body ? JSON.stringify(body) : undefined });
  const reports = `/pmo/workspaces/${workspace.id}/reports`;
  try {
    const draft = await PmoReport.create({ id: 'personal-weekly-report', workspace_id: workspace.id,
      periodStart: '2026-11-16', periodEnd: '2026-11-22', generatedAt: new Date(), generatedBy: pmo.id,
      status: 'Draft', snapshot: { workspace: { name: workspace.name }, totals: { projects: 1 }, projects: [],
        milestones: [], risks: [], actions: [], decisions: [] } });
    assert.equal((await request(`${reports}/${draft.id}/send`, pmo.id, { recipientIds: [activeLeader] })).status, 409);
    assert.equal((await request(`${reports}/${draft.id}/pdf`, member)).status, 403);
    assert.notEqual((await request(`${reports}/${draft.id}/pdf`, admin.id)).status, 200);
    fs.unlinkSync(process.env.OUTLOOK_PERSONAL_TEST_STORE_PATH);
    const status = await (await request('/outlook/status', pmo.id)).json();
    assert.equal(status.emailEnabled, false);
    assert.equal(status.reportEmailEnabled, true, 'Reports can queue before the personal sender reconnects');
    const beforeReports = sent.length;
    assert.equal((await request(`${reports}/${draft.id}/sign-off`, activeLeader, { note: 'Approved for delivery.' })).status, 200);
    const deliveries = () => ExternalDelivery.findAll({ where: { reportId: draft.id, kind: 'report' } });
    assert.deepEqual(new Set((await deliveries()).map(row => row.recipientId)), new Set([pmo.id, activeLeader, 'pilot-manager']));
    assert.equal((await processDeliveries()).disabled, true);
    assert.equal(sent.length, beforeReports);
    fs.writeFileSync(process.env.OUTLOOK_PERSONAL_TEST_STORE_PATH, encryptedConnection);
    await processDeliveries();
    await processDeliveries();
    const reportEmails = sent.slice(beforeReports);
    assert.deepEqual(reportEmails.map(mail => mail.message.toRecipients[0].emailAddress.address).sort(),
      [pmo.email, 'leader@outlook.com', 'manager@outlook.com'].sort());
    for (const mail of reportEmails) {
      assert.equal(mail.message.attachments.length, 1);
      assert.equal(Buffer.from(mail.message.attachments[0].contentBytes, 'base64').subarray(0, 4).toString(), '%PDF');
      assert.doesNotMatch(mail.message.body.content, /localhost|127\.0\.0\.1|href=/);
    }
    assert.ok((await deliveries()).every(row => row.status === 'accepted'));
    assert.equal((await request(`${reports}/${draft.id}/sign-off`, activeLeader, { note: 'Duplicate approval.' })).status, 409);
    assert.equal((await request(`${reports}/${draft.id}/send`, pmo.id, { recipientIds: [member] })).status, 400);
    const removedAccessReport = await PmoReport.create({ id: 'revoked-personal-report', workspace_id: workspace.id,
      periodStart: '2026-11-23', periodEnd: '2026-11-29', generatedAt: new Date(), generatedBy: pmo.id,
      status: 'Approved', snapshot: draft.snapshot });
    await require('../services/externalDelivery').queueReport({
      report: removedAccessReport, recipients: [await User.findByPk('pilot-manager')], sender: pmo
    });
    await WorkspaceMember.update({ status: 'removed' }, { where: { workspace_id: workspace.id, user_id: pmo.id } });
    await processDeliveries();
    assert.equal(sent.length, beforeReports + 3, 'A report cannot send after its sender loses workspace access');
    assert.equal((await ExternalDelivery.findOne({ where: { reportId: removedAccessReport.id } })).status, 'skipped');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }

  await sequelize.close();
  sendStatus = 403;
  await assert.rejects(() => sender.sendMail({ to: 'failed@example.com', subject: 'Approval', html: '<p>Approved</p>' }),
    error => error.status === 403);
  console.log('Personal Outlook sender checks passed.');
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => {
  global.fetch = originalFetch;
  fs.rmSync(temp, { recursive: true, force: true });
});
