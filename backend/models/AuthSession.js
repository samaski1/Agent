const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const AuthSession = sequelize.define('AuthSession', {
  id: {
    type: DataTypes.STRING,
    primaryKey: true,
    allowNull: false
  },
  token_hash: {
    type: DataTypes.STRING,
    allowNull: false,
    unique: true
  },
  user_id: {
    type: DataTypes.STRING,
    allowNull: false
  },
  created_at: {
    type: DataTypes.DATE,
    defaultValue: DataTypes.NOW
  },
  last_seen_at: {
    type: DataTypes.DATE,
    defaultValue: DataTypes.NOW
  },
  expires_at: {
    type: DataTypes.DATE,
    allowNull: false
  },
  revoked_at: {
    type: DataTypes.DATE,
    allowNull: true
  }
}, {
  tableName: 'sessions',
  timestamps: false
});

module.exports = AuthSession;
