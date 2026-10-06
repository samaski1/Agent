const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const User = sequelize.define('User', {
  id: {
    type: DataTypes.STRING,
    primaryKey: true,
    allowNull: false
  },
  name: {
    type: DataTypes.STRING,
    allowNull: false
  },
  email: {
    type: DataTypes.STRING,
    allowNull: false,
    unique: true
  },
  password_hash: {
    type: DataTypes.STRING,
    allowNull: false
  },
  role: {
    type: DataTypes.STRING,
    allowNull: false
  },
  avatar: {
    type: DataTypes.STRING,
    allowNull: true
  },
  workload: {
    type: DataTypes.INTEGER,
    defaultValue: 0
  },
  weeklyCapacityHours: { type: DataTypes.FLOAT, defaultValue: 40 },
  unavailableDates: { type: DataTypes.JSON, defaultValue: [] },
  department: {
    type: DataTypes.STRING,
    allowNull: true
  },
  skills: {
    type: DataTypes.JSON,
    defaultValue: []
  },
  available: {
    type: DataTypes.BOOLEAN,
    defaultValue: true
  },
  external_id: {
    type: DataTypes.STRING,
    unique: true,
    allowNull: true
  },
  external_provider: {
    type: DataTypes.STRING,
    defaultValue: 'microsoft'
  },
  avatar_url: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  job_title: {
    type: DataTypes.STRING,
    allowNull: true
  },
  last_login: {
    type: DataTypes.DATE,
    allowNull: true
  },
  is_verified: {
    type: DataTypes.BOOLEAN,
    defaultValue: true
  },
  notificationPreferences: { type: DataTypes.JSON, defaultValue: {} }
}, {
  tableName: 'users',
  timestamps: true
});

module.exports = User;
