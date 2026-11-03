const { randomUUID } = require('crypto');
const { Op } = require('sequelize');
const { sequelize, Workspace, WorkspaceMember, User, LeaveRequest, LeaveEvent, LeaveMonthPlan, WorkspaceHoliday, OrgLeave, Notification, Project, Task, TimeEntry, BillingTerms, BillingTimeCharge, BillingAllocation } = require('../models/index');
const { dateKey } = require('./pmoDates');
const { findOrCreateNotification } = require('./notificationDelivery');
const { notifyWorkflow, resolveWorkflowActions } = require('./workflowNotifications');
const { billingDayHours, clientRatePaise } = require('./billingPolicy');

const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const role = user => String(user?.role || '').toLowerCase();
const plain = row => row?.toJSON ? row.toJSON() : row;
const dateOk = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
const monthOk = value => typeof value === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(value);
const nextDay = value => new Date(Date.parse(`${value}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
const daysBetween = (start, end) => Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400000);
const monthRange = month => {
  if (!monthOk(month)) fail(400, 'Month must use YYYY-MM.');
  return { start: `${month}-01`, end: new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).toISOString().slice(0, 10) };
};
const workday = (date, holidays = null) => ![0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay()) && !holidays?.has(date);

function calendarBreakdown(month, holidays = []) {
  const { start, end } = monthRange(month);
  const holidayDates = new Set(holidays.map(item => item.date));
  let calendarDays = 0; let weekendDays = 0; let holidayDays = 0; let workingDays = 0;
  for (let date = start; date <= end; date = nextDay(date)) {
    calendarDays++;
    if ([0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay())) weekendDays++;
    else if (holidayDates.has(date)) holidayDays++;
    else workingDays++;
  }
  return { calendarDays, weekendDays, holidayDays, workingDays, holidays };
}

async function listHolidays(user, workspaceId, month) {
  await scope(user, workspaceId);
  const { start, end } = monthRange(month);
  return calendarBreakdown(month, (await WorkspaceHoliday.findAll({ where: { workspaceId, date: { [Op.between]: [start, end] } }, order: [['date', 'ASC']] })).map(plain));
}

async function saveHoliday(user, workspaceId, date, name) {
  if (!dateOk(date) || !String(name || '').trim() || String(name).trim().length > 100) fail(400, 'Enter a valid holiday date and name.');
  if (!workday(date)) fail(400, 'Weekends are already excluded from working days. Choose a weekday holiday.');
  return sequelize.transaction(async transaction => {
    await scope(user, workspaceId, transaction);
    if (!['manager', 'pmo', 'leadership'].includes(role(user))) fail(403, 'A Manager, PMO or Leadership member must maintain holidays.');
    const [holiday, created] = await WorkspaceHoliday.findOrCreate({ where: { workspaceId, date }, defaults: { name: String(name).trim(), createdById: user.id }, transaction });
    if (!created) await holiday.update({ name: String(name).trim(), createdById: user.id }, { transaction });
    if (created) await notifyHolidayAllocationManagers(workspaceId, date, transaction);
    return plain(holiday);
  });
}

async function removeHoliday(user, workspaceId, id) {
  return sequelize.transaction(async transaction => {
    await scope(user, workspaceId, transaction);
    if (!['manager', 'pmo', 'leadership'].includes(role(user))) fail(403, 'A Manager, PMO or Leadership member must maintain holidays.');
    const holiday = await WorkspaceHoliday.findOne({ where: { id, workspaceId }, transaction });
    if (!holiday) fail(404, 'Holiday not found.');
    await holiday.destroy({ transaction });
    return { success: true };
  });
}

async function scope(user, workspaceId, transaction = null) {
  const workspace = await Workspace.findByPk(workspaceId, { transaction });
  const member = workspace && await WorkspaceMember.findOne({ where: { workspace_id: workspaceId, user_id: user.id, status: 'active' }, transaction });
  if (!workspace || workspace.status !== 'active' || !member) fail(404, 'Active workspace membership not found.');
  return workspace;
}

async function reviewers(user, workspaceId, transaction = null) {
  const members = await WorkspaceMember.findAll({ where: { workspace_id: workspaceId, status: 'active' }, attributes: ['user_id'], transaction });
  const users = await User.findAll({ where: { id: { [Op.in]: members.map(item => item.user_id) }, status: 'active' }, attributes: ['id', 'name', 'role'], transaction });
  const wanted = role(user) === 'manager' || role(user) === 'leadership' ? ['leadership'] : ['manager'];
  const matching = users.filter(item => item.id !== user.id && wanted.includes(role(item)));
  if (matching.length) return matching.map(item => plain(item));
  const fallback = role(user) === 'manager' || role(user) === 'leadership' ? 'pmo' : 'leadership';
  return users.filter(item => item.id !== user.id && role(item) === fallback).map(item => plain(item));
}

async function notify(workspaceId, recipientId, title, message, transaction, id = null, month = null, meta = {}) {
  if (!id) return notifyWorkflow({ type: 'leave', title, message, recipientIds: [recipientId],
    workspaceId, category: meta.category || 'update', entityType: meta.entityType || null,
    entityId: meta.entityId || null, eventKey: meta.eventKey, sender: meta.sender,
    priority: meta.category === 'action' ? 'High' : 'Normal', transaction,
    navigateTo: '/calendar?leave=1' + (month ? '&month=' + encodeURIComponent(month) : '') });
  const fields = { id: id || 'notif_' + randomUUID(), type: 'leave', title, message, recipientId, workspace_id: workspaceId,
    category: 'reminder', timestamp: new Date().toISOString(), priority: 'Normal', navigateTo: '/calendar?leave=1' + (month ? '&month=' + encodeURIComponent(month) : '') + '&workspaceId=' + encodeURIComponent(workspaceId) };
  if (id) await findOrCreateNotification({ where: { id }, defaults: fields, transaction });
  else await Notification.create(fields, { transaction });
}

async function monthPlan(user, workspaceId, month) {
  await scope(user, workspaceId);
  const { start, end } = monthRange(month);
  const [own, toReview, activeMembers, choices, response, importedOwn, holidayRows] = await Promise.all([
    LeaveRequest.findAll({ where: { workspaceId, userId: user.id, startDate: { [Op.lte]: end }, endDate: { [Op.gte]: start } }, order: [['startDate', 'ASC']] }),
    LeaveRequest.findAll({ where: { workspaceId, reviewerId: user.id, userId: { [Op.ne]: user.id }, [Op.or]: [
      { status: 'PENDING' }, { startDate: { [Op.lte]: end }, endDate: { [Op.gte]: start } }
    ] }, order: [['startDate', 'ASC']] }),
    WorkspaceMember.findAll({ where: { workspace_id: workspaceId, status: 'active' }, attributes: ['user_id'] }),
    reviewers(user, workspaceId),
    LeaveMonthPlan.findOne({ where: { workspaceId, userId: user.id, month } }),
    OrgLeave.findAll({ where: { user_id: user.id, start_date: { [Op.lte]: end }, end_date: { [Op.gte]: start } } }),
    WorkspaceHoliday.findAll({ where: { workspaceId, date: { [Op.between]: [start, end] } }, order: [['date', 'ASC']] })
  ]);
  const canViewTeam = ['manager', 'leadership'].includes(role(user));
  const confirmed = canViewTeam ? await LeaveRequest.findAll({ where: { workspaceId, status: 'CONFIRMED', startDate: { [Op.lte]: end }, endDate: { [Op.gte]: start } }, order: [['startDate', 'ASC']] }) : [];
  const memberIds = new Set(activeMembers.map(item => item.user_id));
  const visibleReview = toReview.filter(item => memberIds.has(item.userId));
  const visibleTeam = role(user) === 'leadership' ? confirmed : confirmed.filter(item => item.reviewerId === user.id);
  const userIds = [...new Set([...own, ...visibleReview, ...visibleTeam].map(item => item.userId).filter(id => memberIds.has(id)))];
  const names = new Map((await User.findAll({ where: { id: { [Op.in]: userIds } }, attributes: ['id', 'name'] })).map(item => [item.id, item.name]));
  const decorate = item => ({ ...plain(item), userName: names.get(item.userId) || 'Team member' });
  const ownAndReviewIds = [...new Set([...own, ...visibleReview].map(item => item.id))];
  const events = ownAndReviewIds.length ? await LeaveEvent.findAll({ where: { leaveRequestId: { [Op.in]: ownAndReviewIds } }, order: [['createdAt', 'DESC']], limit: 100 }) : [];
  const imported = importedOwn.map(item => ({ id: `imported:${item.id}`, userId: user.id, userName: user.name, startDate: item.start_date, endDate: item.end_date, dayPart: 'FULL', status: 'CONFIRMED', source: 'imported' }));
  const calendar = calendarBreakdown(month, holidayRows.map(plain));
  return { month, response: response?.response || (imported.length ? 'IMPORTED' : null), own: [...own.map(decorate), ...imported], review: visibleReview.map(decorate),
    team: visibleTeam.filter(item => item.userId !== user.id).map(item => ({ id: item.id, userId: item.userId, userName: names.get(item.userId) || 'Team member', startDate: item.startDate, endDate: item.endDate, dayPart: item.dayPart, status: item.status })), reviewers: choices,
    history: events.map(item => plain(item)), calendar };
}

async function createRequest(user, workspaceId, body) {
  const { startDate, endDate, dayPart, reviewerId, note } = validateRequest(body);
  return sequelize.transaction(async transaction => {
    await scope(user, workspaceId, transaction);
    const holidayRows = await WorkspaceHoliday.findAll({ where: { workspaceId, date: { [Op.between]: [startDate, endDate] } }, attributes: ['date'], transaction });
    if (!workdaysBetween(startDate, endDate, new Set(holidayRows.map(item => item.date)))) fail(400, 'Leave must include at least one working day.');
    const choices = await reviewers(user, workspaceId, transaction);
    if (!choices.some(item => item.id === reviewerId)) fail(400, 'Choose an active reviewer from this workspace.');
    const overlapping = await LeaveRequest.findOne({ where: { workspaceId, userId: user.id, status: { [Op.in]: ['PENDING', 'CONFIRMED'] }, startDate: { [Op.lte]: endDate }, endDate: { [Op.gte]: startDate } }, transaction });
    if (overlapping) fail(409, 'An active leave request already covers these dates.');
    const request = await LeaveRequest.create({ workspaceId, userId: user.id, reviewerId, startDate, endDate, dayPart, note }, { transaction });
    await LeaveEvent.create({ leaveRequestId: request.id, actorId: user.id, action: 'SUBMITTED', detail: { startDate, endDate, dayPart, reviewerId } }, { transaction });
    await recordCoveredMonths(workspaceId, user.id, startDate, endDate, transaction);
    await notify(workspaceId, reviewerId, 'Expected leave needs review', `${user.name}: ${startDate} to ${endDate}`, transaction, null, startDate.slice(0, 7),
      { category: 'action', entityType: 'leave_request', entityId: request.id, eventKey: `leave:${request.id}:submitted`, sender: user });
    return plain(request);
  });
}

function validateRequest(body) {
  const { startDate, endDate, dayPart = 'FULL', reviewerId } = body || {};
  if (!dateOk(startDate) || !dateOk(endDate) || startDate > endDate || daysBetween(startDate, endDate) > 62) fail(400, 'Choose a valid leave range of at most 63 days.');
  if (!['FULL', 'AM', 'PM'].includes(dayPart) || (dayPart !== 'FULL' && startDate !== endDate)) fail(400, 'Half-day leave must use one date.');
  const note = String(body?.note || '').trim();
  if (note.length > 500) fail(400, 'Leave note must be at most 500 characters.');
  return { startDate, endDate, dayPart, reviewerId, note: note || null };
}

async function recordCoveredMonths(workspaceId, userId, startDate, endDate, transaction) {
  const coveredMonths = new Set();
  for (let day = startDate; day <= endDate; day = nextDay(day)) coveredMonths.add(day.slice(0, 7));
  for (const month of coveredMonths) {
    const [plan] = await LeaveMonthPlan.findOrCreate({ where: { workspaceId, userId, month }, defaults: { response: 'PLANNED' }, transaction });
    if (plan.response !== 'PLANNED') await plan.update({ response: 'PLANNED', submittedAt: new Date() }, { transaction });
  }
}

async function clearUncoveredMonths(workspaceId, userId, startDate, endDate, transaction) {
  const coveredMonths = new Set();
  for (let day = startDate; day <= endDate; day = nextDay(day)) coveredMonths.add(day.slice(0, 7));
  for (const month of coveredMonths) {
    const { start, end } = monthRange(month);
    const active = await LeaveRequest.findOne({ where: { workspaceId, userId, status: { [Op.in]: ['PENDING', 'CONFIRMED'] }, startDate: { [Op.lte]: end }, endDate: { [Op.gte]: start } }, transaction });
    if (!active) await LeaveMonthPlan.destroy({ where: { workspaceId, userId, month, response: 'PLANNED' }, transaction });
  }
}

async function updateRequest(user, workspaceId, requestId, body) {
  const { startDate, endDate, dayPart, reviewerId, note } = validateRequest(body);
  return sequelize.transaction(async transaction => {
    await scope(user, workspaceId, transaction);
    const request = await LeaveRequest.findOne({ where: { id: requestId, workspaceId, userId: user.id }, transaction, lock: transaction.LOCK.UPDATE });
    if (!request) fail(404, 'Leave request not found.');
    if (request.status !== 'PENDING') fail(409, 'Only pending leave can be edited. Cancel and resubmit confirmed leave.');
    const holidayRows = await WorkspaceHoliday.findAll({ where: { workspaceId, date: { [Op.between]: [startDate, endDate] } }, attributes: ['date'], transaction });
    if (!workdaysBetween(startDate, endDate, new Set(holidayRows.map(item => item.date)))) fail(400, 'Leave must include at least one working day.');
    const choices = await reviewers(user, workspaceId, transaction);
    if (!choices.some(item => item.id === reviewerId)) fail(400, 'Choose an active reviewer from this workspace.');
    const overlapping = await LeaveRequest.findOne({ where: { id: { [Op.ne]: requestId }, workspaceId, userId: user.id, status: { [Op.in]: ['PENDING', 'CONFIRMED'] }, startDate: { [Op.lte]: endDate }, endDate: { [Op.gte]: startDate } }, transaction });
    if (overlapping) fail(409, 'An active leave request already covers these dates.');
    const previousReviewer = request.reviewerId;
    const previousStart = request.startDate;
    const previousEnd = request.endDate;
    await request.update({ reviewerId, startDate, endDate, dayPart, note }, { transaction });
    await LeaveEvent.create({ leaveRequestId: request.id, actorId: user.id, action: 'AMENDED', detail: { startDate, endDate, dayPart, reviewerId } }, { transaction });
    await recordCoveredMonths(workspaceId, user.id, startDate, endDate, transaction);
    await clearUncoveredMonths(workspaceId, user.id, previousStart, previousEnd, transaction);
    await resolveWorkflowActions({ entityType: 'leave_request', entityId: request.id, transaction });
    await notify(workspaceId, reviewerId, 'Expected leave updated', `${user.name}: ${startDate} to ${endDate}`, transaction, null, startDate.slice(0, 7),
      { category: 'action', entityType: 'leave_request', entityId: request.id, eventKey: `leave:${request.id}:amended:${request.updatedAt.getTime()}`, sender: user });
    if (previousReviewer !== reviewerId) await notify(workspaceId, previousReviewer, 'Expected leave reassigned', `${user.name}: ${startDate} to ${endDate}`, transaction, null, startDate.slice(0, 7));
    return plain(request);
  });
}

async function markNoLeave(user, workspaceId, month) {
  const { start, end } = monthRange(month);
  return sequelize.transaction(async transaction => {
    await scope(user, workspaceId, transaction);
    const active = await LeaveRequest.findOne({ where: { workspaceId, userId: user.id, status: { [Op.in]: ['PENDING', 'CONFIRMED'] }, startDate: { [Op.lte]: end }, endDate: { [Op.gte]: start } }, transaction });
    if (active) fail(409, 'Cancel active leave requests before marking no leave expected.');
    const imported = await OrgLeave.findOne({ where: { user_id: user.id, start_date: { [Op.lte]: end }, end_date: { [Op.gte]: start } }, transaction });
    if (imported) fail(409, 'Imported leave already covers this month. Update the source leave record instead.');
    const [plan] = await LeaveMonthPlan.findOrCreate({ where: { workspaceId, userId: user.id, month }, defaults: { response: 'NONE' }, transaction });
    if (plan.response !== 'NONE') await plan.update({ response: 'NONE', submittedAt: new Date() }, { transaction });
    return plain(plan);
  });
}

async function decideRequest(user, workspaceId, requestId, decision, note = '') {
  if (!['confirm', 'decline'].includes(decision)) fail(400, 'Choose confirm or decline.');
  const reason = String(note || '').trim();
  if (reason.length > 500 || (decision === 'decline' && reason.length < 5)) fail(400, 'Give a brief reason when declining leave.');
  return sequelize.transaction(async transaction => {
    await scope(user, workspaceId, transaction);
    const request = await LeaveRequest.findOne({ where: { id: requestId, workspaceId }, transaction, lock: transaction.LOCK.UPDATE });
    if (!request || request.reviewerId !== user.id || request.userId === user.id) fail(403, 'Only the assigned reviewer may decide this leave request.');
    if (request.status !== 'PENDING') fail(409, 'This request is no longer pending.');
    await request.update({ status: decision === 'confirm' ? 'CONFIRMED' : 'DECLINED', decisionNote: reason || null, decidedAt: new Date() }, { transaction });
    await LeaveEvent.create({ leaveRequestId: request.id, actorId: user.id, action: decision.toUpperCase(), detail: { note: reason } }, { transaction });
    await resolveWorkflowActions({ entityType: 'leave_request', entityId: request.id, transaction });
    await notify(workspaceId, request.userId, `Expected leave ${decision === 'confirm' ? 'confirmed' : 'declined'}`, `${request.startDate} to ${request.endDate}`, transaction, null, request.startDate.slice(0, 7),
      { category: 'decision', entityType: 'leave_request', entityId: request.id, eventKey: `leave:${request.id}:${decision}`, sender: user });
    if (decision === 'confirm') await notifyAffectedManagers(request, user.id, transaction);
    if (decision === 'decline') await clearUncoveredMonths(workspaceId, request.userId, request.startDate, request.endDate, transaction);
    return plain(request);
  });
}

async function notifyAffectedManagers(request, decidingManagerId, transaction) {
  const projects = await Project.findAll({ where: { workspace_id: request.workspaceId, managerId: { [Op.ne]: decidingManagerId } }, attributes: ['id', 'managerId'], transaction });
  const tasks = projects.length ? await Task.findAll({ where: { projectId: { [Op.in]: projects.map(item => item.id) }, assigneeId: request.userId }, attributes: ['projectId'], transaction }) : [];
  const affected = new Set(tasks.map(task => projects.find(project => project.id === task.projectId)?.managerId).filter(Boolean));
  const active = await WorkspaceMember.findAll({ where: { workspace_id: request.workspaceId, user_id: { [Op.in]: [...affected] }, status: 'active' }, attributes: ['user_id'], transaction });
  for (const member of active) await notify(request.workspaceId, member.user_id, 'Team availability updated', `Confirmed leave: ${request.startDate} to ${request.endDate}`, transaction, null, request.startDate.slice(0, 7));
  const allocations = await BillingAllocation.findAll({ where: { userId: request.userId, month: { [Op.between]: [request.startDate.slice(0, 7), request.endDate.slice(0, 7)] } }, transaction });
  const affectedAllocations = allocations.filter(item => Object.keys(item.dailyHours || {}).some(date => date >= request.startDate && date <= request.endDate));
  const allocationProjects = await Project.findAll({ where: { id: { [Op.in]: affectedAllocations.map(item => item.projectId) } }, attributes: ['id', 'workspace_id', 'managerId'], transaction });
  const notified = new Set();
  for (const project of allocationProjects) {
    const key = `${project.workspace_id}:${project.managerId}`;
    if (!project.managerId || notified.has(key)) continue;
    const membership = await WorkspaceMember.findOne({ where: { workspace_id: project.workspace_id, user_id: project.managerId, status: 'active' }, transaction });
    if (!membership) continue;
    notified.add(key);
    await Notification.create({ id: 'notif_' + randomUUID(), type: 'billing', title: 'Monthly billing allocation needs review',
      message: `${request.startDate} to ${request.endDate}: team availability changed`, recipientId: project.managerId,
      projectId: project.id, workspace_id: project.workspace_id, timestamp: new Date().toISOString(), priority: 'Normal',
      navigateTo: '/budget?projectId=' + encodeURIComponent(project.id) + '&billingTab=allocations&month=' + encodeURIComponent(affectedAllocations.find(item => item.projectId === project.id)?.month || request.startDate.slice(0, 7)) + '&workspaceId=' + encodeURIComponent(project.workspace_id) }, { transaction });
  }
}

async function notifyHolidayAllocationManagers(workspaceId, date, transaction) {
  const allocations = await BillingAllocation.findAll({ where: { workspaceId, month: date.slice(0, 7) }, transaction });
  const projectIds = [...new Set(allocations.filter(item => Number(item.dailyHours?.[date] || 0) > 0).map(item => item.projectId))];
  if (!projectIds.length) return;
  const projects = await Project.findAll({ where: { id: { [Op.in]: projectIds } }, attributes: ['id', 'managerId'], transaction });
  for (const project of projects) {
    const member = await WorkspaceMember.findOne({ where: { workspace_id: workspaceId, user_id: project.managerId, status: 'active' }, transaction });
    if (!member) continue;
    await Notification.create({ id: 'notif_' + randomUUID(), type: 'billing', title: 'Monthly allocation needs review',
      message: `Office holiday added on ${date}`, recipientId: project.managerId, projectId: project.id, workspace_id: workspaceId,
      timestamp: new Date().toISOString(), priority: 'Normal', navigateTo: '/budget?projectId=' + encodeURIComponent(project.id) + '&billingTab=allocations&month=' + encodeURIComponent(date.slice(0, 7)) + '&workspaceId=' + encodeURIComponent(workspaceId) }, { transaction });
  }
}

async function cancelRequest(user, workspaceId, requestId) {
  return sequelize.transaction(async transaction => {
    await scope(user, workspaceId, transaction);
    const request = await LeaveRequest.findOne({ where: { id: requestId, workspaceId, userId: user.id }, transaction, lock: transaction.LOCK.UPDATE });
    if (!request) fail(404, 'Leave request not found.');
    if (!['PENDING', 'CONFIRMED'].includes(request.status)) fail(409, 'This leave request cannot be cancelled.');
    const wasConfirmed = request.status === 'CONFIRMED';
    await request.update({ status: 'CANCELLED', cancelledAt: new Date() }, { transaction });
    await LeaveEvent.create({ leaveRequestId: request.id, actorId: user.id, action: 'CANCELLED', detail: {} }, { transaction });
    await resolveWorkflowActions({ entityType: 'leave_request', entityId: request.id, transaction });
    await clearUncoveredMonths(workspaceId, user.id, request.startDate, request.endDate, transaction);
    await notify(workspaceId, request.reviewerId, 'Expected leave cancelled', `${request.startDate} to ${request.endDate}`, transaction, null, request.startDate.slice(0, 7));
    if (wasConfirmed) await notifyAffectedManagers(request, request.reviewerId, transaction);
    return plain(request);
  });
}

function fractionsForRequests(requests, from, to) {
  const byUser = new Map();
  for (const request of requests) {
    let day = request.startDate < from ? from : request.startDate;
    const last = request.endDate > to ? to : request.endDate;
    for (; day <= last; day = nextDay(day)) {
      if (!workday(day)) continue;
      const byDate = byUser.get(request.userId) || {};
      byDate[day] = Math.max(byDate[day] || 0, request.dayPart === 'FULL' ? 1 : 0.5);
      byUser.set(request.userId, byDate);
    }
  }
  return byUser;
}
function workdaysBetween(start, end, holidays = null) {
  if (!dateOk(start) || !dateOk(end) || start > end) return 0;
  let total = 0;
  for (let date = start, days = 0; date <= end && days < 730; date = nextDay(date), days++) if (workday(date, holidays)) total++;
  return total;
}

async function confirmedFractions(workspaceId, from, to, transaction = null) {
  const requests = await LeaveRequest.findAll({ where: { workspaceId, status: 'CONFIRMED', startDate: { [Op.lte]: to }, endDate: { [Op.gte]: from } }, transaction });
  return fractionsForRequests(requests, from, to);
}

async function availabilityFractions(workspaceId, from, to, transaction = null) {
  const fractions = await confirmedFractions(workspaceId, from, to, transaction);
  const members = await WorkspaceMember.findAll({ where: { workspace_id: workspaceId, status: 'active' }, attributes: ['user_id'], transaction });
  const ids = members.map(item => item.user_id);
  if (!ids.length) return fractions;
  const imported = await OrgLeave.findAll({ where: { user_id: { [Op.in]: ids }, start_date: { [Op.lte]: to }, end_date: { [Op.gte]: from } }, transaction });
  for (const item of imported) {
    const byDate = fractions.get(item.user_id) || {};
    let date = item.start_date < from ? from : item.start_date;
    const last = item.end_date > to ? to : item.end_date;
    for (let days = 0; date <= last && days < 732; days++, date = nextDay(date)) if (workday(date)) byDate[date] = 1;
    fractions.set(item.user_id, byDate);
  }
  return fractions;
}

async function forecast(user, workspaceId, month) {
  const workspace = await scope(user, workspaceId);
  if (!['manager', 'leadership'].includes(role(user))) fail(403, 'Only Managers and Leadership can view billing forecasts.');
  const { start, end } = monthRange(month);
  const today = dateKey(new Date(), workspace.timezone || 'Asia/Kolkata');
  const calendar = await listHolidays(user, workspaceId, month);
  const holidayDates = new Set(calendar.holidays.map(item => item.date));
  const projects = await Project.findAll({ where: { workspace_id: workspaceId, ...(role(user) === 'manager' ? { managerId: user.id } : {}) }, attributes: ['id', 'code', 'name', 'managerId'] });
  const fractions = await availabilityFractions(workspaceId, start, end);
  const results = [];
  for (const project of projects) {
    const terms = await BillingTerms.findOne({ where: { projectId: project.id, status: 'APPROVED' }, order: [['version', 'DESC']] });
    if (!terms) continue;
    const ids = [...new Set(terms.levels.flatMap(level => level.userIds))];
    const members = await User.findAll({ where: { id: { [Op.in]: ids } }, attributes: ['id', 'name', 'weeklyCapacityHours', 'unavailableDates'] });
    const charges = await BillingTimeCharge.findAll({ where: { projectId: project.id }, attributes: ['timeEntryId', 'userId', 'hours', 'billAmountPaise'] });
    const taskRows = await Task.findAll({ where: { projectId: project.id, assigneeId: { [Op.in]: ids }, status: { [Op.notIn]: ['Completed', 'Cancelled'] } }, attributes: ['assigneeId', 'estimatedHours', 'remainingHours', 'progress', 'plannedStart', 'deadline'] });
    const entryRows = await TimeEntry.findAll({ where: { id: { [Op.in]: charges.map(item => item.timeEntryId) } }, attributes: ['id', 'entry_date'] });
    const entryMonth = new Map(entryRows.map(item => [item.id, item.entry_date?.slice(0, 7)]));
    const people = members.map(member => {
      const level = terms.levels.find(item => item.userIds.includes(member.id));
      const daily = billingDayHours(member);
      let workingHours = 0; let holidayHours = 0; let leaveHours = 0; let legacyUnavailableHours = 0; let futureCapacityHours = 0;
      const dailyCapacity = new Map();
      const legacy = new Set(Array.isArray(member.unavailableDates) ? member.unavailableDates : []);
      for (let date = start; date <= end; date = nextDay(date)) {
        if (!workday(date)) continue;
        workingHours += daily;
        if (holidayDates.has(date)) { holidayHours += daily; continue; }
        const fraction = Math.max(legacy.has(date) ? 1 : 0, fractions.get(member.id)?.[date] || 0);
        if (fractions.get(member.id)?.[date]) leaveHours += daily * (fractions.get(member.id)[date] || 0);
        if (legacy.has(date)) legacyUnavailableHours += daily * (1 - Number(fractions.get(member.id)?.[date] || 0));
        if (date >= today) {
          const freeHours = daily * (1 - fraction);
          futureCapacityHours += freeHours;
          dailyCapacity.set(date, freeHours);
        }
      }
      const rate = clientRatePaise(level);
      const actual = charges.filter(charge => charge.userId === member.id && entryMonth.get(charge.timeEntryId) === month);
      const demandByDate = new Map();
      for (const task of taskRows.filter(item => item.assigneeId === member.id && item.plannedStart && item.deadline && item.plannedStart <= end && item.deadline >= start)) {
        const hours = task.remainingHours == null ? Number(task.estimatedHours || 0) * (1 - Number(task.progress || 0) / 100) : Number(task.remainingHours);
        const remainingStart = task.plannedStart > today ? task.plannedStart : today;
        const totalDays = workdaysBetween(remainingStart, task.deadline, holidayDates);
        if (!Number.isFinite(hours) || hours <= 0 || !totalDays) continue;
        const from = remainingStart > start ? remainingStart : start;
        const to = task.deadline < end ? task.deadline : end;
        for (let date = from, days = 0; date <= to && days < 730; date = nextDay(date), days++) {
          if (workday(date, holidayDates)) demandByDate.set(date, (demandByDate.get(date) || 0) + hours / totalDays);
        }
      }
      const planned = [...demandByDate.values()].reduce((sum, value) => sum + value, 0);
      const forecastHours = [...demandByDate].reduce((sum, [date, demand]) => sum + Math.min(demand, dailyCapacity.get(date) || 0), 0);
      return { userId: member.id, name: member.name, levelCode: level.code, levelName: level.name, workingHours, holidayHours, leaveHours, legacyUnavailableHours,
        availableHours: Math.max(0, workingHours - holidayHours - leaveHours - legacyUnavailableHours), futureCapacityHours, plannedRemainingHours: planned,
        forecastHours, netRatePaise: rate, costRatePaise: Number(level.costRatePaise), forecastPaise: terms.contractType === 'TIME_MATERIALS' ? Math.round(forecastHours * rate) : null,
        forecastCostPaise: Math.round(forecastHours * Number(level.costRatePaise)),
        approvedActualHours: actual.reduce((sum, item) => sum + Number(item.hours), 0), approvedActualPaise: actual.reduce((sum, item) => sum + Number(item.billAmountPaise), 0) };
    });
    results.push({ project: plain(project), contractType: terms.contractType, wbsCode: terms.wbsCode || null, costCenterCode: terms.costCenterCode || null, people,
      forecastPaise: terms.contractType === 'TIME_MATERIALS' ? people.reduce((sum, item) => sum + item.forecastPaise, 0) : null,
      forecastCostPaise: people.reduce((sum, item) => sum + item.forecastCostPaise, 0) });
  }
  return { month, asOf: new Date().toISOString(), calendar, projects: results, assumptions: 'Forecast uses dated remaining task effort capped by daily capacity. Weekends, listed workspace holidays and confirmed leave reduce capacity. It is not an invoice or approved revenue.' };
}

let lastReminderScan = '';
async function sendMonthlyReminders(now = new Date()) {
  const day = now.toISOString().slice(0, 10);
  if (lastReminderScan === day) return;
  const workspaces = await Workspace.findAll({ where: { status: 'active' }, attributes: ['id', 'timezone'] });
  for (const workspace of workspaces) {
    const local = dateKey(now, workspace.timezone || 'Asia/Kolkata');
    if (Number(local.slice(8)) > 5) continue;
    const month = local.slice(0, 7);
    const members = await WorkspaceMember.findAll({ where: { workspace_id: workspace.id, status: 'active' }, attributes: ['user_id'] });
    const responses = await LeaveMonthPlan.findAll({ where: { workspaceId: workspace.id, month }, attributes: ['userId'] });
    const answered = new Set(responses.map(item => item.userId));
    const { start, end } = monthRange(month);
    const imported = await OrgLeave.findAll({ where: { start_date: { [Op.lte]: end }, end_date: { [Op.gte]: start } }, attributes: ['user_id'] });
    imported.forEach(item => answered.add(item.user_id));
    for (const member of members) {
      if (answered.has(member.user_id)) continue;
      await notify(workspace.id, member.user_id, 'Plan your leave for ' + month, 'Add expected leave or mark no leave expected in Calendar.', null, `leave_month_${workspace.id}_${member.user_id}_${month}`, month);
    }
  }
  lastReminderScan = day;
}

module.exports = { monthPlan, createRequest, updateRequest, markNoLeave, decideRequest, cancelRequest, confirmedFractions, availabilityFractions, forecast, sendMonthlyReminders, fractionsForRequests, listHolidays, saveHoliday, removeHoliday, calendarBreakdown };
