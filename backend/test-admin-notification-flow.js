process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = '';
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const models = require('./models/index');
const { JWT_SECRET } = require('./middleware/auth');

async function main() {
  await models.sequelize.sync({ force: true });
  await models.User.bulkCreate([
    { id: 'approver', name: 'Access Admin', email: 'admin@example.test', role: 'access_admin', status: 'active', is_access_approver: true },
    { id: 'applicant', name: 'New User', email: 'new@example.test', role: 'user', status: 'pending', entra_oid: 'oid-1' },
    { id: 'other', name: 'Other User', email: 'other@example.test', role: 'user', status: 'active' }
  ]);
  const app = express();
  app.use(express.json());
  app.use(require('cookie-parser')());
  app.use('/api/access-request', require('./routes/access-request'));
  app.use('/api/account-requests', require('./routes/account-requests'));
  app.use('/api/notifications', require('./routes/notifications'));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const call = async (user, path, method = 'GET', body) => {
    const response = await fetch(base + path, { method, headers: { Authorization: 'Bearer ' + jwt.sign({ id: user }, JWT_SECRET), 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined });
    return { status: response.status, data: await response.json() };
  };
  try {
    const request = await call('applicant', '/access-request', 'POST', { requested_role: 'manager' });
    assert.equal(request.status, 200, JSON.stringify(request.data));
    const inbox = await call('approver', '/notifications');
    assert.equal(inbox.status, 200, JSON.stringify(inbox.data));
    const cookieResponse = await fetch(base + '/notifications', { headers: { Cookie: 'pmo_admin_session=' + jwt.sign({ id: 'approver' }, JWT_SECRET) } });
    assert.equal(cookieResponse.status, 200, 'the separate admin session cookie can read its private inbox');
    assert.equal(inbox.data.filter(item => item.actionRequired && item.recipientId === 'approver').length, 1);
    assert.deepEqual((await call('other', '/notifications')).data, []);
    assert.equal((await call('approver', '/account-requests/applicant/approve', 'POST', { role: 'manager' })).status, 200);
    const after = await call('approver', '/notifications');
    assert.ok(after.data[0].resolvedAt);
    const applicantInbox = await call('applicant', '/notifications');
    assert.ok(applicantInbox.data.some(item => item.title === 'Account request approved'));
    console.log('Admin receives a private live-ready request and the applicant receives the decision.');
  } finally {
    await new Promise(resolve => server.close(resolve));
    await models.sequelize.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
