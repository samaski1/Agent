const { transaction: deliveryTransaction } = require('../services/transactions');
const router = require('express').Router();
const { randomUUID } = require('crypto');
const { ChangeRequest, Project, BudgetAllocation, Task, TaskDelayReport, Milestone, Notification, Workspace, AuditLog } = require('../models/index');
const { verifyToken } = require('../middleware/auth');
const { domainScope, httpError } = require('../services/workspaceScope');
const { validDate, dateKey, addDays } = require('../services/pmoDates');

router.use(verifyToken, domainScope('ChangeRequest'));
const handle = fn => async (req, res) => {
  try { await fn(req, res); }
  catch (err) { console.error('[Change Control]', err.message); res.status(err.status || 500).json({ error: err.status ? err.message : 'Change control operation failed.' }); }
};
const authority = cost => Math.abs(cost) > 2500000 ? 'Leadership' : Math.abs(cost) > 500000 ? 'PMO' : 'Manager';
function validate(body) {
  if (typeof body.title !== 'string' || !body.title.trim() || body.title.length > 200) throw httpError(400, 'Enter a change title of 1 to 200 characters.');
  const cost = Number(body.costImpact || 0);
  if (!Number.isFinite(cost)) throw httpError(400, 'Cost impact must be a number.');
  if (body.proposedEndDate && !validDate(body.proposedEndDate)) throw httpError(400, 'Proposed end date must use YYYY-MM-DD.');
  if (body.reviewDueDate && !validDate(body.reviewDueDate)) throw httpError(400, 'Review date must use YYYY-MM-DD.');
  return { title: body.title.trim(), description: body.description || '', impactAnalysis: body.impactAnalysis || '', costImpact: cost, proposedEndDate: body.proposedEndDate || null, reviewDueDate: body.reviewDueDate || addDays(dateKey(), 3), authorityLevelRequired: authority(cost) };
}
async function audit(req, id, type, detail, transaction) {
  await AuditLog.create({ id: 'audit_' + randomUUID(), timestamp: new Date().toISOString(), userId: req.user.id, actionType: type, entity: 'ChangeRequest (' + id + ')', detail, ipAddress: req.ip }, { transaction });
}
router.get('/', handle(async (req, res) => res.json(await ChangeRequest.findAll({ where: req.scopeWhere, order: [['createdAt', 'DESC']] }))));
router.post('/', handle(async (req, res) => {
  const userRoleLower = String(req.user.role || '').toLowerCase();
  if (!['manager', 'pmo'].includes(userRoleLower)) throw httpError(403, 'A Manager or PMO must raise a change request.');
  const fields = validate(req.body);
  const cr = await deliveryTransaction(async transaction => {
    const record = await ChangeRequest.create({ ...fields, id: 'cr_' + randomUUID(), projectId: req.body.projectId, status: 'Pending Review', raisedDate: dateKey(), approvalChain: [{ role: fields.authorityLevelRequired, approved: false, note: '' }] }, { transaction });
    await audit(req, record.id, 'ADD_CHANGE_REQUEST', record.title, transaction);
    return record;
  });
  res.status(201).json(cr);
}));
router.put('/:id', handle(async (req, res) => {
  const userRoleLower = String(req.user.role || '').toLowerCase();
  if (!['manager', 'pmo'].includes(userRoleLower)) throw httpError(403, 'A Manager or PMO must edit a change request.');
  if (['status', 'rationale', 'decisionDate', 'finalApproverId', 'approvalChain', 'authorityLevelRequired'].some(key => req.body[key] !== undefined)) throw httpError(400, 'Use the approval workflow to record a decision.');
  const record = await deliveryTransaction(async transaction => {
    const cr = await ChangeRequest.findByPk(req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!cr) throw httpError(404, 'Change request not found.');
    if (cr.status !== 'Pending Review') throw httpError(409, 'Decided change requests are immutable.');
    if (cr.linkedDelayReportId) throw httpError(409, 'This date proposal is managed by the linked delay report. Decide it through Change Control.');
    const fields = validate({ ...cr.toJSON(), ...req.body });
    await cr.update({ ...fields, approvalChain: [{ role: fields.authorityLevelRequired, approved: false, note: '' }] }, { transaction });
    await audit(req, cr.id, 'UPDATE_CHANGE_REQUEST', cr.title, transaction);
    return cr;
  });
  res.json(record);
}));
router.post('/:id/approve', handle(async (req, res) => {
  const rationale = req.body.rationale || req.body.note;
  if (typeof rationale !== 'string' || !rationale.trim() || rationale.length > 4000) throw httpError(400, 'Record a reason for the decision.');
  const record = await deliveryTransaction(async transaction => {
    const cr = await ChangeRequest.findByPk(req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!cr) throw httpError(404, 'Change request not found.');
    if (cr.status !== 'Pending Review') throw httpError(409, 'This change request has already been decided.');
    const weights = { manager: 1, pmo: 2, leadership: 3 };
    const reqRoleWeight = weights[String(req.user.role || '').toLowerCase()] || 0;
    const authRequiredWeight = weights[String(cr.authorityLevelRequired || '').toLowerCase()] || 1;
    if (reqRoleWeight < authRequiredWeight) throw httpError(403, 'This change requires ' + cr.authorityLevelRequired + ' authority.');
    const approved = req.body.approved !== false;
    const project = await Project.findByPk(cr.projectId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!project) throw httpError(404, 'Project no longer exists.');
    const before = { endDate: project.endDate, budget: project.budget };
    let delayReport = null;
    let task = null;
    let milestones = [];
    if (cr.linkedDelayReportId) {
      delayReport = await TaskDelayReport.findByPk(cr.linkedDelayReportId, { transaction, lock: transaction.LOCK.UPDATE });
      task = delayReport && await Task.findByPk(delayReport.taskId, { transaction, lock: transaction.LOCK.UPDATE });
      if (!delayReport || !task || delayReport.projectId !== project.id || task.projectId !== project.id ||
          delayReport.changeRequestId !== cr.id || delayReport.status !== 'Change Control Pending') {
        throw httpError(409, 'The linked task or date proposal changed. Review it before deciding.');
      }
      if (approved) {
        if (task.status === 'Completed' || (task.due_date || task.deadline) !== delayReport.originalDueDate) throw httpError(409, 'The linked task changed. Reject this request and review its deadline.');
        const workspace = await Workspace.findByPk(project.workspace_id, { transaction });
        if (delayReport.proposedDate <= dateKey(new Date(), workspace?.timezone || 'Asia/Kolkata')) throw httpError(409, 'The proposed date has passed. Reject this change and request a new date.');
        for (const change of cr.milestoneChanges || []) {
          const milestone = await Milestone.findByPk(change.milestoneId, { transaction, lock: transaction.LOCK.UPDATE });
          if (!milestone || milestone.projectId !== project.id || milestone.status === 'Completed' ||
              !Array.isArray(milestone.taskIds) || !milestone.taskIds.includes(task.id) ||
              milestone.dueDate !== change.previousDueDate || change.proposedDueDate !== delayReport.proposedDate) {
            throw httpError(409, 'A linked milestone changed. Reject this request and review the schedule.');
          }
          milestones.push({ milestone, newDate: change.proposedDueDate });
        }
      }
    }
    if (approved) {
      const newBudget = Number(project.budget || 0) + Number(cr.costImpact || 0);
      if (newBudget < 0) throw httpError(400, 'Approved budget cannot be negative.');
      await project.update({ budget: newBudget, ...(cr.proposedEndDate ? { endDate: cr.proposedEndDate } : {}) }, { transaction });
      const allocation = await BudgetAllocation.findOne({ where: { projectId: project.id }, transaction });
      if (allocation) await allocation.update({ total: newBudget }, { transaction });
      if (delayReport) {
        await task.update({ deadline: delayReport.proposedDate, due_date: delayReport.proposedDate,
          baselineDeadline: task.baselineDeadline || delayReport.originalDueDate }, { transaction });
        for (const { milestone, newDate } of milestones) await milestone.update({ dueDate: newDate }, { transaction });
      }
    }
    await cr.update({ status: approved ? 'Approved' : 'Rejected', decisionDate: dateKey(), rationale: rationale.trim(), finalApproverId: req.user.id, approvalChain: [{ role: cr.authorityLevelRequired, approved, note: rationale.trim(), userId: req.user.id, decidedAt: new Date().toISOString() }] }, { transaction });
    if (delayReport) {
      const status = approved ? 'Date Approved' : 'Change Rejected';
      await delayReport.update({ status, managerNote: rationale.trim(), reviewedById: req.user.id, reviewedAt: new Date(),
        discussion: [...(delayReport.discussion || []), { authorId: req.user.id, kind: 'change_control_decision', status, note: rationale.trim(), at: new Date().toISOString() }] }, { transaction });
      await Notification.create({ id: 'notif_' + randomUUID(), type: 'change_request', title: approved ? 'Revised task date approved' : 'Revised task date rejected',
        message: rationale.trim().slice(0, 160), projectId: project.id, taskId: task.id, workspace_id: project.workspace_id,
        recipientId: delayReport.reporterId, senderId: req.user.id, senderName: req.user.name, timestamp: new Date().toISOString(),
        navigateTo: '/tasks?workspaceId=' + encodeURIComponent(project.workspace_id) + '&taskId=' + encodeURIComponent(task.id) }, { transaction });
    }
    await audit(req, cr.id, approved ? 'APPROVE_CHANGE_REQUEST' : 'REJECT_CHANGE_REQUEST', JSON.stringify({ rationale, before, after: { endDate: project.endDate, budget: project.budget }, approved }), transaction);
    return cr;
  });
  res.json(record);
}));
module.exports = router;
