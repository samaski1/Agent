const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Escalation = sequelize.define('Escalation', {
  resolutionNote: DataTypes.TEXT,
  resolvedAt: DataTypes.DATE,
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
  level: {
    type: DataTypes.STRING,
    allowNull: true
  },
  status: {
    type: DataTypes.STRING,
    allowNull: false
  },
  raisedById: {
    type: DataTypes.STRING,
    allowNull: true
  },
  assignedToId: {
    type: DataTypes.STRING,
    allowNull: true
  },
  priority: {
    type: DataTypes.STRING,
    allowNull: true
  },
  raisedDate: {
    type: DataTypes.STRING,
    allowNull: true
  },
  dueDate: {
    type: DataTypes.STRING,
    allowNull: true
  }
}, {
  tableName: 'escalations',
  timestamps: true
});

module.exports = Escalation;
