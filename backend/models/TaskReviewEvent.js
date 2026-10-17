const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('TaskReviewEvent', {
  id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
  task_id: { type: DataTypes.STRING, allowNull: false },
  project_id: { type: DataTypes.STRING, allowNull: false },
  event_type: { type: DataTypes.STRING(20), allowNull: false },
  from_status: { type: DataTypes.STRING(30), allowNull: true },
  to_status: { type: DataTypes.STRING(30), allowNull: true },
  blocked_cause: { type: DataTypes.STRING(20), allowNull: true },
  reason: { type: DataTypes.TEXT, allowNull: true },
  changed_by: { type: DataTypes.STRING, allowNull: true },
  occurred_at: { type: DataTypes.DATE, allowNull: false }
}, { tableName: 'task_review_events', timestamps: false, indexes: [{ fields: ['project_id', 'occurred_at'] }, { fields: ['task_id', 'occurred_at'] }] });
