const { randomUUID } = require('crypto');
const { Op } = require('sequelize');
const { ExternalDelivery, Notification, User, Project, Task, Workspace, WorkspaceMember, PmoReport, ExpenseClaim, PmoAction, Escalation, LeaveRequest, BillingAllocation, BillingEvent } = require('../models/index');
const graph = require('./outlookGraph');
const personal = require('./outlookPersonal');
const accountEmail = require('../utils/email');
const { renderTaskAssignmentMessage } = require('./taskAssignmentEmail');
const { renderEmail, formatDate } = require('./emailTemplates');
const { majorEvent, roleAllowsEvent } = require('./mailPolicy');
const { complete } = require('./pmoDates');
const { visibleReport, reportForSenderAndRecipient, renderReportPdf } = require('./reportPresentation');
const { normRole } = require('./workspaceScope');
const { PENDING_MANAGER, PENDING_LEADERSHIP } = require('./expenses');

const clean = value => String(value || '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const appOrigin = () => (process.env.PUBLIC_APP_URL || process.env.APP_ORIGIN || process.env.APP_URL || 'http://localhost:5173').replace(/\/+$/, '');
const safeLink = path => appOrigin() + (typeof path === 'string' && path.startsWith('/') && !path.startsWith('//') ? path : '/notifications');
function notificationLink(notification, workspaceId = null) {
  const path = String(notification.navigateTo || '/notifications');
  if (!(workspaceId || notification.workspace_id) || !path.startsWith('/') || path.startsWith('//')) return safeLink(path);
  const target = new URL(path, appOrigin());
  if (!target.searchParams.has('workspaceId')) target.searchParams.set('workspaceId', workspaceId || notification.workspace_id);
  return target.toString();
}

function localParts(date, zone) {
  const fields = new Intl.DateTimeFormat('en-GB', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date);
  return Object.fromEntries(fields.filter(item => item.type !== 'literal').map(item => [item.type, Number(item.value)]));
}

function nextDigestAt(now, zone) {
  let parts;
  try { parts = localParts(now, zone); } catch { parts = localParts(now, 'Asia/Kolkata'); zone = 'Asia/Kolkata'; }
  const day = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + (parts.hour >= 9 ? 1 : 0), 9));
  const desired = day.getTime();
  let candidate = new Date(desired);
  for (let i = 0; i < 3; i++) {
    const actual = localParts(candidate, zone);
    const localMs = Date.UTC(actual.year, actual.month - 1, actual.day, actual.hour, actual.minute);
    candidate = new Date(candidate.getTime() + desired - localMs);
  }
  return candidate;
}

function notificationChannel(record) {
  return majorEvent(record) ? 'immediate' : null;
}

const isAccountApproval = notification => notification?.type === 'account_request'
  && notification.entityType === 'account_request' && notification.entityId
  && notification.entityId === notification.recipientId
  && notification.title === 'Account request approved'
  && !notification.workspace_id && !notification.projectId;
const isAccountDecline = notification => notification?.type === 'account_request'
  && notification.entityType === 'account_request' && notification.entityId
  && notification.entityId === notification.recipientId
  && notification.title === 'Account request declined'
  && !notification.workspace_id && !notification.projectId;

const isTaskAssignment = notification => notification?.type === 'task_update'
  && notification.title === 'Task Assigned' && notification.entityType === 'task_assignment'
  && notification.taskId && notification.entityId === notification.taskId
  && notification.projectId && notification.recipientId;
const isTaskCompletionReminder = notification => notification?.type === 'task_reminder'
  && notification.title === 'Task completion reminder' && notification.entityType === 'task_completion_reminder'
  && notification.taskId && notification.entityId === notification.taskId
  && notification.projectId && notification.recipientId;
const taskAssignmentEmailsEnabled = () => process.env.OUTLOOK_TASK_ASSIGNMENT_EMAILS === 'true';
const taskReminderEmailsEnabled = () => taskAssignmentEmailsEnabled() || personal.config().fullDelivery;

