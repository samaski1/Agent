const { DataTypes } = require('sequelize');
const VERSION = '20261022_pmo_dashboard';

async function up(db, transaction = null) {
  const table = await db.getQueryInterface().describeTable('pmo_actions', { transaction });
  if (!table.escalationStage) await db.getQueryInterface().addColumn('pmo_actions', 'escalationStage', { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 }, { transaction });
  if (!table.stageChangedAt) await db.getQueryInterface().addColumn('pmo_actions', 'stageChangedAt', { type: DataTypes.DATE, allowNull: true }, { transaction });
}

async function down(db, transaction = null) {
  await db.getQueryInterface().removeColumn('pmo_actions', 'stageChangedAt', { transaction });
  await db.getQueryInterface().removeColumn('pmo_actions', 'escalationStage', { transaction });
}

module.exports = { VERSION, up, down };
