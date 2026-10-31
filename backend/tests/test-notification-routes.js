// Workflow notification integration tests against disposable in-memory SQLite.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = '';
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const m = require('../models/index');
const { JWT_SECRET } = require('../middleware/auth');

async function main() {
  await m.sequelize.sync({ force: true });
  await m.User.bulkCreate(['manager', 'pmo', 'owner', 'second', 'outsider'].map(id => ({
    id, name: id, email: `${id}@example.test`, role: id === 'pmo' ? 'pmo' : id === 'owner' || id === 'second' ? 'user' : 'manager'
  })));
  await m.Workspace.bulkCreate([
    { id: 'w1', name: 'Delivery', workspace_code: 'NOTIFY-DEL', created_by: 'manager' },
    { id: 'w2', name: 'Private', workspace_code: 'NOTIFY-PRI', created_by: 'outsider' }
  ]);
  await m.WorkspaceMember.bulkCreate(['manager', 'pmo', 'owner', 'second'].map(user_id => ({ workspace_id: 'w1', user_id }))
    .concat([{ workspace_id: 'w2', user_id: 'outsider' }]));
  await m.Project.create({ id: 'p1', name: 'Delivery', code: 'NOTIFY', status: 'Active', workspace_id: 'w1', managerId: 'manager', pmoId: 'pmo' });
  await m.Task.bulkCreate([
    { id: 'prerequisite', projectId: 'p1', title: 'Complete API', status: 'To Do', assigneeId: 'second' },
    { id: 'downstream', projectId: 'p1', title: 'Build interface', status: 'To Do', assigneeId: 'owner' }
  ]);
  const app = express();
  app.use(express.json());
  for (const name of ['risks', 'issues', 'assumptions', 'dependencies', 'escalations', 'notifications']) {
    app.use('/api/' + name, require('../routes/' + name));
  }
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const request = async (user, path, method = 'GET', body) => {
    const response = await fetch(base + path, { method,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + jwt.sign({ id: user }, JWT_SECRET) },
      body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: response.status, data: await response.json() };
  };
  const notices = user => request(user, '/notifications');
  try {
    const risk = await request('manager', '/risks', 'POST', { projectId: 'p1', title: 'Delivery risk', ownerId: 'owner', probability: 1, impact: 1, mitigation: 'Track the API work.' });
    assert.equal(risk.status, 201, JSON.stringify(risk.data));
    assert.ok((await notices('owner')).data.some(n => n.type === 'risk' && n.navigateTo.includes(risk.data.id)));
    assert.ok((await notices('pmo')).data.some(n => n.type === 'risk' && n.recipientId === 'pmo'));
    assert.equal((await request('manager', `/risks/${risk.data.id}`, 'PUT', { status: 'Closed', resolutionNote: 'Mitigated.' })).status, 200);
    assert.ok((await notices('owner')).data.some(n => n.title === 'Risk closed'));
    assert.ok((await notices('owner')).data.some(n => n.entityType === 'risk' && n.entityId === risk.data.id && n.actionRequired && n.resolvedAt));

    const issue = await request('manager', '/issues', 'POST', { projectId: 'p1', title: 'API defect', assignedToId: 'owner', severity: 'High' });
    assert.equal(issue.status, 201, JSON.stringify(issue.data));
    assert.equal(issue.data.raisedById, 'manager');
    assert.ok((await notices('owner')).data.some(n => n.type === 'issue' && n.navigateTo.includes(issue.data.id)));
    assert.equal((await request('manager', `/issues/${issue.data.id}`, 'PUT', { status: 'Resolved', resolutionNote: 'Fixed.' })).status, 200);
    assert.ok((await notices('pmo')).data.some(n => n.title === 'Issue resolved'));
    assert.ok((await notices('owner')).data.some(n => n.entityType === 'issue' && n.entityId === issue.data.id && n.actionRequired && n.resolvedAt));

    const assumption = await request('manager', '/assumptions', 'POST', { projectId: 'p1', text: 'Interface available', ownerId: 'owner' });
    assert.equal(assumption.status, 201, JSON.stringify(assumption.data));
    assert.ok((await notices('owner')).data.some(n => n.type === 'assumption' && n.navigateTo.includes(assumption.data.id)));
    assert.equal((await request('manager', `/assumptions/${assumption.data.id}`, 'PUT', { status: 'Validated', validationEvidence: 'Confirmed.' })).status, 200);
    assert.ok((await notices('owner')).data.some(n => n.title === 'Assumption validated'));
    assert.ok((await notices('owner')).data.some(n => n.entityType === 'assumption' && n.entityId === assumption.data.id && n.actionRequired && n.resolvedAt));

    const dependency = await request('manager', '/dependencies', 'POST', { fromTaskId: 'prerequisite', toTaskId: 'downstream' });
    assert.equal(dependency.status, 201, JSON.stringify(dependency.data));
    assert.ok((await notices('owner')).data.some(n => n.type === 'dependency' && n.navigateTo.includes(dependency.data.id) && n.taskId === 'downstream'));
    assert.equal((await request('manager', `/dependencies/${dependency.data.id}`, 'PUT', { status: 'Resolved', resolutionNote: 'API delivered.' })).status, 200);
    assert.ok((await notices('owner')).data.some(n => n.title === 'Task dependency resolved'));
    assert.ok((await notices('owner')).data.some(n => n.entityType === 'dependency' && n.entityId === dependency.data.id && n.actionRequired && n.resolvedAt));

    const escalation = await request('manager', '/escalations', 'POST', { projectId: 'p1', title: 'Approval needed', assignedToId: 'pmo', raisedById: 'outsider' });
    assert.equal(escalation.status, 201, JSON.stringify(escalation.data));
    assert.equal(escalation.data.raisedById, 'manager');
    assert.ok((await notices('pmo')).data.some(n => n.type === 'escalation' && n.navigateTo.includes(escalation.data.id)));
    assert.equal((await request('pmo', `/escalations/${escalation.data.id}`, 'PUT', { status: 'Acknowledged', raisedById: 'outsider' })).status, 200);
    assert.equal((await m.Escalation.findByPk(escalation.data.id)).raisedById, 'manager');
    assert.ok((await notices('manager')).data.some(n => n.title === 'Escalation acknowledged'));
    assert.equal((await request('pmo', `/escalations/${escalation.data.id}/resolve`, 'POST', { note: 'Approved.' })).status, 200);
    assert.ok((await notices('manager')).data.some(n => n.title === 'Escalation resolved'));
    assert.equal((await request('pmo', `/escalations/${escalation.data.id}/resolve`, 'POST', { note: 'Again.' })).status, 409);

    assert.deepEqual((await notices('outsider')).data, []);
    assert.ok((await notices('owner')).data.every(n => n.recipientId === 'owner'));
    console.log('PASS: RAID and escalation notifications reach only the intended workspace users.');
  } finally {
    await new Promise(resolve => server.close(resolve));
    await m.sequelize.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
