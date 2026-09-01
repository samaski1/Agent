const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const AccessRequest = sequelize.define('AccessRequest', {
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
    allowNull: false
  },
  roleRequested: {
    type: DataTypes.STRING,
    allowNull: false,
    defaultValue: 'Team Member'
  },
  assignedRole: {
    type: DataTypes.STRING,
    allowNull: true
  },
  reason: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  status: {
    type: DataTypes.STRING, // 'pending' | 'approved' | 'rejected'
    allowNull: false,
    defaultValue: 'pending'
  },
  rejectionReason: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  approvedBy: {
    type: DataTypes.STRING,
    allowNull: true
  },
  approvedAt: {
    type: DataTypes.DATE,
    allowNull: true
  },
  tokenHash: {
    type: DataTypes.STRING,
    allowNull: true
  },
  tokenExpiresAt: {
    type: DataTypes.DATE,
    allowNull: true
  },
  activatedAt: {
    type: DataTypes.DATE,
    allowNull: true
  }
}, {
  tableName: 'access_requests',
  timestamps: true
});

module.exports = AccessRequest;