function wakeAfterCommit(transaction) {
  const wake = () => require('./outlookWorker').wakeOutlookWorker();
  if (transaction) transaction.afterCommit(wake);
  else wake();
}
const taskAssignmentAllowed = notification => isTaskAssignment(notification) && (taskAssignmentEmailsEnabled() || personal.config().fullDelivery);

function reachableAppOrigin() {
  try {
    const url = new URL(process.env.PUBLIC_APP_URL || '');
    if (!['https:', 'http:'].includes(url.protocol) || ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) return null;
    return url.origin;
  } catch { return null; }
}

function taskAssignmentLink(task, project) {
  const configured = reachableAppOrigin();
  if (!configured) return null;
  try {
    const origin = new URL(configured);
    if (!['http:', 'https:'].includes(origin.protocol) || origin.username || origin.password || !task?.id || !project?.workspace_id) return null;
    const target = new URL('/tasks', origin.origin);
    target.searchParams.set('taskId', task.id);
    target.searchParams.set('workspaceId', project.workspace_id);
    return { url: target.toString(), localOnly: false };
  } catch { return null; }
}

async function recipientAllowed(notification, recipient, transaction = null) {
  if (!recipient || !recipient.email || recipient.id !== notification.recipientId) return false;
  if (isAccountDecline(notification)) return recipient.status === 'declined' && recipient.id === notification.recipientId;
  if (recipient.status !== 'active') return false;
  const rawRole = String(recipient.role || '').toLowerCase();
  const role = rawRole === 'team member' ? 'user' : rawRole;
  if (role === 'access_admin') return notification.type === 'account_request' && !notification.workspace_id;
  if (isAccountApproval(notification)) return recipient.id === notification.recipientId;
  const project = notification.projectId ? await Project.findByPk(notification.projectId, { transaction }) : null;
  const workspaceId = notification.workspace_id || project?.workspace_id;
  if (!workspaceId || (project && notification.workspace_id && project.workspace_id !== notification.workspace_id)) return false;
  if (notification.projectId && !project) return false;
  const workspace = await Workspace.findByPk(workspaceId, { transaction });
  if (workspace?.status !== 'active') return false;
  const membership = await WorkspaceMember.findOne({ where: { workspace_id: workspaceId, user_id: recipient.id, status: 'active' }, transaction });
  if (!membership) return false;
  if (notification.type === 'report') {
    if (notification.entityType !== 'pmo_report' || !notification.entityId) return false;
    const report = await PmoReport.findByPk(notification.entityId, { transaction });
    if (!report || report.status !== 'Approved' || report.workspace_id !== workspaceId) return false;
  }
  const task = notification.taskId ? await Task.findByPk(notification.taskId, { transaction }) : null;
  if (notification.taskId && (!project || !task || task.projectId !== project.id)) return false;
  const workspaceRole = ['user', 'manager', 'leadership', 'pmo'].includes(role);
  if (isTaskAssignment(notification) || isTaskCompletionReminder(notification)
    || ['task_due', 'task_overdue'].includes(notification.type)) {
    if (!workspaceRole || !task || task.assigneeId !== recipient.id
      || complete(task.status) || (isTaskCompletionReminder(notification) && ['blocked', 'paused', 'on hold'].includes(String(task.status || '').toLowerCase()))) return false;
    if (notification.type === 'task_due') {
      if (['Blocked', 'Paused', 'On Hold'].includes(task.status)
        || task.deadline !== require('./pmoDates').dateKey(new Date(), workspace.timezone || 'Asia/Kolkata')) return false;
    }
    if (notification.type === 'task_overdue') {
      if (['Blocked', 'Paused', 'On Hold'].includes(task.status)
        || !task.deadline || task.deadline >= require('./pmoDates').dateKey(new Date(), workspace.timezone || 'Asia/Kolkata')) return false;
    }
    return true;
  }
  if (notification.type === 'leave' && notification.entityType === 'leave_request' && notification.entityId
    && ['action', 'decision'].includes(notification.category)) {
    const request = await LeaveRequest.findByPk(notification.entityId, { transaction });
    if (!workspaceRole || !request || project || request.workspaceId !== workspaceId) return false;
    if (notification.category === 'action') return ['pmo', 'manager', 'leadership'].includes(role)
      && request.reviewerId === recipient.id && request.userId !== recipient.id && request.status === 'PENDING';
    const expectedStatus = { 'Expected leave confirmed': 'CONFIRMED', 'Expected leave declined': 'DECLINED' }[notification.title];
    return request.userId === recipient.id && request.status === expectedStatus;
  }
  if (notification.type === 'billing' && notification.entityType === 'billing_allocation' && notification.entityId) {
    if (!workspaceRole || !project) return false;
    if (notification.title === 'Monthly project allocation removed') {
      const event = await BillingEvent.findOne({ where: { projectId: project.id, entityType: 'allocation',
        entityId: notification.entityId, action: 'REMOVED' }, transaction });
      return event?.detail?.userId === recipient.id && event.detail.previousStatus === 'CONFIRMED';
    }
    const expectedStatus = { 'Monthly project allocation confirmed': 'CONFIRMED', 'Monthly project allocation reopened': 'DRAFT' }[notification.title];
    if (!expectedStatus) return false;
    const allocation = await BillingAllocation.findByPk(notification.entityId, { transaction });
    return allocation?.workspaceId === workspaceId && allocation.projectId === project.id
      && allocation.userId === recipient.id && allocation.status === expectedStatus;
  }
  if (notification.type === 'expense') {
    if (!workspaceRole || !project || notification.entityType !== 'expense_claim' || !notification.entityId) return false;
    const claim = await ExpenseClaim.findByPk(notification.entityId, { transaction });
    if (!claim || claim.workspaceId !== workspaceId || claim.projectId !== project.id) return false;
    if (claim.claimantId === recipient.id) return notification.category === 'decision' && majorEvent(notification);
    if (!majorEvent(notification)) return false;
    if (role === 'manager') return claim.status === PENDING_MANAGER
      && claim.assignedManagerId === recipient.id && project.managerId === recipient.id;
    return role === 'leadership' && [PENDING_LEADERSHIP, 'ESCALATED'].includes(claim.status);
  }
  if (!roleAllowsEvent(notification, recipient, project)) return false;
  if (notification.entityType === 'pmo_action' && notification.entityId) {
    const action = await PmoAction.findByPk(notification.entityId, { transaction });
    if (!action || action.status === 'Resolved' || action.workspace_id !== workspaceId) return false;
    if (notification.type === 'pmo_follow_up' && action.ownerId !== recipient.id) return false;
    if (notification.type === 'escalation') {
      if (action.escalationId) {
        const escalation = await Escalation.findByPk(action.escalationId, { transaction });
        if (!escalation || escalation.status === 'Resolved' || escalation.assignedToId !== recipient.id) return false;
      } else if (Number(action.escalationStage) !== 1 || action.ownerId !== recipient.id) return false;
    }
    if (action.sourceType === 'task' && action.rule === 'overdue') {
      const task = await Task.findByPk(action.sourceId, { transaction });
      if (!task || complete(task.status)) return false;
    }
  }
  if (notification.entityType === 'escalation' && notification.entityId && notification.category === 'action') {
    const escalation = await Escalation.findByPk(notification.entityId, { transaction });
    if (!escalation || escalation.status === 'Resolved' || escalation.assignedToId !== recipient.id) return false;
  }
  if (['billing', 'budget'].includes(notification.type)) {
    if (!['manager', 'leadership'].includes(role)) return false;
    if (role === 'manager' && notification.projectId) {
      if (!project || project.managerId !== recipient.id) return false;
    }
  }
  return true;
}

