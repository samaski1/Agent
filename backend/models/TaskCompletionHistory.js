const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const TaskCompletionHistory = sequelize.define('TaskCompletionHistory', {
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
  taskType: {
    type: DataTypes.STRING,
    allowNull: true
  },
  complexity: {
    type: DataTypes.STRING,
    allowNull: true
  },
  priority: {
    type: DataTypes.STRING,
    allowNull: true
  },
  assigneeId: {
    type: DataTypes.STRING,
    allowNull: true
  },
  estimatedHours: {
    type: DataTypes.FLOAT,
    defaultValue: 0
  },
  loggedHours: {
    type: DataTypes.FLOAT,
    defaultValue: 0
  },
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
  reassignmentCount: {
    type: DataTypes.INTEGER,
    defaultValue: 0
  },
  tags: {
    type: DataTypes.JSON,
    defaultValue: []
  },
  status: {
    type: DataTypes.STRING,
    defaultValue: 'Completed'
  },
  progress: {
    type: DataTypes.INTEGER,
    defaultValue: 100
  }
}, {
  tableName: 'task_completion_history',
  timestamps: true
});

module.exports = TaskCompletionHistory;
