const router = require('express').Router();
const { randomUUID } = require('crypto');
const { Op } = require('sequelize');
const { verifyToken } = require('../middleware/auth');
const { OutlookIntake, OutlookSyncState, ExternalDelivery, Project, Task, User, WorkspaceMember, Notification, AuditLog } = require('../models/index');
const { requireWorkspace, httpError } = require('../services/workspaceScope');
const { transaction } = require('../services/transactions');
const { validDate } = require('../services/pmoDates');
const { config } = require('../services/outlookGraph');
const personalSender = require('../services/outlookPersonal');
const { intakeConfigured } = require('../services/outlookIntake');
const { reportEmailUnavailable } = require('../services/externalDelivery');

router.use(verifyToken);
const route = handler => async (req, res) => {
  try { await handler(req, res); }
  catch (error) { console.error('[Outlook API]', error.message); res.status(error.status || 500).json({ error: error.status ? error.message : 'Outlook request failed.' }); }
};
const requirePmo = req => { if (String(req.user.role).toLowerCase() !== 'pmo') throw httpError(403, 'PMO access required.'); };

router.get('/status', route(async (req, res) => {
  if (String(req.user.role).toLowerCase() === 'access_admin') throw httpError(403, 'Workspace access required.');
  const settings = config();
  const personal = personalSender.config();
  const isPmo = String(req.user.role).toLowerCase() === 'pmo';
  const state = isPmo ? await OutlookSyncState.findByPk('pmo-action-intake') : null;
  const memberships = isPmo ? await WorkspaceMember.findAll({ where: { user_id: req.user.id, status: 'active' },
    attributes: ['workspace_id'] }) : [];
  const workspaceIds = memberships.map(item => item.workspace_id);
  const queuedScope = isPmo ? { [Op.or]: [{ recipientId: req.user.id }, { workspaceId: { [Op.in]: workspaceIds } }] } : { recipientId: req.user.id };
  const queued = await ExternalDelivery.count({ where: { status: 'queued', ...queuedScope } });
  let deliveryIssues = [];
  if (workspaceIds.length) {
    const rows = await ExternalDelivery.findAll({ where: { workspaceId: { [Op.in]: workspaceIds },
      status: { [Op.in]: ['failed', 'uncertain'] } },
    attributes: ['id', 'recipientId', 'workspaceId', 'kind', 'status', 'errorCode', 'createdAt'],
    order: [['createdAt', 'DESC']], limit: 25 });
    const users = await User.findAll({ where: { id: { [Op.in]: rows.map(item => item.recipientId).filter(Boolean) } },
      attributes: ['id', 'name'] });
    const names = new Map(users.map(user => [user.id, user.name]));
    deliveryIssues = rows.map(item => ({ id: item.id, workspaceId: item.workspaceId,
      recipientName: names.get(item.recipientId) || 'Former member', kind: item.kind,
      status: item.status, errorCode: item.errorCode, createdAt: item.createdAt }));
  }
  res.json({ emailEnabled: personal.enabled ? personal.connected : settings.configured,
    notificationEmailEnabled: personal.enabled ? personal.fullDelivery && personal.connected : settings.configured && !settings.approvalOnly,
    reportEmailEnabled: !reportEmailUnavailable(),
    deliveryMode: personal.fullDelivery ? 'personal_full' : personal.enabled ? 'personal_limited' : settings.configured ? 'organization' : 'off',
    intakeEnabled: intakeConfigured(),
    teamsEnabled: false,
    lastIntakeAt: state?.updatedAt || null, queued, ...(isPmo ? { deliveryIssues } : {}) });
}));

router.get('/intake', route(async (req, res) => {
  requirePmo(req);
  const status = req.query.status || 'pending';
  if (!['pending', 'converted', 'dismissed', 'withdrawn'].includes(status)) throw httpError(400, 'Invalid intake status.');
  const rows = await OutlookIntake.findAll({ where: { status }, order: [['receivedAt', 'DESC']], limit: 100 });
  res.json(rows);
}));

