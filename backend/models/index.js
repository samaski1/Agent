const sequelize = require('../config/database');
const User = require('./User');
const EmployeeIdClaim = require('./EmployeeIdClaim');
const Upload = require('./Upload');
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
const AccessRequest = require('./AccessRequest');
const LoginTransaction = require('./LoginTransaction');
const AuthSession = require('./AuthSession');
const AuditLogRecord = require('./AuditLogRecord');
const ProjectReview = require('./ProjectReview');
const ReviewRecommendation = require('./ReviewRecommendation');
const RecommendationStatusLog = require('./RecommendationStatusLog');
const TaskReviewEvent = require('./TaskReviewEvent');
const TaskDelayReport = require('./TaskDelayReport');
const { ExpenseClaim, ExpenseAuditEvent, ExpenseReceipt, ExpenseBudget, ExpensePolicy, ExpenseDelegation, ExpenseCounter } = require('./Expense');
const { BillingTerms, BillingTimeCharge, BillingDocument, BilledSource, BillingEvent, BillingAllocation, ExtraExpenditure, BillingPayment } = require('./Billing');
const { LeaveRequest, LeaveEvent, LeaveMonthPlan, WorkspaceHoliday } = require('./LeavePlanning');

// Workspace Management Models
const Workspace = require('./Workspace');
const WorkspaceMember = require('./WorkspaceMember');
const WorkspaceAccessRequest = require('./WorkspaceAccessRequest');
const WorkspaceActivity = require('./WorkspaceActivity');
const WorkspaceInvite = require('./WorkspaceInvite');
const WorkspaceOneDriveLink = require('./WorkspaceOneDriveLink');
const PmoAction = require('./PmoAction');
const PmoActionEvent = require('./PmoActionEvent');
const PmoPolicy = require('./PmoPolicy');
const PmoReport = require('./PmoReport');
const ExternalDelivery = require('./ExternalDelivery');
const { OutlookIntake, OutlookSyncState } = require('./OutlookIntake');
const OutlookIntakeCopy = require('./OutlookIntakeCopy');
const { Skill, TaskType, TaskSkill, TimeEntry, OrgLeave, OrgLeaveImport, TaskSuggestion, AssignmentDecision } = require('./ForecastData');

PmoAction.hasMany(PmoActionEvent, { foreignKey: 'actionId', as: 'events', onDelete: 'CASCADE' });
PmoActionEvent.belongsTo(PmoAction, { foreignKey: 'actionId' });

// --- Associations ---

Session.hasMany(Message, { foreignKey: 'sessionId', as: 'messages', onDelete: 'CASCADE' });
Message.belongsTo(Session, { foreignKey: 'sessionId', as: 'session' });

// Project - Milestone
User.hasMany(AuthSession, { foreignKey: 'user_id', as: 'sessions', onDelete: 'CASCADE' });
AuthSession.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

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

// --- Workspace Associations ---
// Workspace - Creator (User)
Workspace.belongsTo(User, { foreignKey: 'created_by', as: 'creator' });
User.hasMany(Workspace, { foreignKey: 'created_by', as: 'createdWorkspaces' });

// Workspace - Project
Workspace.hasMany(Project, { foreignKey: 'workspace_id', as: 'projects', onDelete: 'RESTRICT' });
Project.belongsTo(Workspace, { foreignKey: 'workspace_id', as: 'workspace', onDelete: 'RESTRICT' });
Project.hasMany(ProjectReview, { foreignKey: 'project_id', as: 'postProjectReviews', onDelete: 'RESTRICT' });
ProjectReview.belongsTo(Project, { foreignKey: 'project_id' });
ProjectReview.hasMany(ReviewRecommendation, { foreignKey: 'review_id', as: 'recommendations', onDelete: 'RESTRICT' });
ReviewRecommendation.belongsTo(ProjectReview, { foreignKey: 'review_id' });
ReviewRecommendation.hasMany(RecommendationStatusLog, { foreignKey: 'recommendation_id', as: 'statusLog', onDelete: 'RESTRICT' });
RecommendationStatusLog.belongsTo(ReviewRecommendation, { foreignKey: 'recommendation_id' });

// Workspace - WorkspaceMember
Workspace.hasMany(WorkspaceMember, { foreignKey: 'workspace_id', as: 'members', onDelete: 'CASCADE' });
WorkspaceMember.belongsTo(Workspace, { foreignKey: 'workspace_id', as: 'workspace' });

