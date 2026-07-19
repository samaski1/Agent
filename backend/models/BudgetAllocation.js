const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const BudgetAllocation = sequelize.define('BudgetAllocation', {
  id: {
    type: DataTypes.STRING,
    primaryKey: true,
    allowNull: false
  },
  projectId: {
    type: DataTypes.STRING,
    allowNull: false,
    unique: true
  },
  total: {
    type: DataTypes.BIGINT,
    defaultValue: 0
  },
  spent: {
    type: DataTypes.BIGINT,
    defaultValue: 0
  },
  monthlyBurn: {
    type: DataTypes.BIGINT,
    defaultValue: 0
  },
  monthsRemaining: {
    type: DataTypes.INTEGER,
    defaultValue: 0
  },
  categories: {
    type: DataTypes.JSON,
    defaultValue: {}
  }
}, {
  tableName: 'budget_allocations',
  timestamps: true
});

module.exports = BudgetAllocation;
