const { DataTypes } = require('sequelize');

const VERSION = '20261019_task_status_reasons';

async function up(db, transaction = null) {
  const query = db.getQueryInterface();
  const columns = await query.describeTable('task_review_events', { transaction });
  if (!columns.reason) await query.addColumn('task_review_events', 'reason', { type: DataTypes.TEXT, allowNull: true }, { transaction });
  if (!columns.changed_by) await query.addColumn('task_review_events', 'changed_by', { type: DataTypes.STRING, allowNull: true }, { transaction });
}

async function down(db, transaction = null) {
  const query = db.getQueryInterface();
  const columns = await query.describeTable('task_review_events', { transaction });
  if (columns.reason) await query.removeColumn('task_review_events', 'reason', { transaction });
  if (columns.changed_by) await query.removeColumn('task_review_events', 'changed_by', { transaction });
}

module.exports = { VERSION, up, down };
