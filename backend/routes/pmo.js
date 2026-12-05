const router = require('express').Router();
const { Op } = require('sequelize');
const { randomUUID } = require('crypto');
const { verifyToken } = require('../middleware/auth');
const { sequelize, PmoAction, PmoActionEvent, PmoPolicy, PmoReport, Project, Task, Milestone, User, WorkspaceMember, AuditLog, ExternalDelivery } = require('../models/index');
const { requireWorkspace, httpError, normRole } = require('../services/workspaceScope');
const { loadWorkspaceData, runWorkspaceCycle, createReport, event, serialized } = require('../services/pmoOperations');
const { buildPlan } = require('../services/pmoPlanning');
const { validDate, complete } = require('../services/pmoDates');
const { transaction: withTransaction } = require('../services/transactions');
const { stripFinancialFields } = require('../services/operationalSerialization');
const { visibleReport, renderReportPdf } = require('../services/reportPresentation');
const { queueReport, reportEmailUnavailable } = require('../services/externalDelivery');
const { decorateRegister } = require('../services/raidRegister');
const { notifyRecipients } = require('../services/notifyRecipients');
const { resolveWorkflowActions } = require('../services/workflowNotifications');

const route = handler => async (req, res) => {
  try { await handler(req, res); }
  catch (err) { console.error('[PMO API]', err.message); res.status(err.status || 500).json({ error: err.status ? err.message : 'PMO operation failed. Please retry.' }); }
};
const manager = req => {
  if (!['manager', 'pmo'].includes(req.user.role)) throw httpError(403, 'A Manager or PMO must perform this action.');
};
const note = value => {
  if (typeof value !== 'string' || !value.trim() || value.length > 4000) throw httpError(400, 'Enter a note of 1 to 4000 characters.');
  return value.trim();
};
router.use(verifyToken);
router.use((req, res, next) => {
  const sendJson = res.json.bind(res);
  res.json = payload => sendJson(['manager', 'leadership'].includes(normRole(req.user?.role)) ? payload : stripFinancialFields(payload));
  next();
});
router.param('workspaceId', async (req, res, next, id) => {
  try { req.workspace = await requireWorkspace(req.user, id); next(); }
  catch (err) { res.status(err.status || 500).json({ error: err.message }); }
});

router.get('/workspaces/:workspaceId/actions', route(async (req, res) => {
  const where = { workspace_id: req.workspace.id };
  if (req.user.role === 'user') where.ownerId = req.user.id;
  if (req.query.status && req.query.status !== 'All') where.status = req.query.status;
  else if (!req.query.status) where.status = { [Op.ne]: 'Resolved' };
  const actions = await PmoAction.findAll({ where, order: [['firstDetectedAt', 'ASC']] });
  res.json(actions);
}));

router.get('/workspaces/:workspaceId/policy', route(async (req, res) => {
  const [policy] = await PmoPolicy.findOrCreate({ where: { workspace_id: req.workspace.id } });
  res.json(policy);
}));

router.put('/workspaces/:workspaceId/policy', route(async (req, res) => {
  manager(req);
  const updates = {};
  for (const [key, min, max] of [['reminderHours', 1, 168], ['escalationHours', 1, 720], ['staleDays', 1, 30], ['milestoneLeadDays', 1, 90]]) {
    if (req.body[key] !== undefined) {
      const value = Number(req.body[key]);
      if (!Number.isInteger(value) || value < min || value > max) throw httpError(400, key + ' must be between ' + min + ' and ' + max + '.');
      updates[key] = value;
    }
  }
  for (const key of ['enabled', 'autoEscalate']) if (req.body[key] !== undefined) {
    if (typeof req.body[key] !== 'boolean') throw httpError(400, key + ' must be true or false.');
    updates[key] = req.body[key];
  }
  if (req.body.timezone !== undefined) {
    try { new Intl.DateTimeFormat('en', { timeZone: req.body.timezone }).format(); }
    catch { throw httpError(400, 'Enter a valid timezone.'); }
    updates.timezone = req.body.timezone;
  }
  const [policy] = await PmoPolicy.findOrCreate({ where: { workspace_id: req.workspace.id } });
  if ((updates.escalationHours ?? policy.escalationHours) < (updates.reminderHours ?? policy.reminderHours)) throw httpError(400, 'Escalation must allow at least one reminder interval.');
  await withTransaction(async transaction => {
    await policy.update(updates, { transaction });
    await AuditLog.create({ id: 'audit_' + randomUUID(), timestamp: new Date().toISOString(), userId: req.user.id, actionType: 'PMO_POLICY_UPDATED', entity: 'Workspace (' + req.workspace.id + ')', detail: JSON.stringify(updates) }, { transaction });
  });
  res.json(policy);
}));