async function queueNotification(notification, transaction = null) {
  const approval = isAccountApproval(notification);
  const assignment = taskAssignmentAllowed(notification);
  const reminder = isTaskCompletionReminder(notification) && taskReminderEmailsEnabled();
  const settings = graph.config();
  const personalSettings = personal.config();
  if (settings.approvalOnly && !approval && !assignment && !reminder) return null;
  const graphReady = personalSettings.enabled ? personalSettings.connected : settings.configured;
  const useSmtp = approval && !settings.approvalOnly && !personalSettings.enabled && !graphReady && accountEmail.realSmtpConfigured();
  if (!graphReady && !approval && !assignment && !reminder && !personalSettings.fullDelivery) return null;
  const kind = notificationChannel(notification);
  if (!kind) return null;
  if (notification.type === 'report') return null;
  const user = await User.findByPk(notification.recipientId, { transaction });
  if (!await recipientAllowed(notification, user, transaction)) return null;
  const prefs = user.notificationPreferences || {};
  if (!approval && prefs[kind === 'digest' ? 'emailDigest' : 'emailImmediate'] === false) return null;
  let scheduledAt = new Date();
  const project = notification.projectId ? await Project.findByPk(notification.projectId, { transaction }) : null;
  const workspaceId = notification.workspace_id || project?.workspace_id || null;
  if (kind === 'digest') {
    const workspace = workspaceId ? await Workspace.findByPk(workspaceId, { transaction }) : null;
    scheduledAt = nextDigestAt(scheduledAt, workspace?.timezone || 'Asia/Kolkata');
  }
  const [delivery, inserted] = await ExternalDelivery.findOrCreate({ where: { dedupeKey: `notification:${notification.id}:email` },
    defaults: { id: randomUUID(), dedupeKey: `notification:${notification.id}:email`, channel: useSmtp ? 'smtp' : graphReady ? 'email' : 'auto', kind: approval ? 'account_approval' : assignment ? 'task_assignment' : reminder ? 'task_completion_reminder' : kind,
      notificationId: notification.id, workspaceId, recipientId: user.id, scheduledAt }, transaction });
  if (inserted && kind !== 'digest') wakeAfterCommit(transaction);
  return delivery;
}

