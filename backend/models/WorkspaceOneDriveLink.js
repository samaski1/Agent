const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

module.exports = sequelize.define('WorkspaceOneDriveLink', {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  workspace_id: {
    type: DataTypes.UUID,
    allowNull: false,
    references: { model: 'workspaces', key: 'id' },
    onDelete: 'CASCADE'
  },
  title: { type: DataTypes.STRING(120), allowNull: false },
  url: { type: DataTypes.TEXT, allowNull: false }
}, {
  tableName: 'workspace_onedrive_links',
  indexes: [{ fields: ['workspace_id', 'createdAt'] }]
});
