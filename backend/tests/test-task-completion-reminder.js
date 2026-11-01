const assert = require('node:assert/strict');
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = '';
process.env.USE_LOCAL_DB = 'true';
process.env.OUTLOOK_APPROVAL_ONLY = 'false';
process.env.OUTLOOK_PERSONAL_ENABLED = 'true';
process.env.OUTLOOK_PERSONAL_FULL_DELIVERY = 'true';
process.env.PUBLIC_APP_URL = '';
process.env.APP_URL = 'http://localhost:5173';

const express = require('express');
const jwt = require('jsonwebtoken');
const models = require('../models/index');
const { JWT_SECRET } = require('../middleware/auth');
const personal = require('../services/outlookPersonal');
const sentMail = [];
personal.config = () => ({ enabled: true, connected: true, fullDelivery: true });
personal.sendMail = async mail => { sentMail.push(mail); };

async function main() {
  await models.sequelize.sync({ force: true });
  await models.User.bulkCreate([
    { id: 'pmo', name: 'PMO Owner', email: 'pmo@example.test', role: 'pmo', status: 'active' },
    { id: 'member', name: 'Task Member', email: 'member@example.test', role: 'user', status: 'active' },
    { id: 'manager', name: 'Manager', email: 'manager@example.test', role: 'manager', status: 'active' }
  ]);
  const workspace = await models.Workspace.create({ name: 'Delivery', workspace_code: 'REMINDER-TEST', created_by: 'pmo' });
  await models.WorkspaceMember.bulkCreate([
    { workspace_id: workspace.id, user_id: 'pmo', status: 'active' },
    { workspace_id: workspace.id, user_id: 'member', status: 'active' },
    { workspace_id: workspace.id, user_id: 'manager', status: 'active' }
  ]);
  await models.Project.create({ id: 'project', name: 'KRC Testing', code: 'KRC', status: 'Active', workspace_id: workspace.id });
  await models.Task.create({ id: 'task-one', projectId: 'project', title: 'Complete governance review',
    status: 'In Progress', assigneeId: 'member', priority: 'High', deadline: '2026-11-05' });
  const app = express();
  app.use(express.json());
  app.use('/api/tasks', require('../routes/tasks'));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  async function remind(taskId, userId) {
    const response = await fetch(`${base}/api/tasks/${encodeURIComponent(taskId)}/completion-reminder`, {
      method: 'POST', headers: { Authorization: `Bearer ${jwt.sign({ id: userId }, JWT_SECRET)}`, 'Content-Type': 'application/json' },
      body: '{}'
    });
    return { status: response.status, body: await response.json() };
  }
  try {
    assert.equal((await remind('task-one', 'manager')).status, 403);
    assert.equal((await remind('task-one', 'member')).status, 403);
    const first = await remind('task-one', 'pmo');
    assert.equal(first.status, 200, JSON.stringify(first.body));
    assert.equal(first.body.sent, true);
    assert.equal(first.body.emailStatus, 'queued');
    const notice = await models.Notification.findOne({ where: { taskId: 'task-one', entityType: 'task_completion_reminder' } });
    assert.equal(notice.recipientId, 'member');
    assert.equal(notice.actionRequired, true);
    assert.match(notice.navigateTo, /\/tasks\?taskId=task-one&workspaceId=/);
    const second = await remind('task-one', 'pmo');
    assert.equal(second.status, 200);
    assert.equal(second.body.alreadySent, true);
    assert.equal(await models.Notification.count({ where: { entityType: 'task_completion_reminder' } }), 1);
    await require('../services/externalDelivery').processDeliveries();
    assert.equal(sentMail.length, 1);
    assert.equal(sentMail[0].to, 'member@example.test');
    assert.match(sentMail[0].subject, /Completion reminder: Complete governance review/);
    assert.match(sentMail[0].html, /Please complete your assigned task/);
    assert.doesNotMatch(sentMail[0].html, /localhost|href=/);
    assert.match(sentMail[0].text, /Open the PMO application on its configured computer/);
    assert.equal((await models.ExternalDelivery.findOne({ where: { notificationId: notice.id } })).status, 'accepted');

    await models.Task.create({ id: 'task-two', projectId: 'project', title: 'Close the checklist',
      status: 'To Do', assigneeId: 'member' });
    assert.equal((await remind('task-two', 'pmo')).status, 200);
    await models.Task.update({ status: 'Completed' }, { where: { id: 'task-two' } });
    await require('../services/externalDelivery').processDeliveries();
    assert.equal(sentMail.length, 1, 'Completed tasks are not mailed after queuing');
    assert.equal((await models.ExternalDelivery.findOne({ where: { kind: 'task_completion_reminder', notificationId: {
      [require('sequelize').Op.ne]: notice.id } } })).status, 'skipped');

    await models.User.update({ notificationPreferences: { emailImmediate: false } }, { where: { id: 'member' } });
    await models.Task.create({ id: 'task-three', projectId: 'project', title: 'Review data controls',
      status: 'To Do', assigneeId: 'member' });
    const optedOut = await remind('task-three', 'pmo');
    assert.equal(optedOut.status, 200);
    assert.equal(optedOut.body.emailStatus, 'not_queued');
    assert.ok(await models.Notification.findOne({ where: { taskId: 'task-three', recipientId: 'member' } }));
    await models.WorkspaceMember.update({ status: 'inactive' }, { where: { workspace_id: workspace.id, user_id: 'member' } });
    await models.Task.create({ id: 'task-four', projectId: 'project', title: 'Finalize evidence',
      status: 'To Do', assigneeId: 'member' });
    assert.equal((await remind('task-four', 'pmo')).status, 409);
    assert.equal(await models.Notification.count({ where: { taskId: 'task-four' } }), 0);
    console.log('PMO completion reminder checks passed.');
  } finally {
    await new Promise(resolve => server.close(resolve));
    await models.sequelize.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
