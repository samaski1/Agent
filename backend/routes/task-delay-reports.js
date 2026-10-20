const router = require('express').Router();
const { Op } = require('sequelize');
const { randomUUID } = require('crypto');
const { verifyToken } = require('../middleware/auth');
const { Task, TaskDelayReport, Project, Milestone, ChangeRequest, WorkspaceMember, User, Notification, AuditLog } = require('../models/index');
const { requireProject, requireWorkspace, httpError } = require('../services/workspaceScope');
const { validDateOnly, workspaceDate } = require('../services/dailyPlanOverview');
const { addDays } = require('../services/pmoDates');
const { transaction } = require('../services/transactions');

const REASONS = new Set(['dependency', 'resource', 'approval', 'client', 'scope', 'other']);
const REVIEW_STATES = new Set(['Acknowledged', 'More Info Requested', 'Date Approved', 'Closed']);
const OPEN_STATES = ['Open', 'Acknowledged', 'More Info Requested', 'Change Control Pending'];
const role = user => String(user.role || '').toLowerCase();
const manager = user => ['manager', 'pmo'].includes(role(user));
const dueDate = task => validDateOnly(task.due_date) ? task.due_date : validDateOnly(task.deadline) ? task.deadline : null;
const sendError = (res, error) => res.status(error.status || 500).json({ error: error.status ? error.message : 'Delay report could not be saved.' });
const route = handler => async (req, res) => { try { await handler(req, res); } catch (error) { if (!error.status) console.error('[Task delay report]', error); sendError(res, error); } };

async function taskFor(user, id) {
  const task = await Task.findByPk(id);
  if (!task) throw httpError(404, 'Task not found.');
  const project = await requireProject(user, task.projectId);
  return { task, project };
}

router.use(verifyToken);

router.get('/mine', route(async (req, res) => {
  const workspace = await requireWorkspace(req.user, req.query.workspaceId);
  res.json(await TaskDelayReport.findAll({ where: { workspace_id: workspace.id, reporterId: req.user.id,
    status: { [Op.in]: OPEN_STATES } }, order: [['createdAt', 'DESC']] }));
}));

router.post('/tasks/:taskId', route(async (req, res) => {
  const { task, project } = await taskFor(req.user, req.params.taskId);
  if (task.assigneeId !== req.user.id) throw httpError(403, 'Only the assigned task owner can report a delay.');
  const today = workspaceDate(new Date(), (await requireWorkspace(req.user, project.workspace_id)).timezone || 'Asia/Kolkata');
  const currentDueDate = dueDate(task);
  if (!currentDueDate || currentDueDate >= today || task.status === 'Completed' || task.approvalStatus === 'Rejected') throw httpError(409, 'Only an open, overdue task can be reported.');
  const reasonCode = String(req.body.reasonCode || '');
  const description = typeof req.body.description === 'string' ? req.body.description.trim() : '';
  const proposedDate = req.body.proposedDate || null;
  if (req.body.requestType === 'date_proposal' && !proposedDate) throw httpError(400, 'Choose a proposed completion date.');
  if (!REASONS.has(reasonCode)) throw httpError(400, 'Choose a delay reason.');
  if (description.length < 10 || description.length > 2000) throw httpError(400, 'Describe the delay in 10 to 2000 characters.');
  if (proposedDate && (!validDateOnly(proposedDate) || proposedDate <= today)) throw httpError(400, 'Proposed completion date must be after today.');
  const members = await WorkspaceMember.findAll({ where: { workspace_id: project.workspace_id, status: 'active' } });
  const memberIds = new Set(members.map(member => member.user_id));
  const memberAccounts = await User.findAll({ where: { id: { [Op.in]: [...memberIds] } }, attributes: ['id', 'role'] });
  const recipients = new Set([project.pmoId, project.managerId].filter(id => id && id !== req.user.id && memberIds.has(id)));
  for (const account of memberAccounts) if (['pmo', 'manager'].includes(role(account)) && account.id !== req.user.id) recipients.add(account.id);
  if (project.pmoId && !recipients.has(project.pmoId) && project.pmoId !== req.user.id) {
    const pmo = await User.findByPk(project.pmoId, { attributes: ['id', 'role'] });
    if (pmo && role(pmo) === 'pmo') recipients.add(pmo.id);
  }
  if (!recipients.size) throw httpError(409, 'Assign a PMO or manager in this workspace before reporting a delay.');
  const report = await transaction(async tx => {
    const currentTask = await Task.findByPk(task.id, { transaction: tx, lock: tx.LOCK.UPDATE });
    if (!currentTask || currentTask.assigneeId !== req.user.id || currentTask.status === 'Completed' || dueDate(currentTask) !== currentDueDate) throw httpError(409, 'The task changed. Reload it before reporting a delay.');
    const existing = await TaskDelayReport.findOne({ where: { taskId: task.id, status: { [Op.in]: OPEN_STATES } }, transaction: tx });
    if (existing) throw httpError(409, 'A delay report for this task is already awaiting PMO review.');
    const created = await TaskDelayReport.create({ id: randomUUID(), workspace_id: project.workspace_id, projectId: project.id, taskId: task.id,
      reporterId: req.user.id, reasonCode, description, originalDueDate: currentDueDate, proposedDate, status: 'Open' }, { transaction: tx });
    for (const recipientId of recipients) await Notification.create({ id: 'notif_' + randomUUID(), type: 'escalation',
      title: 'Overdue task reported', message: `${req.user.name} reported a delay on “${task.title}”: ${description.slice(0, 160)}`,
      workspace_id: project.workspace_id, projectId: project.id, taskId: task.id, recipientId, senderId: req.user.id,
      senderName: req.user.name, timestamp: new Date().toISOString(), priority: 'High', navigateTo: '/pmo-actions?workspaceId=' + encodeURIComponent(project.workspace_id) + '&delayReport=' + created.id }, { transaction: tx });
    await AuditLog.create({ id: 'audit_' + randomUUID(), timestamp: new Date().toISOString(), userId: req.user.id,
      actionType: 'TASK_DELAY_REPORTED', entity: `Task (${task.id})`, detail: `Delay reason: ${reasonCode}; report ${created.id}.`, ipAddress: req.ip }, { transaction: tx });
    return created;
  });
  res.status(201).json(report);
}));

