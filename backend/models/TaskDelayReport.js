const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('TaskDelayReport', {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  workspace_id: { type: DataTypes.UUID, allowNull: false },
  projectId: { type: DataTypes.STRING, allowNull: false },
  taskId: { type: DataTypes.STRING, allowNull: false },
  reporterId: { type: DataTypes.STRING, allowNull: false },
  reasonCode: { type: DataTypes.STRING(40), allowNull: false },
  description: { type: DataTypes.TEXT, allowNull: false },
  originalDueDate: { type: DataTypes.DATEONLY, allowNull: false },
  proposedDate: { type: DataTypes.DATEONLY, allowNull: true },
  changeRequestId: { type: DataTypes.STRING, allowNull: true },
  status: { type: DataTypes.STRING(30), allowNull: false, defaultValue: 'Open' },
  managerNote: { type: DataTypes.TEXT, allowNull: true },
  discussion: { type: DataTypes.JSON, allowNull: false, defaultValue: [] },
  reviewedById: { type: DataTypes.STRING, allowNull: true },
  reviewedAt: { type: DataTypes.DATE, allowNull: true }
}, { tableName: 'task_delay_reports', indexes: [{ fields: ['workspace_id', 'status'] }, { fields: ['taskId'] }] });