function reportEmailUnavailable() {
  const company = graph.config();
  const delegated = personal.config();
  if (company.approvalOnly) return 'Outlook report email is disabled during the approval-only rollout.';
  if (delegated.enabled) return delegated.fullDelivery ? null : 'Enable full personal Outlook delivery to email reports.';
  if (!company.configured) return 'Outlook connection is not configured.';
  if (!reachableAppOrigin()) return 'Configure a shared PUBLIC_APP_URL before emailing report PDFs.';
  return null;
}

async function queueReport({ report, recipients, sender, transaction = null }) {
  const unavailable = reportEmailUnavailable();
  if (unavailable) throw Object.assign(new Error(unavailable), { status: 503 });
  const queued = [];
  for (const user of recipients) {
    const dedupeKey = `report:${report.id}:${user.id}:email`;
    const [record, inserted] = await ExternalDelivery.findOrCreate({ where: { dedupeKey }, defaults: { id: randomUUID(),
      dedupeKey, channel: 'email', kind: 'report', reportId: report.id, workspaceId: report.workspace_id,
      recipientId: user.id, requestedBy: sender.id, scheduledAt: new Date() }, transaction });
    if (!inserted && ['failed', 'skipped'].includes(record.status)) {
      const [changed] = await ExternalDelivery.update({ status: 'queued', attemptCount: 0, lastAttemptAt: null,
        acceptedAt: null, errorCode: null, scheduledAt: new Date(), requestedBy: sender.id },
      { where: { id: record.id, status: record.status }, transaction });
      if (changed) await record.reload({ transaction });
      if (changed) wakeAfterCommit(transaction);
    }
    if (inserted) wakeAfterCommit(transaction);
    queued.push(record);
  }
  return queued;
}

