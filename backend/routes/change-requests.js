const { transaction: deliveryTransaction } = require('../services/transactions');
const router = require('express').Router();
const { randomUUID } = require('crypto');
const { Op } = require('sequelize');
const { ChangeRequest, Project, BudgetAllocation, Task, TaskDelayReport, Milestone, Notification, Workspace, WorkspaceMember, User, AuditLog } = require('../models/index');
const { verifyToken } = require('../middleware/auth');
const { domainScope, httpError } = require('../services/workspaceScope');
const { validDate, dateKey, addDays } = require('../services/pmoDates');
const { notifyWorkflow, resolveWorkflowActions } = require('../services/workflowNotifications');

router.use(verifyToken, domainScope('ChangeRequest'));
const handle = fn => async (req, res) => {
  try { await fn(req, res); }
  catch (error) {
    if (!error.status) console.error('[Change Control]', error);
    res.status(error.status || 500).json({ error: error.status ? error.message : 'Change control operation failed.' });
  }
};
const role = user => String(user?.role || '').toLowerCase();
const label = user => ({ manager: 'Manager', pmo: 'PMO', leadership: 'Leadership' })[role(user)] || null;
const weight = user => ({ manager: 1, pmo: 2, leadership: 3 })[role(user)] || 0;
const authority = cost => Math.abs(cost) > 2500000 ? 'Leadership' : Math.abs(cost) > 500000 ? 'PMO' : 'Manager';
const editable = new Set(['title', 'description', 'impactAnalysis', 'costImpact', 'proposedEndDate', 'reviewDueDate']);

