const { Task, Project, Notification, TaskCompletionHistory, AuditLog, TaskReviewEvent } = require('../models/index');
const { transaction: withTransaction } = require('./transactions');
const { randomUUID } = require('crypto');
const { httpError } = require('./workspaceScope');

async function completeTask(taskId, user, { updates = {}, simulateFailure = false, ipAddress } = {}) {
  return withTransaction(async transaction => {
    const task = await Task.findByPk(taskId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!task) throw httpError(404, 'Task not found.');
    if (task.status === 'Completed') return task; // retry-safe completion
    const previousStatus = task.status;
    const time = new Date().toISOString();
    const extraNotes = JSON.stringify(updates.progressNotes || []) === JSON.stringify(task.progressNotes || []) ? [] : updates.progressNotes || [];
    await task.update({ ...updates, status: 'Completed', progress: 100, remainingHours: 0, completedAt: time, lastUpdated: time, lastActivityAt: time, progressNotes: [{ timestamp: time, note: 'Completed by ' + user.name, progress: 100 }, ...extraNotes, ...(task.progressNotes || [])] }, { transaction });
    await TaskReviewEvent.create({ id: randomUUID(), task_id: taskId, project_id: task.projectId, event_type: 'status',
      from_status: previousStatus, to_status: 'Completed', occurred_at: time }, { transaction });
    await TaskCompletionHistory.create({ id: 'h_' + randomUUID(), projectId: task.projectId, title: task.title, taskType: task.taskType, complexity: task.complexity, priority: task.priority, assigneeId: task.assigneeId, estimatedHours: task.estimatedHours, loggedHours: task.loggedHours, startedAt: task.startedAt, completedAt: time, delayReason: task.delayReason, reassignmentCount: task.reassignmentCount, tags: task.tags, status: 'Completed', progress: 100 }, { transaction });
    const project = await Project.findByPk(task.projectId, { transaction });
    for (const recipientId of new Set([project?.managerId, project?.pmoId].filter(Boolean))) {
      await Notification.create({ id: 'notif_' + randomUUID(), type: 'task_update', title: 'Task Completed', message: user.name + ' completed ' + task.title, projectId: task.projectId, taskId, timestamp: time, priority: 'High', recipientId, navigateTo: '/tasks' }, { transaction });
    }
    await AuditLog.create({ id: 'audit_' + randomUUID(), timestamp: time, userId: user.id, actionType: 'COMPLETE_TASK', entity: 'Task (' + taskId + ')', detail: 'Recorded completion, actual effort and history.', ipAddress }, { transaction });
    if (simulateFailure) throw new Error('Simulated database write crash during task completion transaction.');
    return task;
  });
}
module.exports = { completeTask };