router.get('/tasks/:taskId', route(async (req, res) => {
  const { task } = await taskFor(req.user, req.params.taskId);
  if (task.assigneeId !== req.user.id && !['manager', 'pmo', 'leadership'].includes(role(req.user))) throw httpError(403, 'This task report is not yours.');
  res.json(await TaskDelayReport.findAll({ where: { taskId: task.id }, order: [['createdAt', 'DESC']] }));
}));

router.get('/workspaces/:workspaceId', route(async (req, res) => {
  const workspace = await requireWorkspace(req.user, req.params.workspaceId);
  if (!['manager', 'pmo', 'leadership'].includes(role(req.user))) throw httpError(403, 'Manager, PMO or leadership access required.');
  const reports = await TaskDelayReport.findAll({ where: { workspace_id: workspace.id }, order: [['createdAt', 'DESC']], limit: 200 });
  const taskIds = [...new Set(reports.map(report => report.taskId))];
  const tasks = await Task.findAll({ where: { id: { [Op.in]: taskIds } }, attributes: ['id', 'title', 'status', 'deadline', 'due_date'] });
  const titles = new Map(tasks.map(task => [task.id, task.title]));
  res.json(reports.map(report => ({ ...report.toJSON(), taskTitle: titles.get(report.taskId) || 'Task removed' })));
}));