// User - WorkspaceMember
User.hasMany(WorkspaceMember, { foreignKey: 'user_id', as: 'workspaceMemberships', onDelete: 'CASCADE' });
WorkspaceMember.belongsTo(User, { foreignKey: 'user_id', as: 'user' });

// Workspace - User (Through WorkspaceMember)
Workspace.belongsToMany(User, { through: WorkspaceMember, foreignKey: 'workspace_id', otherKey: 'user_id', as: 'users' });
User.belongsToMany(Workspace, { through: WorkspaceMember, foreignKey: 'user_id', otherKey: 'workspace_id', as: 'workspaces' });

// Workspace - WorkspaceAccessRequest
Workspace.hasMany(WorkspaceAccessRequest, { foreignKey: 'workspace_id', as: 'accessRequests', onDelete: 'CASCADE' });
WorkspaceAccessRequest.belongsTo(Workspace, { foreignKey: 'workspace_id', as: 'workspace' });

// User - WorkspaceAccessRequest (Requester / User)
User.hasMany(WorkspaceAccessRequest, { foreignKey: 'user_id', as: 'workspaceAccessRequests', onDelete: 'CASCADE' });
WorkspaceAccessRequest.belongsTo(User, { foreignKey: 'user_id', as: 'user' });
WorkspaceAccessRequest.belongsTo(User, { foreignKey: 'user_id', as: 'requester' });

// User - WorkspaceAccessRequest (Reviewer)
WorkspaceAccessRequest.belongsTo(User, { foreignKey: 'reviewed_by', as: 'reviewer' });

// Workspace - WorkspaceActivity
Workspace.hasMany(WorkspaceActivity, { foreignKey: 'workspace_id', as: 'activities', onDelete: 'CASCADE' });
WorkspaceActivity.belongsTo(Workspace, { foreignKey: 'workspace_id', as: 'workspace' });

// User - WorkspaceActivity (Actor / User)
User.hasMany(WorkspaceActivity, { foreignKey: 'user_id', as: 'workspaceActivities', onDelete: 'CASCADE' });
WorkspaceActivity.belongsTo(User, { foreignKey: 'user_id', as: 'user' });
WorkspaceActivity.belongsTo(User, { foreignKey: 'user_id', as: 'actor' });

// Workspace - WorkspaceInvite
Workspace.hasMany(WorkspaceInvite, { foreignKey: 'workspace_id', as: 'invites', onDelete: 'CASCADE' });
WorkspaceInvite.belongsTo(Workspace, { foreignKey: 'workspace_id', as: 'workspace' });

// User - WorkspaceInvite (Inviter)
User.hasMany(WorkspaceInvite, { foreignKey: 'invited_by', as: 'sentWorkspaceInvites', onDelete: 'CASCADE' });
WorkspaceInvite.belongsTo(User, { foreignKey: 'invited_by', as: 'inviter' });

module.exports = {
  sequelize,
  Upload,
  User,
  EmployeeIdClaim,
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
  PasswordResetToken,
  AccessRequest,
  LoginTransaction,
  AuthSession,
  AuditLogRecord,
  ProjectReview,
  ReviewRecommendation,
  RecommendationStatusLog,
  TaskReviewEvent,
  TaskDelayReport,
  ExpenseClaim,
  ExpenseAuditEvent,
  ExpenseReceipt,
  ExpenseBudget,
  ExpensePolicy,
  ExpenseDelegation,
  ExpenseCounter,
  BillingTerms,
  BillingTimeCharge,
  BillingDocument,
  BilledSource,
  BillingEvent,
  BillingAllocation,
  ExtraExpenditure,
  BillingPayment,
  LeaveRequest,
  LeaveEvent,
  LeaveMonthPlan,
  WorkspaceHoliday,
  Workspace,
  WorkspaceMember,
  WorkspaceAccessRequest,
  WorkspaceActivity,
  WorkspaceInvite,
  WorkspaceOneDriveLink,
  PmoAction,
  PmoActionEvent,
  PmoPolicy,
  PmoReport,
  ExternalDelivery,
  OutlookIntake,
  OutlookIntakeCopy,
  OutlookSyncState,
  Skill,
  TaskType,
  TaskSkill,
  TimeEntry,
  OrgLeave,
  OrgLeaveImport,
  TaskSuggestion,
  AssignmentDecision
};
