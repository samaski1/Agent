process.env.NODE_ENV = 'test';
process.env.USE_POSTGRES = 'false';
process.env.USE_LOCAL_DB = 'false';
process.env.PMO_TEST_DB_PATH = ':memory:';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const express = require('express');
const { sequelize, User, Workspace, WorkspaceMember, Project, AuditLog } = require('../models/index');
const auth = require('../middleware/auth');

auth.verifyToken = (req, _res, next) => {
  req.user = { id: req.headers['x-test-user'] || 'pmo-self-test', role: req.headers['x-test-role'] || 'pmo', status: 'active' };
  next();
};

let server;
async function createProject(workspaceId, id, overrides = {}, role = 'pmo', userId = 'pmo-self-test') {
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/projects`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-test-role': role, 'x-test-user': userId },
    body: JSON.stringify({ id, name: id, code: id, workspace_id: workspaceId, status: 'Planning', ...overrides })
  });
  return { status: response.status, body: await response.json() };
}

async function run() {
  assert.equal(sequelize.getDialect(), 'sqlite');
  await sequelize.sync({ force: true });
  await User.create({ id: 'pmo-self-test', name: 'PMO Tester', email: 'pmo-self@example.test', role: 'pmo', status: 'active' });
  await User.create({ id: 'other-pmo-test', name: 'Other PMO', email: 'other-pmo@example.test', role: 'pmo', status: 'active' });
  await User.create({ id: 'manager-self-test', name: 'Manager Tester', email: 'manager-self@example.test', role: 'manager', status: 'active' });
  const workspace = await Workspace.create({ id: randomUUID(), name: 'PMO Self Assignment', workspace_code: 'PMO-SELF-TEST', created_by: 'manager-self-test' });

  const app = express();
  app.use(express.json());
  app.use('/api/projects', require('../routes/projects'));
  await new Promise(resolve => { server = app.listen(0, '127.0.0.1', resolve); });

  const otherOwner = await createProject(workspace.id, 'other-owner', { pmoId: 'other-pmo-test' });
  assert.equal(otherOwner.status, 400, 'PMO cannot assign another nonmember');
  assert.equal(await WorkspaceMember.count({ where: { workspace_id: workspace.id } }), 0);

  const managerClaim = await createProject(workspace.id, 'manager-claim', { pmoId: 'manager-self-test' }, 'manager', 'manager-self-test');
  assert.equal(managerClaim.status, 403, 'Nonmember manager cannot use the PMO self assignment path');

  const failedProject = await createProject(workspace.id, 'rolled-back', {
    pmoId: 'pmo-self-test', teamIds: ['pmo-self-test'],
    milestones: [{ title: 'Invalid milestone', dueDate: 'invalid' }]
  });
  assert.notEqual(failedProject.status, 201);
  assert.equal(await WorkspaceMember.count({ where: { workspace_id: workspace.id, user_id: 'pmo-self-test' } }), 0, 'Failed project rolls back PMO membership');
  assert.equal(await Project.count({ where: { id: 'rolled-back' } }), 0);

  const created = await createProject(workspace.id, 'self-owned', { pmoId: 'pmo-self-test', teamIds: ['pmo-self-test'] });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const project = await Project.findByPk('self-owned');
  assert.equal(project.pmoId, 'pmo-self-test');
  assert.ok(project.teamIds.includes('pmo-self-test'));
  const membership = await WorkspaceMember.findOne({ where: { workspace_id: workspace.id, user_id: 'pmo-self-test' } });
  assert.equal(membership.status, 'active');
  assert.equal(await AuditLog.count({ where: { actionType: 'JOIN_WORKSPACE_AS_PMO_OWNER', userId: 'pmo-self-test' } }), 1);

  console.log('PMO self assignment tests passed: self membership and project committed together; other nonmembers denied; rollback preserved.');
}

run().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
  await sequelize.close();
});
