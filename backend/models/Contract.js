const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Contract = sequelize.define('Contract', {
  id: {
    type: DataTypes.STRING,
    primaryKey: true,
    allowNull: false
  },
  vendorId: {
    type: DataTypes.STRING,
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
  value: {
    type: DataTypes.BIGINT,
    defaultValue: 0
  },
  startDate: {
    type: DataTypes.STRING,
    allowNull: true
  },
  endDate: {
    type: DataTypes.STRING,
    allowNull: true
  },
  status: {
    type: DataTypes.STRING,
    defaultValue: 'Active' // Active, Expired, Renewing
  },
  renewalDeadline: {
    type: DataTypes.STRING,
    allowNull: true
  },
  actualSpend: {
    type: DataTypes.BIGINT,
    defaultValue: 0
  }
}, {
  tableName: 'contracts',
  timestamps: true
});

module.exports = Contract;
