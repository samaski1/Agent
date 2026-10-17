const { DataTypes } = require('sequelize');

const VERSION = '20261018_task_date_change_control';

async function up(db, transaction = null) {
  const query = db.getQueryInterface();
  const reports = await query.describeTable('task_delay_reports', { transaction });
  if (!reports.changeRequestId) await query.addColumn('task_delay_reports', 'changeRequestId', { type: DataTypes.STRING, allowNull: true }, { transaction });
  const changes = await query.describeTable('change_requests', { transaction });
  if (!changes.linkedDelayReportId) await query.addColumn('change_requests', 'linkedDelayReportId', { type: DataTypes.UUID, allowNull: true }, { transaction });
  if (!changes.milestoneChanges) await query.addColumn('change_requests', 'milestoneChanges', { type: DataTypes.JSON, allowNull: false, defaultValue: [] }, { transaction });
}

async function down(db, transaction = null) {
  const query = db.getQueryInterface();
  const reports = await query.describeTable('task_delay_reports', { transaction });
  if (reports.changeRequestId) await query.removeColumn('task_delay_reports', 'changeRequestId', { transaction });
  const changes = await query.describeTable('change_requests', { transaction });
  if (changes.linkedDelayReportId) await query.removeColumn('change_requests', 'linkedDelayReportId', { transaction });
  if (changes.milestoneChanges) await query.removeColumn('change_requests', 'milestoneChanges', { transaction });
}

module.exports = { VERSION, up, down };
