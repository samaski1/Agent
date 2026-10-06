const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const KnowledgeArticle = sequelize.define('KnowledgeArticle', {
  workspace_id: { type: DataTypes.UUID, allowNull: true },
  id: {
    type: DataTypes.STRING,
    primaryKey: true,
    allowNull: false
  },
  title: {
    type: DataTypes.STRING,
    allowNull: false
  },
  category: {
    type: DataTypes.STRING,
    allowNull: true
  },
  type: {
    type: DataTypes.STRING,
    allowNull: true
  },
  preview: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  content: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  author: {
    type: DataTypes.STRING,
    allowNull: true
  },
  tags: {
    type: DataTypes.JSON,
    defaultValue: []
  },
  views: {
    type: DataTypes.INTEGER,
    defaultValue: 0
  },
  createdDate: {
    type: DataTypes.STRING,
    allowNull: true
  }
}, {
  tableName: 'knowledge_articles',
  timestamps: true
});

module.exports = KnowledgeArticle;
