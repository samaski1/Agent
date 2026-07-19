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

// --- Associations ---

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
  ActivityRequest
};
