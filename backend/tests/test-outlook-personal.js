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
  const { sequelize, User, Workspace, WorkspaceMember, Project, Task, Notification, ExternalDelivery } = require('../models/index');
  await sequelize.sync({ force: true });
  await User.create({ id: 'personal-applicant', name: 'Personal Applicant', email: 'recipient@outlook.com',
    role: 'user', status: 'active' });
  await Notification.create({ id: 'personal-approval', title: 'Account request approved',
    recipientId: 'personal-applicant', type: 'account_request', category: 'decision',
    entityType: 'account_request', entityId: 'personal-applicant' });
  await require('../services/externalDelivery').processDeliveries();
  assert.equal((await ExternalDelivery.findOne({ where: { notificationId: 'personal-approval' } })).status, 'queued',
    'Approval email must wait for a configured public sign-in link');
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

  const encryptedConnection = fs.readFileSync(process.env.OUTLOOK_PERSONAL_TEST_STORE_PATH);
  fs.unlinkSync(process.env.OUTLOOK_PERSONAL_TEST_STORE_PATH);
  await Notification.create({ id: 'personal-temporarily-disconnected', title: 'Action during outage',
    message: 'This action waits for Outlook.', type: 'task_update', category: 'action', workspace_id: workspace.id,
    recipientId: 'personal-applicant' });
  const waiting = await ExternalDelivery.findOne({ where: { notificationId: 'personal-temporarily-disconnected' } });
  assert.equal(waiting.status, 'queued', 'New notifications queue while the personal sender is disconnected');
  assert.equal((await require('../services/externalDelivery').processDeliveries()).disabled, true);
  fs.writeFileSync(process.env.OUTLOOK_PERSONAL_TEST_STORE_PATH, encryptedConnection);
  await require('../services/externalDelivery').processDeliveries();
  assert.equal((await waiting.reload()).status, 'accepted', 'Queued notification sends after reconnection');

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
  await assert.rejects(() => require('../services/externalDelivery').queueReport({ report: { id: 'report' }, recipients: [], sender: recipient }),
    error => error.status === 503);

  await sequelize.close();
  sendStatus = 403;
  await assert.rejects(() => sender.sendMail({ to: 'failed@example.com', subject: 'Approval', html: '<p>Approved</p>' }),
    error => error.status === 403);
  console.log('Personal Outlook sender checks passed.');
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => {
  global.fetch = originalFetch;
  fs.rmSync(temp, { recursive: true, force: true });
});
