const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const DocumentVersion = sequelize.define('DocumentVersion', {
  id: {
    type: DataTypes.STRING,
    primaryKey: true,
    allowNull: false
  },
  documentId: {
    type: DataTypes.STRING,
    allowNull: false
  },
  version: {
    type: DataTypes.INTEGER,
    allowNull: false
  },
  filePath: {
    type: DataTypes.STRING,
    allowNull: false
  },
  uploadedBy: {
    type: DataTypes.STRING,
    allowNull: true
  },
  changeNote: {
    type: DataTypes.TEXT,
    allowNull: true
  }
}, {
  tableName: 'document_versions',
  timestamps: true
});

module.exports = DocumentVersion;
