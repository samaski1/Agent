const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Dependency = sequelize.define('Dependency', {
  id: {
    type: DataTypes.STRING,
    primaryKey: true,
    allowNull: false
  },
  fromTaskId: {
    type: DataTypes.STRING,
    allowNull: false
  },
  toTaskId: {
    type: DataTypes.STRING,
    allowNull: false
  },
  type: {
    type: DataTypes.STRING,
    allowNull: true
  },
  impact: {
    type: DataTypes.STRING,
    allowNull: true
  },
  ownerId: { type: DataTypes.STRING, allowNull: true },
  resolutionNote: { type: DataTypes.TEXT, allowNull: true },
  resolvedAt: { type: DataTypes.DATE, allowNull: true },
  status: {
    type: DataTypes.STRING,
    allowNull: true
  }
}, {
  tableName: 'dependencies',
  timestamps: true
});

module.exports = Dependency;
