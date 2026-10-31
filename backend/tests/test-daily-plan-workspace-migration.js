process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = '';
delete process.env.PMO_TEST_DB_PATH;

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const models = require('../models/index');
const migration = require('../migrations/20261101_daily_plan_workspace');

async function main() {
  const db = models.sequelize;
  await db.sync({ force: true });
  const userId = 'legacy-checklist-user';
  const workspaceId = randomUUID();
  await models.User.create({ id: userId, name: 'Legacy user', email: 'legacy-checklist@example.test', role: 'user', password_hash: 'test' });
  await models.Workspace.create({ id: workspaceId, name: 'Legacy workspace', workspace_code: 'LEGA-CY01', created_by: userId });
  await models.WorkspaceMember.create({ workspace_id: workspaceId, user_id: userId, status: 'active' });

  const query = db.getQueryInterface();
  await query.removeColumn('daily_plan_items', 'workspaceId');
  await query.bulkInsert('daily_plan_items', [{ id: 'legacy-item', userId, title: 'Original checklist', completed: false, priority: 'Medium', createdAt: new Date(), updatedAt: new Date() }]);
  await migration.up(db);

  const columns = await query.describeTable('daily_plan_items');
  const item = await models.DailyPlanItem.findByPk('legacy-item');
  assert.ok(columns.workspaceId);
  assert.equal(item.workspaceId, workspaceId);
  console.log('PASS: checklist workspace migration preserves a single-workspace legacy item.');
  await db.close();
}

main().catch(error => { console.error(error); process.exitCode = 1; });