router.post('/workspaces/:workspaceId/scan', route(async (req, res) => { manager(req); res.json(await runWorkspaceCycle(req.workspace.id)); }));

async function actionFor(req) {
  const action = await PmoAction.findOne({ where: { id: req.params.actionId, workspace_id: req.workspace.id } });
  if (!action) throw httpError(404, 'PMO action not found.');
  if (req.user.role === 'user' && action.ownerId !== req.user.id) throw httpError(403, 'This PMO action belongs to another owner.');
  return action;
}
router.get('/workspaces/:workspaceId/actions/:actionId/events', route(async (req, res) => {
  const action = await actionFor(req);
  res.json(await PmoActionEvent.findAll({ where: { actionId: action.id }, order: [['occurredAt', 'ASC']] }));
}));
for (const verb of ['respond', 'snooze']) {
  router.post('/workspaces/:workspaceId/actions/:actionId/' + verb, route(async (req, res) => {
    const action = await actionFor(req);
    if (req.user.role === 'leadership') throw httpError(403, 'This action must be updated by its owner or delivery manager.');
    const response = note(req.body.note);
    const hours = verb === 'snooze' ? Number(req.body.hours) : 24;
    if (!Number.isInteger(hours) || hours < 1 || hours > 168) throw httpError(400, 'Follow-up must be between 1 and 168 hours.');
    await serialized(() => sequelize.transaction(async transaction => {
      await action.reload({ transaction, lock: transaction.LOCK.UPDATE });
      if (action.status === 'Resolved') throw httpError(409, 'The source condition is already resolved.');
      const now = new Date();
      await action.update({ status: verb === 'snooze' ? 'Snoozed' : 'Acknowledged', nextFollowUpAt: new Date(now.getTime() + hours * 3600000) }, { transaction });
      await resolveWorkflowActions({ entityType: 'pmo_action', entityId: action.id, recipientIds: [req.user.id], transaction });
      await event(action, verb, response, now, transaction, req.user.id);
    }));
    res.json(action);
  }));
}

