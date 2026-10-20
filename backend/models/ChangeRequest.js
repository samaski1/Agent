const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const ChangeRequest = sequelize.define('ChangeRequest', {
  reviewDueDate: DataTypes.STRING,
  proposedEndDate: DataTypes.STRING,
  linkedDelayReportId: { type: DataTypes.UUID, allowNull: true },
  milestoneChanges: { type: DataTypes.JSON, allowNull: false, defaultValue: [] },
  submittedById: { type: DataTypes.STRING, allowNull: true },
  reviewerId: { type: DataTypes.STRING, allowNull: true },
  reviewerRole: { type: DataTypes.STRING, allowNull: true },
  reviewHistory: { type: DataTypes.JSON, allowNull: false, defaultValue: [] },
  holdReason: { type: DataTypes.TEXT, allowNull: true },
  projectEndDateAtSubmission: { type: DataTypes.STRING, allowNull: true },
  id: {
    type: DataTypes.STRING,
    primaryKey: true,
    allowNull: false
  },
  projectId: {
    type: DataTypes.STRING,
    allowNull: false
  },
  title: {
    type: DataTypes.STRING,
    allowNull: false
  },
  description: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  impactAnalysis: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  status: {
    type: DataTypes.STRING,
    allowNull: false
  },
  raisedDate: {
    type: DataTypes.STRING,
    allowNull: true
  },
  costImpact: {
    type: DataTypes.BIGINT,
    defaultValue: 0
  },
  approvalChain: {
    type: DataTypes.JSON,
    defaultValue: []
  },
  authorityLevelRequired: {
    type: DataTypes.STRING,
    allowNull: true
  },
  decisionDate: {
    type: DataTypes.STRING,
    allowNull: true
  },
  rationale: {
    type: DataTypes.TEXT,
    allowNull: true
  },
  finalApproverId: {
    type: DataTypes.STRING,
    allowNull: true
  }
}, {
  tableName: 'change_requests',
  timestamps: true
});

module.exports = ChangeRequest;
