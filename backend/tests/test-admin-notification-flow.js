process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = '';
process.env.OUTLOOK_ENABLED = 'false';
process.env.OUTLOOK_PERSONAL_ENABLED = 'false';
process.env.OUTLOOK_PERSONAL_FULL_DELIVERY = 'false';
process.env.OUTLOOK_APPROVAL_ONLY = 'false';
process.env.SMTP_SERVICE = 'smtp';
process.env.SMTP_HOST = 'smtp.example.test';
process.env.SMTP_USER = 'pmo@example.test';
process.env.SMTP_PASS = 'test-secret';
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const nodemailer = require('nodemailer');
const originalCreateTransport = nodemailer.createTransport;
const sentMail = [];
let smtpFailureCode = null;
nodemailer.createTransport = () => ({ sendMail: async message => {
  if (smtpFailureCode) throw Object.assign(new Error('Test SMTP rejection'), { responseCode: smtpFailureCode });
  sentMail.push(message);
  return { messageId: 'test-message' };
} });
const models = require('../models/index');
const { JWT_SECRET } = require('../middleware/auth');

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
  app.use('/api/access-request', require('../routes/access-request'));
  app.use('/api/account-requests', require('../routes/account-requests'));
  app.use('/api/notifications', require('../routes/notifications'));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const { rawToken: adminToken } = await require('../services/session').createSession('approver');
  const adminCookie = `pmo_admin_session=${adminToken}`;
  const call = async (user, path, method = 'GET', body) => {
    const response = await fetch(base + path, { method, headers: { Authorization: 'Bearer ' + jwt.sign({ id: user }, JWT_SECRET), 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined });
    return { status: response.status, data: await response.json() };
  };
  try {
    const request = await call('applicant', '/access-request', 'POST', { requested_role: 'manager', employee_id: '00001' });
    assert.equal(request.status, 200, JSON.stringify(request.data));
    const inbox = await call('approver', '/notifications');
    assert.equal(inbox.status, 200, JSON.stringify(inbox.data));
    const cookieResponse = await fetch(base + '/notifications', { headers: { Cookie: 'pmo_admin_session=' + jwt.sign({ id: 'approver' }, JWT_SECRET) } });
    assert.equal(cookieResponse.status, 200, 'the separate admin session cookie can read its private inbox');
    assert.equal((await fetch(base + '/notifications', { headers: { Cookie: adminCookie } })).status, 200,
      'A real admin session can read its private inbox without a work tab ID');
    assert.equal((await fetch(base + '/account-requests?status=pending', { headers: { Cookie: adminCookie,
      'X-PMO-Tab-Id': '33333333-3333-4333-8333-333333333333' } })).status, 200,
    'Account requests keep using the dedicated admin session');
    assert.equal((await fetch(base + '/notifications', { headers: { Cookie: adminCookie,
      'X-PMO-Tab-Id': '33333333-3333-4333-8333-333333333333' } })).status, 401,
    'Work tab IDs do not silently select the admin inbox');
    assert.equal(inbox.data.filter(item => item.actionRequired && item.recipientId === 'approver').length, 1);
    assert.deepEqual((await call('other', '/notifications')).data, []);
    assert.equal((await call('other', '/account-requests/outlook-sender')).status, 404);
    assert.equal((await call('other', '/account-requests/outlook-sender/connect', 'POST', {})).status, 404);
    assert.equal((await call('approver', '/account-requests/outlook-sender')).data.connected, false);
    assert.equal((await call('approver', '/account-requests/outlook-sender/connect', 'POST', {})).status, 503);
    const approval = await call('approver', '/account-requests/applicant/approve', 'POST', { role: 'manager', employee_id_confirmation: '00001' });
    assert.equal(approval.status, 200, JSON.stringify(approval.data));
    assert.equal(approval.data.emailDelivery, 'queued');
    await require('../services/externalDelivery').processDeliveries();
    assert.equal(sentMail.length, 1);
    assert.equal(sentMail[0].to, 'new@example.test');
    assert.match(sentMail[0].subject, /access has been approved/i);
    assert.match(sentMail[0].text, /Manager/);
    assert.match(sentMail[0].text, /sign in with Microsoft/i);
    assert.doesNotMatch(sentMail[0].text, /set-password/);
    assert.equal((await models.ExternalDelivery.findOne({ where: { recipientId: 'applicant' } })).status, 'accepted');
    const approvedList = await call('approver', '/account-requests?status=approved');
    assert.equal(approvedList.data.requests.find(item => item.id === 'applicant').emailDeliveryStatus, 'accepted');
    assert.equal(approvedList.data.requests.find(item => item.id === 'applicant').emailDeliveryChannel, 'smtp');
    assert.equal((await call('approver', '/account-requests/applicant/approve', 'POST', { role: 'manager' })).status, 409);
    await require('../services/externalDelivery').processDeliveries();
    assert.equal(sentMail.length, 1, 'duplicate approval must not send another email');
    await models.User.create({ id: 'unconfigured-applicant', name: 'Second User', email: 'second@example.test',
      role: null, status: 'pending', requested_role: 'user', entra_oid: 'oid-2' });
    await models.EmployeeIdClaim.create({ id: 'claim-second', user_id: 'unconfigured-applicant', employee_id: '00002' });
    process.env.SMTP_USER = '';
    process.env.SMTP_PASS = '';
    const unconfigured = await call('approver', '/account-requests/unconfigured-applicant/approve', 'POST', { role: 'user', employee_id_confirmation: '00002' });
    assert.equal(unconfigured.status, 200, JSON.stringify(unconfigured.data));
    assert.equal(unconfigured.data.emailDelivery, 'awaiting_configuration');
    assert.equal(await models.ExternalDelivery.count({ where: { recipientId: 'unconfigured-applicant', status: 'queued' } }), 1);
    assert.equal((await call('approver', '/account-requests?status=approved')).data.approvalEmailConfigured, false);
    assert.equal((await call('approver', '/account-requests?status=approved')).data.requests
      .find(item => item.id === 'unconfigured-applicant').emailDeliveryStatus, 'awaiting_configuration');
    process.env.SMTP_USER = 'pmo@example.test';
    process.env.SMTP_PASS = 'test-secret';
    await require('../services/externalDelivery').processDeliveries();
    assert.equal(sentMail.length, 2);
    assert.equal(sentMail[1].to, 'second@example.test', 'confirmation queued before SMTP setup is sent later');
    await models.User.create({ id: 'retry-applicant', name: 'Retry User', email: 'retry@example.test',
      role: null, status: 'pending', requested_role: 'user', entra_oid: 'oid-3' });
    await models.EmployeeIdClaim.create({ id: 'claim-retry', user_id: 'retry-applicant', employee_id: '00003' });
    smtpFailureCode = 550;
    assert.equal((await call('approver', '/account-requests/retry-applicant/approve', 'POST', { role: 'user', employee_id_confirmation: '00003' })).status, 200);
    await require('../services/externalDelivery').processDeliveries();
    const failedMail = await models.ExternalDelivery.findOne({ where: { recipientId: 'retry-applicant' } });
    assert.equal(failedMail.status, 'failed');
    assert.equal((await call('approver', '/account-requests?status=approved')).data.requests
      .find(item => item.id === 'retry-applicant').emailDeliveryStatus, 'failed');
    assert.equal((await call('other', '/account-requests/retry-applicant/confirmation/retry', 'POST', {})).status, 404);
    smtpFailureCode = null;
    assert.equal((await call('approver', '/account-requests/retry-applicant/confirmation/retry', 'POST', {})).status, 202);
    await require('../services/externalDelivery').processDeliveries();
    await failedMail.reload();
    assert.equal(failedMail.status, 'accepted');
    assert.equal(sentMail[2].to, 'retry@example.test');
    assert.equal((await call('approver', '/account-requests/retry-applicant/confirmation/retry', 'POST', {})).status, 409);
    await failedMail.update({ status: 'uncertain' });
    assert.equal((await call('approver', '/account-requests/retry-applicant/confirmation/retry', 'POST', {})).status, 409,
      'An unknown outcome must not be resent automatically');
    const after = await call('approver', '/notifications');
    assert.ok(after.data[0].resolvedAt);
    const applicantInbox = await call('applicant', '/notifications');
    assert.ok(applicantInbox.data.some(item => item.title === 'Account request approved'));
    console.log('Admin receives a private live-ready request and the applicant receives the decision.');
  } finally {
    nodemailer.createTransport = originalCreateTransport;
    await new Promise(resolve => server.close(resolve));
    await models.sequelize.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