async function claim(delivery) {
  const [updated] = await ExternalDelivery.update({ status: 'processing', lastAttemptAt: new Date(), attemptCount: delivery.attemptCount + 1 }, { where: { id: delivery.id, status: 'queued' } });
  return updated === 1;
}

function usesSmtp(delivery) {
  const settings = graph.config();
  return !settings.approvalOnly && (delivery.channel === 'smtp'
    || (delivery.channel === 'auto' && !settings.configured && !personal.config().connected));
}

async function deliverNotification(delivery, smtp) {
  const notification = await Notification.findByPk(delivery.notificationId);
  if (graph.config().approvalOnly && !isAccountApproval(notification) && !taskAssignmentAllowed(notification)
    && !(isTaskCompletionReminder(notification) && taskReminderEmailsEnabled())) return { skipped: true };
  const user = await User.findByPk(delivery.recipientId);
  if (!notification || notification.resolvedAt || !await recipientAllowed(notification, user)) return { skipped: true };
  const prefs = user.notificationPreferences || {};
  if (!isAccountApproval(notification) && prefs.emailImmediate === false) return { skipped: true };
  if (smtp) {
    if (!isAccountApproval(notification) || !accountEmail.realSmtpConfigured()) return { skipped: true };
    await accountEmail.sendAccountApprovalConfirmation({ email: user.email, name: user.name, role: user.role });
    return { accepted: true };
  }
  if (isAccountApproval(notification)) {
    const signInLink = reachableAppOrigin() ? safeLink('/login') : null;
    const role = { user: 'Team Member', manager: 'Manager', pmo: 'PMO', leadership: 'Leadership' }[String(user.role).toLowerCase()] || user.role;
    const { html, text } = renderEmail({ eyebrow: 'Access approved', headline: 'Your PMO access is ready',
      name: user.name, intro: `Your access to Deloitte PMO has been approved as ${role}. Sign in with Microsoft using your approved account to get started.`,
      details: [{ label: 'Role', value: role }, { label: 'Sign-in account', value: user.email }],
      actionUrl: signInLink, actionLabel: 'Sign in with Microsoft',
      reason: signInLink ? 'If you did not request access, contact your PMO administrator.'
        : 'Open the PMO application on its configured computer. If you did not request access, contact your PMO administrator.' });
    const sender = personal.config().enabled ? personal : graph;
    await sender.sendMail({ to: user.email, subject: 'Your Deloitte PMO access has been approved', html, text });
    return { accepted: true };
  }
  if (taskAssignmentAllowed(notification)) {
    const [task, project] = await Promise.all([Task.findByPk(notification.taskId), Project.findByPk(notification.projectId)]);
    if (!task || !project || task.assigneeId !== user.id || task.projectId !== project.id) return { skipped: true };
    const title = String(task.title || 'Task').replace(/[\r\n]+/g, ' ').slice(0, 120);
    const taskLink = taskAssignmentLink(task, project);
    const message = renderTaskAssignmentMessage({
      name: user.name, title, projectName: project.name, deadline: task.deadline, priority: task.priority,
      taskUrl: taskLink?.url || null
    });
    await (personal.config().enabled ? personal : graph).sendMail({ to: user.email, subject: `Deloitte PMO | New task: ${title}`, ...message });
    return { accepted: true };
  }
  if (isTaskCompletionReminder(notification)) {
    const [task, project] = await Promise.all([Task.findByPk(notification.taskId), Project.findByPk(notification.projectId)]);
    if (!task || !project || task.assigneeId !== user.id || task.projectId !== project.id
      || complete(task.status) || ['blocked', 'paused', 'on hold'].includes(String(task.status || '').toLowerCase())) return { skipped: true };
    const title = String(task.title || 'Task').replace(/[\r\n]+/g, ' ').slice(0, 120);
    const taskLink = taskAssignmentLink(task, project);
    const message = renderTaskAssignmentMessage({ name: user.name, title, projectName: project.name,
      deadline: task.deadline, priority: task.priority, taskUrl: taskLink?.url || null, reminder: true });
    await (personal.config().enabled ? personal : graph).sendMail({ to: user.email,
      subject: `Deloitte PMO | Completion reminder: ${title}`, ...message });
    return { accepted: true };
  }
  const title = String(notification.title || 'PMO update').replace(/[\r\n]+/g, ' ').slice(0, 160);
  const [project, task] = await Promise.all([
    notification.projectId ? Project.findByPk(notification.projectId) : null,
    notification.taskId ? Task.findByPk(notification.taskId) : null
  ]);
  const message = renderEmail({ eyebrow: notification.category === 'decision' ? 'Decision recorded' : 'Action / Update',
    headline: title, name: user.name, intro: notification.message || title,
    details: [{ label: 'Project', value: project?.name }, { label: 'Task', value: task?.title },
      { label: 'Due date', value: formatDate(task?.deadline) }, { label: 'Priority', value: notification.priority }],
    actionUrl: reachableAppOrigin() && !isAccountDecline(notification) ? notificationLink(notification, delivery.workspaceId) : null,
    actionLabel: 'Open this item',
    reason: isAccountDecline(notification) ? 'Contact your PMO access administrator if you need a new access request.'
      : reachableAppOrigin() ? 'You received this because this action or update is assigned to your PMO account.'
        : 'Open the PMO application on its configured computer to review this item.' });
  await (personal.config().enabled ? personal : graph).sendMail({ to: user.email, subject: `[PMO] ${title}`, ...message });
  return { accepted: true };
}

