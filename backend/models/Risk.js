const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Risk = sequelize.define('Risk', {
  reviewDate: DataTypes.STRING,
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
  category: {
    type: DataTypes.STRING,
    allowNull: true
  },
  probability: {
    type: DataTypes.FLOAT,
    defaultValue: 0
  },
  impact: {
    type: DataTypes.FLOAT,
    defaultValue: 0
  },
  score: {
    type: DataTypes.FLOAT,
    defaultValue: 0
  },
  status: {
    type: DataTypes.STRING,
    allowNull: false
  },
  mitigation: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  resolutionNote: { type: DataTypes.TEXT, allowNull: true },
  resolvedAt: { type: DataTypes.DATE, allowNull: true },
  ownerId: {
    type: DataTypes.STRING,
    allowNull: true
  }
}, {
  tableName: 'risks',
  timestamps: true
});

module.exports = Risk;
