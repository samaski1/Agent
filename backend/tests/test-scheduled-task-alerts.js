const assert = require('node:assert/strict');
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = '';
process.env.USE_LOCAL_DB = 'true';
process.env.OUTLOOK_APPROVAL_ONLY = 'false';
process.env.OUTLOOK_PERSONAL_ENABLED = 'true';
process.env.OUTLOOK_PERSONAL_FULL_DELIVERY = 'true';
process.env.PUBLIC_APP_URL = '';

const { Op } = require('sequelize');
const models = require('../models/index');
const personal = require('../services/outlookPersonal');
const { scanScheduledTaskAlerts } = require('../services/scheduledTaskAlerts');
const { dateKey, addDays } = require('../services/pmoDates');
const { processDeliveries } = require('../services/externalDelivery');
const sent = [];
personal.config = () => ({ enabled: true, connected: true, fullDelivery: true });
personal.sendMail = async mail => { sent.push(mail); };

async function main() {
  await models.sequelize.sync({ force: true });
  const now = new Date();
  const today = dateKey(now);
  const past = addDays(today, -2);
  await models.User.bulkCreate([
    { id: 'member', name: 'Member', email: 'member@example.test', role: 'user', status: 'active' },
    { id: 'optout', name: 'Opted Out', email: 'optout@example.test', role: 'user', status: 'active', notificationPreferences: { emailImmediate: false } },
    { id: 'revoked', name: 'Revoked', email: 'revoked@example.test', role: 'user', status: 'active' }
  ]);
  const workspace = await models.Workspace.create({ name: 'Pilot', workspace_code: 'SCHEDULED-TEST', created_by: 'member' });
  await models.WorkspaceMember.bulkCreate([
    { workspace_id: workspace.id, user_id: 'member', status: 'active' },
    { workspace_id: workspace.id, user_id: 'optout', status: 'active' },
    { workspace_id: workspace.id, user_id: 'revoked', status: 'inactive' }
  ]);
  await models.Project.create({ id: 'project', name: 'MDM project', code: 'MDM', status: 'Active', workspace_id: workspace.id });
  await models.Task.bulkCreate([
    { id: 'due', projectId: 'project', title: 'Today task', status: 'To Do', assigneeId: 'member', deadline: today },
    { id: 'overdue', projectId: 'project', title: 'Late task', status: 'In Progress', assigneeId: 'member', deadline: past },
    { id: 'blocked', projectId: 'project', title: 'Blocked task', status: 'Blocked', assigneeId: 'member', deadline: past },
    { id: 'completed', projectId: 'project', title: 'Completed task', status: 'Completed', assigneeId: 'member', deadline: past },
    { id: 'optout', projectId: 'project', title: 'Opted out task', status: 'To Do', assigneeId: 'optout', deadline: today },
    { id: 'revoked', projectId: 'project', title: 'Revoked task', status: 'To Do', assigneeId: 'revoked', deadline: today }
  ]);
  try {
    assert.deepEqual(await scanScheduledTaskAlerts(now), { created: 3 });
    assert.deepEqual(await scanScheduledTaskAlerts(now), { created: 0 });
    assert.equal(await models.Notification.count({ where: { taskId: { [Op.in]: ['blocked', 'completed', 'revoked'] } } }), 0);
    assert.equal(await models.ExternalDelivery.count(), 2, 'Opted out recipient gets an in-app notice only');
    assert.equal(await models.PmoAction.count(), 0, 'The scan never releases old PMO follow-ups');
    await processDeliveries();
    assert.equal(sent.length, 2);
    assert.deepEqual(sent.map(mail => mail.to), ['member@example.test', 'member@example.test']);
    assert.ok(sent.every(mail => mail.html && mail.text && !/localhost|127\.0\.0\.1|href=/.test(mail.html)));

    await models.Task.update({ status: 'Completed' }, { where: { id: 'due' } });
    await models.Task.update({ assigneeId: 'optout' }, { where: { id: 'overdue' } });
    assert.deepEqual(await scanScheduledTaskAlerts(now), { created: 1 }, 'Reassignment creates a notice for the new assignee');
    assert.equal(await models.Notification.count({ where: { taskId: 'due' } }), 1);
    assert.equal(await models.Notification.count({ where: { taskId: 'overdue' } }), 2);
    assert.equal(await models.ExternalDelivery.count(), 2, 'The opted-out new assignee receives in-app only');
    console.log('Scheduled task alert checks passed.');
  } finally {
    await models.sequelize.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
