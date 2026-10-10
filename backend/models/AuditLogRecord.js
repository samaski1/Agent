const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const AuditLogRecord = sequelize.define('AuditLogRecord', {
  id: {
    type: DataTypes.STRING,
    primaryKey: true,
    allowNull: false
  },
  occurred_at: {
    type: DataTypes.DATE,
    defaultValue: DataTypes.NOW
  },
  actor: {
    type: DataTypes.STRING,
    allowNull: false
  },
  user_id: {
    type: DataTypes.STRING,
    allowNull: true
  },
  event: {
    type: DataTypes.STRING,
    allowNull: false
  },
  result: {
    type: DataTypes.STRING,
    allowNull: false
  },
  reason_code: {
    type: DataTypes.STRING,
    allowNull: true
  },
  request_id: {
    type: DataTypes.STRING,
    allowNull: true
  },
  metadata: {
    type: DataTypes.JSON,
    allowNull: true
  }
}, {
  tableName: 'audit_log',
  timestamps: false
});

module.exports = AuditLogRecord;
