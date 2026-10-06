const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');
module.exports = sequelize.define('PmoPolicy', {
  workspace_id: { type: DataTypes.UUID, primaryKey: true },
  enabled: { type: DataTypes.BOOLEAN, defaultValue: true },
  reminderHours: { type: DataTypes.INTEGER, defaultValue: 24 },
  escalationHours: { type: DataTypes.INTEGER, defaultValue: 48 },
  staleDays: { type: DataTypes.INTEGER, defaultValue: 3 },
  milestoneLeadDays: { type: DataTypes.INTEGER, defaultValue: 7 },
  autoEscalate: { type: DataTypes.BOOLEAN, defaultValue: true },
  timezone: { type: DataTypes.STRING, defaultValue: 'Asia/Kolkata' },
  lastScannedAt: DataTypes.DATE
}, { tableName: 'pmo_policies' });
