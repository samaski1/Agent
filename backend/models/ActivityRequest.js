const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const ActivityRequest = sequelize.define('ActivityRequest', {
  id: {
    type: DataTypes.STRING,
    primaryKey: true,
    allowNull: false
  },
  title: {
    type: DataTypes.STRING,
    allowNull: false
  },
  comment: { type: DataTypes.TEXT },
  description: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  category: {
    type: DataTypes.STRING,
    allowNull: true
  },
  relatedTaskId: {
    type: DataTypes.STRING,
    allowNull: true
  },
  relatedTaskTitle: {
    type: DataTypes.STRING,
    allowNull: true
  },
  projectId: {
    type: DataTypes.STRING,
    allowNull: true
  },
  estimatedHours: {
    type: DataTypes.INTEGER,
    defaultValue: 0
  },
  requestedBy: {
    type: DataTypes.STRING,
    allowNull: true
  },
  requestedByName: {
    type: DataTypes.STRING,
    allowNull: true
  },
  requestedAt: {
    type: DataTypes.STRING,
    allowNull: true
  },
  status: {
    type: DataTypes.STRING,
    defaultValue: 'Pending'
  },
  reviewedBy: {
    type: DataTypes.STRING,
    allowNull: true
  },
  reviewedByName: {
    type: DataTypes.STRING,
    allowNull: true
  },
  reviewedAt: {
    type: DataTypes.STRING,
    allowNull: true
  },
  rejectReason: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  convertedTaskId: {
    type: DataTypes.STRING,
    allowNull: true
  }
}, {
  tableName: 'activity_requests',
  timestamps: true
});

module.exports = ActivityRequest;
