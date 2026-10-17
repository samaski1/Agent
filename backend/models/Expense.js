const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const ExpenseClaim = sequelize.define('ExpenseClaim', {
  id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
  claimNumber: { type: DataTypes.STRING(30), allowNull: false, unique: true },
  workspaceId: { type: DataTypes.UUID, allowNull: false },
  projectId: { type: DataTypes.STRING, allowNull: false, references: { model: 'projects', key: 'id' } },
  claimantId: { type: DataTypes.STRING, allowNull: false, references: { model: 'users', key: 'id' } },
  claimantRole: { type: DataTypes.STRING(20), allowNull: false },
  assignedManagerId: { type: DataTypes.STRING, allowNull: true },
  requiredApproverRole: { type: DataTypes.STRING(20), allowNull: true },
  finalApproverId: { type: DataTypes.STRING, allowNull: true },
  title: { type: DataTypes.STRING(200), allowNull: false },
  category: { type: DataTypes.STRING(30), allowNull: false },
  amountPaise: { type: DataTypes.BIGINT, allowNull: false },
  currency: { type: DataTypes.STRING(3), allowNull: false, defaultValue: 'INR' },
  spendDate: { type: DataTypes.DATEONLY, allowNull: false },
  merchantName: { type: DataTypes.STRING(200), allowNull: false },
  isBillableToClient: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  descriptionNotes: { type: DataTypes.TEXT, allowNull: true },
  justification: { type: DataTypes.TEXT, allowNull: true },
  receiptId: { type: DataTypes.UUID, allowNull: true },
  receiptHash: { type: DataTypes.STRING(64), allowNull: true },
  policyStatus: { type: DataTypes.STRING(40), allowNull: false, defaultValue: 'PASS' },
  policyFlags: { type: DataTypes.JSON, allowNull: false, defaultValue: [] },
  status: { type: DataTypes.STRING(40), allowNull: false, defaultValue: 'DRAFT' },
  needsInfoTier: { type: DataTypes.STRING(20), allowNull: true },
  needsInfoById: { type: DataTypes.STRING, allowNull: true },
  managerVerifiedById: { type: DataTypes.STRING, allowNull: true },
  managerVerifiedAt: { type: DataTypes.DATE, allowNull: true },
  rejectionOrQueryReason: { type: DataTypes.TEXT, allowNull: true },
  version: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
  submittedAt: { type: DataTypes.DATE, allowNull: true },
  approvedAt: { type: DataTypes.DATE, allowNull: true },
  lastReminderAt: { type: DataTypes.DATE, allowNull: true },
  escalatedAt: { type: DataTypes.DATE, allowNull: true },
  budgetPostedAt: { type: DataTypes.DATE, allowNull: true }
}, { tableName: 'expense_claims', indexes: [
  { fields: ['workspaceId', 'status'] }, { fields: ['claimantId', 'createdAt'] },
  { fields: ['projectId', 'status'] }, { fields: ['assignedManagerId', 'status'] },
  { fields: ['receiptHash'] }
] });

const ExpenseAuditEvent = sequelize.define('ExpenseAuditEvent', {
  id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
  expenseClaimId: { type: DataTypes.UUID, allowNull: false, references: { model: 'expense_claims', key: 'id' } },
  actorId: { type: DataTypes.STRING, allowNull: true },
  actorRole: { type: DataTypes.STRING(20), allowNull: false },
  action: { type: DataTypes.STRING(40), allowNull: false },
  previousStatus: { type: DataTypes.STRING(40), allowNull: true },
  newStatus: { type: DataTypes.STRING(40), allowNull: false },
  comments: { type: DataTypes.TEXT, allowNull: true },
  createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW }
}, { tableName: 'expense_audit_logs', timestamps: false, indexes: [{ fields: ['expenseClaimId', 'createdAt'] }] });

const ExpenseReceipt = sequelize.define('ExpenseReceipt', {
  id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
  expenseClaimId: { type: DataTypes.UUID, allowNull: false, references: { model: 'expense_claims', key: 'id' } },
  ownerId: { type: DataTypes.STRING, allowNull: false },
  projectId: { type: DataTypes.STRING, allowNull: false },
  originalName: { type: DataTypes.STRING(255), allowNull: false },
  mimeType: { type: DataTypes.STRING(60), allowNull: false },
  size: { type: DataTypes.INTEGER, allowNull: false },
  sha256: { type: DataTypes.STRING(64), allowNull: false },
  content: { type: DataTypes.BLOB, allowNull: false }
}, { tableName: 'expense_receipts', defaultScope: { attributes: { exclude: ['content'] } }, indexes: [{ fields: ['expenseClaimId'] }, { fields: ['sha256'] }] });

const ExpenseBudget = sequelize.define('ExpenseBudget', {
  projectId: { type: DataTypes.STRING, primaryKey: true, references: { model: 'projects', key: 'id' } },
  limitPaise: { type: DataTypes.BIGINT, allowNull: true },
  postedPaise: { type: DataTypes.BIGINT, allowNull: false, defaultValue: 0 }
}, { tableName: 'expense_budgets' });

const ExpensePolicy = sequelize.define('ExpensePolicy', {
  workspaceId: { type: DataTypes.UUID, primaryKey: true, references: { model: 'workspaces', key: 'id' } },
  categoryCapsPaise: { type: DataTypes.JSON, allowNull: false, defaultValue: { FOOD: 150000, LODGING: 600000 } },
  receiptThresholdPaise: { type: DataTypes.BIGINT, allowNull: false, defaultValue: 50000 },
  lateDays: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 60 },
  reminderHours: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 48 },
  escalationHours: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 96 }
}, { tableName: 'expense_policies' });

const ExpenseDelegation = sequelize.define('ExpenseDelegation', {
  id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
  workspaceId: { type: DataTypes.UUID, allowNull: false },
  executiveId: { type: DataTypes.STRING, allowNull: false },
  delegateId: { type: DataTypes.STRING, allowNull: false },
  startsAt: { type: DataTypes.DATE, allowNull: false },
  endsAt: { type: DataTypes.DATE, allowNull: false },
  active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true }
}, { tableName: 'expense_delegations', indexes: [{ fields: ['workspaceId', 'delegateId', 'active'] }] });

const ExpenseCounter = sequelize.define('ExpenseCounter', {
  year: { type: DataTypes.INTEGER, primaryKey: true },
  nextNumber: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 }
}, { tableName: 'expense_counters', timestamps: false });

module.exports = { ExpenseClaim, ExpenseAuditEvent, ExpenseReceipt, ExpenseBudget, ExpensePolicy, ExpenseDelegation, ExpenseCounter };