async function deliverReport(delivery) {
  if (graph.config().approvalOnly) return { skipped: true };
  const [report, user, sender] = await Promise.all([PmoReport.findByPk(delivery.reportId), User.findByPk(delivery.recipientId), User.findByPk(delivery.requestedBy)]);
  if (!report || report.status !== 'Approved' || report.workspace_id !== delivery.workspaceId || !user?.email
    || user.status !== 'active' || sender?.status !== 'active'
    || user.notificationPreferences?.emailImmediate === false) return { skipped: true };
  const roles = ['pmo', 'manager', 'leadership'];
  if (!roles.includes(normRole(user.role)) || !roles.includes(normRole(sender.role))) return { skipped: true };
  const workspace = await Workspace.findByPk(report.workspace_id);
  if (workspace?.status !== 'active') return { skipped: true };
  const accounts = [...new Set([user.id, sender.id])];
  const memberships = await WorkspaceMember.count({ where: { workspace_id: report.workspace_id,
    user_id: { [Op.in]: accounts }, status: 'active' } });
  if (memberships !== accounts.length) return { skipped: true };
  const senderView = await visibleReport(report, sender, report.workspace_id);
  const recipientView = await visibleReport(report, user, report.workspace_id);
  const filtered = reportForSenderAndRecipient(report.toJSON(), senderView, recipientView);
  const pdf = await renderReportPdf(filtered);
  if (pdf.length >= 3 * 1024 * 1024) throw Object.assign(new Error('Report PDF exceeds the 3 MB email limit.'), { status: 413 });
  const path = `/reports?workspaceId=${encodeURIComponent(report.workspace_id)}&reportId=${encodeURIComponent(report.id)}`;
  const message = renderEmail({ eyebrow: 'Status report ready', headline: 'Your status report is ready for review',
    name: user.name, intro: 'The approved project status report is attached. Review progress, risks and next steps for your workspace.',
    details: [{ label: 'Workspace', value: filtered.snapshot?.workspace?.name },
      { label: 'Reporting period', value: `${formatDate(report.periodStart)} – ${formatDate(report.periodEnd)}` }],
    actionUrl: reachableAppOrigin() ? safeLink(path) : null, actionLabel: 'View status report',
    reason: 'This PDF contains only the report details your role may view.' });
  await (personal.config().enabled ? personal : graph).sendMail({ to: user.email, subject: `[PMO] Approved status report: ${report.periodStart}`,
    ...message, pdf, filename: `PMO_Status_${report.periodStart}.pdf` });
  return { accepted: true };
}