router.get('/workspaces/:workspaceId/reports', route(async (req, res) => {
  if (!['pmo', 'manager', 'leadership'].includes(normRole(req.user.role))) throw httpError(403, 'Leadership, Manager or PMO access required.');
  res.json(await PmoReport.findAll({
    where: { workspace_id: req.workspace.id },
    attributes: ['id', 'workspace_id', 'periodStart', 'periodEnd', 'generatedAt', 'generatedBy', 'status', 'signedOffBy', 'signedOffAt'],
    order: [['generatedAt', 'DESC']], limit: 52
  }));
}));
router.get('/workspaces/:workspaceId/reports/:reportId', route(async (req, res) => {
  if (!['pmo', 'manager', 'leadership'].includes(normRole(req.user.role))) throw httpError(403, 'Leadership, Manager or PMO access required.');
  const report = await PmoReport.findOne({ where: { id: req.params.reportId, workspace_id: req.workspace.id } });
  if (!report) throw httpError(404, 'Report not found.');
  res.json(await visibleReport(report, req.user, req.workspace.id));
}));
router.get('/workspaces/:workspaceId/reports/:reportId/pdf', route(async (req, res) => {
  if (!['pmo', 'manager', 'leadership'].includes(normRole(req.user.role))) throw httpError(403, 'Report access required.');
  const report = await PmoReport.findOne({ where: { id: req.params.reportId, workspace_id: req.workspace.id } });
  if (!report) throw httpError(404, 'Report not found.');
  const pdf = await renderReportPdf(await visibleReport(report, req.user, req.workspace.id));
  res.set('Content-Type', 'application/pdf');
  res.set('Content-Disposition', `attachment; filename="PMO_Status_${report.periodStart}.pdf"`);
  res.send(pdf);
}));
router.get('/workspaces/:workspaceId/report-recipients', route(async (req, res) => {
  if (!['pmo', 'manager'].includes(normRole(req.user.role))) throw httpError(403, 'Report distribution access required.');
  const memberships = await WorkspaceMember.findAll({ where: { workspace_id: req.workspace.id, status: 'active' }, attributes: ['user_id'] });
  const recipients = await User.findAll({ where: { id: { [Op.in]: memberships.map(item => item.user_id) }, status: 'active' }, attributes: ['id', 'name', 'email', 'role'] });
  res.json(recipients.filter(user => ['pmo', 'manager', 'leadership'].includes(normRole(user.role)) && user.email));
}));
router.post('/workspaces/:workspaceId/reports/:reportId/send', route(async (req, res) => {
  if (!['pmo', 'manager'].includes(normRole(req.user.role))) throw httpError(403, 'Only PMO or Manager can send reports.');
  const senderMembership = await WorkspaceMember.findOne({ where: {
    workspace_id: req.workspace.id, user_id: req.user.id, status: 'active'
  } });
  if (!senderMembership) throw httpError(403, 'Join this workspace before distributing its reports.');
  const report = await PmoReport.findOne({ where: { id: req.params.reportId, workspace_id: req.workspace.id } });
  if (!report) throw httpError(404, 'Report not found.');
  if (report.status !== 'Approved') throw httpError(409, 'Sign off the report before emailing it.');
  const ids = req.body?.recipientIds;
  if (!Array.isArray(ids) || ids.length < 1 || ids.length > 25 || ids.some(id => typeof id !== 'string') || new Set(ids).size !== ids.length) throw httpError(400, 'Choose 1 to 25 unique recipients.');
  const memberships = await WorkspaceMember.findAll({ where: { workspace_id: req.workspace.id, user_id: { [Op.in]: ids }, status: 'active' }, attributes: ['user_id'] });
  if (memberships.length !== ids.length) throw httpError(400, 'Every recipient must be an active workspace member.');
  const recipients = await User.findAll({ where: { id: { [Op.in]: ids }, status: 'active' } });
  if (recipients.length !== ids.length || recipients.some(user => !user.email || !['pmo', 'manager', 'leadership'].includes(normRole(user.role)))) throw httpError(400, 'Recipients must have report access and an email address.');
  const deliveries = await queueReport({ report, recipients, sender: req.user });
  await AuditLog.create({ id: 'audit_' + randomUUID(), timestamp: new Date().toISOString(), userId: req.user.id,
    actionType: 'PMO_REPORT_EMAIL_REQUESTED', entity: `PMO Report (${report.id})`, detail: `${deliveries.filter(item => item.status === 'queued').length} queued; ${deliveries.length} workspace recipients selected.` });
  res.status(202).json({ deliveries: deliveries.map(item => ({ id: item.id, recipientId: item.recipientId, status: item.status })) });
}));
router.get('/workspaces/:workspaceId/reports/:reportId/deliveries', route(async (req, res) => {
  if (!['pmo', 'manager'].includes(normRole(req.user.role))) throw httpError(403, 'Report distribution access required.');
  const report = await PmoReport.findOne({ where: { id: req.params.reportId, workspace_id: req.workspace.id } });
  if (!report) throw httpError(404, 'Report not found.');
  const deliveries = await ExternalDelivery.findAll({ where: { reportId: report.id, workspaceId: req.workspace.id, kind: 'report' }, order: [['createdAt', 'DESC']] });
  res.json(deliveries.map(item => ({ id: item.id, recipientId: item.recipientId, status: item.status, acceptedAt: item.acceptedAt, errorCode: item.errorCode })));
}));
router.post('/workspaces/:workspaceId/reports', route(async (req, res) => {
  if (!['pmo', 'manager'].includes(normRole(req.user.role))) throw httpError(403, 'A Manager or PMO must create a report.');
  await runWorkspaceCycle(req.workspace.id);
  const report = await createReport(req.workspace.id, req.user.id);
  res.status(201).json(await visibleReport(report, req.user, req.workspace.id));
}));
router.post('/workspaces/:workspaceId/reports/:reportId/sign-off', route(async (req, res) => {
  if (!['pmo', 'manager', 'leadership'].includes(normRole(req.user.role))) throw httpError(403, 'Reporting approval access required.');
  const reviewNote = note(req.body.note);
  const report = await serialized(() => sequelize.transaction(async transaction => {
    const record = await PmoReport.findOne({ where: { id: req.params.reportId, workspace_id: req.workspace.id }, transaction, lock: transaction.LOCK.UPDATE });
    if (!record) throw httpError(404, 'Report not found.');
    if (record.status === 'Approved') throw httpError(409, 'This report has already been signed off.');
    await record.update({ status: 'Approved', signedOffBy: req.user.id, signedOffAt: new Date(), reviewNote }, { transaction });
    await AuditLog.create({ id: 'audit_' + randomUUID(), timestamp: new Date().toISOString(), userId: req.user.id, actionType: 'PMO_REPORT_APPROVED', entity: 'PMO Report (' + record.id + ')', detail: reviewNote }, { transaction });
    const memberships = await WorkspaceMember.findAll({ where: { workspace_id: req.workspace.id, status: 'active' }, attributes: ['user_id'], transaction });
    const recipients = await User.findAll({ where: { id: { [Op.in]: memberships.map(item => item.user_id) }, status: 'active' }, transaction });
    const reportRecipients = recipients.filter(user => user.email && ['pmo', 'manager', 'leadership'].includes(normRole(user.role)));
    await notifyRecipients({ eventKey: `report:${record.id}:approved`, type: 'report', title: 'PMO report signed off',
      message: `The ${record.periodStart} to ${record.periodEnd} status report was signed off by ${req.user.name}.`,
      recipientIds: reportRecipients.map(user => user.id), workspaceId: req.workspace.id, sender: req.user,
      entityType: 'pmo_report', entityId: record.id,
      navigateTo: `/reports?reportId=${encodeURIComponent(record.id)}`, transaction });
    if (!reportEmailUnavailable() && memberships.some(member => member.user_id === req.user.id)) {
      await queueReport({ report: record, recipients: reportRecipients, sender: req.user, transaction });
    }
    return record;
  }));
  res.json(await visibleReport(report, req.user, req.workspace.id));
}));

