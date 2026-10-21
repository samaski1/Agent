const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Task = sequelize.define('Task', {
  id: {
    type: DataTypes.STRING,
    primaryKey: true,
    allowNull: false
  },
  projectId: {
    type: DataTypes.STRING,
    allowNull: false
  },
  title: {
    type: DataTypes.STRING,
    allowNull: false
  },
  description: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  status: {
    type: DataTypes.STRING,
    allowNull: false
  },
  priority: {
    type: DataTypes.STRING,
    allowNull: true
  },
  assigneeId: {
    type: DataTypes.STRING,
    allowNull: true
  },
  deadline: {
    type: DataTypes.STRING,
    allowNull: true
  },
  approvalStatus: { type: DataTypes.STRING, defaultValue: 'Approved' },
  plannedStart: DataTypes.STRING,
  plannedStartTime: { type: DataTypes.STRING(5), allowNull: true },
  plannedEndTime: { type: DataTypes.STRING(5), allowNull: true },
  plannedTimeZone: { type: DataTypes.STRING(64), allowNull: true },
  plannedWorkDate: { type: DataTypes.DATEONLY, allowNull: true },
  baselineStart: DataTypes.STRING,
  baselineDeadline: DataTypes.STRING,
  remainingHours: DataTypes.FLOAT,
  progress: {
    type: DataTypes.INTEGER,
    defaultValue: 0
  },
  estimatedHours: {
    type: DataTypes.FLOAT,
    allowNull: true,
    defaultValue: null
  },
  loggedHours: {
    type: DataTypes.FLOAT,
    defaultValue: 0
  },
  tags: {
    type: DataTypes.JSON,
    defaultValue: []
  },
  dependsOn: {
    type: DataTypes.JSON,
    defaultValue: []
  },
  complexity: {
    type: DataTypes.STRING,
    allowNull: true
  },
  taskType: {
    type: DataTypes.STRING,
    allowNull: true
  },
  task_type: { type: DataTypes.STRING(80), allowNull: true },
  start_date: { type: DataTypes.DATEONLY, allowNull: true },
  due_date: { type: DataTypes.DATEONLY, allowNull: true },
  ai_estimate_hours: { type: DataTypes.DECIMAL(8, 2), allowNull: true },
  startedAt: {
    type: DataTypes.STRING,
    allowNull: true
  },
  completedAt: {
    type: DataTypes.STRING,
    allowNull: true
  },
  delayReason: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  blocked_cause: { type: DataTypes.STRING(20), allowNull: true },
  reassignmentCount: {
    type: DataTypes.INTEGER,
    defaultValue: 0
  },
  lastActivityAt: {
    type: DataTypes.STRING,
    allowNull: true
  },
  lastUpdated: {
    type: DataTypes.STRING,
    allowNull: true
  },
  progressNotes: {
    type: DataTypes.JSON,
    defaultValue: []
  }
}, {
  tableName: 'tasks',
  timestamps: true
});

module.exports = Task;