async function deliverDigest(group) {
  if (personal.config().fullDelivery) return { skipped: true };
  if (graph.config().approvalOnly) return { skipped: true };
  const user = await User.findByPk(group[0].recipientId);
  if (!user || user.status !== 'active' || user.notificationPreferences?.emailDigest === false) return { skipped: true };
  const items = [];
  for (const delivery of group) {
    const item = await Notification.findByPk(delivery.notificationId);
    if (item && !item.resolvedAt && await recipientAllowed(item, user)) items.push(item);
  }
  if (!items.length) return { skipped: true };
  const list = items.slice(0, 100).map(item => `<li>${clean(item.title)} — ${clean(item.message || '')} <a href="${clean(notificationLink(item, group[0].workspaceId))}">Open</a></li>`).join('');
  const more = items.length > 100 ? `<p>${items.length - 100} more items are in your PMO notifications.</p>` : '';
  await graph.sendMail({ to: user.email, subject: `[PMO] ${items.length} items needing attention`, html: `<p>Your task and follow-up summary:</p><ul>${list}</ul>${more}<p><a href="${clean(safeLink('/notifications'))}">View all notifications</a></p>` });
  return { accepted: true };
}

async function finish(group, result, error = null, provider = 'graph') {
  const ids = group.map(row => row.id);
  if (!error) return ExternalDelivery.update({ status: result.skipped ? 'skipped' : 'accepted', acceptedAt: result.accepted ? new Date() : null, errorCode: null }, { where: { id: { [Op.in]: ids } } });
  const retryable = [429, 500, 502, 503, 504].includes(error.status) || error.beforeSend === true;
  const uncertain = !error.status && !error.beforeSend;
  const attempts = Math.max(...group.map(row => row.attemptCount + 1));
  const retry = retryable && attempts < 5;
  const delay = Math.max(60, error.retryAfter || Math.min(3600, 60 * 2 ** attempts));
  return ExternalDelivery.update({ status: uncertain ? 'uncertain' : retry ? 'queued' : 'failed',
    scheduledAt: retry ? new Date(Date.now() + delay * 1000) : group[0].scheduledAt,
    errorCode: error.smtpResponseCode ? `smtp_${error.smtpResponseCode}` : error.status ? `${provider}_${error.status}` : error.beforeSend ? (provider === 'graph' ? 'token_unavailable' : 'smtp_unavailable') : 'unknown_outcome' }, { where: { id: { [Op.in]: ids } } });
}

// Preserve the explicitly enabled kinds while preventing older queued mail
// from being released when the sender is first connected.
async function prepareApprovalOnlyDeliveries() {
  let preserved = 0;
  let skipped = 0;
  const allowedKinds = taskAssignmentEmailsEnabled() ? ['account_approval', 'task_assignment', 'task_completion_reminder'] : ['account_approval'];
  for (;;) {
    const rows = await ExternalDelivery.findAll({ where: { status: 'queued', kind: { [Op.notIn]: allowedKinds } },
      attributes: ['id', 'notificationId', 'recipientId', 'kind'], order: [['createdAt', 'ASC']], limit: 250 });
    if (!rows.length) break;
    const ids = rows.map(row => row.notificationId).filter(Boolean);
    const notifications = ids.length ? await Notification.findAll({ where: { id: { [Op.in]: ids } },
      attributes: ['id', 'type', 'entityType', 'entityId', 'recipientId', 'title', 'workspace_id', 'projectId'] }) : [];
    const byId = new Map(notifications.map(item => [item.id, item]));
    const approvalIds = [];
    const otherIds = [];
    for (const row of rows) {
      const notification = byId.get(row.notificationId);
      if (isAccountApproval(notification) && notification.recipientId === row.recipientId) approvalIds.push(row.id);
      else otherIds.push(row.id);
    }
    if (approvalIds.length) {
      const [count] = await ExternalDelivery.update({ kind: 'account_approval' },
        { where: { id: { [Op.in]: approvalIds }, status: 'queued' } });
      preserved += count;
    }
    if (otherIds.length) {
      const [count] = await ExternalDelivery.update({ status: 'skipped', errorCode: 'approval_only_rollout' },
        { where: { id: { [Op.in]: otherIds }, status: 'queued' } });
      skipped += count;
    }
  }
  return { preserved, skipped };
}

