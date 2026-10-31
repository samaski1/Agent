process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = '';
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const models = require('../models/index');
const { JWT_SECRET } = require('../middleware/auth');
const { decorateRegister } = require('../services/raidRegister');

async function main() {
  await models.sequelize.sync({ force: true });
  const people = ['pmo', 'manager', 'leader', 'member', 'outsider'];
  await models.User.bulkCreate(people.map(id => ({ id, name: id, email: id + '@test.local', password_hash: 'test', role: id === 'member' || id === 'outsider' ? 'user' : id === 'leader' ? 'leadership' : id })));
  await models.Workspace.bulkCreate([
    { id: 'w1', name: 'Primary', workspace_code: 'RAID1', status: 'active', created_by: 'pmo', timezone: 'Pacific/Auckland' },
    { id: 'w2', name: 'Other', workspace_code: 'RAID2', status: 'active', created_by: 'pmo', timezone: 'UTC' }
  ]);
  await models.WorkspaceMember.bulkCreate(['pmo', 'manager', 'leader', 'member'].map(user_id => ({ workspace_id: 'w1', user_id, status: 'active' })));
  await models.WorkspaceMember.create({ workspace_id: 'w2', user_id: 'outsider', status: 'active' });
  await models.Project.bulkCreate([
    { id: 'p1', workspace_id: 'w1', name: 'Delivery', code: 'D1', status: 'Active', managerId: 'manager', pmoId: 'pmo' },
    { id: 'p2', workspace_id: 'w2', name: 'Private', code: 'P2', status: 'Active' }
  ]);
  await models.Task.bulkCreate([
    { id: 'before', projectId: 'p1', title: 'Build API', status: 'In Progress', assigneeId: 'member' },
    { id: 'after', projectId: 'p1', title: 'Test UI', status: 'To Do', assigneeId: 'member' },
    { id: 'foreign', projectId: 'p2', title: 'Other task', status: 'To Do', assigneeId: 'outsider' }
  ]);
  const app = express();
  app.use(express.json());
  for (const name of ['risks', 'assumptions', 'issues', 'dependencies']) app.use('/api/' + name, require('../routes/' + name));
  app.use('/api/pmo', require('../routes/pmo'));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const request = async (path, actor = 'manager', method = 'GET', body) => {
    const response = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + jwt.sign({ id: actor }, JWT_SECRET) }, body: body && JSON.stringify(body) });
    return { status: response.status, body: await response.json() };
  };
  try {
    const risk = await request('/api/risks', 'manager', 'POST', { projectId: 'p1', title: 'Supplier delay', probability: 0.5, impact: 0.8, ownerId: 'member', reviewDate: '2026-10-20', mitigation: 'Call supplier' });
    assert.equal(risk.status, 201);
    assert.equal(risk.body.score, 4);
    assert.equal((await request('/api/risks/' + risk.body.id, 'manager', 'PUT', { status: 'Closed' })).status, 400);
    assert.equal((await request('/api/risks/' + risk.body.id, 'manager', 'PUT', { status: 'Closed', resolutionNote: 'Alternative supplier signed' })).status, 200);
    assert.ok((await models.Risk.findByPk(risk.body.id)).resolvedAt);
    assert.equal((await request('/api/risks/' + risk.body.id, 'manager', 'PUT', { status: 'Open' })).status, 200);
    assert.equal((await models.Risk.findByPk(risk.body.id)).resolvedAt, null);
    assert.equal((await request('/api/risks/' + risk.body.id, 'manager', 'PUT', { ownerId: 'outsider' })).status, 400);
    const auditCreate = models.AuditLog.create;
    models.AuditLog.create = async () => { throw new Error('Simulated audit failure'); };
    try { assert.equal((await request('/api/risks/' + risk.body.id, 'manager', 'PUT', { title: 'Should roll back' })).status, 500); }
    finally { models.AuditLog.create = auditCreate; }
    assert.equal((await models.Risk.findByPk(risk.body.id)).title, 'Supplier delay', 'Failed audit rolls back record change');
    await models.Risk.update({ status: 'Closed', resolvedAt: null, resolutionNote: null }, { where: { id: risk.body.id } });
    assert.equal((await request('/api/risks/' + risk.body.id, 'manager', 'PUT', { category: 'Legacy edit' })).status, 200);
    assert.equal((await models.Risk.findByPk(risk.body.id)).resolvedAt, null, 'Editing legacy closure does not invent a closure date');

    const assumption = await request('/api/assumptions', 'manager', 'POST', { projectId: 'p1', text: 'Client approves by Friday', ownerId: 'member' });
    assert.equal(assumption.status, 201);
    assert.equal((await request('/api/assumptions/' + assumption.body.id, 'manager', 'PUT', { status: 'Validated' })).status, 400);
    assert.equal((await request('/api/assumptions/' + assumption.body.id, 'manager', 'PUT', { status: 'Validated', validationEvidence: 'Email approval received' })).status, 200);
    assert.ok((await models.Assumption.findByPk(assumption.body.id)).resolvedAt);

    const issue = await request('/api/issues', 'manager', 'POST', { projectId: 'p1', title: 'API outage', assignedToId: 'member', severity: 'High', resolutionPlan: 'Restore service' });
    assert.equal(issue.status, 201);
    assert.equal((await request('/api/issues/' + issue.body.id, 'manager', 'PUT', { status: 'Resolved' })).status, 400);
    assert.equal((await request('/api/issues/' + issue.body.id, 'manager', 'PUT', { status: 'Resolved', resolutionNote: 'Service restored and verified' })).status, 200);
    assert.ok((await models.Issue.findByPk(issue.body.id)).dateResolved);
    assert.equal((await request('/api/issues/' + issue.body.id, 'manager', 'PUT', { status: 'Open' })).status, 200);
    assert.equal((await models.Issue.findByPk(issue.body.id)).dateResolved, null);

    assert.equal((await request('/api/dependencies', 'manager', 'POST', { fromTaskId: 'before', toTaskId: 'foreign' })).status, 403);
    const dependency = await request('/api/dependencies', 'manager', 'POST', { fromTaskId: 'before', toTaskId: 'after', ownerId: 'member', impact: 'High' });
    assert.equal(dependency.status, 201);
    assert.equal((await request('/api/dependencies/' + dependency.body.id, 'manager', 'PUT', { status: 'Resolved' })).status, 400);
    let register = await request('/api/pmo/workspaces/w1/register');
    assert.equal(register.status, 200);
    assert.equal(register.body.dependencies.find(item => item.id === dependency.body.id).blocking, true);
    assert.equal(register.body.dependencies.find(item => item.id === dependency.body.id).ownerId, 'member');
    assert.equal(register.body.timezone, 'Pacific/Auckland');
    await models.Task.update({ status: 'Blocked', blocked_cause: 'dependency' }, { where: { id: 'after' } });
    assert.equal((await request('/api/dependencies/' + dependency.body.id, 'manager', 'PUT', { status: 'Resolved', resolutionNote: 'Downstream work no longer requires API' })).status, 200);
    await require('../services/pmoOperations').runWorkspaceCycle('w1');
    assert.equal((await models.Task.findByPk('after')).status, 'To Do', 'Resolved final dependency releases the task on the PMO scan');
    register = await request('/api/pmo/workspaces/w1/register');
    assert.equal(register.body.dependencies.find(item => item.id === dependency.body.id).blocking, false);
    assert.equal(register.body.dependencies.find(item => item.id === dependency.body.id).dependencyState, 'Resolved');
    assert.equal((await request('/api/dependencies/' + dependency.body.id, 'manager', 'PUT', { status: 'Active' })).status, 200);
    await models.Task.update({ status: 'Completed' }, { where: { id: 'before' } });
    register = await request('/api/pmo/workspaces/w1/register');
    assert.equal(register.body.dependencies.find(item => item.id === dependency.body.id).dependencyState, 'Ready');
    assert.equal(register.body.dependencies.find(item => item.id === dependency.body.id).blocking, false);
    assert.equal((await request('/api/pmo/workspaces/w1/register', 'outsider')).status, 403);
    assert.equal((await request('/api/risks?workspaceId=w1', 'outsider')).status, 403);
    assert.equal((await request('/api/risks', 'leader', 'POST', { projectId: 'p1', title: 'No' })).status, 403);
    assert.equal((await request('/api/risks', 'member', 'POST', { projectId: 'p1', title: 'No' })).status, 403);
    const age = decorateRegister({ risks: [{ id: 'old', status: 'Open', createdAt: '2026-10-17T13:00:00Z' }], assumptions: [], issues: [], dependencies: [], tasks: [], projects: [], users: [] }, 'Pacific/Auckland', new Date('2026-10-19T12:00:00Z'));
    assert.equal(age.risks[0].ageDays, 2, 'Age follows the workspace calendar, including timezone boundary');
    assert.ok((await models.AuditLog.count({ where: { actionType: 'DEPENDENCY_CHANGED' } })) >= 3);
    console.log('RAID register integration tests passed.');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => models.sequelize.close());
