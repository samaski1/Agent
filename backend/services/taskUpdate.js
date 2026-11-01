const { Task, Project, Workspace, AuditLog, TaskReviewEvent } = require('../models/index');
const { randomUUID } = require('crypto');
const { transaction } = require('./transactions');
const { validDate, dateKey } = require('./pmoDates');
const { completeTask } = require('./taskCompletion');
const { httpError } = require('./workspaceScope');
const { notifyWorkflow, resolveWorkflowActions } = require('./workflowNotifications');
async function updateTask(id, user, body, ipAddress) {
  const fields = ['title','description','status','priority','assigneeId','deadline','plannedStart','progress','estimatedHours','loggedHours','remainingHours','tags','complexity','taskType','delayReason','blocked_cause','progressNotes','approvalStatus'];
  const current = await Task.findByPk(id);
  if (!current) throw httpError(404, 'Task not found.');
  body = { ...body };
  // Earlier Excel imports recorded an unsupported blocked cause. Normalize it when edited.
  if (current.blocked_cause === 'external' && body.blocked_cause === 'external') body.blocked_cause = 'unknown';
  if (body.deadline !== undefined && body.deadline !== current.deadline) {
    const project = await Project.findByPk(current.projectId);
    const workspace = project && await Workspace.findByPk(project.workspace_id);
    const workingDueDate = current.due_date || current.deadline;
    if (current.baselineDeadline || project?.baselineCapturedAt ||
        (workingDueDate && workingDueDate < dateKey(new Date(), workspace?.timezone || 'Asia/Kolkata'))) {
      throw httpError(409, 'Use the task date proposal workflow to revise this deadline.');
    }
  }
  // Older editors send a full record. Accept unchanged managed fields, while
  // refusing attempts to alter baselines, prerequisites or completion metadata.
  for (const key of Object.keys(body)) if (!fields.includes(key) && Task.rawAttributes[key] && JSON.stringify(current[key]) === JSON.stringify(body[key])) delete body[key];
  if (body.approvalStatus && (!['manager','pmo'].includes(user.role) || !['Pending','Approved','Hold','Rejected'].includes(body.approvalStatus))) throw httpError(403, 'Only a delivery manager can record task approval.');
  for (const key of Object.keys(body)) if (!fields.includes(key)) throw httpError(400, 'Field is managed by the workflow: ' + key);
  if (body.title !== undefined && (typeof body.title !== 'string' || !body.title.trim() || body.title.length > 200)) throw httpError(400, 'Enter a task title of 1 to 200 characters.');
  if (body.status && !['Backlog','To Do','In Progress','Review','Blocked','Paused','On Hold','Completed'].includes(body.status)) throw httpError(400, 'Invalid task status.');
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
    const statusChanged = body.status && body.status !== previousStatus;
    const stopStatuses = ['Blocked', 'Paused', 'On Hold'];
    if ((body.status === 'On Hold' || previousStatus === 'On Hold') && statusChanged && !['manager', 'pmo'].includes(String(user.role || '').toLowerCase())) {
      throw httpError(403, 'Only a Manager or PMO can place or release a task On Hold.');
    }
    let statusReason = null;
    if (statusChanged && stopStatuses.includes(body.status)) {
      statusReason = typeof body.delayReason === 'string' ? body.delayReason.trim() : '';
      if (statusReason.length < 10 || statusReason.length > 1000) throw httpError(400, `Enter a reason of 10 to 1000 characters for ${body.status}.`);
      body.delayReason = statusReason;
    }
    const now = new Date().toISOString();
    const changes = { ...body, lastUpdated: now, lastActivityAt: now };
    if (statusChanged && body.status === 'Paused') {
      changes.progressNotes = [{ timestamp: now, note: `${user.name || 'A team member'} paused the task: ${statusReason}`, progress: task.progress || 0 }, ...(body.progressNotes || task.progressNotes || [])];
    }
    if (statusChanged && !stopStatuses.includes(body.status)) { changes.delayReason = null; changes.blocked_cause = null; }
    if (statusChanged && body.status === 'Blocked') changes.blocked_cause = body.blocked_cause || null;
    if (statusChanged && body.status !== 'Blocked') changes.blocked_cause = null;
    if (body.deadline !== undefined && body.deadline !== task.deadline) {
      changes.due_date = body.deadline;
      await resolveWorkflowActions({ entityType: 'task_due', entityId: id, transaction: tx });
      await resolveWorkflowActions({ entityType: 'task_overdue', entityId: id, transaction: tx });
    }
    if (body.status === 'In Progress' && !task.startedAt) changes.startedAt = now;
    if (body.status && task.status === 'Completed') Object.assign(changes, { completedAt: null, remainingHours: body.remainingHours ?? null });
    await task.update(changes, { transaction: tx });
    if (statusChanged) await TaskReviewEvent.create({ id: randomUUID(), task_id: id, project_id: task.projectId,
      event_type: 'status', from_status: previousStatus, to_status: body.status,
      blocked_cause: body.status === 'Blocked' ? body.blocked_cause || 'unknown' : null, reason: statusReason, changed_by: user.id, occurred_at: now }, { transaction: tx });
    if (body.assigneeId && body.assigneeId !== previousAssignee) await TaskReviewEvent.create({ id: randomUUID(), task_id: id, project_id: task.projectId,
      event_type: 'assignment', occurred_at: now }, { transaction: tx });
    await AuditLog.create({ id: 'audit_' + randomUUID(), userId: user.id, timestamp: now, actionType: 'UPDATE_TASK', entity: 'Task (' + id + ')', detail: `Updated fields: ${Object.keys(body).join(', ')}${statusChanged ? `. Status: ${previousStatus} to ${body.status}.` : ''}${statusReason ? ` Reason: ${statusReason}` : ''}`, ipAddress }, { transaction: tx });
    if (body.assigneeId && body.assigneeId !== previousAssignee) {
      if (previousAssignee) {
        await resolveWorkflowActions({ entityType: 'task_assignment', entityId: id, recipientIds: [previousAssignee], transaction: tx });
        await resolveWorkflowActions({ entityType: 'task_due', entityId: id, recipientIds: [previousAssignee], transaction: tx });
        await resolveWorkflowActions({ entityType: 'task_overdue', entityId: id, recipientIds: [previousAssignee], transaction: tx });
      }
      await notifyWorkflow({ eventKey: `task:${id}:assigned:${body.assigneeId}:${now}`, type: 'task_update', category: 'action',
        title: 'Task Assigned', message: 'You have been assigned: ' + task.title, projectId: task.projectId, taskId: id,
        recipientIds: [body.assigneeId], sender: user, entityType: 'task_assignment', entityId: id,
        navigateTo: `/tasks?taskId=${encodeURIComponent(id)}`, transaction: tx });
    }
    if (statusChanged && previousStatus === 'Blocked' && body.status !== 'Blocked') await resolveWorkflowActions({ entityType: 'task_blocker', entityId: id, transaction: tx });
    if (statusChanged && ['Blocked', 'Paused', 'On Hold'].includes(body.status)) {
      await resolveWorkflowActions({ entityType: 'task_due', entityId: id, transaction: tx });
      await resolveWorkflowActions({ entityType: 'task_overdue', entityId: id, transaction: tx });
    }
    if (statusReason) {
      const project = await Project.findByPk(task.projectId, { transaction: tx });
      const recipients = new Set([project?.managerId, project?.pmoId]);
      if (body.status === 'On Hold') recipients.add(task.assigneeId);
      recipients.delete(user.id);
      recipients.delete(null);
      recipients.delete(undefined);
      await notifyWorkflow({ eventKey: `task:${id}:status:${body.status}:${now}`, type: 'task_update',
        category: body.status === 'Blocked' ? 'action' : 'update', title: `Task ${body.status}`,
        message: `${user.name || 'A team member'} marked "${task.title}" ${body.status.toLowerCase()}. Reason: ${statusReason}`,
        projectId: task.projectId, taskId: id, workspaceId: project?.workspace_id || null,
        priority: body.status === 'Blocked' ? 'High' : 'Normal', recipientIds: [...recipients], sender: user,
        entityType: body.status === 'Blocked' ? 'task_blocker' : 'task', entityId: id,
        navigateTo: `/tasks?workspaceId=${encodeURIComponent(project?.workspace_id || '')}&taskId=${encodeURIComponent(id)}`, transaction: tx });
    }
    return task;
  });
}
module.exports = { updateTask };