function validate(body, today) {
  if (typeof body.title !== 'string' || !body.title.trim() || body.title.trim().length > 200) throw httpError(400, 'Enter a change title of 1 to 200 characters.');
  const description = body.description == null ? '' : body.description;
  const impactAnalysis = body.impactAnalysis == null ? '' : body.impactAnalysis;
  if (typeof description !== 'string' || description.length > 4000 || typeof impactAnalysis !== 'string' || impactAnalysis.length > 4000) throw httpError(400, 'Description and impact analysis must be at most 4000 characters.');
  if (!description.trim() || !impactAnalysis.trim()) throw httpError(400, 'Describe the proposal and its delivery impact before submitting.');
  if (typeof body.costImpact === 'boolean' || (body.costImpact != null && body.costImpact !== '' && typeof body.costImpact !== 'number' && typeof body.costImpact !== 'string')) throw httpError(400, 'Cost impact must be a whole number.');
  const cost = body.costImpact === '' || body.costImpact == null ? 0 : Number(body.costImpact);
  if (!Number.isSafeInteger(cost)) throw httpError(400, 'Cost impact must be a whole number.');
  if (body.proposedEndDate && !validDate(body.proposedEndDate)) throw httpError(400, 'Proposed end date must use YYYY-MM-DD.');
  if (body.reviewDueDate && (!validDate(body.reviewDueDate) || body.reviewDueDate < today)) throw httpError(400, 'Review date must be today or later (YYYY-MM-DD).');
  return { title: body.title.trim(), description: description.trim(), impactAnalysis: impactAnalysis.trim(), costImpact: cost,
    proposedEndDate: body.proposedEndDate || null, reviewDueDate: body.reviewDueDate || addDays(today, 3), authorityLevelRequired: authority(cost) };
}
function reason(body) {
  const value = body?.rationale ?? body?.note;
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 4000) throw httpError(400, 'Record a reason for the decision (up to 4000 characters).');
  return value.trim();
}
async function audit(req, id, type, detail, transaction) {
  await AuditLog.create({ id: 'audit_' + randomUUID(), timestamp: new Date().toISOString(), userId: req.user.id,
    actionType: type, entity: 'ChangeRequest (' + id + ')', detail, ipAddress: req.ip }, { transaction });
}
async function notify(transaction, project, recipientId, sender, title, message, changeRequestId) {
  const category = /needs|assigned to you|updated|review resumed/i.test(title) ? 'action' : 'decision';
  await notifyWorkflow({ type: 'change_request',
    category, entityType: 'change_request', entityId: changeRequestId, title, message, recipientIds: [recipientId], sender,
    workspaceId: project.workspace_id, projectId: project.id, priority: 'High', transaction,
    navigateTo: '/governance?workspaceId=' + encodeURIComponent(project.workspace_id) +
      (changeRequestId ? '&changeRequestId=' + encodeURIComponent(changeRequestId) : '') });
}
async function legacyRequester(cr, project, transaction) {
  if (cr.submittedById) return cr.submittedById;
  const submitted = (Array.isArray(cr.reviewHistory) ? cr.reviewHistory : []).find(entry => entry.type === 'submitted' && entry.byId)?.byId;
  const auditEntry = submitted ? null : await AuditLog.findOne({ where: {
    entity: `ChangeRequest (${cr.id})`, actionType: 'ADD_CHANGE_REQUEST'
  }, transaction });
  const candidate = submitted || auditEntry?.userId;
  if (!candidate) return null;
  const member = await WorkspaceMember.findOne({ where: { workspace_id: project.workspace_id, user_id: candidate, status: 'active' }, transaction });
  if (!member) return null;
  await cr.update({ submittedById: candidate }, { transaction });
  return candidate;
}
async function eligibleReviewers(project, transaction) {
  const memberships = await WorkspaceMember.findAll({ where: { workspace_id: project.workspace_id, status: 'active' }, attributes: ['user_id'], transaction });
  const ids = memberships.map(item => item.user_id);
  if (!ids.length) return [];
  const users = await User.findAll({ where: { id: { [Op.in]: ids }, status: 'active' }, attributes: ['id', 'name', 'role'], transaction });
  return users.filter(user => ['manager', 'pmo', 'leadership'].includes(role(user))).sort((a, b) => String(a.id).localeCompare(String(b.id)));
}
function requiredManager(project, reviewers) {
  const manager = reviewers.find(user => user.id === project.managerId && role(user) === 'manager');
  if (!manager) throw httpError(409, 'Assign an active Manager to this project before submitting a change request.');
  return manager;
}
function firstReviewer(project, requesterId, reviewers) {
  const manager = requiredManager(project, reviewers);
  if (manager.id !== requesterId) return manager;
  const alternate = reviewers.find(user => user.id === project.pmoId && user.id !== requesterId && role(user) === 'pmo')
    || reviewers.find(user => user.id !== requesterId && role(user) === 'pmo')
    || reviewers.find(user => user.id !== requesterId && role(user) === 'manager');
  if (!alternate) throw httpError(409, 'Assign another active Manager or PMO member to review the project manager’s request.');
  return alternate;
}
function finalReviewer(project, requiredRole, requesterId, priorReviewerId, reviewers) {
  const allowed = user => user.id !== requesterId && user.id !== priorReviewerId;
  if (requiredRole === 'PMO') {
    return reviewers.find(user => user.id === project.pmoId && allowed(user) && role(user) === 'pmo')
      || reviewers.find(user => allowed(user) && role(user) === 'pmo')
      || reviewers.find(user => allowed(user) && role(user) === 'leadership');
  }
  return reviewers.find(user => allowed(user) && role(user) === 'leadership');
}
function buildChain(project, requesterId, initial, requiredRole, reviewers) {
  const chain = [{ role: label(initial), userId: initial.id, status: 'Pending', approved: false }];
  if (weight(initial) < ({ Manager: 1, PMO: 2, Leadership: 3 })[requiredRole]) {
    const final = finalReviewer(project, requiredRole, requesterId, initial.id, reviewers);
    if (!final) throw httpError(409, `Assign an active ${requiredRole} approver other than the requester before submitting this change.`);
    chain.push({ role: label(final), userId: final.id, status: 'Awaiting', approved: false });
  }
  return chain;
}
const event = (type, userId, note, detail = {}) => ({ type, byId: userId, note, at: new Date().toISOString(), ...detail });
async function workspaceToday(project, transaction) {
  const workspace = await Workspace.findByPk(project.workspace_id, { transaction });
  return dateKey(new Date(), workspace?.timezone || 'Asia/Kolkata');
}
function present(record, project, reviewers) {
  const row = record.toJSON();
  if (row.status === 'Pending Review' && !row.reviewerId) {
    const manager = reviewers.find(user => user.id === project?.managerId && role(user) === 'manager');
    row.reviewerId = manager?.id || null;
    row.reviewerRole = 'Manager';
    row.needsAssignment = !manager;
  } else if (row.status === 'Pending Review' || row.status === 'On Hold') {
    row.needsAssignment = !reviewers.some(user => user.id === row.reviewerId && label(user) === row.reviewerRole);
  }
  row.reviewHistory = Array.isArray(row.reviewHistory) ? row.reviewHistory : [];
  return row;
}

