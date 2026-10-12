const { Task, Notification, AuditLog, TaskReviewEvent } = require('../models/index');
const { randomUUID } = require('crypto');
const { transaction } = require('./transactions');
const { validDate } = require('./pmoDates');
const { completeTask } = require('./taskCompletion');
const { httpError } = require('./workspaceScope');
async function updateTask(id, user, body, ipAddress) {
  const fields = ['title','description','status','priority','assigneeId','deadline','plannedStart','progress','estimatedHours','loggedHours','remainingHours','tags','complexity','taskType','delayReason','blocked_cause','progressNotes','approvalStatus'];
  const current = await Task.findByPk(id);
  if (!current) throw httpError(404, 'Task not found.');
  body = { ...body };
  // Older editors send a full record. Accept unchanged managed fields, while
  // refusing attempts to alter baselines, prerequisites or completion metadata.
  for (const key of Object.keys(body)) if (!fields.includes(key) && Task.rawAttributes[key] && JSON.stringify(current[key]) === JSON.stringify(body[key])) delete body[key];
  if (body.approvalStatus && (!['manager','pmo'].includes(user.role) || !['Pending','Approved','Hold','Rejected'].includes(body.approvalStatus))) throw httpError(403, 'Only a delivery manager can record task approval.');
  for (const key of Object.keys(body)) if (!fields.includes(key)) throw httpError(400, 'Field is managed by the workflow: ' + key);
  if (body.title !== undefined && (typeof body.title !== 'string' || !body.title.trim() || body.title.length > 200)) throw httpError(400, 'Enter a task title of 1 to 200 characters.');
  if (body.status && !['Backlog','To Do','In Progress','Review','Blocked','Paused','Completed'].includes(body.status)) throw httpError(400, 'Invalid task status.');
  if (body.blocked_cause !== undefined && body.blocked_cause !== null && !['dependency','approval','resource','client','unknown'].includes(body.blocked_cause)) throw httpError(400, 'Choose a recorded blocked cause.');
  for (const key of ['progress','loggedHours','remainingHours','estimatedHours']) if (body[key] !== undefined && (!Number.isFinite(Number(body[key])) || Number(body[key]) < 0 || (key === 'progress' && Number(body[key]) > 100))) throw httpError(400, 'Invalid ' + key + '.');
  for (const key of ['deadline','plannedStart']) if (body[key] && !validDate(body[key])) throw httpError(400, key + ' must use YYYY-MM-DD.');
  if (body.status === 'Completed' || Number(body.progress) === 100) return completeTask(id, user, { updates: body, ipAddress });
  return transaction(async tx => {
    const task = await Task.findByPk(id, { transaction: tx, lock: tx.LOCK.UPDATE });
    if (!task) throw httpError(404, 'Task not found.');
    if (body.assigneeId && task.status === 'Completed') throw httpError(409, 'Reopen the task before changing its owner.');
    const previousAssignee = task.assigneeId;
    const previousStatus = task.status;
    const now = new Date().toISOString();
    const changes = { ...body, lastUpdated: now, lastActivityAt: now };
    if (body.status === 'In Progress' && !task.startedAt) changes.startedAt = now;
    if (body.status && task.status === 'Completed') Object.assign(changes, { completedAt: null, remainingHours: body.remainingHours ?? null });
    await task.update(changes, { transaction: tx });
    if (body.status && body.status !== previousStatus) await TaskReviewEvent.create({ id: randomUUID(), task_id: id, project_id: task.projectId,
      event_type: 'status', from_status: previousStatus, to_status: body.status,
      blocked_cause: body.status === 'Blocked' ? body.blocked_cause || task.blocked_cause || 'unknown' : null, occurred_at: now }, { transaction: tx });
    if (body.assigneeId && body.assigneeId !== previousAssignee) await TaskReviewEvent.create({ id: randomUUID(), task_id: id, project_id: task.projectId,
      event_type: 'assignment', occurred_at: now }, { transaction: tx });
    await AuditLog.create({ id: 'audit_' + randomUUID(), userId: user.id, timestamp: now, actionType: 'UPDATE_TASK', entity: 'Task (' + id + ')', detail: 'Updated fields: ' + Object.keys(body).join(', '), ipAddress }, { transaction: tx });
    if (body.assigneeId && body.assigneeId !== previousAssignee) await Notification.create({ id: 'notif_' + randomUUID(), type: 'task_update', title: 'Task Assigned', message: 'You have been assigned: ' + task.title, projectId: task.projectId, taskId: id, timestamp: now, recipientId: body.assigneeId, navigateTo: '/daily-plan' }, { transaction: tx });
    return task;
  });
}
module.exports = { updateTask };