router.get('/workspaces/:workspaceId/planning', route(async (req, res) => {
  const data = await loadWorkspaceData(req.workspace.id);
  const policy = await PmoPolicy.findByPk(req.workspace.id);
  res.json({ ...buildPlan(data.projects, data.tasks, data.dependencies, data.users, new Date(), policy?.timezone || 'Asia/Kolkata'), milestones: data.milestones });
}));

// Milestone acceptance is explicit, with evidence and a check of linked work.
for (const method of ['post', 'put']) router[method]('/workspaces/:workspaceId/milestones' + (method === 'put' ? '/:id' : ''), route(async (req, res) => {
  manager(req);
  const result = await withTransaction(async transaction => {
    const existing = method === 'put' ? await Milestone.findByPk(req.params.id, { transaction, lock: transaction.LOCK.UPDATE }) : null;
    if (method === 'put' && !existing) throw httpError(404, 'Milestone not found.');
    const body = { ...(existing?.toJSON() || {}), ...req.body };
    const project = await Project.findOne({ where: { id: existing?.projectId || body.projectId, workspace_id: req.workspace.id }, transaction });
    if (!project) throw httpError(404, 'Project not found in this workspace.');
    if (existing && body.projectId !== existing.projectId) throw httpError(400, 'A milestone cannot move to a different project.');
    if (existing && body.dueDate !== existing.dueDate && (existing.baselineDueDate || project.baselineCapturedAt)) throw httpError(409, 'Use Change Control to revise a baselined milestone date.');
    if (typeof body.title !== 'string' || !body.title.trim() || body.title.length > 200 || !validDate(body.dueDate)) throw httpError(400, 'Enter a milestone title and valid due date.');
    if (!['Planned', 'In Progress', 'Completed'].includes(body.status || 'Planned')) throw httpError(400, 'Invalid milestone status.');
    if (!Array.isArray(body.taskIds || []) || (body.taskIds || []).length > 100) throw httpError(400, 'Select up to 100 linked tasks.');
    if (body.completionEvidence != null && (typeof body.completionEvidence !== 'string' || body.completionEvidence.length > 4000)) throw httpError(400, 'Acceptance evidence must contain at most 4000 characters.');
    const taskIds = [...new Set(body.taskIds || [])];
    const tasks = await Task.findAll({ where: { id: { [Op.in]: taskIds }, projectId: project.id }, transaction });
    if (tasks.length !== taskIds.length) throw httpError(400, 'Linked tasks must belong to this project.');
    if (body.status === 'Completed') {
      note(body.completionEvidence);
      if (tasks.some(task => !['completed', 'done'].includes(String(task.status).toLowerCase()))) throw httpError(409, 'Complete the linked tasks before accepting this milestone.');
    }
    const fields = { projectId: project.id, title: body.title.trim(), dueDate: body.dueDate, status: body.status || 'Planned', taskIds, completionEvidence: body.completionEvidence || '', completedAt: body.status === 'Completed' ? (existing?.completedAt || new Date()) : null,
      ...(!existing && project.baselineCapturedAt ? { baselineDueDate: body.dueDate } : {}) };
    const milestone = existing ? await existing.update(fields, { transaction }) : await Milestone.create({ ...fields, id: 'milestone_' + randomUUID() }, { transaction });
    await AuditLog.create({ id: 'audit_' + randomUUID(), timestamp: new Date().toISOString(), userId: req.user.id, actionType: existing ? 'UPDATE_MILESTONE' : 'CREATE_MILESTONE', entity: 'Milestone (' + milestone.id + ')', detail: fields.title + ': ' + fields.status + '. Evidence: ' + fields.completionEvidence }, { transaction });
    return milestone;
  });
  res.status(method === 'post' ? 201 : 200).json(result);
}));

