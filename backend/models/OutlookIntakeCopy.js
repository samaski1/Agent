const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('OutlookIntakeCopy', {
  graphKey: { type: DataTypes.STRING(64), primaryKey: true },
  intakeId: { type: DataTypes.UUID, allowNull: false },
  mailbox: { type: DataTypes.STRING(255), allowNull: false },
  graphId: { type: DataTypes.TEXT, allowNull: false },
  active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true }
}, { tableName: 'outlook_intake_copies', indexes: [{ fields: ['intakeId', 'active'] }] });
