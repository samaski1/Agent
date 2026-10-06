const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Program = sequelize.define('Program', {
  workspace_id: { type: DataTypes.UUID, allowNull: true },
  id: {
    type: DataTypes.STRING,
    primaryKey: true,
    allowNull: false
  },
  name: {
    type: DataTypes.STRING,
    allowNull: false
  },
  description: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  status: {
    type: DataTypes.STRING,
    defaultValue: 'Active' // Active, Completed, Planning
  },
  ownerId: {
    type: DataTypes.STRING,
    allowNull: true
  }
}, {
  tableName: 'programs',
  timestamps: true
});

module.exports = Program;
