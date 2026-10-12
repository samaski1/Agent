const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('ProjectReview', {
  id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
  workspace_id: { type: DataTypes.UUID, allowNull: false },
  project_id: { type: DataTypes.STRING, allowNull: false },
  version: { type: DataTypes.INTEGER, allowNull: false },
  completion_key: { type: DataTypes.DATE, allowNull: true },
  status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'draft' },
  method_version: { type: DataTypes.STRING(30), allowNull: false },
  inputs_hash: { type: DataTypes.STRING(64), allowNull: false },
  coverage_grade: { type: DataTypes.STRING(20), allowNull: false },
  coverage_value: { type: DataTypes.FLOAT, allowNull: true },
  summary_lines: { type: DataTypes.JSON, allowNull: false, defaultValue: [] },
  findings: { type: DataTypes.JSON, allowNull: false, defaultValue: [] },
  data_notes: { type: DataTypes.JSON, allowNull: false, defaultValue: [] },
  went_well: { type: DataTypes.JSON, allowNull: false, defaultValue: [] },
  estimate_accuracy: { type: DataTypes.JSON, allowNull: false, defaultValue: [] },
  pmo_comment: { type: DataTypes.TEXT, allowNull: true },
  generated_at: { type: DataTypes.DATE, allowNull: false },
  generated_by: { type: DataTypes.STRING, allowNull: true },
  published_by: { type: DataTypes.STRING, allowNull: true },
  published_at: { type: DataTypes.DATE, allowNull: true }
}, { tableName: 'project_reviews', timestamps: false, indexes: [
  { unique: true, fields: ['project_id', 'version'] },
  { unique: true, fields: ['project_id', 'completion_key', 'inputs_hash'] },
  { fields: ['workspace_id', 'status'] }
] });
