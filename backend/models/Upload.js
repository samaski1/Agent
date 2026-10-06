const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');
module.exports = sequelize.define('Upload', {
  id: { type: DataTypes.STRING, primaryKey: true },
  ownerId: { type: DataTypes.STRING, allowNull: false },
  projectId: { type: DataTypes.STRING },
  originalName: { type: DataTypes.STRING, allowNull: false },
  mimeType: DataTypes.STRING,
  size: DataTypes.INTEGER,
  content: { type: DataTypes.BLOB, allowNull: true }
}, { tableName: 'uploads', defaultScope: { attributes: { exclude: ['content'] } }, indexes: [{ fields: ['ownerId'] }, { fields: ['projectId'] }] });