router.get('/workspaces/:workspaceId/register', route(async (req, res) => {
  if (req.user.role === 'user') throw httpError(403, 'Governance access required.');
  const data = await loadWorkspaceData(req.workspace.id);
  res.json(decorateRegister({ risks: data.risks, issues: data.issues, assumptions: data.assumptions, changes: data.changes, dependencies: data.dependencies, tasks: data.tasks, projects: data.projects, users: data.users, escalations: data.escalations }, req.workspace.timezone));
}));

router.post('/workspaces/:workspaceId/baselines/:projectId', route(async (req, res) => {
  manager(req);
  const rationale = note(req.body.note);
  const project = await Project.findOne({ where: { id: req.params.projectId, workspace_id: req.workspace.id } });
  if (!project) throw httpError(404, 'Project not found in this workspace.');
  await withTransaction(async transaction => {
    await project.reload({ transaction, lock: transaction.LOCK.UPDATE });
    if (project.baselineCapturedAt) throw httpError(409, 'Baseline already captured. Use a change request to change delivery commitments.');
    if (!validDate(project.endDate)) throw httpError(400, 'Set a valid project end date before capturing a baseline.');
    await project.update({ baselineStartDate: project.startDate, baselineEndDate: project.endDate, baselineCapturedAt: new Date() }, { transaction });
    for (const task of await Task.findAll({ where: { projectId: project.id }, transaction })) await task.update({ baselineStart: task.plannedStart, baselineDeadline: task.deadline }, { transaction });
    for (const milestone of await Milestone.findAll({ where: { projectId: project.id }, transaction })) await milestone.update({ baselineDueDate: milestone.dueDate }, { transaction });
    await AuditLog.create({ id: 'audit_' + randomUUID(), timestamp: new Date().toISOString(), userId: req.user.id, actionType: 'CAPTURE_BASELINE', entity: 'Project (' + project.id + ')', detail: rationale + ' Baseline end: ' + project.endDate }, { transaction });
  });
  res.json(project);
}));

router.put('/workspaces/:workspaceId/capacity/:userId', route(async (req, res) => {
  manager(req);
  const member = await WorkspaceMember.findOne({ where: { workspace_id: req.workspace.id, user_id: req.params.userId, status: 'active' } });
  if (!member) throw httpError(404, 'Active member not found.');
  const hours = Number(req.body.weeklyCapacityHours);
  const dates = req.body.unavailableDates === undefined ? [] : req.body.unavailableDates;
  if (req.body.weeklyCapacityHours == null || req.body.weeklyCapacityHours === '' || typeof req.body.weeklyCapacityHours === 'boolean' || !Number.isFinite(hours) || hours < 0 || hours > 80 || !Array.isArray(dates) || dates.length > 366 || dates.some(d => !validDate(d))) throw httpError(400, 'Capacity must be 0–80 hours per week; leave dates must use YYYY-MM-DD.');
  const user = await User.findByPk(req.params.userId);
  if (!user) throw httpError(404, 'Active member account not found.');
  await withTransaction(async transaction => {
    await user.update({ weeklyCapacityHours: hours, unavailableDates: [...new Set(dates)] }, { transaction });
    await AuditLog.create({ id: 'audit_' + randomUUID(), timestamp: new Date().toISOString(), userId: req.user.id, actionType: 'UPDATE_CAPACITY', entity: 'User (' + user.id + ')', detail: 'Weekly capacity: ' + hours + 'h; unavailable dates: ' + dates.join(', ') }, { transaction });
  });
  res.json({ id: user.id, weeklyCapacityHours: hours, unavailableDates: user.unavailableDates });
}));
module.exports = router;
