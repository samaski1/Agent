const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Vendor = sequelize.define('Vendor', {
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
  service: {
    type: DataTypes.STRING,
    allowNull: true
  },
  activeResources: {
    type: DataTypes.INTEGER,
    defaultValue: 0
  },
  slaScore: {
    type: DataTypes.INTEGER,
    defaultValue: 0
  },
  deliveryHistory: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  riskScore: {
    type: DataTypes.STRING,
    allowNull: true
  },
  criticalDependency: {
    type: DataTypes.TEXT,
    allowNull: true
  }
}, {
  tableName: 'vendors',
  timestamps: true
});

module.exports = Vendor;
