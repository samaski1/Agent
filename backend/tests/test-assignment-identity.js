const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = '';
process.env.USE_LOCAL_DB = 'true';
const express = require('express');
const jwt = require('jsonwebtoken');
const models = require('../models/index');
const { JWT_SECRET } = require('../middleware/auth');

async function main() {
  await models.sequelize.sync({ force: true });
  const workspaceId = randomUUID();
  const otherWorkspaceId = randomUUID();
  await models.User.bulkCreate([
    { id: 'pmo', name: 'PMO Lead', email: 'pmo@example.test', role: 'pmo', status: 'active', employee_id: '000001' },
    { id: 'manager', name: 'Manager', email: 'manager@example.test', role: 'manager', status: 'active' },
    { id: 'outsider', name: 'Outside Manager', email: 'outside@example.test', role: 'manager', status: 'active' },
    { id: 'one', name: 'Sachin Maski', email: 'one@example.test', role: 'user', status: 'active', employee_id: '000123', skills: ['master data'] },
    { id: 'two', name: 'Sachin Maski', email: 'two@example.test', role: 'user', status: 'active', employee_id: '000124', skills: ['master data'] },
    { id: 'legacy', name: 'Sachin Maski', email: 'legacy@example.test', role: 'user', status: 'active', skills: ['master data'] },
    { id: 'pending', name: 'Pending Person', email: 'pending@example.test', role: 'user', status: 'pending' },
    { id: 'removed', name: 'Removed Person', email: 'removed@example.test', role: 'user', status: 'active', employee_id: '900001' },
    { id: 'leader', name: 'Leader', email: 'leader@example.test', role: 'leadership', status: 'active' }
  ]);
  await models.Workspace.bulkCreate([
    { id: workspaceId, name: 'Delivery', workspace_code: 'DEL', created_by: 'pmo' },
    { id: otherWorkspaceId, name: 'Other', workspace_code: 'OTH', created_by: 'outsider' }
  ]);
  await models.WorkspaceMember.bulkCreate(['pmo', 'manager', 'one', 'two', 'legacy', 'pending', 'leader'].map(user_id => ({
    id: randomUUID(), workspace_id: workspaceId, user_id, status: 'active'
  })).concat([{ id: randomUUID(), workspace_id: workspaceId, user_id: 'removed', status: 'removed' }]));
  await models.EmployeeIdClaim.create({ id: randomUUID(), user_id: 'legacy', employee_id: '999999', status: 'submitted' });
  await models.Project.create({ id: 'project', name: 'Delivery project', code: 'DEL-1', status: 'In Progress', workspace_id: workspaceId });
  await models.Skill.create({ id: randomUUID(), name: 'master data' });
  await models.TaskType.create({ code: 'mdm', label: 'MDM task', active: true });
  const skill = await models.Skill.findOne({ where: { name: 'master data' } });

  const app = express();
  app.use(express.json());
  app.use('/api/workspaces', require('../routes/assignment-candidates'));
  app.use('/api/workspaces', require('../routes/task-suggestions'));
  app.use('/api/users', require('../routes/users'));
  app.use('/api/tasks', require('../routes/tasks'));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  async function call(path, as, method = 'GET', body = null) {
    const response = await fetch(base + path, { method, headers: {
      'Content-Type': 'application/json', ...(as ? { Authorization: `Bearer ${jwt.sign({ id: as }, JWT_SECRET)}` } : {})
    }, body: body === null ? undefined : JSON.stringify(body) });
    return { status: response.status, data: await response.json() };
  }
  try {
    const path = `/workspaces/${workspaceId}/assignment-candidates`;
    for (const id of ['pmo', 'manager']) {
      const result = await call(path, id);
      assert.equal(result.status, 200);
      assert.equal(result.data.find(person => person.id === 'one').employee_id, '000123');
      assert.equal(result.data.find(person => person.id === 'two').employee_id, '000124');
      assert.equal(result.data.find(person => person.id === 'legacy').employee_id, null);
      assert.equal(JSON.stringify(result.data).includes('999999'), false, 'unverified claims stay private');
      assert.equal(result.data.find(person => person.id === 'legacy').email, 'legacy@example.test');
      assert.equal(result.data.find(person => person.id === 'pmo').employee_id, '000001', 'PMO self assignment shows its ID');
      for (const excluded of ['pending', 'removed', 'outsider', 'leader']) {
        assert.equal(result.data.some(person => person.id === excluded), false);
      }
    }
    assert.equal((await call(path, 'one')).status, 404);
    assert.equal((await call(path, 'leader')).status, 404);
    assert.equal((await call(path, 'outsider')).status, 404);
    assert.equal((await call(`/workspaces/${otherWorkspaceId}/assignment-candidates`, 'manager')).status, 404);
    assert.equal((await call(path, null)).status, 401);
    const directory = await call('/users?workspaceId=' + workspaceId, 'manager');
    assert.equal(directory.status, 200);
    assert.equal(directory.data.some(person => Object.hasOwn(person, 'employee_id')), false);
    const created = await call('/tasks', 'pmo', 'POST', {
      projectId: 'project', title: 'Identity selection test', assigneeId: 'one', estimatedHours: 2
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.assigneeId, 'one', 'assignment saves internal user ID, not employee ID');
    assert.equal((await models.Task.findByPk(created.data.id)).assigneeId, 'one');

    const suggestion = await call(`/workspaces/${workspaceId}/task-suggestions`, 'pmo', 'POST', {
      project_id: 'project', task_type: 'mdm', primary_skill_id: skill.id,
      required_skill_ids: [], complexity: 'Medium', priority: 'Medium'
    });
    assert.equal(suggestion.status, 200);
    assert.equal(suggestion.data.all_members.find(person => person.id === 'one').employee_id, '000123');
    assert.equal(suggestion.data.all_members.find(person => person.id === 'legacy').employee_id, null);
    assert.ok(suggestion.data.recommended.some(person => person.employee_id === '000123' || person.employee_id === '000124'));
    assert.equal((await call(`/workspaces/${workspaceId}/task-suggestions`, 'leader', 'POST', {
      project_id: 'project', task_type: 'mdm', primary_skill_id: skill.id,
      complexity: 'Medium', priority: 'Medium'
    })).status, 403);
    console.log('Assignment identity access and suggestion checks passed.');
  } finally {
    server.close();
    await models.sequelize.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
