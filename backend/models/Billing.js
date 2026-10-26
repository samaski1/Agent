const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const BillingTerms = sequelize.define('BillingTerms', {
  id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
  projectId: { type: DataTypes.STRING, allowNull: false },
  version: { type: DataTypes.INTEGER, allowNull: false },
  status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'PENDING' },
  contractType: { type: DataTypes.STRING(20), allowNull: false },
  contractValuePaise: { type: DataTypes.BIGINT, allowNull: false, defaultValue: 0 },
  wbsCode: { type: DataTypes.STRING(40), allowNull: true },
  costCenterCode: { type: DataTypes.STRING(40), allowNull: true },
  levels: { type: DataTypes.JSON, allowNull: false, defaultValue: [] },
  submittedById: { type: DataTypes.STRING, allowNull: false },
  decidedById: { type: DataTypes.STRING, allowNull: true },
  decidedAt: { type: DataTypes.DATE, allowNull: true },
  decisionReason: { type: DataTypes.TEXT, allowNull: true }
}, { tableName: 'billing_terms', indexes: [{ unique: true, fields: ['projectId', 'version'] }, { fields: ['projectId', 'status'] }] });

const BillingTimeCharge = sequelize.define('BillingTimeCharge', {
  timeEntryId: { type: DataTypes.UUID, primaryKey: true },
  projectId: { type: DataTypes.STRING, allowNull: false },
  termsId: { type: DataTypes.UUID, allowNull: false },
  userId: { type: DataTypes.STRING, allowNull: false },
  levelCode: { type: DataTypes.STRING(20), allowNull: false },
  wbsCode: { type: DataTypes.STRING(40), allowNull: true },
  hours: { type: DataTypes.DECIMAL(5, 2), allowNull: false },
  listRatePaise: { type: DataTypes.BIGINT, allowNull: false },
  discountBps: { type: DataTypes.INTEGER, allowNull: false },
  billRatePaise: { type: DataTypes.BIGINT, allowNull: false },
  costRatePaise: { type: DataTypes.BIGINT, allowNull: false },
  billAmountPaise: { type: DataTypes.BIGINT, allowNull: false },
  costAmountPaise: { type: DataTypes.BIGINT, allowNull: false },
  approvedById: { type: DataTypes.STRING, allowNull: false },
  approvedAt: { type: DataTypes.DATE, allowNull: false },
  billingDocumentId: { type: DataTypes.UUID, allowNull: true }
}, { tableName: 'billing_time_charges', indexes: [{ fields: ['projectId', 'billingDocumentId'] }] });

const BillingDocument = sequelize.define('BillingDocument', {
  id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
  projectId: { type: DataTypes.STRING, allowNull: false },
  termsId: { type: DataTypes.UUID, allowNull: false },
  status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'DRAFT' },
  periodMonth: { type: DataTypes.STRING(7), allowNull: true },
  lines: { type: DataTypes.JSON, allowNull: false, defaultValue: [] },
  totalPaise: { type: DataTypes.BIGINT, allowNull: false },
  preparedById: { type: DataTypes.STRING, allowNull: false },
  submittedAt: { type: DataTypes.DATE, allowNull: true },
  approvedById: { type: DataTypes.STRING, allowNull: true },
  approvedAt: { type: DataTypes.DATE, allowNull: true },
  invoiceReference: { type: DataTypes.STRING(100), allowNull: true, unique: true },
  externalInvoiceTotalPaise: { type: DataTypes.BIGINT, allowNull: true },
  issuedAt: { type: DataTypes.DATE, allowNull: true },
  paymentReference: { type: DataTypes.STRING(100), allowNull: true },
  paidAt: { type: DataTypes.DATE, allowNull: true }
}, { tableName: 'billing_documents', indexes: [{ fields: ['projectId', 'status'] }] });

const BilledSource = sequelize.define('BilledSource', {
  id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
  documentId: { type: DataTypes.UUID, allowNull: false },
  projectId: { type: DataTypes.STRING, allowNull: false },
  sourceType: { type: DataTypes.STRING(20), allowNull: false },
  sourceId: { type: DataTypes.STRING, allowNull: false },
  amountPaise: { type: DataTypes.BIGINT, allowNull: false }
}, { tableName: 'billed_sources', indexes: [{ unique: true, fields: ['sourceType', 'sourceId'] }, { fields: ['projectId'] }] });

