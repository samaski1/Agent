// Isolated in-memory database and local HTTP server; no organization data changes.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = '';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const jwt = require('jsonwebtoken');
const m = require('../models/index');
const { JWT_SECRET } = require('../middleware/auth');
const { app, mountRoutes } = require('../server');

async function nextMessage(reader, timeout = 3000) {
  let timer;
  try {
    return await Promise.race([
      (async () => {
        let text = '';
        while (!text.includes('event: notification')) {
          const result = await reader.read();
          if (result.done) throw new Error('Event stream closed');
          text += new TextDecoder().decode(result.value);
        }
        return text;
      })(),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Notification event timed out')), timeout); })
    ]);
  } finally { clearTimeout(timer); }
}

async function main() {
  await m.sequelize.sync({ force: true });
  const workspaceId = randomUUID();
  for (const [id, role] of [['manager','manager'],['member','user'],['pmo','pmo'],['leader','leadership'],['outsider','user']]) {
    await m.User.create({ id, role, name: id, email: `${id}@example.test`, password_hash: 'test-only' });
  }
  await m.Workspace.create({ id: workspaceId, name: 'Delivery', workspace_code: 'TEST-NOTIF', created_by: 'manager' });
  await m.WorkspaceMember.bulkCreate(['manager','member','pmo','leader'].map(user_id => ({ workspace_id: workspaceId, user_id, status: 'active' })));
  await m.Project.create({ id: 'project-1', name: 'Delivery project', code: 'DN', status: 'Active', workspace_id: workspaceId });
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
    const member = await connect('member');
    const outsider = await connect('outsider');
    await m.Notification.create({ id: 'stream-1', type: 'task_update', title: 'Task assigned', recipientId: 'member', senderId: 'manager', projectId: 'project-1', workspace_id: workspaceId });
    assert.match(await nextMessage(member), /event: notification/);
    await assert.rejects(nextMessage(outsider, 500), /timed out/);
    const memberNotifications = await fetch(base + '/api/notifications', { headers: { Authorization: 'Bearer ' + token('member') } }).then(response => response.json());
    const managerNotifications = await fetch(base + '/api/notifications', { headers: { Authorization: 'Bearer ' + token('manager') } }).then(response => response.json());
    const outsiderNotifications = await fetch(base + '/api/notifications', { headers: { Authorization: 'Bearer ' + token('outsider') } }).then(response => response.json());
    assert.equal(memberNotifications.some(item => item.id === 'stream-1' && item.read === false), true);
    assert.equal(managerNotifications.some(item => item.id === 'stream-1' && item.read === true), true);
    assert.equal(outsiderNotifications.some(item => item.id === 'stream-1'), false);
    controllers[1].abort();
    const manager = await connect('manager');
    const pmo = await connect('pmo');
    const leader = await connect('leader');
    await m.Notification.create({ id: 'stream-2', type: 'system', title: 'Workspace update', projectId: 'project-1', workspace_id: workspaceId });
    for (const reader of [member, manager, pmo, leader]) assert.match(await nextMessage(reader), /event: notification/);
    console.log('PASS: recipient isolation, sender history, and live workspace alerts for all four roles.');
  } finally {
    for (const controller of controllers) controller.abort();
    server.closeAllConnections?.();
    await new Promise(resolve => server.close(resolve));
    await m.sequelize.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
