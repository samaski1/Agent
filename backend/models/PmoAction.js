const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('PmoAction', {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  workspace_id: { type: DataTypes.UUID, allowNull: false },
  fingerprint: { type: DataTypes.STRING, allowNull: false, unique: true },
  projectId: { type: DataTypes.STRING, allowNull: false },
  taskId: DataTypes.STRING,
  sourceType: { type: DataTypes.STRING, allowNull: false },
  sourceId: { type: DataTypes.STRING, allowNull: false },
  rule: { type: DataTypes.STRING, allowNull: false },
  title: { type: DataTypes.STRING, allowNull: false },
  severity: { type: DataTypes.STRING, defaultValue: 'Medium' },
  ownerId: DataTypes.STRING,
  nextAction: DataTypes.TEXT,
  evidence: { type: DataTypes.JSON, defaultValue: {} },
  status: { type: DataTypes.STRING, defaultValue: 'Open' },
  generation: { type: DataTypes.INTEGER, defaultValue: 1 },
  escalationStage: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  stageChangedAt: DataTypes.DATE,
  firstDetectedAt: { type: DataTypes.DATE, allowNull: false },
  lastDetectedAt: DataTypes.DATE,
  nextFollowUpAt: DataTypes.DATE,
  lastReminderAt: DataTypes.DATE,
  reminderCount: { type: DataTypes.INTEGER, defaultValue: 0 },
  escalatedAt: DataTypes.DATE,
  escalationId: DataTypes.STRING,
  resolvedAt: DataTypes.DATE,
  resolutionNote: DataTypes.TEXT
}, { tableName: 'pmo_actions', indexes: [{ fields: ['workspace_id', 'status'] }, { fields: ['nextFollowUpAt'] }] });
