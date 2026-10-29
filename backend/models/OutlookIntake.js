const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const OutlookIntake = sequelize.define('OutlookIntake', {
  id: { type: DataTypes.UUID, primaryKey: true },
  mailbox: { type: DataTypes.STRING(255), allowNull: false },
  graphId: { type: DataTypes.TEXT, allowNull: false },
  messageKey: { type: DataTypes.STRING(128), allowNull: false, unique: true },
  internetMessageId: DataTypes.TEXT,
  sender: DataTypes.STRING(255),
  subject: { type: DataTypes.STRING(500), allowNull: false },
  snippet: DataTypes.TEXT,
  webLink: DataTypes.TEXT,
  receivedAt: DataTypes.DATE,
  status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'pending' },
  workspaceId: DataTypes.UUID,
  taskId: DataTypes.STRING,
  reviewedBy: DataTypes.STRING,
  reviewedAt: DataTypes.DATE
}, { tableName: 'outlook_intake', indexes: [{ fields: ['status', 'receivedAt'] }] });

const OutlookSyncState = sequelize.define('OutlookSyncState', {
  id: { type: DataTypes.STRING(80), primaryKey: true },
  mailbox: { type: DataTypes.STRING(255), allowNull: false },
  folder: { type: DataTypes.STRING(255), allowNull: false },
  deltaLink: DataTypes.TEXT,
  startedAt: { type: DataTypes.DATE, allowNull: false }
}, { tableName: 'outlook_sync_state' });

module.exports = { OutlookIntake, OutlookSyncState };
