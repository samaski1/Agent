const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('EmployeeIdClaim', {
  id: { type: DataTypes.STRING, primaryKey: true, allowNull: false },
  user_id: { type: DataTypes.STRING, allowNull: false },
  employee_id: { type: DataTypes.STRING(32), allowNull: false },
  status: { type: DataTypes.STRING(16), allowNull: false, defaultValue: 'submitted',
    validate: { isIn: [['submitted', 'rejected', 'verified']] } },
  reviewed_by: { type: DataTypes.STRING, allowNull: true },
  reviewed_at: { type: DataTypes.DATE, allowNull: true }
}, { tableName: 'employee_id_claims', timestamps: true });
