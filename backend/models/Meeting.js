const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const Meeting = sequelize.define('Meeting', {
  id: {
    type: DataTypes.STRING,
    primaryKey: true,
    allowNull: false
  },
  workspace_id: DataTypes.UUID,
  createdById: DataTypes.STRING,
  subject: {
    type: DataTypes.STRING,
    allowNull: false
  },
  date: {
    type: DataTypes.STRING,
    allowNull: true
  },
  startTime: {
    type: DataTypes.STRING,
    allowNull: true
  },
  endTime: {
    type: DataTypes.STRING,
    allowNull: true
  },
  platform: {
    type: DataTypes.STRING,
    allowNull: true
  },
  organizer: {
    type: DataTypes.STRING,
    allowNull: true
  },
  attendees: {
    type: DataTypes.JSON,
    defaultValue: []
  },
  description: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  link: {
    type: DataTypes.STRING,
    allowNull: true
  },
  synced: {
    type: DataTypes.BOOLEAN,
    defaultValue: false
  },
  actionItems: {
    type: DataTypes.JSON,
    defaultValue: []
  },
  meetingType: {
    type: DataTypes.STRING,
    defaultValue: 'Technical Review' // 'Steering Committee', 'Governance Board', 'Technical Review', 'Architecture Board'
  },
  agenda: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  decisionsMade: {
    type: DataTypes.JSON,
    defaultValue: [] // Array of { id, decision, rationale, approvedBy }
  }
}, {
  tableName: 'meetings',
  timestamps: true
});

module.exports = Meeting;