async function processDeliveries() {
  const settings = graph.config();
  if (settings.approvalOnly) await prepareApprovalOnlyDeliveries();
  const personalSettings = personal.config();
  const graphReady = personalSettings.enabled ? personalSettings.connected : settings.configured;
  if (!graphReady && (personalSettings.enabled || settings.approvalOnly || !accountEmail.realSmtpConfigured())) return { disabled: true };
  await ExternalDelivery.update({ status: 'uncertain', errorCode: 'worker_interrupted' }, { where: { status: 'processing', lastAttemptAt: { [Op.lt]: new Date(Date.now() - 15 * 60000) } } });
  const now = new Date();
  const restrictedKinds = [
    ...(!personalSettings.enabled || reachableAppOrigin() ? ['account_approval'] : []),
    ...(taskAssignmentEmailsEnabled() ? ['task_assignment', 'task_completion_reminder'] : [])
  ];
  const due = await ExternalDelivery.findAll({ where: { status: 'queued', scheduledAt: { [Op.lte]: now },
    ...(settings.approvalOnly ? { kind: { [Op.in]: restrictedKinds } } : {}),
    ...(graphReady ? {} : { channel: { [Op.in]: ['smtp', 'auto'] } }) }, order: [['scheduledAt', 'ASC']], limit: 100 });
  const digestGroups = new Map();
  let processed = 0;
  for (const row of due) {
    if (row.kind === 'digest') {
      const key = `${row.recipientId}:${row.workspaceId}:${row.scheduledAt.toISOString().slice(0, 10)}`;
      if (!digestGroups.has(key)) digestGroups.set(key, []);
      digestGroups.get(key).push(row);
      continue;
    }
    if (!await claim(row)) continue;
    processed++;
    const smtp = row.kind !== 'report' && usesSmtp(row);
    try { await finish([row], await (row.kind === 'report' ? deliverReport(row) : deliverNotification(row, smtp))); }
    catch (error) { await finish([row], null, error, smtp ? 'smtp' : 'graph'); }
  }
  for (const group of digestGroups.values()) {
    const first = group[0];
    const day = first.scheduledAt.toISOString().slice(0, 10);
    const additional = await ExternalDelivery.findAll({ where: { kind: 'digest', status: 'queued',
      recipientId: first.recipientId, workspaceId: first.workspaceId,
      scheduledAt: { [Op.gte]: new Date(`${day}T00:00:00.000Z`), [Op.lt]: new Date(Date.parse(`${day}T00:00:00.000Z`) + 86400000), [Op.lte]: now } } });
    const all = [...new Map([...group, ...additional].map(row => [row.id, row])).values()];
    const claimed = [];
    for (const row of all) if (await claim(row)) claimed.push(row);
    if (!claimed.length) continue;
    processed += claimed.length;
    try { await finish(claimed, await deliverDigest(claimed)); }
    catch (error) { await finish(claimed, null, error); }
  }
  return { processed };
}

module.exports = { queueNotification, queueReport, reportEmailUnavailable, processDeliveries, recipientAllowed, nextDigestAt, notificationChannel, prepareApprovalOnlyDeliveries, reachableAppOrigin };
