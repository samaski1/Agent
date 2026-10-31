const assert = require('node:assert/strict');
process.env.NODE_ENV = 'test';
process.env.USE_LOCAL_DB = 'true';
delete process.env.USE_POSTGRES;

const { sequelize, User, Workspace, WorkspaceMember, Project, Task, TaskReviewEvent, TaskCompletionHistory, Notification } = require('../models/index');
const { updateTask } = require('../services/taskUpdate');
const router = require('../routes/tasks');
const statusMigration = require('../migrations/20261019_task_status_reasons');
const { domainScope } = require('../services/workspaceScope');

async function callRoute(path, body, user, method = 'post') {
  const layer = router.stack.find(item => item.route?.path === path && item.route.methods[method]);
  assert.ok(layer);
  const res = { statusCode: 200, body: null, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
  await layer.route.stack.at(-1).handle({ params: { id: 'task1' }, body, user, query: {}, ip: '127.0.0.1' }, res);
  return res;
}

async function run() {
  await sequelize.sync({ force: true });
  await statusMigration.down(sequelize);
  await statusMigration.up(sequelize);
  const columns = await sequelize.getQueryInterface().describeTable('task_review_events');
  assert.ok(columns.reason && columns.changed_by);
  const owner = { id: 'owner', name: 'Task Owner', email: 'owner@test.invalid', role: 'user' };
  const manager = { id: 'manager', name: 'Manager', email: 'manager@test.invalid', role: 'manager' };
  const pmo = { id: 'pmo', name: 'PMO', email: 'pmo@test.invalid', role: 'pmo' };
  await User.bulkCreate([owner, manager, pmo]);
  await Workspace.create({ id: 'w1', name: 'Workspace', workspace_code: 'TEST', created_by: 'pmo', timezone: 'Asia/Kolkata' });
  await WorkspaceMember.bulkCreate([owner, manager, pmo].map(person => ({ workspace_id: 'w1', user_id: person.id })));
  await Project.create({ id: 'p1', name: 'Project', code: 'PRJ', workspace_id: 'w1', status: 'Active', managerId: 'manager', pmoId: 'pmo' });
  await Task.create({ id: 'task1', projectId: 'p1', title: 'Build integration', assigneeId: 'owner', status: 'In Progress', deadline: '2026-10-20', due_date: '2026-10-20', baselineDeadline: '2026-10-20' });
  const scopeCheck = async (user, body) => {
    const req = { user, params: { id: 'task1' }, path: '/task1', query: {}, method: 'PUT', body };
    const res = { json(value) { return value; }, status(code) { this.statusCode = code; return this; } };
    let passed = false;
    await domainScope('Task')(req, res, () => { passed = true; });
    return { passed, statusCode: res.statusCode };
  };
  assert.equal((await scopeCheck(owner, { status: 'Blocked', delayReason: 'Waiting for upstream API.', blocked_cause: 'dependency' })).passed, true);
  assert.equal((await scopeCheck({ ...owner, id: 'outsider' }, { status: 'Blocked', delayReason: 'Waiting for upstream API.' })).statusCode, 403);

  const expectError = (user, body, code) => assert.rejects(() => updateTask('task1', user, body, '127.0.0.1'), error => error.status === code);
  for (const status of ['Blocked', 'Paused', 'On Hold']) {
    await expectError(status === 'On Hold' ? manager : owner, { status }, 400);
    await expectError(status === 'On Hold' ? manager : owner, { status, delayReason: '   ' }, 400);
    await expectError(status === 'On Hold' ? manager : owner, { status, delayReason: 'Short' }, 400);
  }
  await expectError(owner, { status: 'On Hold', delayReason: 'Waiting for a management decision.' }, 403);
  assert.equal((await Task.findByPk('task1')).status, 'In Progress');
  assert.equal(await TaskReviewEvent.count(), 0);
  assert.equal(await Notification.count(), 0);
  assert.equal((await callRoute('/:id/pause', {}, owner)).statusCode, 400);

  const paused = await callRoute('/:id/pause', { reason: 'Waiting for environment access approval.' }, owner);
  assert.equal(paused.statusCode, 200);
  assert.equal(paused.body.status, 'Paused');
  assert.equal(paused.body.delayReason, 'Waiting for environment access approval.');
  assert.match(paused.body.progressNotes[0].note, /paused the task: Waiting for environment access approval/);
  assert.equal((await TaskReviewEvent.findOne({ where: { to_status: 'Paused' } })).reason, paused.body.delayReason);
  assert.equal((await TaskReviewEvent.findOne({ where: { to_status: 'Paused' } })).changed_by, 'owner');
  const history = await callRoute('/:id/status-history', {}, owner, 'get');
  assert.equal(history.statusCode, 200);
  assert.equal(history.body[0].reason, paused.body.delayReason);
  assert.deepEqual((await Notification.findAll({ where: { taskId: 'task1' } })).map(item => item.recipientId).sort(), ['manager', 'pmo']);
  assert.equal((await Task.findByPk('task1')).deadline, '2026-10-20');

  await updateTask('task1', owner, { progress: 45 }, '127.0.0.1');
  assert.equal(await Notification.count(), 2, 'Editing a paused task does not resend status alerts');
  await updateTask('task1', owner, { status: 'Blocked', delayReason: 'The upstream API is unavailable.', blocked_cause: 'dependency' }, '127.0.0.1');
  assert.equal((await TaskReviewEvent.findOne({ where: { to_status: 'Blocked' } })).blocked_cause, 'dependency');
  assert.equal((await Task.findByPk('task1')).delayReason, 'The upstream API is unavailable.');
  await updateTask('task1', owner, { status: 'In Progress' }, '127.0.0.1');
  assert.equal((await Task.findByPk('task1')).delayReason, null);
  assert.equal((await Task.findByPk('task1')).blocked_cause, null);

  await updateTask('task1', manager, { status: 'On Hold', delayReason: 'Pending steering committee approval.' }, '127.0.0.1');
  assert.deepEqual((await Notification.findAll({ where: { taskId: 'task1', title: 'Task On Hold' } })).map(item => item.recipientId).sort(), ['owner', 'pmo']);
  await expectError(owner, { status: 'In Progress' }, 403);
  assert.equal((await callRoute('/:id/resume', {}, owner)).statusCode, 403);
  assert.equal((await callRoute('/:id/start', {}, owner)).statusCode, 403);
  assert.equal((await callRoute('/:id/complete', {}, owner)).statusCode, 403);
  assert.equal((await Task.findByPk('task1')).status, 'On Hold');
  await updateTask('task1', pmo, { status: 'In Progress' }, '127.0.0.1');
  assert.equal((await Task.findByPk('task1')).status, 'In Progress');
  assert.equal((await Task.findByPk('task1')).deadline, '2026-10-20');
  assert.equal((await Task.findByPk('task1')).baselineDeadline, '2026-10-20');
  await updateTask('task1', owner, { status: 'Completed' }, '127.0.0.1');
  const firstCompletion = await TaskCompletionHistory.findOne();
  assert.equal(firstCompletion.delayReason, 'Pending steering committee approval.');
  await updateTask('task1', owner, { status: 'In Progress' }, '127.0.0.1');
  await updateTask('task1', owner, { status: 'Completed' }, '127.0.0.1');
  const completions = await TaskCompletionHistory.findAll();
  assert.equal(completions.length, 2);
  assert.equal(completions.find(item => item.id !== firstCompletion.id).delayReason, null, 'A later completion cannot inherit a delay from a prior completion cycle');
  console.log('Task status reasons, notifications, permissions, history and deadline preservation passed.');
}

run().then(() => sequelize.close()).catch(async error => { console.error(error); await sequelize.close(); process.exitCode = 1; });
