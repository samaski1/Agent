// Isolated notification recipient and delivery tests; uses an in-memory test database.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = '';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const m = require('../models/index');
const { notifyRecipients } = require('../services/notifyRecipients');
const { notificationEvents } = require('../services/notificationEvents');

before(async () => {
  await m.sequelize.sync({ force: true });
  await m.User.bulkCreate(['sender', 'manager', 'member', 'outsider', 'inactive'].map(id => ({
    id, name: id, email: `${id}@example.test`, role: 'manager',
    status: id === 'inactive' ? 'deactivated' : 'active'
  })));
  await m.Workspace.create({ id: 'w1', name: 'Delivery', workspace_code: 'NOTIFY-TEST', created_by: 'sender' });
  await m.WorkspaceMember.bulkCreate(['sender', 'manager', 'member', 'inactive'].map(user_id => ({ workspace_id: 'w1', user_id })));
  await m.Project.create({ id: 'p1', name: 'Project', code: 'NOTIFY-P1', status: 'Active', workspace_id: 'w1' });
});
after(async () => { await m.sequelize.close(); });

test('only active workspace recipients get private, scoped, idempotent alerts', async () => {
  const signals = [];
  const listener = signal => signals.push(signal);
  notificationEvents.on('change', listener);
  try {
    const options = { eventKey: 'decision-1', type: 'change_request', title: 'Decision recorded',
      recipientIds: ['manager', 'member', 'member', 'sender', 'outsider', 'inactive'],
      projectId: 'p1', sender: { id: 'sender', name: 'Sender' },
      navigateTo: '/governance?changeRequestId=cr1' };
    const first = await notifyRecipients(options);
    const second = await notifyRecipients(options);
    assert.equal(first.length, 2);
    assert.equal(second.length, 0);
    assert.deepEqual(new Set(first.map(item => item.recipientId)), new Set(['manager', 'member']));
    assert.equal(await m.Notification.count(), 2);
    assert.equal(signals.length, 2);
    assert.ok(first.every(item => item.workspace_id === 'w1' && item.projectId === 'p1'));
    assert.ok(first.every(item => item.navigateTo.includes('changeRequestId=cr1') && item.navigateTo.includes('workspaceId=w1')));
  } finally { notificationEvents.off('change', listener); }
});

test('notifications and live signals roll back with a failed workflow', async () => {
  const signals = [];
  const listener = signal => signals.push(signal);
  notificationEvents.on('change', listener);
  try {
    await assert.rejects(m.sequelize.transaction(async transaction => {
      await notifyRecipients({ eventKey: 'failed-decision', type: 'change_request', title: 'Failed decision',
        recipientIds: ['manager'], projectId: 'p1', transaction });
      throw new Error('workflow failed');
    }), /workflow failed/);
    assert.equal(await m.Notification.count({ where: { title: 'Failed decision' } }), 0);
    assert.equal(signals.length, 0);
  } finally { notificationEvents.off('change', listener); }
});

test('a project cannot be labeled as a different workspace in a notification', async () => {
  await assert.rejects(notifyRecipients({ type: 'issue', title: 'Wrong workspace',
    recipientIds: ['manager'], projectId: 'p1', workspaceId: 'w2' }), /does not match/);
  assert.equal(await m.Notification.count({ where: { title: 'Wrong workspace' } }), 0);
});
