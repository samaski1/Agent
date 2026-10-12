const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Skill = sequelize.define('Skill', {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  name: { type: DataTypes.STRING(200), allowNull: false, unique: true }
}, { tableName: 'skills', timestamps: false });

const TaskType = sequelize.define('TaskType', {
  code: { type: DataTypes.STRING(80), primaryKey: true },
  label: { type: DataTypes.STRING(160), allowNull: false },
  active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true }
}, { tableName: 'task_types', timestamps: false });

const TaskSkill = sequelize.define('TaskSkill', {
  task_id: { type: DataTypes.STRING, primaryKey: true },
  skill_id: { type: DataTypes.UUID, primaryKey: true },
  is_primary: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false }
}, { tableName: 'task_skills', timestamps: false });

const TimeEntry = sequelize.define('TimeEntry', {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  workspace_id: { type: DataTypes.UUID, allowNull: false },
  task_id: { type: DataTypes.STRING, allowNull: false },
  user_id: { type: DataTypes.STRING, allowNull: false },
  entry_date: { type: DataTypes.DATEONLY, allowNull: false },
  hours: { type: DataTypes.DECIMAL(5, 2), allowNull: false }
}, { tableName: 'time_entries', timestamps: true, createdAt: 'created_at', updatedAt: 'updated_at', indexes: [
  { fields: ['workspace_id', 'entry_date'] },
  { fields: ['task_id'] },
  { fields: ['user_id', 'entry_date'] }
] });

const OrgLeave = sequelize.define('OrgLeave', {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  user_id: { type: DataTypes.STRING, allowNull: true },
  email_lower: { type: DataTypes.STRING, allowNull: false },
  start_date: { type: DataTypes.DATEONLY, allowNull: false },
  end_date: { type: DataTypes.DATEONLY, allowNull: false },
  imported_at: { type: DataTypes.DATE, allowNull: false }
}, { tableName: 'org_leave', timestamps: false, indexes: [{ fields: ['user_id', 'start_date', 'end_date'] }] });

const OrgLeaveImport = sequelize.define('OrgLeaveImport', {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  imported_at: { type: DataTypes.DATE, allowNull: false },
  row_count: { type: DataTypes.INTEGER, allowNull: false },
  unmatched_count: { type: DataTypes.INTEGER, allowNull: false }
}, { tableName: 'org_leave_imports', timestamps: false });

const TaskSuggestion = sequelize.define('TaskSuggestion', {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  workspace_id: { type: DataTypes.UUID, allowNull: false },
  requested_by: { type: DataTypes.STRING, allowNull: false },
  shown_user_ids: { type: DataTypes.JSON, allowNull: false, defaultValue: [] },
  top_user_id: { type: DataTypes.STRING, allowNull: true },
  top_estimate_hours: { type: DataTypes.DECIMAL(8, 2), allowNull: true },
  mode: { type: DataTypes.STRING(80), allowNull: false },
  offline: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  created_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW }
}, { tableName: 'task_suggestions', timestamps: false });

const AssignmentDecision = sequelize.define('AssignmentDecision', {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  suggestion_id: { type: DataTypes.UUID, allowNull: true },
  workspace_id: { type: DataTypes.UUID, allowNull: false },
  task_id: { type: DataTypes.STRING, allowNull: false },
  shown_user_ids: { type: DataTypes.JSON, allowNull: false, defaultValue: [] },
  top_user_id: { type: DataTypes.STRING, allowNull: true },
  chosen_user_id: { type: DataTypes.STRING, allowNull: true },
  override: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  override_reason: { type: DataTypes.STRING(80), allowNull: true },
  human_estimate_hours: { type: DataTypes.DECIMAL(8, 2), allowNull: true },
  ai_estimate_hours: { type: DataTypes.DECIMAL(8, 2), allowNull: true },
  decided_by: { type: DataTypes.STRING, allowNull: false },
  decided_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW }
}, { tableName: 'assignment_decisions', timestamps: false });

module.exports = { Skill, TaskType, TaskSkill, TimeEntry, OrgLeave, OrgLeaveImport, TaskSuggestion, AssignmentDecision };