router.post('/:id/decision', route(async (req, res) => {
  if (!manager(req.user)) throw httpError(403, 'Only a Manager or PMO can review delay reports.');
  const report = await TaskDelayReport.findByPk(req.params.id);
  if (!report) throw httpError(404, 'Delay report not found.');
  const workspace = await requireWorkspace(req.user, report.workspace_id);
  const status = String(req.body.status || '');
  const note = typeof req.body.note === 'string' ? req.body.note.trim() : '';
  if (!REVIEW_STATES.has(status)) throw httpError(400, 'Choose a valid review decision.');
  if (note.length < 5 || note.length > 2000) throw httpError(400, 'Record a review note of 5 to 2000 characters.');
  if (status === 'Date Approved' && !report.proposedDate) throw httpError(409, 'No completion date was proposed.');
  const updated = await transaction(async tx => {
    const current = await TaskDelayReport.findByPk(report.id, { transaction: tx, lock: tx.LOCK.UPDATE });
    if (!['Open', 'Acknowledged', 'More Info Requested'].includes(current.status)) throw httpError(409, 'This report has already been sent to Change Control or closed.');
    let nextStatus = status;
    let changeRequestId = null;
    if (status === 'Date Approved') {
      const task = await Task.findByPk(current.taskId, { transaction: tx, lock: tx.LOCK.UPDATE });
      if (!task || task.status === 'Completed' || dueDate(task) !== current.originalDueDate) throw httpError(409, 'The task deadline or status changed. Review the task before approving the date.');
      if (current.proposedDate <= workspaceDate(new Date(), workspace.timezone || 'Asia/Kolkata')) throw httpError(409, 'The proposed date has passed. Request a new date.');
      const project = await Project.findByPk(current.projectId, { transaction: tx, lock: tx.LOCK.UPDATE });
      if (!project) throw httpError(404, 'Project no longer exists.');
      const linkedMilestones = (await Milestone.findAll({ where: { projectId: project.id }, transaction: tx }))
        .filter(milestone => Array.isArray(milestone.taskIds) && milestone.taskIds.includes(task.id) &&
          (milestone.baselineDueDate || project.baselineCapturedAt) && milestone.dueDate && current.proposedDate > milestone.dueDate);
      if (linkedMilestones.some(milestone => milestone.status === 'Completed')) throw httpError(409, 'A completed milestone cannot be rescheduled. Review it in Change Control first.');
      const affectsProjectEnd = Boolean(project.baselineCapturedAt && project.endDate && current.proposedDate > project.endDate);
      if (linkedMilestones.length || affectsProjectEnd) {
        const activeMembers = await WorkspaceMember.findAll({ where: { workspace_id: project.workspace_id, status: 'active' }, attributes: ['user_id'], transaction: tx });
        const eligible = await User.findAll({ where: { id: { [Op.in]: activeMembers.map(member => member.user_id) }, status: 'active' }, attributes: ['id', 'role'], transaction: tx });
        const managerReviewer = eligible.find(user => user.id === project.managerId && String(user.role).toLowerCase() === 'manager');
        if (!managerReviewer) throw httpError(409, 'Assign an active project manager before sending this proposal to Change Control.');
        const reviewer = req.user.id === managerReviewer.id
          ? eligible.find(user => user.id === project.pmoId && String(user.role).toLowerCase() === 'pmo')
            || eligible.find(user => user.id !== req.user.id && String(user.role).toLowerCase() === 'pmo')
            || eligible.find(user => user.id !== req.user.id && String(user.role).toLowerCase() === 'manager')
          : managerReviewer;
        if (!reviewer || reviewer.id === req.user.id) throw httpError(409, 'Assign another active Manager or PMO member to review this change.');
        const reviewerRole = String(reviewer.role).toLowerCase() === 'pmo' ? 'PMO' : 'Manager';
        const changes = linkedMilestones.map(milestone => ({ milestoneId: milestone.id, previousDueDate: milestone.dueDate, proposedDueDate: current.proposedDate }));
        const changeRequest = await ChangeRequest.create({ id: 'cr_' + randomUUID(), projectId: project.id,
          title: `Revise task completion date: ${task.title}`.slice(0, 200), description: current.description,
          impactAnalysis: `Delay report ${current.id}; reason: ${current.reasonCode}. Linked milestones: ${linkedMilestones.map(item => `${item.title} (${item.dueDate} to ${current.proposedDate})`).join(', ') || 'none'}. Task: ${current.originalDueDate} to ${current.proposedDate}.`,
          costImpact: 0, proposedEndDate: affectsProjectEnd ? current.proposedDate : null,
          linkedDelayReportId: current.id, milestoneChanges: changes, status: 'Pending Review',
          raisedDate: workspaceDate(new Date(), workspace.timezone || 'Asia/Kolkata'),
          reviewDueDate: addDays(workspaceDate(new Date(), workspace.timezone || 'Asia/Kolkata'), 3),
          submittedById: req.user.id, reviewerId: reviewer.id, reviewerRole,
          reviewHistory: [{ type: 'submitted', byId: req.user.id, note: 'Linked task date proposal sent to Change Control.', reviewerId: reviewer.id, reviewerRole, at: new Date().toISOString() }],
          projectEndDateAtSubmission: project.endDate || null,
          authorityLevelRequired: 'Manager', approvalChain: [{ role: reviewerRole, userId: reviewer.id, status: 'Pending', approved: false }] }, { transaction: tx });
        nextStatus = 'Change Control Pending';
        changeRequestId = changeRequest.id;
      } else {
        await task.update({ deadline: current.proposedDate, due_date: current.proposedDate,
          baselineDeadline: task.baselineDeadline || current.originalDueDate }, { transaction: tx });
      }
    }
    const at = new Date();
    await current.update({ status: nextStatus, changeRequestId, managerNote: note, reviewedById: req.user.id, reviewedAt: at,
      discussion: [...(current.discussion || []), { authorId: req.user.id, kind: 'decision', status: nextStatus, note, at: at.toISOString() }] }, { transaction: tx });
    await Notification.create({ id: 'notif_' + randomUUID(), type: 'task_update', title: 'Delay report reviewed',
      message: changeRequestId ? `${req.user.name} sent your proposed date to Change Control. The task deadline has not changed.` : `${req.user.name} marked your delay report ${status.toLowerCase()}: ${note.slice(0, 160)}`,
      workspace_id: current.workspace_id, projectId: current.projectId, taskId: current.taskId, recipientId: current.reporterId,
      senderId: req.user.id, senderName: req.user.name, timestamp: new Date().toISOString(), priority: 'Normal', navigateTo: '/tasks?workspaceId=' + encodeURIComponent(current.workspace_id) + '&taskId=' + encodeURIComponent(current.taskId) }, { transaction: tx });
    if (changeRequestId) {
      const project = await Project.findByPk(current.projectId, { transaction: tx });
      const changeRequest = await ChangeRequest.findByPk(changeRequestId, { transaction: tx });
      for (const recipientId of [changeRequest?.reviewerId].filter(Boolean)) {
        await Notification.create({ id: 'notif_' + randomUUID(), type: 'change_request', title: 'Date change needs approval',
          message: `A proposed task date affects a project milestone or project end date: ${current.taskId}.`,
          workspace_id: current.workspace_id, projectId: current.projectId, taskId: current.taskId, recipientId,
          senderId: req.user.id, senderName: req.user.name, timestamp: at.toISOString(), priority: 'High', navigateTo: '/governance?workspaceId=' + encodeURIComponent(current.workspace_id) + '&changeRequestId=' + encodeURIComponent(changeRequestId) }, { transaction: tx });
      }
    }
    await AuditLog.create({ id: 'audit_' + randomUUID(), timestamp: new Date().toISOString(), userId: req.user.id,
      actionType: 'TASK_DELAY_REVIEWED', entity: `TaskDelayReport (${current.id})`, detail: `${status}: ${note}`, ipAddress: req.ip }, { transaction: tx });
    return current;
  });
  res.json(updated);
}));

