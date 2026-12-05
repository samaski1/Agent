process.env.NODE_ENV = 'test';
process.env.USE_POSTGRES = 'false';
process.env.USE_LOCAL_DB = 'false';
process.env.PMO_TEST_DB_PATH = ':memory:';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const express = require('express');
const models = require('../models/index');
const { sequelize, User, Workspace, WorkspaceMember, Project, Task, TimeEntry, AssignmentDecision, PmoAction, PmoActionEvent, Notification, PmoPolicy, PmoReport, BudgetAllocation } = models;
const auth = require('../middleware/auth');
auth.verifyToken = (req, _res, next) => { req.user = { id: req.headers['x-test-user'], role: req.headers['x-test-role'], status: 'active' }; next(); };
let server;

async function request(path, data, role = 'pmo', method = 'DELETE', userId = 'delete-test-user') {
  const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
    method, headers: { 'content-type': 'application/json', 'x-test-role': role, 'x-test-user': userId }, body: JSON.stringify(data || {})
  });
  return { status: response.status, body: await response.json() };
}

async function run() {
  assert.equal(sequelize.getDialect(), 'sqlite');
  await sequelize.sync({ force: true });
  await User.create({ id: 'delete-test-user', name: 'Delete Tester', email: 'delete-tester@example.test', role: 'pmo', status: 'active' });
  await User.create({ id: 'another-manager', name: 'Assigned Manager', email: 'assigned-manager@example.test', role: 'manager', status: 'active' });
  const first = await Workspace.create({ id: randomUUID(), name: 'Delete Me', workspace_code: 'DELT-TEST', created_by: 'delete-test-user' });
  const other = await Workspace.create({ id: randomUUID(), name: 'Keep Me', workspace_code: 'KEEP-TEST', created_by: 'delete-test-user' });
  await WorkspaceMember.create({ workspace_id: other.id, user_id: 'delete-test-user', role: 'manager', status: 'active' });
  await WorkspaceMember.create({ workspace_id: other.id, user_id: 'another-manager', status: 'active' });
  const project = await Project.create({ id: 'delete-project', name: 'Delete Project', code: 'DEL-P', status: 'Planning', workspace_id: first.id });
  const otherProject = await Project.create({ id: 'keep-project', name: 'Keep Project', code: 'KEEP-P', status: 'Planning', workspace_id: other.id, managerId: 'another-manager' });
  await BudgetAllocation.create({ id: 'keep-budget', projectId: otherProject.id, total: 1000, spent: 0 });
  await Task.create({ id: 'delete-task', projectId: project.id, title: 'Delete Task', status: 'To Do' });
  await Task.create({ id: 'keep-task', projectId: otherProject.id, title: 'Keep Task', status: 'To Do' });
  await TimeEntry.create({ workspace_id: first.id, task_id: 'delete-task', user_id: 'delete-test-user', entry_date: '2026-10-11', hours: 2 });
  await AssignmentDecision.create({ workspace_id: first.id, task_id: 'delete-task', decided_by: 'delete-test-user', mode: 'test' });
  await Notification.create({ id: 'delete-notification', title: 'Delete notification', projectId: project.id });
  const action = await PmoAction.create({ workspace_id: first.id, fingerprint: 'delete-test-action', projectId: project.id, sourceType: 'task', sourceId: 'delete-task', rule: 'blocked', title: 'Delete action', firstDetectedAt: new Date() });
  await PmoActionEvent.create({ actionId: action.id, type: 'detected', note: 'Test', occurredAt: new Date() });

  const app = express();
  app.use(express.json());
  app.use('/api/projects', require('../routes/projects'));
  app.use('/api/budget', require('../routes/budget'));
  app.use('/api/workspaces', require('../routes/workspaces'));
  await new Promise(resolve => { server = app.listen(0, '127.0.0.1', resolve); });

  assert.equal((await request('/api/projects/keep-project', { spent: 350 }, 'pmo', 'PUT')).status, 400);
  assert.equal((await request('/api/budget/keep-project', { spent: 500 }, 'manager', 'PUT', 'another-manager')).status, 400);
  assert.equal((await request('/api/budget/keep-project', { total: 1200 }, 'manager', 'PUT')).status, 403);
  assert.equal((await request('/api/budget/keep-project', { total: 1200 }, 'pmo', 'PUT')).status, 403);
  assert.equal(Number((await BudgetAllocation.findByPk('keep-budget')).total), 1000);
  assert.equal((await request('/api/budget/keep-project', { total: 1200 }, 'manager', 'PUT', 'another-manager')).status, 200);
  const keptBudget = await BudgetAllocation.findByPk('keep-budget');
  const keptProject = await Project.findByPk(otherProject.id);
  assert.equal(Number(keptBudget.total), 1200);
  assert.equal(Number(keptProject.budget), 1200);
  assert.equal(Number(keptBudget.spent), 0);
  assert.equal(Number(keptProject.spent), 0);

  assert.equal((await request('/api/projects/delete-project')).status, 400);
  assert.equal((await request('/api/projects/delete-project', { confirmName: 'Wrong name' })).status, 400);
  assert.equal(await Project.count({ where: { id: project.id } }), 1);
  assert.equal((await request('/api/projects/delete-project', { confirmName: project.name })).status, 200);

  assert.equal(await Project.count({ where: { id: project.id } }), 0);
  assert.equal(await Task.count({ where: { id: 'delete-task' } }), 0);
  assert.equal(await TimeEntry.count({ where: { task_id: 'delete-task' } }), 0);
  assert.equal(await AssignmentDecision.count({ where: { task_id: 'delete-task' } }), 0);
  assert.equal(await PmoAction.count({ where: { id: action.id } }), 0);
  assert.equal(await PmoActionEvent.count({ where: { actionId: action.id } }), 0);
  assert.equal(await Notification.count({ where: { id: 'delete-notification' } }), 0);
  assert.equal(await Workspace.count({ where: { id: first.id } }), 1);
  assert.equal(await Task.count({ where: { id: 'keep-task' } }), 1);

  const secondProject = await Project.create({ id: 'delete-project-two', name: 'Another Project', code: 'DEL-P2', status: 'Planning', workspace_id: first.id });
  await Task.create({ id: 'delete-task-two', projectId: secondProject.id, title: 'Another Task', status: 'To Do' });
  await PmoPolicy.create({ workspace_id: first.id });
  await PmoReport.create({ id: 'delete-report', workspace_id: first.id, periodStart: '2026-10-05', periodEnd: '2026-10-11', generatedAt: new Date(), snapshot: {} });
  assert.equal((await request(`/api/workspaces/${first.id}`, { confirmName: first.name }, 'manager')).status, 403);
  assert.equal((await request(`/api/workspaces/${first.id}`, { confirmName: 'Wrong name' })).status, 400);
  assert.equal(await Workspace.count({ where: { id: first.id } }), 1);
  assert.equal((await request(`/api/workspaces/${first.id}`, { confirmName: first.name })).status, 200);
  assert.equal(await Workspace.count({ where: { id: first.id } }), 0);
  assert.equal(await Project.count({ where: { id: secondProject.id } }), 0);
  assert.equal(await Task.count({ where: { id: 'delete-task-two' } }), 0);
  assert.equal(await PmoPolicy.count({ where: { workspace_id: first.id } }), 0);
  assert.equal(await PmoReport.count({ where: { id: 'delete-report' } }), 0);
  assert.equal(await Workspace.count({ where: { id: other.id } }), 1);
  assert.equal(await Project.count({ where: { id: otherProject.id } }), 1);
  assert.equal(await Task.count({ where: { id: 'keep-task' } }), 1);
  console.log('Deletion and budget workflow tests passed: confirmations enforced, related records removed, other workspace retained, assigned manager budget changes recorded.');
}

run().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => { if (server) await new Promise(resolve => server.close(resolve)); await sequelize.close(); });
