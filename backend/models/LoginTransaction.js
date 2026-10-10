const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const LoginTransaction = sequelize.define('LoginTransaction', {
  id: {
    type: DataTypes.STRING,
    primaryKey: true,
    allowNull: false
  },
  state: {
    type: DataTypes.STRING,
    allowNull: false
  },
  nonce: {
    type: DataTypes.STRING,
    allowNull: false
  },
  code_verifier: {
    type: DataTypes.STRING,
    allowNull: false
  },
  created_at: {
    type: DataTypes.DATE,
    defaultValue: DataTypes.NOW
  },
  expires_at: {
    type: DataTypes.DATE,
    allowNull: false
  },
  used_at: {
    type: DataTypes.DATE,
    allowNull: true
  }
}, {
  tableName: 'login_transactions',
  timestamps: false
});

module.exports = LoginTransaction;
