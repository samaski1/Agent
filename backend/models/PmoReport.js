const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');
module.exports = sequelize.define('PmoReport', {
  id: { type: DataTypes.STRING, primaryKey: true },
  workspace_id: { type: DataTypes.UUID, allowNull: false },
  periodStart: { type: DataTypes.STRING, allowNull: false },
  periodEnd: { type: DataTypes.STRING, allowNull: false },
  generatedAt: { type: DataTypes.DATE, allowNull: false },
  generatedBy: DataTypes.STRING,
  status: { type: DataTypes.STRING, defaultValue: 'Draft' },
  snapshot: { type: DataTypes.JSON, allowNull: false },
  signedOffBy: DataTypes.STRING,
  signedOffAt: DataTypes.DATE,
  reviewNote: DataTypes.TEXT
}, { tableName: 'pmo_reports', indexes: [{ fields: ['workspace_id', 'periodStart'] }] });
