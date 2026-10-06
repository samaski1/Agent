const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Milestone = sequelize.define('Milestone', {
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
  dueDate: {
    type: DataTypes.STRING,
    allowNull: true
  },
  status: {
    type: DataTypes.STRING,
    allowNull: false
  },
  baselineDueDate: DataTypes.STRING,
  taskIds: { type: DataTypes.JSON, defaultValue: [] },
  completionEvidence: DataTypes.TEXT,
  completedAt: DataTypes.DATE
}, {
  tableName: 'milestones',
  timestamps: true
});

module.exports = Milestone;
