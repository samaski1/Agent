const { DataTypes } = require('sequelize');

const VERSION = '20261017_task_delay_reports';

async function up(db, transaction = null) {
  const query = db.getQueryInterface();
  const tables = await query.showAllTables({ transaction });
  if (tables.some(table => String(typeof table === 'string' ? table : table.tableName) === 'task_delay_reports')) {
    const columns = await query.describeTable('task_delay_reports', { transaction });
    if (!columns.discussion) await query.addColumn('task_delay_reports', 'discussion', { type: DataTypes.JSON, allowNull: false, defaultValue: [] }, { transaction });
    return;
  }
  await query.createTable('task_delay_reports', {
    id: { type: DataTypes.UUID, primaryKey: true, allowNull: false },
    workspace_id: { type: DataTypes.UUID, allowNull: false },
    projectId: { type: DataTypes.STRING, allowNull: false },
    taskId: { type: DataTypes.STRING, allowNull: false },
    reporterId: { type: DataTypes.STRING, allowNull: false },
    reasonCode: { type: DataTypes.STRING(40), allowNull: false },
    description: { type: DataTypes.TEXT, allowNull: false },
    originalDueDate: { type: DataTypes.DATEONLY, allowNull: false },
    proposedDate: { type: DataTypes.DATEONLY, allowNull: true },
    status: { type: DataTypes.STRING(30), allowNull: false, defaultValue: 'Open' },
    managerNote: { type: DataTypes.TEXT, allowNull: true },
    discussion: { type: DataTypes.JSON, allowNull: false, defaultValue: [] },
    reviewedById: { type: DataTypes.STRING, allowNull: true },
    reviewedAt: { type: DataTypes.DATE, allowNull: true },
    createdAt: { type: DataTypes.DATE, allowNull: false },
    updatedAt: { type: DataTypes.DATE, allowNull: false }
  }, { transaction });
  await query.addIndex('task_delay_reports', ['workspace_id', 'status'], { transaction });
  await query.addIndex('task_delay_reports', ['taskId'], { transaction });
  if (db.getDialect() === 'postgres') {
    await db.query('ALTER TABLE public.task_delay_reports ENABLE ROW LEVEL SECURITY', { transaction });
    await db.query('REVOKE ALL PRIVILEGES ON TABLE public.task_delay_reports FROM PUBLIC, anon, authenticated', { transaction });
  }
}

async function down(db, transaction = null) {
  const query = db.getQueryInterface();
  const tables = await query.showAllTables({ transaction });
  if (tables.some(table => String(typeof table === 'string' ? table : table.tableName) === 'task_delay_reports')) await query.dropTable('task_delay_reports', { transaction });
}

module.exports = { VERSION, up, down };
