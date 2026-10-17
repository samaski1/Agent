const { DataTypes } = require('sequelize');

const VERSION = '20261016_daily_task_plan';

async function up(db, transaction = null) {
  const query = db.getQueryInterface();
  const columns = await query.describeTable('tasks', { transaction });
  if (!columns.plannedWorkDate) {
    await query.addColumn('tasks', 'plannedWorkDate', { type: DataTypes.DATEONLY, allowNull: true }, { transaction });
  }
}

async function down(db, transaction = null) {
  const query = db.getQueryInterface();
  const columns = await query.describeTable('tasks', { transaction });
  if (columns.plannedWorkDate) await query.removeColumn('tasks', 'plannedWorkDate', { transaction });
}

module.exports = { VERSION, up, down };
