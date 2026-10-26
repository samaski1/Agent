const router = require('express').Router();
const { randomUUID } = require('crypto');
const { Op, Transaction } = require('sequelize');
const { verifyToken, requireRole } = require('../middleware/auth');
const { Workspace, WorkspaceMember, User, Project, Task, Dependency, PmoAction, PmoActionEvent, TaskReviewEvent, Escalation, Notification, AuditLog, sequelize } = require('../models/index');
const { httpError } = require('../services/workspaceScope');
const { serialized } = require('../services/transactions');
const { complete, dateKey } = require('../services/pmoDates');
const { loadOperationalData, buildOperationalDashboard, assertNoFinancialFields } = require('../services/pmoDashboard');

const handle = fn => async (req, res) => {
  try { await fn(req, res); }
  catch (error) { res.status(error.status || 500).json({ error: error.status ? error.message : 'PMO dashboard request failed.' }); }
};
// Apply dashboard authorization only to dashboard endpoints. This router is
// mounted ahead of the shared /api/pmo router, so a router-wide role check
// would reject unrelated planning and report requests before they reach it.
const pmoOnly = [verifyToken, requireRole('PMO')];

async function dashboard(req) {
  const data = await loadOperationalData(req.user, req.query.workspaceId || null);
  const result = buildOperationalDashboard(data);
  assertNoFinancialFields(result);
  return result;
}
for (const [path, key] of [
  ['/dashboard', null], ['/overview-kpis', 'overviewKpis'], ['/projects-status', 'projectsStatus'],
  ['/workload-heatmap', 'workloadHeatmap'], ['/overdue-and-silent-failures', 'overdueAndSilentFailures'],
  ['/bottlenecks', 'bottlenecks'], ['/escalations', 'escalations'], ['/team-performance', 'teamPerformance']
]) router.get(path, ...pmoOnly, handle(async (req, res) => {
  const result = await dashboard(req);
  res.json(key ? { meta: result.meta, data: result[key] } : result);
}));

