const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Project = sequelize.define('Project', {
  id: {
    type: DataTypes.STRING,
    primaryKey: true,
    allowNull: false
  },
  name: {
    type: DataTypes.STRING,
    allowNull: false
  },
  code: {
    type: DataTypes.STRING,
    allowNull: false,
    unique: true
  },
  description: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  status: {
    type: DataTypes.STRING,
    allowNull: false
  },
  health: {
    type: DataTypes.STRING,
    allowNull: true
  },
  priority: {
    type: DataTypes.STRING,
    allowNull: true
  },
  progress: {
    type: DataTypes.INTEGER,
    defaultValue: 0
  },
  budget: {
    type: DataTypes.BIGINT,
    defaultValue: 0
  },
  spent: {
    type: DataTypes.BIGINT,
    defaultValue: 0
  },
  startDate: {
    type: DataTypes.STRING, // Store as string to match format in frontend or DATEONLY
    allowNull: true
  },
  endDate: {
    type: DataTypes.STRING,
    allowNull: true
  },
  managerId: {
    type: DataTypes.STRING,
    allowNull: true
  },
  pmoId: {
    type: DataTypes.STRING,
    allowNull: true
  },
  clientName: {
    type: DataTypes.STRING,
    allowNull: true
  },
  tags: {
    type: DataTypes.JSON,
    defaultValue: []
  },
  teamIds: {
    type: DataTypes.JSON,
    defaultValue: []
  },
  programId: {
    type: DataTypes.STRING,
    allowNull: true
  },
  baselineStartDate: DataTypes.STRING,
  baselineEndDate: DataTypes.STRING,
  baselineCapturedAt: DataTypes.DATE,
  baseline_end_date: { type: DataTypes.DATEONLY, allowNull: true },
  completed_at: { type: DataTypes.DATE, allowNull: true },
  cancelled_at: { type: DataTypes.DATE, allowNull: true },
  workspace_id: {
    type: DataTypes.UUID,
    allowNull: true,
    references: {
      model: 'workspaces',
      key: 'id'
    }
  }
}, {
  tableName: 'projects',
  timestamps: true
});

module.exports = Project;