router.get('/', handle(async (req, res) => {
  if (!['manager', 'pmo', 'leadership'].includes(role(req.user))) throw httpError(403, 'Change Control access requires Manager, PMO or Leadership.');
  const records = await ChangeRequest.findAll({ where: req.scopeWhere, order: [['createdAt', 'DESC']] });
  const projects = await Project.findAll({ where: { id: { [Op.in]: [...new Set(records.map(item => item.projectId))] } } });
  const projectById = new Map(projects.map(project => [project.id, project]));
  const reviewerByWorkspace = new Map();
  for (const project of projects) if (!reviewerByWorkspace.has(project.workspace_id)) reviewerByWorkspace.set(project.workspace_id, await eligibleReviewers(project));
  res.json(records.map(record => present(record, projectById.get(record.projectId), reviewerByWorkspace.get(projectById.get(record.projectId)?.workspace_id) || [])));
}));
router.post('/', handle(async (req, res) => {
  if (!['manager', 'pmo'].includes(role(req.user))) throw httpError(403, 'A Manager or PMO must raise a change request.');
  const created = await deliveryTransaction(async transaction => {
    const project = await Project.findByPk(req.body.projectId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!project) throw httpError(404, 'Project not found.');
    const today = await workspaceToday(project, transaction);
    const fields = validate(req.body, today);
    if (fields.proposedEndDate && project.startDate && fields.proposedEndDate < project.startDate) throw httpError(400, 'The proposed project end date cannot precede its start date.');
    const reviewers = await eligibleReviewers(project, transaction);
    const initial = firstReviewer(project, req.user.id, reviewers);
    const chain = buildChain(project, req.user.id, initial, fields.authorityLevelRequired, reviewers);
    const record = await ChangeRequest.create({ ...fields, id: 'cr_' + randomUUID(), projectId: project.id,
      status: 'Pending Review', raisedDate: today, submittedById: req.user.id, reviewerId: initial.id,
      reviewerRole: label(initial), approvalChain: chain,
      reviewHistory: [event('submitted', req.user.id, 'Submitted for review.', { reviewerId: initial.id, reviewerRole: label(initial) })],
      projectEndDateAtSubmission: project.endDate || null }, { transaction });
    await audit(req, record.id, 'ADD_CHANGE_REQUEST', record.title + '; assigned reviewer: ' + initial.id, transaction);
    await notify(transaction, project, initial.id, req.user, 'Change request needs your review', `${req.user.name} submitted “${record.title}” for ${project.name}.`, record.id);
    return record;
  });
  res.status(201).json(created);
}));
router.put('/:id', handle(async (req, res) => {
  if (!['manager', 'pmo'].includes(role(req.user))) throw httpError(403, 'A Manager or PMO must edit a change request.');
  if (Object.keys(req.body || {}).some(key => !editable.has(key))) throw httpError(400, 'Only request details can be edited. Use the review workflow for decisions.');
  const record = await deliveryTransaction(async transaction => {
    const cr = await ChangeRequest.findByPk(req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!cr) throw httpError(404, 'Change request not found.');
    if (!['Pending Review', 'On Hold'].includes(cr.status)) throw httpError(409, 'Decided change requests are immutable.');
    if (cr.linkedDelayReportId) throw httpError(409, 'This date proposal is managed by its linked delay report.');
    const previousChain = Array.isArray(cr.approvalChain) ? cr.approvalChain : [];
    if (previousChain.some(stage => stage.status === 'Approved' || stage.approved)) throw httpError(409, 'A reviewed request cannot be edited. Submit a new change.');
    const project = await Project.findByPk(cr.projectId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!project) throw httpError(404, 'Project no longer exists.');
    await legacyRequester(cr, project, transaction);
    if (cr.submittedById && cr.submittedById !== req.user.id) throw httpError(403, 'Only the requester can edit this proposal.');
    const today = await workspaceToday(project, transaction);
    const fields = validate({ ...cr.toJSON(), ...req.body }, today);
    if (fields.proposedEndDate && project.startDate && fields.proposedEndDate < project.startDate) throw httpError(400, 'The proposed project end date cannot precede its start date.');
    const reviewers = await eligibleReviewers(project, transaction);
    const initial = cr.reviewerId ? reviewers.find(user => user.id === cr.reviewerId) : firstReviewer(project, cr.submittedById || req.user.id, reviewers);
    if (!initial) throw httpError(409, 'The assigned reviewer is unavailable. Assign an active reviewer before editing.');
    const chain = buildChain(project, cr.submittedById || req.user.id, initial, fields.authorityLevelRequired, reviewers);
    if (cr.status === 'On Hold') chain[0].status = 'On Hold';
    await cr.update({ ...fields, approvalChain: chain, reviewerId: initial.id, reviewerRole: label(initial),
      projectEndDateAtSubmission: project.endDate || null,
      reviewHistory: [...(cr.reviewHistory || []), event('updated', req.user.id, 'Request details updated for review.')] }, { transaction });
    await audit(req, cr.id, 'UPDATE_CHANGE_REQUEST', cr.title, transaction);
    await notify(transaction, project, initial.id, req.user, 'Change request updated', `${req.user.name} updated “${cr.title}”.`, cr.id);
    return cr;
  });
  res.json(record);
}));

