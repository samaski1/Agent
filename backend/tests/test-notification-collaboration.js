process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = '';
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const models = require('../models/index');
const { JWT_SECRET } = require('../middleware/auth');

async function main() {
  await models.sequelize.sync({ force: true });
  await models.User.bulkCreate([
    { id: 'manager', name: 'Project Manager', email: 'manager@example.test', role: 'manager' },
    { id: 'member', name: 'Team Member', email: 'member@example.test', role: 'user' },
    { id: 'outsider', name: 'Outside User', email: 'outside@example.test', role: 'user' }
  ]);
  await models.Workspace.create({ id: 'notify-workspace', name: 'Delivery', workspace_code: 'NOTIFY-COLLAB', created_by: 'manager' });
  await models.WorkspaceMember.bulkCreate(['manager', 'member'].map(user_id => ({ workspace_id: 'notify-workspace', user_id })));
  await models.Project.create({ id: 'notify-project', name: 'Project', code: 'NOTIFY-COLLAB-P', status: 'Active', workspace_id: 'notify-workspace', managerId: 'manager' });
  const app = express();
  app.use(express.json());
  app.use('/api/meetings', require('../routes/meetings'));
  app.use('/api/activity-feed', require('../routes/activity-feed'));
  app.use('/api/activity-requests', require('../routes/activity-requests'));
  app.use('/api/notifications', require('../routes/notifications'));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = async (user, path, method = 'GET', body) => {
    const response = await fetch(base + path, { method, headers: { Authorization: 'Bearer ' + jwt.sign({ id: user }, JWT_SECRET), 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined });
    return { status: response.status, data: await response.json() };
  };
  try {
    const meeting = await call('manager', '/meetings', 'POST', { id: 'meeting-1', workspace_id: 'notify-workspace',
      subject: 'Project review', date: '2026-10-27', startTime: '10:00', endTime: '11:00', attendees: ['Team Member', 'Outside User'] });
    assert.equal(meeting.status, 201, JSON.stringify(meeting.data));
    assert.equal((await models.Notification.count({ where: { recipientId: 'member', type: 'meeting' } })), 1);
    assert.equal((await models.Notification.count({ where: { recipientId: 'outsider' } })), 0);
    const rescheduled = await call('manager', '/meetings/meeting-1', 'PUT', { startTime: '12:00', endTime: '13:00' });
    assert.equal(rescheduled.status, 200, JSON.stringify(rescheduled.data));
    assert.equal((await models.Notification.count({ where: { recipientId: 'member', type: 'meeting' } })), 2);
    assert.equal((await call('manager', '/meetings/meeting-1', 'PUT', { attendees: [] })).status, 200);
    assert.equal((await models.Notification.count({ where: { recipientId: 'member', type: 'meeting' } })), 3);
    assert.equal((await call('manager', '/meetings/meeting-1', 'DELETE')).status, 200);
    assert.equal((await models.Notification.count({ where: { recipientId: 'member', type: 'meeting' } })), 3);
    const post = await call('member', '/activity-feed', 'POST', { projectId: 'notify-project', action: 'posted update',
      target: 'Project', detail: 'Please review this, @Project Manager.' });
    assert.equal(post.status, 201, JSON.stringify(post.data));
    assert.equal((await models.Notification.count({ where: { recipientId: 'manager', type: 'collaboration' } })), 1);
    const request = await call('member', '/activity-requests', 'POST', { id: 'activity-1', title: 'Fix integration',
      description: 'Investigate dependency', projectId: 'notify-project', estimatedHours: 2 });
    assert.equal(request.status, 201, JSON.stringify(request.data));
    const reviewAlert = await models.Notification.findOne({ where: { recipientId: 'manager', entityType: 'activity_request', entityId: 'activity-1' } });
    assert.equal(reviewAlert.actionRequired, true);
    assert.equal((await call('manager', '/activity-requests/activity-1', 'PUT', { status: 'Approved' })).status, 200);
    await reviewAlert.reload();
    assert.ok(reviewAlert.resolvedAt);
    assert.equal((await models.Notification.count({ where: { recipientId: 'member', entityType: 'activity_request', category: 'decision' } })), 1);
    assert.equal((await models.Notification.count({ where: { recipientId: 'outsider' } })), 0);
    console.log('Meeting attendees and direct mentions receive private project notifications.');
  } finally {
    await new Promise(resolve => server.close(resolve));
    await models.sequelize.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
