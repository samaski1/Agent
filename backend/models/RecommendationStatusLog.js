const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('RecommendationStatusLog', {
  id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
  recommendation_id: { type: DataTypes.UUID, allowNull: false },
  status: { type: DataTypes.STRING(12), allowNull: false },
  owner_id: { type: DataTypes.STRING, allowNull: true },
  due_date: { type: DataTypes.DATEONLY, allowNull: true },
  note: { type: DataTypes.STRING(300), allowNull: true },
  changed_by: { type: DataTypes.STRING, allowNull: false },
  changed_at: { type: DataTypes.DATE, allowNull: false }
}, { tableName: 'recommendation_status_log', timestamps: false, indexes: [{ fields: ['recommendation_id', 'changed_at'] }] });
