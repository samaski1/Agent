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
  employee_id: { type: DataTypes.STRING(32), allowNull: true, unique: true },
  deleted_at: { type: DataTypes.DATE, allowNull: true },
  password_hash: {
    type: DataTypes.STRING,
    allowNull: true
  },
  role: {
    type: DataTypes.STRING,
    allowNull: true,
    validate: {
      isIn: [['user', 'manager', 'pmo', 'leadership', 'access_admin', 'Team Member', 'Manager', 'PMO', 'Leadership']]
    }
  },
  requested_role: {
    type: DataTypes.STRING,
    allowNull: true,
    validate: {
      isIn: [['user', 'manager', 'pmo', 'leadership', 'Team Member', 'Manager', 'PMO', 'Leadership']]
    }
  },
  requested_at: {
    type: DataTypes.DATE,
    allowNull: true
  },
  request_note: {
    type: DataTypes.STRING(300),
    allowNull: true
  },
  status: {
    type: DataTypes.STRING,
    allowNull: false,
    defaultValue: 'active',
    validate: {
      isIn: [['pending', 'active', 'declined', 'deactivated']]
    }
  },
  access_requested_at: {
    type: DataTypes.DATE,
    allowNull: true
  },
  last_sign_in_attempt_at: {
    type: DataTypes.DATE,
    allowNull: true
  },
  decided_at: {
    type: DataTypes.DATE,
    allowNull: true
  },
  decided_by: {
    type: DataTypes.STRING,
    allowNull: true
  },
  decision_reason: {
    type: DataTypes.STRING(500),
    allowNull: true
  },
  is_access_approver: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false
  },
  entra_oid: {
    type: DataTypes.STRING,
    allowNull: true
  },
  entra_tid: {
    type: DataTypes.STRING,
    allowNull: true
  },
  upn: {
    type: DataTypes.STRING,
    allowNull: true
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

User.beforeValidate((user) => {
  if (user.role && user.status === 'pending') {
    user.status = 'active';
  }
});

module.exports = User;
