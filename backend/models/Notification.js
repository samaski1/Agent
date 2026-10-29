const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');
const { publishCreatedAfterCommit } = require('../services/notificationEvents');

const Notification = sequelize.define('Notification', {
  id: {
    type: DataTypes.STRING,
    primaryKey: true,
    allowNull: false
  },
  type: {
    type: DataTypes.STRING,
    allowNull: true
  },
  title: {
    type: DataTypes.STRING,
    allowNull: false
  },
  message: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  projectId: {
    type: DataTypes.STRING,
    allowNull: true
  },
  taskId: {
    type: DataTypes.STRING,
    allowNull: true
  },
  timestamp: {
    type: DataTypes.STRING,
    allowNull: true
  },
  priority: {
    type: DataTypes.STRING,
    allowNull: true
  },
  read: {
    type: DataTypes.BOOLEAN,
    defaultValue: false
  },
  readBy: {
    type: DataTypes.JSON,
    defaultValue: []
  },
  recipientId: {
    type: DataTypes.STRING,
    allowNull: true
  },
  workspace_id: { type: DataTypes.UUID, allowNull: true },
  dismissedBy: { type: DataTypes.JSON, defaultValue: [] },
  senderId: { type: DataTypes.STRING, allowNull: true },
  senderName: { type: DataTypes.STRING, allowNull: true },
  category: { type: DataTypes.STRING, allowNull: false, defaultValue: 'update' },
  actionRequired: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  resolvedAt: { type: DataTypes.DATE, allowNull: true },
  entityType: { type: DataTypes.STRING, allowNull: true },
  entityId: { type: DataTypes.STRING, allowNull: true },
  navigateTo: {
    type: DataTypes.STRING,
    allowNull: true
  }
}, {
  tableName: 'notifications',
  timestamps: true
});

module.exports = Notification;

Notification.addHook('afterCreate', async (record, options) => {
  await require('../services/externalDelivery').queueNotification(record, options.transaction);
  publishCreatedAfterCommit(record, options.transaction);
});
