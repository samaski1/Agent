process.env.NODE_ENV = 'test';
process.env.USE_LOCAL_DB = 'true';
process.env.JWT_SECRET = 'budget-alert-test-secret-long-enough-for-tests';
process.env.OUTLOOK_APPROVAL_ONLY = 'false';
process.env.OUTLOOK_ENABLED = 'true';
process.env.OUTLOOK_PERSONAL_ENABLED = 'false';
process.env.OUTLOOK_TENANT_ID = 'test-tenant';
process.env.OUTLOOK_CLIENT_ID = 'test-client';
process.env.OUTLOOK_CLIENT_SECRET = 'test-secret';
process.env.OUTLOOK_PMO_MAILBOX = 'pmo@example.test';
delete process.env.USE_POSTGRES;

const assert = require('node:assert/strict');
const { sequelize, User, Workspace, WorkspaceMember, Project, BudgetAllocation, ExtraExpenditure, Notification, ExternalDelivery } = require('../models/index');
const migration = require('../migrations/20261026_billing');
const { check, atThreshold } = require('../services/budgetAlerts');
const { processDeliveries } = require('../services/externalDelivery');
const { capturedMail } = require('./mailAssertions');

const sends = [];
global.fetch = async (input, options) => {
  const url = new URL(input);
  if (url.hostname === 'login.microsoftonline.com' && url.pathname.startsWith('/test-tenant/')) {
    return Response.json({ access_token: 'fake-token', expires_in: 3600 });
  }
  assert.equal(url.hostname, 'graph.microsoft.com');
  assert.match(url.pathname, /\/sendMail$/);
  sends.push(capturedMail(options));
  return new Response(null, { status: 202 });
};

async function main() {
  assert.equal(atThreshold({ budgetPaise: 100000, actualPaise: 79999 }), false);
  assert.equal(atThreshold({ budgetPaise: 100000, actualPaise: 80000 }), true);
  assert.equal(atThreshold({ budgetPaise: 0, actualPaise: 100000 }), false);
  await sequelize.sync({ force: true });
  await migration.up(sequelize);
  const users = {};
  for (const role of ['manager', 'otherManager', 'leadership', 'user']) {
    users[role] = await User.create({ id: role, name: role, email: `${role}@budget-alert.test`, role: role === 'otherManager' ? 'manager' : role, status: 'active' });
  }
  const workspace = await Workspace.create({ name: 'Alert test', workspace_code: 'ALERTTEST', created_by: users.manager.id, status: 'active' });
  for (const person of Object.values(users)) await WorkspaceMember.create({ workspace_id: workspace.id, user_id: person.id, status: 'active' });
  const project = await Project.create({ id: 'alert-project', code: 'ALERT-1', name: 'Alert project', status: 'In Progress', managerId: users.manager.id, workspace_id: workspace.id });
  await BudgetAllocation.create({ id: 'alert-budget', projectId: project.id, total: 1000, spent: 999, categories: {} });
  const spend = await ExtraExpenditure.create({ projectId: project.id, spendDate: '2026-10-21', category: 'Other', description: 'Approved cost', amountPaise: 79999, postedById: users.manager.id });
  assert.deepEqual((await check(users.manager, workspace.id, '2026-10')).projects, [], 'legacy spent does not count and 79.999% is below threshold');
  await spend.update({ amountPaise: 80000 });
  const first = await check(users.manager, workspace.id, '2026-10');
  assert.equal(first.projects.length, 1);
  assert.equal(first.projects[0].percentUsed, 80);
  assert.equal(first.notificationsSent, 2, 'assigned Manager and Leadership receive private alerts');
  assert.equal((await check(users.manager, workspace.id, '2026-10')).notificationsSent, 0, 'repeat checks do not duplicate alerts');
  assert.equal((await check(users.leadership, workspace.id, '2026-10')).notificationsSent, 0, 'another checker cannot duplicate alerts');
  const notices = await Notification.findAll({ where: { type: 'budget' } });
  assert.deepEqual(new Set(notices.map(item => item.recipientId)), new Set([users.manager.id, users.leadership.id]));
  assert.ok(notices.every(item => item.navigateTo.includes(`workspaceId=${workspace.id}`) && item.navigateTo.includes(project.id)));
  await processDeliveries();
  await processDeliveries();
  assert.equal(sends.length, 2, 'Each budget alert sends exactly once');
  assert.deepEqual(new Set(sends.map(mail => mail.message.toRecipients[0].emailAddress.address)),
    new Set([users.manager.email, users.leadership.email]));
  assert.equal(await ExternalDelivery.count({ where: { notificationId: notices.map(notice => notice.id), status: 'accepted' } }), 2);
  await assert.rejects(() => check(users.user, workspace.id, '2026-10'), error => error.status === 403);
  await assert.rejects(() => check(users.otherManager, workspace.id, '2026-10x'), error => error.status === 400);
  assert.deepEqual((await check(users.otherManager, workspace.id, '2026-10')).projects, [], 'other Manager cannot see or alert an unassigned project');
  console.log('Budget utilization alerts: 80% boundary, recipients, deduplication and role scope passed.');
}

main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => sequelize.close());
