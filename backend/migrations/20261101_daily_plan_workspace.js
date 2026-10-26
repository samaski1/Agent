const { DataTypes } = require('sequelize');

const VERSION = '20261101_daily_plan_workspace';

async function up(db, transaction = null) {
  const query = db.getQueryInterface();
  const columns = await query.describeTable('daily_plan_items', { transaction });
  if (!columns.workspaceId) {
    await query.addColumn('daily_plan_items', 'workspaceId', { type: DataTypes.UUID, allowNull: true }, { transaction });
  }
  const { DailyPlanItem, WorkspaceMember } = require('../models/index');
  const legacyItems = await DailyPlanItem.findAll({ where: { workspaceId: null }, attributes: ['id', 'userId'], transaction });
  const users = [...new Set(legacyItems.map(item => item.userId))];
  for (const userId of users) {
    const memberships = await WorkspaceMember.findAll({ where: { user_id: userId, status: 'active' }, attributes: ['workspace_id'], transaction });
    if (memberships.length === 1) {
      await DailyPlanItem.update({ workspaceId: memberships[0].workspace_id }, { where: { userId, workspaceId: null }, transaction });
    }
  }
  await query.addIndex('daily_plan_items', ['workspaceId', 'userId'], { name: 'daily_plan_items_workspace_user_idx', transaction });
}

async function down(db, transaction = null) {
  const query = db.getQueryInterface();
  await query.removeIndex('daily_plan_items', 'daily_plan_items_workspace_user_idx', { transaction });
  const columns = await query.describeTable('daily_plan_items', { transaction });
  if (columns.workspaceId) await query.removeColumn('daily_plan_items', 'workspaceId', { transaction });
}

module.exports = { VERSION, up, down };
