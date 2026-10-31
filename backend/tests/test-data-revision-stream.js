// In-memory integration check for scoped, resource-specific live updates.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = '';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const jwt = require('jsonwebtoken');
const models = require('../models/index');
const { JWT_SECRET } = require('../middleware/auth');
const { app, mountRoutes } = require('../server');

async function nextRevision(reader, timeout = 3000) {
  let timer;
  try {
    const chunk = await Promise.race([
      (async () => {
        let text = '';
        while (!text.includes('"revision"')) {
          const result = await reader.read();
          if (result.done) throw new Error('Event stream closed');
          text += new TextDecoder().decode(result.value);
        }
        return text;
      })(),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Data revision timed out')), timeout); })
    ]);
    const payload = chunk.split('\n').find(line => line.startsWith('data: ') && line.includes('"revision"'));
    return JSON.parse(payload.slice(6));
  } finally { clearTimeout(timer); }
}

async function main() {
  await models.sequelize.sync({ force: true });
  const workspaceId = randomUUID();
  for (const id of ['manager', 'outsider']) {
    await models.User.create({ id, role: id === 'manager' ? 'manager' : 'user', name: id, email: `${id}@example.test`, password_hash: 'test-only' });
  }
  await models.Workspace.create({ id: workspaceId, name: 'Delivery', workspace_code: 'TEST-REVISION', created_by: 'manager' });
  await models.WorkspaceMember.create({ workspace_id: workspaceId, user_id: 'manager', status: 'active' });
  await models.Project.create({ id: 'project-1', name: 'Delivery project', code: 'DN', status: 'Active', workspace_id: workspaceId, managerId: 'manager' });
  await models.Task.create({ id: 'task-1', projectId: 'project-1', title: 'Original task', status: 'To Do' });
  mountRoutes();
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const controllers = [];
  const token = id => jwt.sign({ id }, JWT_SECRET, { expiresIn: '10m' });
  const connect = async id => {
    const controller = new AbortController();
    controllers.push(controller);
    const response = await fetch(base + '/api/data/events', { headers: { Authorization: 'Bearer ' + token(id) }, signal: controller.signal });
    assert.equal(response.status, 200);
    return response.body.getReader();
  };
  try {
    const manager = await connect('manager');
    const outsider = await connect('outsider');
    const updated = await fetch(base + '/api/tasks/task-1', {
      method: 'PUT',
      headers: { Authorization: 'Bearer ' + token('manager'), 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Updated task' })
    });
    assert.equal(updated.status, 200);
    const revision = await nextRevision(manager);
    assert.equal(revision.resource, 'tasks');
    assert.equal(revision.workspaceId, workspaceId);
    await assert.rejects(nextRevision(outsider, 500), /timed out/);
    console.log('PASS: task writes publish a scoped task revision without notifying outsiders.');
  } finally {
    for (const controller of controllers) controller.abort();
    server.closeAllConnections?.();
    await new Promise(resolve => server.close(resolve));
    await models.sequelize.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
