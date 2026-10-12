const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('ReviewRecommendation', {
  id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
  review_id: { type: DataTypes.UUID, allowNull: false },
  finding_code: { type: DataTypes.STRING(30), allowNull: false },
  category: { type: DataTypes.STRING(30), allowNull: false },
  severity: { type: DataTypes.STRING(12), allowNull: false },
  label: { type: DataTypes.STRING(12), allowNull: false },
  text: { type: DataTypes.TEXT, allowNull: false },
  evidence_count: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  evidence_task_ids: { type: DataTypes.JSON, allowNull: false, defaultValue: [] },
  suggested_owner_role: { type: DataTypes.STRING(12), allowNull: false },
  applies_to: { type: DataTypes.STRING(20), allowNull: false },
  removed_reason: { type: DataTypes.STRING(300), allowNull: true }
}, { tableName: 'review_recommendations', timestamps: false, indexes: [{ fields: ['review_id'] }] });
