const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const DailyPlanItem = sequelize.define('DailyPlanItem', {
  plannedDate: DataTypes.STRING,
  completedAt: DataTypes.DATE,
  id: {
    type: DataTypes.STRING,
    primaryKey: true,
    allowNull: false
  },
  userId: {
    type: DataTypes.STRING,
    allowNull: false
  },
  workspaceId: {
    type: DataTypes.UUID,
    allowNull: true
  },
  title: {
    type: DataTypes.STRING,
    allowNull: false
  },
  completed: {
    type: DataTypes.BOOLEAN,
    defaultValue: false
  },
  priority: {
    type: DataTypes.STRING,
    defaultValue: 'Medium'
  }
}, {
  tableName: 'daily_plan_items',
  timestamps: true
});

module.exports = DailyPlanItem;