router.post('/:id/reassign', handle(async (req, res) => {
  if (!['manager', 'pmo'].includes(role(req.user))) throw httpError(403, 'A Manager or PMO must restore the review route.');
  const record = await deliveryTransaction(async transaction => {
    const cr = await ChangeRequest.findByPk(req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!cr) throw httpError(404, 'Change request not found.');
    if (!['Pending Review', 'On Hold'].includes(cr.status)) throw httpError(409, 'Decided requests cannot be reassigned.');
    const project = await Project.findByPk(cr.projectId, { transaction });
    if (!project) throw httpError(404, 'Project no longer exists.');
    await legacyRequester(cr, project, transaction);
    if (role(req.user) === 'manager' && req.user.id !== project.managerId) throw httpError(403, 'Only the project manager or a PMO can restore its review route.');
    const reviewers = await eligibleReviewers(project, transaction);
    const chain = Array.isArray(cr.approvalChain) ? [...cr.approvalChain] : [];
    const currentIndex = chain.findIndex(stage => ['Pending', 'On Hold'].includes(stage.status));
    const hasFirstApproval = chain.some(stage => stage.status === 'Approved' || stage.approved);
    const priorReviewer = [...chain].reverse().find(stage => stage.status === 'Approved' || stage.approved)?.userId;
    const requiredRole = cr.authorityLevelRequired || authority(Number(cr.costImpact || 0));
    const next = hasFirstApproval
      ? finalReviewer(project, requiredRole, cr.submittedById, priorReviewer, reviewers)
      : firstReviewer(project, cr.submittedById, reviewers);
    if (!next) throw httpError(409, 'No eligible reviewer is available for this approval stage.');
    if (next.id === cr.submittedById) throw httpError(409, 'The requester cannot review their own change.');
    if (next.id === cr.reviewerId && label(next) === cr.reviewerRole) throw httpError(409, 'The assigned reviewer is already available.');
    let updatedChain;
    if (currentIndex < 0 && !hasFirstApproval) {
      updatedChain = buildChain(project, cr.submittedById, next, requiredRole, reviewers);
    } else {
      if (currentIndex < 0) throw httpError(409, 'The approval route is incomplete. Review the request before reassignment.');
      updatedChain = chain;
      updatedChain[currentIndex] = { ...chain[currentIndex], userId: next.id, role: label(next),
        status: cr.status === 'On Hold' ? 'On Hold' : 'Pending', approved: false };
    }
    const previousReviewerId = cr.reviewerId;
    await cr.update({ reviewerId: next.id, reviewerRole: label(next), approvalChain: updatedChain,
      reviewHistory: [...(cr.reviewHistory || []), event('reassigned', req.user.id,
        'Review reassigned to an active project authority.', { reviewerId: next.id, reviewerRole: label(next) })] }, { transaction });
    await audit(req, cr.id, 'REASSIGN_CHANGE_REQUEST', 'Assigned reviewer: ' + next.id, transaction);
    if (previousReviewerId && previousReviewerId !== next.id) await resolveWorkflowActions({ entityType: 'change_request', entityId: cr.id, recipientIds: [previousReviewerId], transaction });
    await notify(transaction, project, next.id, req.user, 'Change request assigned to you',
      `Please review “${cr.title}” for ${project.name}.`, cr.id);
    return cr;
  });
  res.json(record);
}));