const BillingEvent = sequelize.define('BillingEvent', {
  id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
  projectId: { type: DataTypes.STRING, allowNull: false },
  entityType: { type: DataTypes.STRING(30), allowNull: false },
  entityId: { type: DataTypes.STRING, allowNull: false },
  action: { type: DataTypes.STRING(40), allowNull: false },
  actorId: { type: DataTypes.STRING, allowNull: false },
  detail: { type: DataTypes.JSON, allowNull: false, defaultValue: {} }
}, { tableName: 'billing_events', updatedAt: false, indexes: [{ fields: ['projectId', 'createdAt'] }] });

const BillingAllocation = sequelize.define('BillingAllocation', {
  id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
  projectId: { type: DataTypes.STRING, allowNull: false },
  workspaceId: { type: DataTypes.UUID, allowNull: false },
  userId: { type: DataTypes.STRING, allowNull: false },
  month: { type: DataTypes.STRING(7), allowNull: false },
  status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'DRAFT' },
  dailyHours: { type: DataTypes.JSON, allowNull: false, defaultValue: {} },
  termsId: { type: DataTypes.UUID, allowNull: false },
  levelCode: { type: DataTypes.STRING(20), allowNull: false },
  wbsCode: { type: DataTypes.STRING(40), allowNull: false },
  netRatePaise: { type: DataTypes.BIGINT, allowNull: false },
  costRatePaise: { type: DataTypes.BIGINT, allowNull: false },
  note: { type: DataTypes.STRING(500), allowNull: true },
  updatedById: { type: DataTypes.STRING, allowNull: false },
  confirmedById: { type: DataTypes.STRING, allowNull: true },
  confirmedAt: { type: DataTypes.DATE, allowNull: true }
}, { tableName: 'billing_allocations', indexes: [
  { unique: true, fields: ['projectId', 'userId', 'month'] },
  { fields: ['userId', 'month', 'status'] },
  { fields: ['workspaceId', 'month'] }
] });

const ExtraExpenditure = sequelize.define('ExtraExpenditure', {
  id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
  projectId: { type: DataTypes.STRING, allowNull: false },
  spendDate: { type: DataTypes.DATEONLY, allowNull: false },
  category: { type: DataTypes.STRING(60), allowNull: false },
  description: { type: DataTypes.STRING(500), allowNull: false },
  amountPaise: { type: DataTypes.BIGINT, allowNull: false },
  reference: { type: DataTypes.STRING(120), allowNull: true },
  evidence: { type: DataTypes.STRING(500), allowNull: true },
  postedById: { type: DataTypes.STRING, allowNull: false },
  reversedAt: { type: DataTypes.DATE, allowNull: true },
  reversedById: { type: DataTypes.STRING, allowNull: true },
  reversalReason: { type: DataTypes.STRING(500), allowNull: true }
}, { tableName: 'extra_expenditures', indexes: [{ fields: ['projectId', 'spendDate'] }, { unique: true, fields: ['projectId', 'reference'] }] });

const BillingPayment = sequelize.define('BillingPayment', {
  id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
  documentId: { type: DataTypes.UUID, allowNull: false },
  projectId: { type: DataTypes.STRING, allowNull: false },
  paidDate: { type: DataTypes.DATEONLY, allowNull: false },
  amountPaise: { type: DataTypes.BIGINT, allowNull: false },
  reference: { type: DataTypes.STRING(120), allowNull: false },
  recordedById: { type: DataTypes.STRING, allowNull: false },
  reversedAt: { type: DataTypes.DATE, allowNull: true },
  reversedById: { type: DataTypes.STRING, allowNull: true },
  reversalReason: { type: DataTypes.STRING(500), allowNull: true }
}, { tableName: 'billing_payments', indexes: [{ fields: ['documentId', 'paidDate'] }, { unique: true, fields: ['projectId', 'reference'] }] });

module.exports = { BillingTerms, BillingTimeCharge, BillingDocument, BilledSource, BillingEvent, BillingAllocation, ExtraExpenditure, BillingPayment };
