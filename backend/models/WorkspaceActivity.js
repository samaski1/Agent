const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const WorkspaceActivity = sequelize.define('WorkspaceActivity', {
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
    allowNull: true
  },
  action: {
    type: DataTypes.STRING,
    allowNull: false
  },
  metadata: {
    type: DataTypes.JSON,
    allowNull: true,
    defaultValue: {}
  },
  created_at: {
    type: DataTypes.DATE,
    allowNull: false,
    defaultValue: DataTypes.NOW
  }
}, {
  tableName: 'workspace_activities',
  timestamps: true,
  indexes: [
    {
      fields: ['workspace_id']
    }
  ]
});

module.exports = WorkspaceActivity;
