const assert = require('node:assert/strict');
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = '';
process.env.USE_LOCAL_DB = 'true';
process.env.ALLOWED_EMAIL_DOMAIN = 'example.test';
process.env.OUTLOOK_ENABLED = 'false';
process.env.OUTLOOK_PERSONAL_ENABLED = 'false';
const express = require('express');
const jwt = require('jsonwebtoken');
const models = require('../models/index');
const migration = require('../migrations/20261106_employee_identity');
const { JWT_SECRET } = require('../middleware/auth');

async function main() {
  await models.sequelize.sync({ force: true });
  await migration.up(models.sequelize);
  await models.User.bulkCreate([
    { id: 'admin', name: 'Access Admin', email: 'admin@example.test', role: 'access_admin', status: 'active', is_access_approver: true },
    { id: 'legacy', name: 'Legacy Worker', email: 'legacy@example.test', role: 'user', status: 'active' },
    { id: 'direct', name: 'Direct Applicant', email: 'direct@example.test', role: null, status: 'pending', entra_oid: 'oid-direct' }
  ]);
  const app = express();
  app.use(express.json());
  app.use(require('cookie-parser')());
  app.use('/api/sign-up', require('../routes/sign-up'));
  app.use('/api/access-request', require('../routes/access-request'));
  app.use('/api/account-requests', require('../routes/account-requests'));
  app.use('/api/users', require('../routes/users'));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  async function call(path, method = 'GET', body = null, as = null) {
    const response = await fetch(base + path, { method, headers: {
      'Content-Type': 'application/json', ...(as ? { Authorization: `Bearer ${jwt.sign({ id: as }, JWT_SECRET)}` } : {})
    }, body: body === null ? undefined : JSON.stringify(body) });
    return { status: response.status, data: await response.json() };
  }
  try {
    assert.equal((await call('/sign-up', 'POST', { name: 'New Person', email: 'new@example.test',
      requested_role: 'user', employee_id: 123 })).status, 400, 'numeric JSON loses leading zeroes');
    assert.equal((await call('/sign-up', 'POST', { name: 'New Person', email: 'new@example.test',
      requested_role: 'user', employee_id: '00123' })).status, 200);
    const signedUp = await models.User.findOne({ where: { email: 'new@example.test' } });
    assert.equal(signedUp.employee_id, null, 'public claim is not a verified employee ID');
    assert.equal((await models.EmployeeIdClaim.findOne({ where: { user_id: signedUp.id } })).employee_id, '00123');
    await call('/sign-up', 'POST', { name: 'New Person', email: 'new@example.test',
      requested_role: 'user', employee_id: '99999' });
    assert.equal((await models.EmployeeIdClaim.findOne({ where: { user_id: signedUp.id } })).employee_id, '00123',
      'resubmitting cannot edit the claim');
    await signedUp.update({ entra_oid: 'oid-new' });

    assert.equal((await call('/access-request', 'POST', { requested_role: 'manager' }, 'direct')).status, 400);
    assert.equal((await call('/access-request', 'POST', { requested_role: 'manager', employee_id: '00123' }, 'direct')).status, 200,
      'unverified duplicate claims do not reserve an ID');
    assert.equal((await call('/account-requests?status=pending', 'GET', null, 'direct')).status, 404);
    assert.equal((await call('/account-requests/employee-ids', 'GET', null, 'direct')).status, 404);
    const pending = await call('/account-requests?status=pending', 'GET', null, 'admin');
    assert.equal(pending.data.requests.find(row => row.id === signedUp.id).requested_employee_id, '00123');

    assert.equal((await call(`/account-requests/${signedUp.id}/approve`, 'POST', { role: 'user' }, 'admin')).status, 409);
    assert.equal((await call(`/account-requests/${signedUp.id}/approve`, 'POST', {
      role: 'user', employee_id_confirmation: '99999' }, 'admin')).status, 409);
    assert.equal((await call(`/account-requests/${signedUp.id}/approve`, 'POST', {
      role: 'user', employee_id_confirmation: '00123' }, 'admin')).status, 200);
    assert.equal((await models.User.findByPk(signedUp.id)).employee_id, '00123');
    assert.equal((await call(`/account-requests/direct/approve`, 'POST', {
      role: 'manager', employee_id_confirmation: '00123' }, 'admin')).status, 409,
      'a duplicate cannot activate a second account');
    assert.equal((await models.User.findByPk('direct')).status, 'pending');
    assert.equal((await call('/account-requests/direct/reject-employee-id', 'POST', {}, 'admin')).status, 200);
    assert.equal((await call('/access-request', 'POST', { requested_role: 'manager', employee_id: '00042' }, 'direct')).status, 200);
    assert.equal((await models.EmployeeIdClaim.count({ where: { user_id: 'direct' } })), 2,
      'the rejected submission remains in history');
    assert.equal((await call('/account-requests/direct/approve', 'POST', {
      role: 'manager', employee_id_confirmation: '00042' }, 'admin')).status, 200);
    assert.equal((await models.User.findByPk('direct')).employee_id, '00042');

    const missing = await call('/account-requests/employee-ids', 'GET', null, 'admin');
    assert.ok(missing.data.users.some(user => user.id === 'legacy'));
    assert.equal((await call('/account-requests/legacy/employee-id', 'POST', {
      employee_id: '00123', employee_id_confirmation: '00123' }, 'admin')).status, 409);
    assert.equal((await call('/account-requests/legacy/employee-id', 'POST', {
      employee_id: '00077', employee_id_confirmation: '00077' }, 'admin')).status, 200);
    assert.equal((await call('/account-requests/legacy/employee-id', 'POST', {
      employee_id: '00078', employee_id_confirmation: '00078' }, 'admin')).status, 409);
    assert.equal((await call('/account-requests/admin/employee-id', 'POST', {
      employee_id: '00099', employee_id_confirmation: '00099' }, 'admin')).status, 403);
    const publicUser = await call('/users/legacy', 'GET', null, 'legacy');
    assert.equal(publicUser.data.employee_id, undefined, 'team directory never reveals employee IDs');
    await assert.rejects(models.User.update({ employee_id: '00078' }, { where: { id: 'legacy' } }),
      error => /Verified employee ID is immutable/.test(error.parent?.message || error.message));
    await assert.rejects(models.EmployeeIdClaim.update({ employee_id: '11111' }, { where: { user_id: 'direct' } }),
      error => /Submitted employee ID is immutable/.test(error.parent?.message || error.message));
    await models.User.update({ role: 'pmo' }, { where: { id: 'direct' } });
    assert.equal((await models.User.findByPk('direct')).employee_id, '00042', 'role changes preserve identity');
    console.log('Employee identity workflow checks passed.');
  } finally {
    server.close();
    await models.sequelize.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
