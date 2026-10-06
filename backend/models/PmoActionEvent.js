const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');
module.exports = sequelize.define('PmoActionEvent', {
  id: { type: DataTypes.UUID, defaultValue: DataTypes.UUIDV4, primaryKey: true },
  actionId: { type: DataTypes.UUID, allowNull: false },
  userId: DataTypes.STRING,
  type: { type: DataTypes.STRING, allowNull: false },
  note: { type: DataTypes.TEXT, allowNull: false },
  occurredAt: { type: DataTypes.DATE, allowNull: false },
  data: { type: DataTypes.JSON, defaultValue: {} }
}, { tableName: 'pmo_action_events', indexes: [{ fields: ['actionId', 'occurredAt'] }] });
