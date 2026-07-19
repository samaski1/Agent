const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Benefit = sequelize.define('Benefit', {
  id: {
    type: DataTypes.STRING,
    primaryKey: true,
    allowNull: false
  },
  projectId: {
    type: DataTypes.STRING,
    allowNull: false
  },
  metricName: {
    type: DataTypes.STRING,
    allowNull: false
  },
  targetValue: {
    type: DataTypes.STRING,
    allowNull: false
  },
  actualValue: {
    type: DataTypes.STRING,
    allowNull: true
  },
  measurementDate: {
    type: DataTypes.STRING,
    allowNull: true
  },
  status: {
    type: DataTypes.STRING,
    defaultValue: 'Pending' // Achieved, Partially Achieved, Missed, Pending
  },
  ownerId: {
    type: DataTypes.STRING,
    allowNull: true
  }
}, {
  tableName: 'benefits',
  timestamps: true
});

module.exports = Benefit;
