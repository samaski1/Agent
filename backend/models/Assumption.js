const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Assumption = sequelize.define('Assumption', {
  id: {
    type: DataTypes.STRING,
    primaryKey: true,
    allowNull: false
  },
  projectId: {
    type: DataTypes.STRING,
    allowNull: false
  },
  text: {
    type: DataTypes.TEXT,
    allowNull: false
  },
  category: {
    type: DataTypes.STRING,
    allowNull: true
  },
  status: {
    type: DataTypes.STRING,
    defaultValue: 'Draft' // Draft, Validated, Rejected
  },
  ownerId: {
    type: DataTypes.STRING,
    allowNull: true
  },
  targetValidationDate: {
    type: DataTypes.STRING,
    allowNull: true
  },
  validationEvidence: DataTypes.TEXT,
  resolvedAt: { type: DataTypes.DATE, allowNull: true }
}, {
  tableName: 'assumptions',
  timestamps: true
});

module.exports = Assumption;