router.post('/actions/execute-recovery', ...pmoOnly, handle(async (req, res) => {
  const { actionId, taskId, type, targetUserId, expectedUpdatedAt, expectedStatus, requestId, reason } = req.body || {};
  if (!['reassign', 'rebalance', 'start-parallel-work', 'resolve-blocker', 'escalate-leadership'].includes(type)) throw httpError(400, 'Choose a supported recovery action.');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(requestId || ''))) throw httpError(400, 'Provide a unique request ID.');
  if (!expectedUpdatedAt || !expectedStatus || typeof reason !== 'string' || reason.trim().length < 10 || reason.length > 2000) throw httpError(400, 'Provide the task or action version and a reason of 10 to 2000 characters.');
  if (!actionId && (!taskId || !['reassign', 'rebalance', 'start-parallel-work'].includes(type))) throw httpError(400, 'This recovery requires an existing PMO action.');
  const result = await serialized(() => sequelize.transaction({ type: Transaction.TYPES.IMMEDIATE }, async tx => {
    const prior = await PmoActionEvent.findByPk(requestId, { transaction: tx });
    if (prior) {
      if ((actionId && prior.actionId !== actionId) || prior.type !== type || prior.data?.taskId !== (taskId || prior.data?.taskId) || prior.data?.targetUserId !== (targetUserId || null) || prior.note !== reason.trim()) throw httpError(409, 'Request ID was already used for another action.');
      return { alreadyApplied: true, actionId: prior.actionId };
    }
    let action = actionId && await PmoAction.findByPk(actionId, { transaction: tx, lock: tx.LOCK.UPDATE });
    if (actionId && (!action || action.status === 'Resolved')) throw httpError(404, 'Active PMO action not found.');
    if (action && (action.status !== expectedStatus || new Date(action.updatedAt).getTime() !== new Date(expectedUpdatedAt).getTime())) throw httpError(409, 'This PMO action changed. Refresh before applying a recovery.');
    const task = await Task.findByPk(taskId || action.taskId, { transaction: tx, lock: tx.LOCK.UPDATE });
    if (!task || action && action.taskId !== task.id) throw httpError(400, 'This recovery must target the action task.');
    if (!action && (task.status !== expectedStatus || new Date(task.updatedAt).getTime() !== new Date(expectedUpdatedAt).getTime())) throw httpError(409, 'This task changed. Refresh before applying a recovery.');
    const project = await Project.findByPk(task.projectId, { transaction: tx, lock: tx.LOCK.UPDATE });
    if (!project || complete(project.status) || action && project.workspace_id !== action.workspace_id) throw httpError(409, 'This project is closed or outside the action workspace.');
    const workspace = await Workspace.findByPk(project.workspace_id, { transaction: tx });
    if (!workspace || workspace.status !== 'active') throw httpError(404, 'Active workspace not found.');
    if (!action) {
      const fingerprint = workspace.id + ':dashboard_recovery:' + task.id;
      [action] = await PmoAction.findOrCreate({ where: { fingerprint }, defaults: { workspace_id: workspace.id, projectId: project.id, taskId: task.id, sourceType: 'task', sourceId: task.id, rule: 'dashboard_recovery', title: 'PMO recovery: ' + task.title, severity: 'Medium', ownerId: task.assigneeId, nextAction: 'Review operational recovery.', firstDetectedAt: new Date(), lastDetectedAt: new Date() }, transaction: tx });
      if (action.status === 'Resolved') throw httpError(409, 'This task recovery was closed. Refresh before applying a new action.');
    }
    const note = reason.trim();
    let recipientId = null;
    if (type === 'reassign' || type === 'rebalance') {
      const member = await WorkspaceMember.findOne({ where: { workspace_id: workspace.id, user_id: targetUserId, status: 'active' }, transaction: tx });
      const person = targetUserId && await User.findByPk(targetUserId, { transaction: tx, lock: tx.LOCK.UPDATE });
      if (!member || !person || person.status !== 'active' || person.available === false || task.assigneeId === targetUserId) throw httpError(400, 'Choose another active, available workspace member.');
      const snapshot = buildOperationalDashboard(await loadOperationalData(req.user, workspace.id));
      const suggestion = snapshot.overdueAndSilentFailures.find(item => item.taskId === task.id)?.bestFitReplacement || snapshot.workloadHeatmap.proposals.find(item => item.taskId === task.id)?.replacement;
      if (!suggestion || suggestion.userId !== targetUserId) throw httpError(409, 'The replacement is no longer the best available skill and capacity match. Refresh the proposal.');
      await task.update({ assigneeId: targetUserId, reassignmentCount: Number(task.reassignmentCount || 0) + 1, lastActivityAt: new Date().toISOString() }, { transaction: tx });
      recipientId = targetUserId;
    } else if (type === 'start-parallel-work') {
      if (project.baselineCapturedAt) throw httpError(409, 'Use Change Control to revise a baselined schedule.');
      if (!['Backlog', 'To Do'].includes(task.status) || task.plannedStart && task.plannedStart <= dateKey(new Date(), workspace.timezone)) throw httpError(409, 'Only work planned for a later date can be pulled forward.');
      const links = await Dependency.findAll({ where: { toTaskId: task.id, status: 'Active' }, transaction: tx });
      const prerequisites = await Task.findAll({ where: { id: { [Op.in]: [...new Set([...(task.dependsOn || []), ...links.map(item => item.fromTaskId)])] } }, transaction: tx });
      if (prerequisites.some(item => !complete(item.status))) throw httpError(409, 'Complete prerequisites before starting this task.');
      await task.update({ plannedStart: dateKey(new Date(), workspace.timezone), lastActivityAt: new Date().toISOString() }, { transaction: tx });
      recipientId = task.assigneeId;
    } else if (type === 'resolve-blocker') {
      if (task.status !== 'Blocked' || task.blocked_cause !== 'dependency') throw httpError(409, 'Only a dependency-blocked task can be cleared this way.');
      const links = await Dependency.findAll({ where: { toTaskId: task.id, status: 'Active' }, transaction: tx });
      const ids = [...new Set([...(task.dependsOn || []), ...links.map(item => item.fromTaskId)])];
      const prerequisites = await Task.findAll({ where: { id: { [Op.in]: ids } }, transaction: tx });
      if (prerequisites.length !== ids.length || prerequisites.some(item => !complete(item.status))) throw httpError(409, 'A prerequisite is still open.');
      await task.update({ status: 'To Do', blocked_cause: null, delayReason: null, lastActivityAt: new Date().toISOString() }, { transaction: tx });
      await TaskReviewEvent.create({ task_id: task.id, project_id: project.id, event_type: 'status_change', from_status: 'Blocked', to_status: 'To Do', blocked_cause: 'dependency', reason: note, changed_by: req.user.id, occurred_at: new Date() }, { transaction: tx });
      recipientId = task.assigneeId;
    } else {
      const leaders = await WorkspaceMember.findAll({ where: { workspace_id: workspace.id, status: 'active' }, attributes: ['user_id'], transaction: tx });
      const users = await User.findAll({ where: { id: { [Op.in]: leaders.map(row => row.user_id) }, status: 'active', role: { [Op.in]: ['leadership', 'Leadership'] } }, transaction: tx });
      if (!users.length) throw httpError(409, 'Assign an active Leadership member to this workspace first.');
      recipientId = users[0].id;
      const escalation = action.escalationId && await Escalation.findByPk(action.escalationId, { transaction: tx });
      if (escalation) await escalation.update({ level: 'Leadership', assignedToId: recipientId, detail: note }, { transaction: tx });
      else {
        const created = await Escalation.create({ id: 'pmo_dashboard_' + randomUUID(), projectId: project.id, title: action.title, detail: note, level: 'Leadership', status: 'Open', raisedById: req.user.id, assignedToId: recipientId, priority: action.severity, raisedDate: dateKey(new Date(), workspace.timezone) }, { transaction: tx });
        await action.update({ escalationId: created.id }, { transaction: tx });
      }
      await action.update({ escalatedAt: new Date(), escalationStage: 4, stageChangedAt: new Date() }, { transaction: tx });
    }
    await action.update({ status: 'Acknowledged', nextAction: note, nextFollowUpAt: new Date(Date.now() + 86400000) }, { transaction: tx });
    await PmoActionEvent.create({ id: requestId, actionId: action.id, userId: req.user.id, type, note, occurredAt: new Date(), data: { taskId: task.id, targetUserId: targetUserId || null } }, { transaction: tx });
    await AuditLog.create({ id: 'audit_' + requestId, timestamp: new Date().toISOString(), userId: req.user.id, actionType: 'PMO_RECOVERY_' + type.toUpperCase().replaceAll('-', '_'), entity: 'PMO Action (' + action.id + ')', detail: note }, { transaction: tx });
    if (recipientId) await Notification.create({ id: 'notif_' + requestId, type: 'pmo_recovery', title: 'PMO recovery action', message: note,
      projectId: project.id, taskId: task.id, workspace_id: workspace.id, recipientId,
      category: type === 'escalate-leadership' ? 'action' : 'update', actionRequired: type === 'escalate-leadership',
      entityType: type === 'escalate-leadership' ? 'pmo_action' : 'task', entityId: type === 'escalate-leadership' ? action.id : task.id,
      senderId: req.user.id, senderName: req.user.name, timestamp: new Date().toISOString(),
      navigateTo: type === 'escalate-leadership' ? '/escalations' : '/tasks?taskId=' + encodeURIComponent(task.id) }, { transaction: tx });
    return { actionId: action.id, taskId: task.id, type, status: action.status };
  }));
  res.json(result);
}));

module.exports = router;
