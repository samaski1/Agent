const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Issue = sequelize.define('Issue', {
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
  detail: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  status: {
    type: DataTypes.STRING,
    defaultValue: 'Open' // Open, Resolved
  },
  severity: {
    type: DataTypes.STRING,
    defaultValue: 'Medium' // Low, Medium, High, Critical
  },
  raisedById: {
    type: DataTypes.STRING,
    allowNull: true
  },
  assignedToId: {
    type: DataTypes.STRING,
    allowNull: true
  },
  resolutionPlan: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  resolutionNote: { type: DataTypes.TEXT, allowNull: true },
  dateRaised: {
    type: DataTypes.STRING,
    allowNull: true
  },
  dateResolved: {
    type: DataTypes.STRING,
    allowNull: true
  }
}, {
  tableName: 'issues',
  timestamps: true
});

module.exports = Issue;
