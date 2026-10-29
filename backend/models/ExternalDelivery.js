const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('ExternalDelivery', {
  id: { type: DataTypes.UUID, primaryKey: true },
  dedupeKey: { type: DataTypes.STRING(255), allowNull: false, unique: true },
  channel: { type: DataTypes.STRING(16), allowNull: false },
  kind: { type: DataTypes.STRING(24), allowNull: false },
  notificationId: DataTypes.STRING,
  reportId: DataTypes.STRING,
  workspaceId: DataTypes.UUID,
  recipientId: { type: DataTypes.STRING, allowNull: false },
  requestedBy: DataTypes.STRING,
  status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'queued' },
  scheduledAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  attemptCount: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  lastAttemptAt: DataTypes.DATE,
  acceptedAt: DataTypes.DATE,
  errorCode: DataTypes.STRING(120)
}, { tableName: 'external_deliveries', indexes: [{ fields: ['status', 'scheduledAt'] }, { fields: ['recipientId', 'createdAt'] }] });
