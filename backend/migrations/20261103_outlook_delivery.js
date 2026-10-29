const { DataTypes } = require('sequelize');
const VERSION = '20261103_outlook_delivery';

async function up(db, transaction = null) {
  const q = db.getQueryInterface();
  const tables = new Set((await q.showAllTables({ transaction })).map(value => String(value).replace(/^public\./, '')));
  if (!tables.has('external_deliveries')) await q.createTable('external_deliveries', {
    id: { type: DataTypes.UUID, primaryKey: true }, dedupeKey: { type: DataTypes.STRING(255), allowNull: false, unique: true },
    channel: { type: DataTypes.STRING(16), allowNull: false }, kind: { type: DataTypes.STRING(24), allowNull: false },
    notificationId: DataTypes.STRING, reportId: DataTypes.STRING, workspaceId: DataTypes.UUID,
    recipientId: { type: DataTypes.STRING, allowNull: false }, requestedBy: DataTypes.STRING,
    status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'queued' },
    scheduledAt: { type: DataTypes.DATE, allowNull: false }, attemptCount: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    lastAttemptAt: DataTypes.DATE, acceptedAt: DataTypes.DATE, errorCode: DataTypes.STRING(120),
    createdAt: { type: DataTypes.DATE, allowNull: false }, updatedAt: { type: DataTypes.DATE, allowNull: false }
  }, { transaction });
  if (!tables.has('outlook_intake')) await q.createTable('outlook_intake', {
    id: { type: DataTypes.UUID, primaryKey: true }, mailbox: { type: DataTypes.STRING(255), allowNull: false },
    graphId: { type: DataTypes.TEXT, allowNull: false }, messageKey: { type: DataTypes.STRING(128), allowNull: false, unique: true },
    internetMessageId: DataTypes.TEXT, sender: DataTypes.STRING(255), subject: { type: DataTypes.STRING(500), allowNull: false },
    snippet: DataTypes.TEXT, webLink: DataTypes.TEXT, receivedAt: DataTypes.DATE,
    status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'pending' },
    workspaceId: DataTypes.UUID, taskId: DataTypes.STRING, reviewedBy: DataTypes.STRING, reviewedAt: DataTypes.DATE,
    createdAt: { type: DataTypes.DATE, allowNull: false }, updatedAt: { type: DataTypes.DATE, allowNull: false }
  }, { transaction });
  if (!tables.has('outlook_sync_state')) await q.createTable('outlook_sync_state', {
    id: { type: DataTypes.STRING(80), primaryKey: true }, mailbox: { type: DataTypes.STRING(255), allowNull: false },
    folder: { type: DataTypes.STRING(255), allowNull: false }, deltaLink: DataTypes.TEXT,
    startedAt: { type: DataTypes.DATE, allowNull: false },
    createdAt: { type: DataTypes.DATE, allowNull: false }, updatedAt: { type: DataTypes.DATE, allowNull: false }
  }, { transaction });
  for (const [table, columns, name] of [
    ['external_deliveries', ['status', 'scheduledAt'], 'external_deliveries_queue_idx'],
    ['external_deliveries', ['recipientId', 'createdAt'], 'external_deliveries_recipient_idx'],
    ['outlook_intake', ['status', 'receivedAt'], 'outlook_intake_status_idx']
  ]) await q.addIndex(table, columns, { name, transaction }).catch(error => { if (!/already exists|duplicate/i.test(error.message)) throw error; });
}

async function down(db, transaction = null) {
  const q = db.getQueryInterface();
  for (const table of ['outlook_sync_state', 'outlook_intake', 'external_deliveries']) await q.dropTable(table, { transaction });
}

module.exports = { VERSION, up, down };
