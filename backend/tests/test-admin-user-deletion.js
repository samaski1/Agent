const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const { randomUUID } = require('node:crypto');
const { Sequelize } = require('sequelize');

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = '';
process.env.USE_LOCAL_DB = 'true';

const models = require('../models/index');
const { JWT_SECRET } = require('../middleware/auth');
const migration = require('../migrations/20261107_admin_user_deletion');

async function main() {
  const legacy = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
  try {
    await legacy.query('CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT NOT NULL)');
    await migration.up(legacy);
    assert.ok((await legacy.getQueryInterface().describeTable('users')).deleted_at, 'existing users table gains deleted_at');
    await migration.up(legacy);
  } finally { await legacy.close(); }

  await models.sequelize.sync({ force: true });
  await migration.up(models.sequelize);
  const columns = await models.sequelize.getQueryInterface().describeTable('users');
  assert.ok(columns.deleted_at, 'the deletion marker is migrated');

  await models.User.bulkCreate([
    { id: 'admin', name: 'Access Admin', email: 'admin@example.test', role: 'access_admin', status: 'active', is_access_approver: true },
    { id: 'worker', name: 'Example Worker', email: 'worker@example.test', employee_id: '00073', role: 'user', status: 'active', entra_oid: 'original-oid' },
    { id: 'another', name: 'Another Worker', email: 'another@example.test', role: 'user', status: 'active' }
  ]);
  const workspace = await models.Workspace.create({ name: 'Delivery', workspace_code: 'ADMIN-DELETE-TEST', created_by: 'worker' });
  await models.WorkspaceMember.create({ workspace_id: workspace.id, user_id: 'worker', status: 'active' });
  await models.Project.create({ id: 'project', name: 'Delivery project', code: 'ADMIN-DELETE-PROJECT',
    status: 'In Progress', workspace_id: workspace.id, managerId: 'another' });
  await models.Task.bulkCreate([
    { id: 'open-task', projectId: 'project', title: 'Open work', status: 'To Do', assigneeId: 'worker' },
    { id: 'done-task', projectId: 'project', title: 'Completed work', status: 'Completed', assigneeId: 'worker' }
  ]);
  await models.AuthSession.create({ id: randomUUID(), token_hash: 'worker-token-hash', user_id: 'worker', expires_at: new Date(Date.now() + 60000) });

  const app = express();
  app.use(express.json());
  app.use(require('cookie-parser')());
  app.use('/api/account-requests', require('../routes/account-requests'));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/account-requests`;
  const call = async (path, method, body, id = 'admin') => {
    const response = await fetch(`${base}${path}`, { method, headers: {
      Authorization: `Bearer ${jwt.sign({ id }, JWT_SECRET)}`,
      Origin: 'http://localhost:5173', 'Content-Type': 'application/json'
    }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, body: await response.json() };
  };
  try {
    assert.equal((await call('/users', 'GET', null, 'another')).status, 404, 'non-admins cannot list users');
    assert.equal((await call('/users', 'GET')).body.users.length, 3);
    assert.equal((await call('/users/admin', 'DELETE', { confirm: true, expectedEmail: 'admin@example.test' })).status, 403);
    assert.equal((await call('/users/worker', 'DELETE', { expectedEmail: 'worker@example.test' })).status, 400);
    assert.equal((await call('/users/worker', 'DELETE', { confirm: true, expectedEmail: 'stale@example.test' })).status, 409);
    const deleteResponse = await call('/users/worker', 'DELETE', { confirm: true, expectedEmail: 'worker@example.test' });
    assert.equal(deleteResponse.status, 200);
    assert.equal(deleteResponse.body.unassignedTaskCount, 1);
    const deleted = await models.User.findByPk('worker');
    assert.equal(deleted.status, 'deactivated');
    assert.ok(deleted.deleted_at);
    assert.equal(deleted.employee_id, '00073', 'verified IDs remain reserved');
    assert.equal(deleted.entra_oid, null);
    assert.equal(deleted.name, 'Deleted user');
    assert.notEqual(deleted.email, 'worker@example.test');
    assert.ok((await models.AuthSession.findOne({ where: { user_id: 'worker' } })).revoked_at);
    assert.equal((await models.WorkspaceMember.findOne({ where: { user_id: 'worker' } })).status, 'removed');
    assert.equal((await models.Workspace.findByPk(workspace.id)).created_by, 'worker', 'history keeps the account reference');
    assert.equal((await models.Task.findByPk('open-task')).assigneeId, null);
    assert.equal((await models.Task.findByPk('done-task')).assigneeId, 'worker');
    await assert.rejects(models.User.create({ id: 'reused', name: 'Reused ID', email: 'worker@example.test',
      employee_id: '00073', role: 'user', status: 'active' }), /unique|constraint/i);
    assert.equal((await call('/users', 'GET')).body.users.length, 2);
    assert.equal((await call('/users/another', 'DELETE', { confirm: true, expectedEmail: 'another@example.test' })).status, 409,
      'active project owners must be reassigned first');
    assert.equal((await call('/users/worker', 'DELETE', { confirm: true, expectedEmail: 'worker@example.test' })).status, 404);
    console.log('Admin user deletion checks passed.');
  } finally {
    server.close();
    await models.sequelize.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
