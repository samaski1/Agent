const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const LeaveRequest = sequelize.define('LeaveRequest', {
  id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
  workspaceId: { type: DataTypes.UUID, allowNull: false },
  userId: { type: DataTypes.STRING, allowNull: false },
  reviewerId: { type: DataTypes.STRING, allowNull: false },
  startDate: { type: DataTypes.DATEONLY, allowNull: false },
  endDate: { type: DataTypes.DATEONLY, allowNull: false },
  dayPart: { type: DataTypes.STRING(8), allowNull: false, defaultValue: 'FULL' },
  status: { type: DataTypes.STRING(16), allowNull: false, defaultValue: 'PENDING' },
  note: { type: DataTypes.STRING(500), allowNull: true },
  decisionNote: { type: DataTypes.STRING(500), allowNull: true },
  decidedAt: { type: DataTypes.DATE, allowNull: true },
  cancelledAt: { type: DataTypes.DATE, allowNull: true }
}, { tableName: 'leave_requests', indexes: [
  { fields: ['workspaceId', 'userId', 'startDate'] },
  { fields: ['workspaceId', 'reviewerId', 'status'] }
] });

const LeaveEvent = sequelize.define('LeaveEvent', {
  id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
  leaveRequestId: { type: DataTypes.UUID, allowNull: false },
  actorId: { type: DataTypes.STRING, allowNull: false },
  action: { type: DataTypes.STRING(24), allowNull: false },
  detail: { type: DataTypes.JSON, allowNull: false, defaultValue: {} }
}, { tableName: 'leave_events', updatedAt: false, indexes: [{ fields: ['leaveRequestId', 'createdAt'] }] });

const LeaveMonthPlan = sequelize.define('LeaveMonthPlan', {
  id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
  workspaceId: { type: DataTypes.UUID, allowNull: false },
  userId: { type: DataTypes.STRING, allowNull: false },
  month: { type: DataTypes.STRING(7), allowNull: false },
  response: { type: DataTypes.STRING(12), allowNull: false },
  submittedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW }
}, { tableName: 'leave_month_plans', indexes: [{ unique: true, fields: ['workspaceId', 'userId', 'month'] }] });

const WorkspaceHoliday = sequelize.define('WorkspaceHoliday', {
  id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
  workspaceId: { type: DataTypes.UUID, allowNull: false },
  date: { type: DataTypes.DATEONLY, allowNull: false },
  name: { type: DataTypes.STRING(100), allowNull: false },
  createdById: { type: DataTypes.STRING, allowNull: false }
}, { tableName: 'workspace_holidays', indexes: [{ unique: true, fields: ['workspaceId', 'date'] }] });

module.exports = { LeaveRequest, LeaveEvent, LeaveMonthPlan, WorkspaceHoliday };