async function decide(req, res, decision) {
  if (!['approve', 'reject', 'hold', 'resume'].includes(decision)) throw httpError(400, 'Choose Approve, Reject, Hold, or Resume.');
  const rationale = reason(req.body);
  const record = await deliveryTransaction(async transaction => {
    const cr = await ChangeRequest.findByPk(req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
    if (!cr) throw httpError(404, 'Change request not found.');
    if (['Approved', 'Rejected'].includes(cr.status)) throw httpError(409, 'This change request has already been decided.');
    const project = await Project.findByPk(cr.projectId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!project) throw httpError(404, 'Project no longer exists.');
    await legacyRequester(cr, project, transaction);
    const reviewers = await eligibleReviewers(project, transaction);
    const today = await workspaceToday(project, transaction);
    const legacy = !cr.reviewerId;
    const assigned = legacy ? reviewers.find(user => user.id === project.managerId && role(user) === 'manager')
      : reviewers.find(user => user.id === cr.reviewerId && label(user) === cr.reviewerRole);
    if (!assigned) throw httpError(409, 'The assigned reviewer is unavailable. Assign an active project manager or reviewer before deciding.');
    if (decision === 'resume') {
      if (cr.status !== 'On Hold') throw httpError(409, 'Only a held request can resume review.');
      if (req.user.id !== assigned.id && req.user.id !== cr.submittedById) throw httpError(403, 'Only the requester or assigned reviewer can resume this request.');
      const chain = Array.isArray(cr.approvalChain) ? [...cr.approvalChain] : [];
      const index = chain.findIndex(stage => stage.userId === assigned.id && stage.status === 'On Hold');
      if (index >= 0) chain[index] = { ...chain[index], status: 'Pending' };
      await cr.update({ status: 'Pending Review', holdReason: null, reviewerId: assigned.id, reviewerRole: label(assigned), approvalChain: chain,
        reviewHistory: [...(cr.reviewHistory || []), event('resumed', req.user.id, rationale, { reviewerId: assigned.id })] }, { transaction });
      await audit(req, cr.id, 'RESUME_CHANGE_REQUEST', rationale, transaction);
      await notify(transaction, project, req.user.id === assigned.id ? cr.submittedById : assigned.id, req.user,
        'Change request review resumed', `${req.user.name} resumed “${cr.title}”: ${rationale.slice(0, 160)}`, cr.id);
      return cr;
    }
    if (cr.status !== 'Pending Review') throw httpError(409, 'Resume this held request before recording a decision.');
    if (req.user.id !== assigned.id) throw httpError(403, 'Only the assigned reviewer can decide this request.');
    if (cr.submittedById === req.user.id) throw httpError(403, 'You cannot decide your own change request.');
    const requiredRole = cr.authorityLevelRequired || authority(Number(cr.costImpact || 0));
    let chain;
    if (legacy) {
      chain = buildChain(project, cr.submittedById, assigned, requiredRole, reviewers);
      const prior = Array.isArray(cr.approvalChain) && cr.approvalChain.length
        ? [event('legacy_record', null, 'Previous approval chain retained.', { snapshot: cr.approvalChain })] : [];
      cr.reviewHistory = [...(cr.reviewHistory || []), ...prior];
    } else chain = Array.isArray(cr.approvalChain) ? [...cr.approvalChain] : [];
    const currentIndex = chain.findIndex(stage => stage.userId === assigned.id && stage.status === 'Pending');
    if (currentIndex < 0) throw httpError(409, 'The approval route changed. Reload the request before deciding.');
    chain[currentIndex] = { ...chain[currentIndex], status: decision === 'approve' ? 'Approved' : decision === 'hold' ? 'On Hold' : 'Rejected',
      approved: decision === 'approve', note: rationale, decidedAt: new Date().toISOString() };
    const history = [...(cr.reviewHistory || []), event(decision === 'approve' ? 'approved' : decision === 'reject' ? 'rejected' : 'held', req.user.id, rationale,
      { reviewerId: assigned.id, reviewerRole: label(assigned) })];
    if (decision === 'hold') {
      await cr.update({ status: 'On Hold', holdReason: rationale, reviewerId: assigned.id, reviewerRole: label(assigned),
        approvalChain: chain, reviewHistory: history }, { transaction });
      await audit(req, cr.id, 'HOLD_CHANGE_REQUEST', rationale, transaction);
      await resolveWorkflowActions({ entityType: 'change_request', entityId: cr.id, transaction });
      await notify(transaction, project, cr.submittedById, req.user, 'Change request put on hold', `${req.user.name} put “${cr.title}” on hold: ${rationale.slice(0, 160)}`, cr.id);
      return cr;
    }
    if (decision === 'approve' && currentIndex + 1 < chain.length) {
      const next = chain[currentIndex + 1];
      const nextReviewer = reviewers.find(user => user.id === next.userId && label(user) === next.role);
      if (!nextReviewer || nextReviewer.id === cr.submittedById) throw httpError(409, 'The next approver is unavailable. Assign an eligible approver before forwarding.');
      chain[currentIndex + 1] = { ...next, status: 'Pending' };
      await cr.update({ reviewerId: nextReviewer.id, reviewerRole: label(nextReviewer), approvalChain: chain,
        reviewDueDate: addDays(today, 3), reviewHistory: [...history, event('forwarded', req.user.id,
          `Forwarded to ${label(nextReviewer)} for final approval.`, { reviewerId: nextReviewer.id, reviewerRole: label(nextReviewer) })] }, { transaction });
      await audit(req, cr.id, 'FORWARD_CHANGE_REQUEST', rationale + '; next reviewer: ' + nextReviewer.id, transaction);
      await resolveWorkflowActions({ entityType: 'change_request', entityId: cr.id, transaction });
      await notify(transaction, project, nextReviewer.id, req.user, 'Change request needs final approval', `${req.user.name} reviewed “${cr.title}” and forwarded it to you.`, cr.id);
      await notify(transaction, project, cr.submittedById, req.user, 'Change request forwarded', `“${cr.title}” passed the first review and awaits ${label(nextReviewer)} approval.`, cr.id);
      return cr;
    }
    let delayReport = null;
    let task = null;
    const milestones = [];
    if (cr.linkedDelayReportId) {
      delayReport = await TaskDelayReport.findByPk(cr.linkedDelayReportId, { transaction, lock: transaction.LOCK.UPDATE });
      task = delayReport && await Task.findByPk(delayReport.taskId, { transaction, lock: transaction.LOCK.UPDATE });
      if (!delayReport || !task || delayReport.projectId !== project.id || task.projectId !== project.id ||
          delayReport.changeRequestId !== cr.id || delayReport.status !== 'Change Control Pending') {
        throw httpError(409, 'The linked task or date proposal changed. Review it before deciding.');
      }
      if (decision === 'approve') {
        if (task.status === 'Completed' || (task.due_date || task.deadline) !== delayReport.originalDueDate) throw httpError(409, 'The linked task changed. Reject this request and review its deadline.');
        if (delayReport.proposedDate <= today) throw httpError(409, 'The proposed date has passed. Reject this change and request a new date.');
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
    const before = { endDate: project.endDate, budget: project.budget };
    if (decision === 'approve') {
      if (cr.proposedEndDate && project.startDate && cr.proposedEndDate < project.startDate) throw httpError(409, 'The proposed end date precedes the project start. Review the schedule.');
      if (cr.proposedEndDate && cr.submittedById && (project.endDate || null) !== (cr.projectEndDateAtSubmission || null)) {
        throw httpError(409, 'The project end date changed during review. Submit an updated proposal before approval.');
      }
      const newBudget = Number(project.budget || 0) + Number(cr.costImpact || 0);
      if (!Number.isSafeInteger(newBudget) || newBudget < 0) throw httpError(409, 'This change would make the project budget invalid.');
      await project.update({ budget: newBudget, ...(cr.proposedEndDate ? { endDate: cr.proposedEndDate } : {}) }, { transaction });
      const allocation = await BudgetAllocation.findOne({ where: { projectId: project.id }, transaction });
      if (allocation) await allocation.update({ total: newBudget }, { transaction });
      if (delayReport) {
        await task.update({ deadline: delayReport.proposedDate, due_date: delayReport.proposedDate,
          baselineDeadline: task.baselineDeadline || delayReport.originalDueDate }, { transaction });
        for (const { milestone, newDate } of milestones) await milestone.update({ dueDate: newDate }, { transaction });
      }
    }
    const finalStatus = decision === 'approve' ? 'Approved' : 'Rejected';
    await cr.update({ status: finalStatus, decisionDate: today, rationale, finalApproverId: req.user.id,
      reviewerId: null, reviewerRole: null, holdReason: null, approvalChain: chain, reviewHistory: history }, { transaction });
    if (delayReport) {
      const status = decision === 'approve' ? 'Date Approved' : 'Change Rejected';
      await delayReport.update({ status, managerNote: rationale, reviewedById: req.user.id, reviewedAt: new Date(),
        discussion: [...(delayReport.discussion || []), { authorId: req.user.id, kind: 'change_control_decision', status, note: rationale, at: new Date().toISOString() }] }, { transaction });
      await Notification.create({ id: 'notif_' + randomUUID(), type: 'change_request', title: decision === 'approve' ? 'Revised task date approved' : 'Revised task date rejected',
        message: rationale.slice(0, 160), projectId: project.id, taskId: task.id, workspace_id: project.workspace_id,
        recipientId: delayReport.reporterId, senderId: req.user.id, senderName: req.user.name, timestamp: new Date().toISOString(),
        navigateTo: '/tasks?workspaceId=' + encodeURIComponent(project.workspace_id) + '&taskId=' + encodeURIComponent(task.id) }, { transaction });
    }
    await audit(req, cr.id, decision === 'approve' ? 'APPROVE_CHANGE_REQUEST' : 'REJECT_CHANGE_REQUEST',
      JSON.stringify({ rationale, before, after: { endDate: project.endDate, budget: project.budget }, decision }), transaction);
    await resolveWorkflowActions({ entityType: 'change_request', entityId: cr.id, transaction });
    await notify(transaction, project, cr.submittedById, req.user, `Change request ${finalStatus.toLowerCase()}`,
      `${req.user.name} ${finalStatus.toLowerCase()} “${cr.title}”: ${rationale.slice(0, 160)}`, cr.id);
    return cr;
  });
  res.json(record);
}
router.post('/:id/decision', handle(async (req, res) => decide(req, res, req.body?.decision)));
// Older clients use this route. It runs the same reviewer, authority and transaction checks.
router.post('/:id/approve', handle(async (req, res) => {
  if (typeof req.body?.approved !== 'boolean') throw httpError(400, 'Choose whether to approve or reject this request.');
  return decide(req, res, req.body.approved ? 'approve' : 'reject');
}));
module.exports = router;
