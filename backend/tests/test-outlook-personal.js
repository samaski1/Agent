const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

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
    sent.push(JSON.parse(options.body));
    return new Response(null, { status: sendStatus });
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
  const workspace = await Workspace.create({ name: 'Personal mail workspace', workspace_code: 'PERSONAL-MAIL', created_by: 'personal-applicant' });
  await WorkspaceMember.create({ workspace_id: workspace.id, user_id: 'personal-applicant', status: 'active' });
  await Project.create({ id: 'personal-project', name: 'Client delivery', code: 'PERSONAL', status: 'Active', workspace_id: workspace.id });
  await Task.create({ id: 'personal-task', projectId: 'personal-project', title: 'Review the plan', status: 'To Do',
    assigneeId: 'personal-applicant', deadline: '2026-10-31' });
  process.env.PUBLIC_APP_URL = '';
  await Notification.create({ id: 'personal-task-assignment', title: 'Task Assigned', type: 'task_update',
    category: 'action', entityType: 'task_assignment', entityId: 'personal-task', taskId: 'personal-task',
    projectId: 'personal-project', workspace_id: workspace.id, recipientId: 'personal-applicant',
    navigateTo: '/tasks?taskId=personal-task' });
  const taskDelivery = await ExternalDelivery.findOne({ where: { notificationId: 'personal-task-assignment' } });
  assert.equal(taskDelivery.kind, 'task_assignment');
  const sendsBeforeTask = sent.length;
  await require('../services/externalDelivery').processDeliveries();
  assert.equal(sent.length, sendsBeforeTask + 1);
  assert.equal((await taskDelivery.reload()).status, 'accepted');
  assert.match(sent.at(-1).message.subject, /Task assigned: Review the plan/);
  assert.doesNotMatch(sent.at(-1).message.body.content, /localhost|workspaceId=/,
    'A local-only installation must not email an unusable task link');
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
  await sequelize.close();
  sendStatus = 403;
  await assert.rejects(() => sender.sendMail({ to: 'failed@example.com', subject: 'Approval', html: '<p>Approved</p>' }),
    error => error.status === 403);
  console.log('Personal Outlook sender checks passed.');
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => {
  global.fetch = originalFetch;
  fs.rmSync(temp, { recursive: true, force: true });
});
