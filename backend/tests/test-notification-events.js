process.env.NODE_ENV = 'test';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const sequelize = require('../config/database');
const Notification = require('../models/Notification');
const { notificationEvents } = require('../services/notificationEvents');
const { findOrCreateNotification } = require('../services/notificationDelivery');

before(async () => { await Notification.sync({ force: true }); });
after(async () => { await sequelize.close(); });

const sample = id => ({ id, title: 'Live notification', recipientId: 'recipient-1', workspace_id: randomUUID() });

test('a new notification publishes one scoped signal', async () => {
  const changes = [];
  const listener = change => changes.push(change);
  notificationEvents.on('change', listener);
  try {
    const row = sample('live-1');
    await Notification.create(row);
    assert.deepEqual(changes, [{ kind: 'created', recipientId: 'recipient-1', senderId: null, workspaceId: row.workspace_id, projectId: null }]);
  } finally { notificationEvents.off('change', listener); }
});

test('a transaction publishes only after commit and never after rollback', async () => {
  const changes = [];
  const listener = change => changes.push(change);
  notificationEvents.on('change', listener);
  try {
    await sequelize.transaction(async transaction => {
      await Notification.create(sample('live-2'), { transaction });
      assert.equal(changes.length, 0);
    });
    assert.equal(changes.length, 1);
    await assert.rejects(sequelize.transaction(async transaction => {
      await Notification.create(sample('live-3'), { transaction });
      throw new Error('rollback');
    }), /rollback/);
    assert.equal(changes.length, 1);
    assert.equal(await Notification.count({ where: { id: 'live-3' } }), 0);
  } finally { notificationEvents.off('change', listener); }
});

test('automation-style findOrCreate signals only a newly inserted record', async () => {
  const changes = [];
  const listener = change => changes.push(change);
  notificationEvents.on('change', listener);
  try {
    await sequelize.transaction(async transaction => {
      await findOrCreateNotification({ where: { id: 'live-4' }, defaults: sample('live-4'), transaction });
      await findOrCreateNotification({ where: { id: 'live-4' }, defaults: sample('live-4'), transaction });
    });
    assert.equal(changes.length, 1);
  } finally { notificationEvents.off('change', listener); }
});
