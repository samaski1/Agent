const sequelize = require('../config/database');
const User = require('./User');
const Project = require('./Project');
const Milestone = require('./Milestone');
const Task = require('./Task');
const Dependency = require('./Dependency');
const Risk = require('./Risk');
const Escalation = require('./Escalation');
const BudgetAllocation = require('./BudgetAllocation');
const TaskCompletionHistory = require('./TaskCompletionHistory');
const Notification = require('./Notification');
const ActivityFeed = require('./ActivityFeed');
const AuditLog = require('./AuditLog');
const KnowledgeArticle = require('./KnowledgeArticle');
const Vendor = require('./Vendor');
const ChangeRequest = require('./ChangeRequest');
const Meeting = require('./Meeting');
const DailyPlanItem = require('./DailyPlanItem');
const ActivityRequest = require('./ActivityRequest');

// New Models for Advanced Governance
const Assumption = require('./Assumption');
const Issue = require('./Issue');
const Program = require('./Program');
const Benefit = require('./Benefit');
const Document = require('./Document');
const DocumentVersion = require('./DocumentVersion');
const Contract = require('./Contract');
const Session = require('./Session');
const Message = require('./Message');
const EmailVerification = require('./EmailVerification');
const PasswordResetToken = require('./PasswordResetToken');

// --- Associations ---

Session.hasMany(Message, { foreignKey: 'sessionId', as: 'messages', onDelete: 'CASCADE' });
Message.belongsTo(Session, { foreignKey: 'sessionId', as: 'session' });

// Project - Milestone
Project.hasMany(Milestone, { foreignKey: 'projectId', as: 'milestoneList', onDelete: 'CASCADE' });
Milestone.belongsTo(Project, { foreignKey: 'projectId', as: 'project' });

// Project - Task
Project.hasMany(Task, { foreignKey: 'projectId', as: 'taskList', onDelete: 'CASCADE' });
Task.belongsTo(Project, { foreignKey: 'projectId', as: 'project' });

// User - Task
User.hasMany(Task, { foreignKey: 'assigneeId', as: 'tasks', onDelete: 'SET NULL' });
Task.belongsTo(User, { foreignKey: 'assigneeId', as: 'assignee' });

// Project - Risk
Project.hasMany(Risk, { foreignKey: 'projectId', as: 'riskList', onDelete: 'CASCADE' });
Risk.belongsTo(Project, { foreignKey: 'projectId', as: 'project' });

// User - Risk
User.hasMany(Risk, { foreignKey: 'ownerId', as: 'risks', onDelete: 'SET NULL' });
Risk.belongsTo(User, { foreignKey: 'ownerId', as: 'owner' });

// Project - Escalation
Project.hasMany(Escalation, { foreignKey: 'projectId', as: 'escalationList', onDelete: 'CASCADE' });
Escalation.belongsTo(Project, { foreignKey: 'projectId', as: 'project' });

// User - Escalation
User.hasMany(Escalation, { foreignKey: 'raisedById', as: 'raisedEscalations', onDelete: 'SET NULL' });
Escalation.belongsTo(User, { foreignKey: 'raisedById', as: 'raisedBy' });

User.hasMany(Escalation, { foreignKey: 'assignedToId', as: 'assignedEscalations', onDelete: 'SET NULL' });
Escalation.belongsTo(User, { foreignKey: 'assignedToId', as: 'assignedTo' });

// Project - BudgetAllocation
Project.hasOne(BudgetAllocation, { foreignKey: 'projectId', as: 'budgetAllocation', onDelete: 'CASCADE' });
BudgetAllocation.belongsTo(Project, { foreignKey: 'projectId', as: 'project' });

// Project - ChangeRequest
Project.hasMany(ChangeRequest, { foreignKey: 'projectId', as: 'changeRequests', onDelete: 'CASCADE' });
ChangeRequest.belongsTo(Project, { foreignKey: 'projectId', as: 'project' });

// User - DailyPlanItem
User.hasMany(DailyPlanItem, { foreignKey: 'userId', as: 'dailyPlanItems', onDelete: 'CASCADE' });
DailyPlanItem.belongsTo(User, { foreignKey: 'userId', as: 'user' });

// User - ActivityRequest
User.hasMany(ActivityRequest, { foreignKey: 'requestedBy', as: 'activityRequests', onDelete: 'SET NULL' });
ActivityRequest.belongsTo(User, { foreignKey: 'requestedBy', as: 'requester' });

// Dependency relations
Dependency.belongsTo(Task, { foreignKey: 'fromTaskId', as: 'fromTask', onDelete: 'CASCADE' });
Dependency.belongsTo(Task, { foreignKey: 'toTaskId', as: 'toTask', onDelete: 'CASCADE' });

// Program - Project
Program.hasMany(Project, { foreignKey: 'programId', as: 'projects', onDelete: 'SET NULL' });
Project.belongsTo(Program, { foreignKey: 'programId', as: 'program' });

// Project - Assumption
Project.hasMany(Assumption, { foreignKey: 'projectId', as: 'assumptions', onDelete: 'CASCADE' });
Assumption.belongsTo(Project, { foreignKey: 'projectId', as: 'project' });

// Project - Issue
Project.hasMany(Issue, { foreignKey: 'projectId', as: 'issues', onDelete: 'CASCADE' });
Issue.belongsTo(Project, { foreignKey: 'projectId', as: 'project' });

// Project - Benefit
Project.hasMany(Benefit, { foreignKey: 'projectId', as: 'benefits', onDelete: 'CASCADE' });
Benefit.belongsTo(Project, { foreignKey: 'projectId', as: 'project' });

// Project - Document
Project.hasMany(Document, { foreignKey: 'projectId', as: 'documents', onDelete: 'CASCADE' });
Document.belongsTo(Project, { foreignKey: 'projectId', as: 'project' });

// Document - DocumentVersion
Document.hasMany(DocumentVersion, { foreignKey: 'documentId', as: 'versions', onDelete: 'CASCADE' });
DocumentVersion.belongsTo(Document, { foreignKey: 'documentId', as: 'document' });

// Vendor - Contract
Vendor.hasMany(Contract, { foreignKey: 'vendorId', as: 'contracts', onDelete: 'CASCADE' });
Contract.belongsTo(Vendor, { foreignKey: 'vendorId', as: 'vendor' });

// Project - Contract
Project.hasMany(Contract, { foreignKey: 'projectId', as: 'contracts', onDelete: 'CASCADE' });
Contract.belongsTo(Project, { foreignKey: 'projectId', as: 'project' });

// User - Auth Tokens
User.hasMany(EmailVerification, { foreignKey: 'userId', as: 'emailVerifications', onDelete: 'CASCADE' });
EmailVerification.belongsTo(User, { foreignKey: 'userId', as: 'user' });

User.hasMany(PasswordResetToken, { foreignKey: 'userId', as: 'passwordResetTokens', onDelete: 'CASCADE' });
PasswordResetToken.belongsTo(User, { foreignKey: 'userId', as: 'user' });

module.exports = {
  sequelize,
  User,
  Project,
  Milestone,
  Task,
  Dependency,
  Risk,
  Escalation,
  BudgetAllocation,
  TaskCompletionHistory,
  Notification,
  ActivityFeed,
  AuditLog,
  KnowledgeArticle,
  Vendor,
  ChangeRequest,
  Meeting,
  DailyPlanItem,
  ActivityRequest,
  Assumption,
  Issue,
  Program,
  Benefit,
  Document,
  DocumentVersion,
  Contract,
  Session,
  Message,
  EmailVerification,
  PasswordResetToken
};
