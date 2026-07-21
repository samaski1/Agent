const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Message = sequelize.define('Message', {
  id: {
    type: DataTypes.STRING,
    primaryKey: true
  },
  sessionId: {
    type: DataTypes.STRING,
    allowNull: false
  },
  sender: {
    type: DataTypes.STRING,
    allowNull: false
  },
  text: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  timestamp: {
    type: DataTypes.DATE,
    defaultValue: DataTypes.NOW
  },
  toolLogs: {
    type: DataTypes.JSON,
    allowNull: true,
    defaultValue: []
  },
  attachment: {
    type: DataTypes.JSON,
    allowNull: true
  }
}, {
  tableName: 'chat_messages',
  timestamps: true
});

module.exports = Message;
