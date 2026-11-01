const { Task, Project, TaskCompletionHistory, AuditLog, TaskReviewEvent } = require('../models/index');
const { transaction: withTransaction } = require('./transactions');
const { randomUUID } = require('crypto');
const { httpError } = require('./workspaceScope');
const { Op } = require('sequelize');
const { notifyWorkflow, resolveWorkflowActions } = require('./workflowNotifications');

async function completeTask(taskId, user, { updates = {}, simulateFailure = false, ipAddress } = {}) {
  return withTransaction(async transaction => {
    const task = await Task.findByPk(taskId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!task) throw httpError(404, 'Task not found.');
    if (task.status === 'Completed') return task; // retry-safe completion
    if (task.status === 'On Hold' && !['manager', 'pmo'].includes(String(user.role || '').toLowerCase())) throw httpError(403, 'Only a Manager or PMO can release a task On Hold.');
    const previousStatus = task.status;
    const time = new Date().toISOString();
    const lastCompletion = await TaskReviewEvent.findOne({ where: { task_id: taskId, event_type: 'status', to_status: 'Completed' }, order: [['occurred_at', 'DESC']], transaction });
    const lastStop = await TaskReviewEvent.findOne({ where: {
      task_id: taskId, event_type: 'status', to_status: { [Op.in]: ['Blocked', 'Paused', 'On Hold'] },
      reason: { [Op.ne]: null },
      ...(lastCompletion ? { occurred_at: { [Op.gt]: lastCompletion.occurred_at } } : {})
    }, order: [['occurred_at', 'DESC']], transaction });
    const completionDelayReason = task.delayReason || lastStop?.reason || null;
    const extraNotes = JSON.stringify(updates.progressNotes || []) === JSON.stringify(task.progressNotes || []) ? [] : updates.progressNotes || [];
    await task.update({ ...updates, status: 'Completed', progress: 100, remainingHours: 0, completedAt: time, lastUpdated: time, lastActivityAt: time, progressNotes: [{ timestamp: time, note: 'Completed by ' + user.name, progress: 100 }, ...extraNotes, ...(task.progressNotes || [])] }, { transaction });
    await TaskReviewEvent.create({ id: randomUUID(), task_id: taskId, project_id: task.projectId, event_type: 'status',
      from_status: previousStatus, to_status: 'Completed', changed_by: user.id, occurred_at: time }, { transaction });
    await TaskCompletionHistory.create({ id: 'h_' + randomUUID(), projectId: task.projectId, title: task.title, taskType: task.taskType, complexity: task.complexity, priority: task.priority, assigneeId: task.assigneeId, estimatedHours: task.estimatedHours, loggedHours: task.loggedHours, startedAt: task.startedAt, completedAt: time, delayReason: completionDelayReason, reassignmentCount: task.reassignmentCount, tags: task.tags, status: 'Completed', progress: 100 }, { transaction });
    const project = await Project.findByPk(task.projectId, { transaction });
    await resolveWorkflowActions({ entityType: 'task_assignment', entityId: taskId, transaction });
    await resolveWorkflowActions({ entityType: 'task_completion_reminder', entityId: taskId, transaction });
    await resolveWorkflowActions({ entityType: 'task_due', entityId: taskId, transaction });
    await resolveWorkflowActions({ entityType: 'task_overdue', entityId: taskId, transaction });
    await resolveWorkflowActions({ entityType: 'task_blocker', entityId: taskId, transaction });
    await notifyWorkflow({ eventKey: `task:${taskId}:completed`, type: 'task_update', category: 'update',
      title: 'Task Completed', message: user.name + ' completed ' + task.title, projectId: task.projectId, taskId,
      recipientIds: [...new Set([project?.managerId, project?.pmoId].filter(Boolean))], sender: user,
      entityType: 'task', entityId: taskId, navigateTo: `/tasks?taskId=${encodeURIComponent(taskId)}`, transaction });
    await AuditLog.create({ id: 'audit_' + randomUUID(), timestamp: time, userId: user.id, actionType: 'COMPLETE_TASK', entity: 'Task (' + taskId + ')', detail: 'Recorded completion, actual effort and history.', ipAddress }, { transaction });
    if (simulateFailure) throw new Error('Simulated database write crash during task completion transaction.');
    return task;
  });
}
module.exports = { completeTask };
