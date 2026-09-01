const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const WorkspaceAccessRequest = sequelize.define('WorkspaceAccessRequest', {
  id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true
  },
  workspace_id: {
    type: DataTypes.UUID,
    allowNull: false
  },
  user_id: {
    type: DataTypes.STRING,
    allowNull: false
  },
  status: {
    type: DataTypes.STRING,
    allowNull: false,
    defaultValue: 'pending' // 'pending', 'approved', 'rejected'
  },
  reason: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  reviewed_by: {
    type: DataTypes.STRING,
    allowNull: true
  },
  reviewed_at: {
    type: DataTypes.DATE,
    allowNull: true
  },
  rejection_reason: {
    type: DataTypes.TEXT,
    allowNull: true
  }
}, {
  tableName: 'workspace_access_requests',
  timestamps: true,
  indexes: [
    {
      fields: ['workspace_id', 'user_id', 'status']
    }
  ]
});

module.exports = WorkspaceAccessRequest;