router.post('/:id/reply', route(async (req, res) => {
  const report = await TaskDelayReport.findByPk(req.params.id);
  if (!report) throw httpError(404, 'Delay report not found.');
  await requireWorkspace(req.user, report.workspace_id);
  if (report.reporterId !== req.user.id) throw httpError(403, 'Only the task owner can reply to this report.');
  const note = typeof req.body.note === 'string' ? req.body.note.trim() : '';
  if (note.length < 10 || note.length > 2000) throw httpError(400, 'Reply must be 10 to 2000 characters.');
  const updated = await transaction(async tx => {
    const current = await TaskDelayReport.findByPk(report.id, { transaction: tx, lock: tx.LOCK.UPDATE });
    if (current.status !== 'More Info Requested') throw httpError(409, 'PMO has not requested more information on this report.');
    const at = new Date();
    await current.update({ status: 'Open', discussion: [...(current.discussion || []), { authorId: req.user.id, kind: 'reply', note, at: at.toISOString() }] }, { transaction: tx });
    const project = await Project.findByPk(current.projectId, { transaction: tx });
    const recipients = [...new Set([project?.pmoId, project?.managerId, current.reviewedById].filter(id => id && id !== req.user.id))];
    for (const recipientId of recipients) await Notification.create({ id: 'notif_' + randomUUID(), type: 'task_update',
      title: 'Task owner replied to delay report', message: `${req.user.name} replied about “${project?.name || current.taskId}”: ${note.slice(0, 160)}`,
      workspace_id: current.workspace_id, projectId: current.projectId, taskId: current.taskId, recipientId,
      senderId: req.user.id, senderName: req.user.name, timestamp: at.toISOString(), priority: 'High',
      navigateTo: '/pmo-actions?workspaceId=' + encodeURIComponent(current.workspace_id) + '&delayReport=' + current.id }, { transaction: tx });
    await AuditLog.create({ id: 'audit_' + randomUUID(), timestamp: at.toISOString(), userId: req.user.id,
      actionType: 'TASK_DELAY_REPLY', entity: `TaskDelayReport (${current.id})`, detail: note, ipAddress: req.ip }, { transaction: tx });
    return current;
  });
  res.json(updated);
}));

module.exports = router;