router.post('/intake/:id/convert', route(async (req, res) => {
  requirePmo(req);
  const { workspaceId, projectId, assigneeId, dueDate, title, priority } = req.body || {};
  if (typeof workspaceId !== 'string') throw httpError(400, 'Choose a workspace.');
  await requireWorkspace(req.user, workspaceId);
  if (typeof title !== 'string' || !title.trim() || title.length > 200) throw httpError(400, 'Enter a task title of 1 to 200 characters.');
  if (dueDate && !validDate(dueDate)) throw httpError(400, 'Use YYYY-MM-DD for the due date.');
  if (!['Low', 'Medium', 'High', 'Critical'].includes(priority || 'Medium')) throw httpError(400, 'Invalid priority.');
  if (typeof assigneeId !== 'string' || !assigneeId) throw httpError(400, 'Choose an assignee.');
  const task = await transaction(async tx => {
    const item = await OutlookIntake.findByPk(req.params.id, { transaction: tx, lock: tx.LOCK.UPDATE });
    if (!item) throw httpError(404, 'Email suggestion not found.');
    if (item.status !== 'pending') throw httpError(409, 'This email has already been reviewed.');
    const project = await Project.findOne({ where: { id: projectId, workspace_id: workspaceId }, transaction: tx });
    if (!project) throw httpError(404, 'Project not found in that workspace.');
    const member = await WorkspaceMember.findOne({ where: { workspace_id: workspaceId, user_id: assigneeId, status: 'active' }, transaction: tx });
    const assignee = member && await User.findByPk(assigneeId, { transaction: tx });
    if (!assignee || assignee.status !== 'active' || !['user', 'manager', 'pmo'].includes(String(assignee.role).toLowerCase())) throw httpError(400, 'Choose an active project workspace member.');
    const id = `t_email_${randomUUID()}`;
    const record = await Task.create({ id, projectId, title: title.trim(),
      description: `Outlook action email from ${item.sender || 'unknown sender'} (${item.receivedAt?.toISOString().slice(0, 10) || 'unknown date'}).\n${item.snippet || ''}`.slice(0, 4000),
      status: 'To Do', priority: priority || 'Medium', assigneeId, deadline: dueDate || null,
      due_date: dueDate || null, progress: 0, estimatedHours: 8, loggedHours: 0, tags: ['Outlook action'], dependsOn: [] }, { transaction: tx });
    await item.update({ status: 'converted', taskId: id, workspaceId, reviewedBy: req.user.id, reviewedAt: new Date() }, { transaction: tx });
    await AuditLog.create({ id: `audit_${randomUUID()}`, timestamp: new Date().toISOString(), userId: req.user.id,
      actionType: 'OUTLOOK_ACTION_CONVERTED', entity: `Task (${id})`, detail: `Email suggestion ${item.id} assigned in workspace ${workspaceId}.` }, { transaction: tx });
    await Notification.create({ id: `notif_${randomUUID()}`, type: 'task_update', title: 'Task Assigned',
      message: `You have been assigned: ${record.title}`, projectId, taskId: id, recipientId: assigneeId,
      workspace_id: workspaceId, category: 'action', actionRequired: true, entityType: 'task_assignment', entityId: id,
      timestamp: new Date().toISOString(), navigateTo: `/tasks?workspaceId=${encodeURIComponent(workspaceId)}&taskId=${encodeURIComponent(id)}` }, { transaction: tx });
    return record;
  });
  res.status(201).json({ taskId: task.id, projectId: task.projectId });
}));

router.post('/intake/:id/dismiss', route(async (req, res) => {
  requirePmo(req);
  const [changed] = await OutlookIntake.update({ status: 'dismissed', reviewedBy: req.user.id, reviewedAt: new Date() }, { where: { id: req.params.id, status: 'pending' } });
  if (!changed) throw httpError(404, 'Pending email suggestion not found.');
  res.json({ success: true });
}));

router.get('/my-deliveries', route(async (req, res) => {
  const rows = await ExternalDelivery.findAll({ where: { recipientId: req.user.id, status: { [Op.ne]: 'skipped' } },
    attributes: ['id', 'kind', 'channel', 'status', 'acceptedAt', 'errorCode', 'createdAt'], order: [['createdAt', 'DESC']], limit: 50 });
  res.json(rows);
}));

module.exports = router;
