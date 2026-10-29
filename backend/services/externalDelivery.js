const { randomUUID } = require('crypto');
const { Op } = require('sequelize');
const { ExternalDelivery, Notification, User, Project, Task, Workspace, WorkspaceMember, PmoReport, ExpenseClaim } = require('../models/index');
const graph = require('./outlookGraph');
const personal = require('./outlookPersonal');
const accountEmail = require('../utils/email');
const { visibleReport, reportForSenderAndRecipient, renderReportPdf } = require('./reportPresentation');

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
  if (!record.recipientId) return null;
  if (record.type === 'escalation' || ['High', 'Critical'].includes(record.priority)) return 'immediate';
  if (record.type === 'pmo_follow_up' || /overdue|due tomorrow|due soon/i.test(record.title || '')) return 'digest';
  if (record.category === 'action' || record.category === 'decision'
    || /assigned|approved|declined|rejected|blocked|escalat/i.test(record.title || '')) return 'immediate';
  return null;
}

const isAccountApproval = notification => notification?.type === 'account_request'
  && notification.entityType === 'account_request' && notification.entityId
  && notification.entityId === notification.recipientId
  && notification.title === 'Account request approved'
  && !notification.workspace_id && !notification.projectId;

const isTaskAssignment = notification => notification?.type === 'task_update'
  && notification.title === 'Task Assigned' && notification.entityType === 'task_assignment'
  && notification.taskId && notification.entityId === notification.taskId
  && notification.projectId && notification.recipientId;
const taskAssignmentEmailsEnabled = () => process.env.OUTLOOK_TASK_ASSIGNMENT_EMAILS === 'true';
const taskAssignmentAllowed = notification => taskAssignmentEmailsEnabled() && isTaskAssignment(notification);

async function recipientAllowed(notification, recipient, transaction = null) {
  if (!recipient || recipient.status !== 'active' || !recipient.email) return false;
  const role = String(recipient.role || '').toLowerCase();
  if (role === 'access_admin') return notification.type === 'account_request' && !notification.workspace_id;
  if (isAccountApproval(notification)) return recipient.id === notification.recipientId;
  const project = notification.projectId ? await Project.findByPk(notification.projectId, { transaction }) : null;
  const workspaceId = notification.workspace_id || project?.workspace_id;
  if (!workspaceId || (project && notification.workspace_id && project.workspace_id !== notification.workspace_id)) return false;
  const membership = await WorkspaceMember.findOne({ where: { workspace_id: workspaceId, user_id: recipient.id, status: 'active' }, transaction });
  if (!membership) return false;
  if (isTaskAssignment(notification)) {
    const task = await Task.findByPk(notification.taskId, { transaction });
    if (!project || !task || task.projectId !== project.id || task.assigneeId !== recipient.id
      || ['Completed', 'Cancelled'].includes(task.status)) return false;
  }
  if (['billing', 'budget', 'expense'].includes(notification.type)) {
    if (notification.type === 'expense' && role === 'user') {
      if (notification.entityType !== 'expense_claim' || !notification.entityId) return false;
      const claim = await ExpenseClaim.findByPk(notification.entityId, { transaction });
      return Boolean(claim && claim.claimantId === recipient.id && claim.workspaceId === workspaceId
        && (!notification.projectId || claim.projectId === notification.projectId));
    }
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
  const settings = graph.config();
  const personalSettings = personal.config();
  if (settings.approvalOnly && !approval && !assignment) return null;
  const graphReady = personalSettings.enabled ? personalSettings.connected : settings.configured;
  const useSmtp = approval && !settings.approvalOnly && !graphReady && accountEmail.realSmtpConfigured();
  if (!graphReady && !approval && !assignment) return null;
  const kind = notificationChannel(notification);
  if (!kind) return null;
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
  const [delivery] = await ExternalDelivery.findOrCreate({ where: { dedupeKey: `notification:${notification.id}:email` },
    defaults: { id: randomUUID(), dedupeKey: `notification:${notification.id}:email`, channel: useSmtp ? 'smtp' : graphReady ? 'email' : 'auto', kind: approval ? 'account_approval' : assignment ? 'task_assignment' : kind,
      notificationId: notification.id, workspaceId, recipientId: user.id, scheduledAt }, transaction });
  return delivery;
}

async function queueReport({ report, recipients, sender, transaction = null }) {
  if (graph.config().approvalOnly) throw Object.assign(new Error('Outlook report email is disabled during the approval-only rollout.'), { status: 503 });
  if (!graph.config().configured) throw Object.assign(new Error('Outlook connection is not configured.'), { status: 503 });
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
    }
    queued.push(record);
  }
  return queued;
}

async function claim(delivery) {
  const [updated] = await ExternalDelivery.update({ status: 'processing', lastAttemptAt: new Date(), attemptCount: delivery.attemptCount + 1 }, { where: { id: delivery.id, status: 'queued' } });
  return updated === 1;
}

async function deliverNotification(delivery) {
  const notification = await Notification.findByPk(delivery.notificationId);
  if (graph.config().approvalOnly && !isAccountApproval(notification) && !taskAssignmentAllowed(notification)) return { skipped: true };
  const user = await User.findByPk(delivery.recipientId);
  if (!notification || notification.resolvedAt || !await recipientAllowed(notification, user)) return { skipped: true };
  const prefs = user.notificationPreferences || {};
  if (!isAccountApproval(notification) && prefs.emailImmediate === false) return { skipped: true };
  if (!graph.config().approvalOnly && (delivery.channel === 'smtp' || (delivery.channel === 'auto' && !graph.config().configured))) {
    if (!isAccountApproval(notification) || !accountEmail.realSmtpConfigured()) return { skipped: true };
    await accountEmail.sendAccountApprovalConfirmation({ email: user.email, name: user.name, role: user.role });
    return { accepted: true };
  }
  if (isAccountApproval(notification)) {
    const signInLink = safeLink('/login');
    const role = { user: 'Team Member', manager: 'Manager', pmo: 'PMO', leadership: 'Leadership' }[String(user.role).toLowerCase()] || user.role;
    const html = `<p>Hello ${clean(user.name)},</p><p>Your access to the Deloitte PMO Platform has been approved as <strong>${clean(role)}</strong>.</p><p><a href="${clean(signInLink)}">Sign in with Microsoft</a> using ${clean(user.email)}.</p><p>If you did not request access, contact your PMO administrator.</p>`;
    const sender = personal.config().enabled ? personal : graph;
    await sender.sendMail({ to: user.email, subject: 'Your Deloitte PMO access has been approved', html });
    return { accepted: true };
  }
  if (taskAssignmentAllowed(notification)) {
    const [task, project] = await Promise.all([Task.findByPk(notification.taskId), Project.findByPk(notification.projectId)]);
    if (!task || !project || task.assigneeId !== user.id || task.projectId !== project.id) return { skipped: true };
    const title = String(task.title || 'Task').replace(/[\r\n]+/g, ' ').slice(0, 120);
    const details = task.deadline ? `<p>Due: ${clean(task.deadline)}</p>` : '';
    const openTask = process.env.PUBLIC_APP_URL
      ? `<p><a href="${clean(notificationLink(notification, delivery.workspaceId))}">View your task in PMO</a></p>`
      : '<p>Open your PMO application to review this task.</p>';
    const html = `<p>Hello ${clean(user.name)},</p><p>You have been assigned <strong>${clean(title)}</strong> in ${clean(project.name)}.</p>${details}${openTask}`;
    await (personal.config().enabled ? personal : graph).sendMail({ to: user.email, subject: `[PMO] Task assigned: ${title}`, html });
    return { accepted: true };
  }
  const title = String(notification.title || 'PMO update').slice(0, 160);
  const html = `<p>${clean(notification.message || title)}</p><p><a href="${clean(notificationLink(notification, delivery.workspaceId))}">Open in PMO workspace</a></p>`;
  await graph.sendMail({ to: user.email, subject: `[PMO] ${title}`, html });
  return { accepted: true };
}

async function deliverReport(delivery) {
  if (graph.config().approvalOnly) return { skipped: true };
  const [report, user, sender] = await Promise.all([PmoReport.findByPk(delivery.reportId), User.findByPk(delivery.recipientId), User.findByPk(delivery.requestedBy)]);
  if (!report || report.status !== 'Approved' || !user || !sender || user.status !== 'active') return { skipped: true };
  if (!['pmo', 'manager', 'leadership'].includes(String(user.role).toLowerCase())) return { skipped: true };
  const membership = await WorkspaceMember.findOne({ where: { workspace_id: report.workspace_id, user_id: user.id, status: 'active' } });
  if (!membership) return { skipped: true };
  const senderView = await visibleReport(report, sender, report.workspace_id);
  const recipientView = await visibleReport(report, user, report.workspace_id);
  const filtered = reportForSenderAndRecipient(report.toJSON(), senderView, recipientView);
  const pdf = await renderReportPdf(filtered);
  if (pdf.length >= 3 * 1024 * 1024) throw Object.assign(new Error('Report PDF exceeds the 3 MB email limit.'), { status: 413 });
  const path = `/reports?workspaceId=${encodeURIComponent(report.workspace_id)}`;
  const html = `<p>The approved PMO status report for ${clean(report.periodStart)} to ${clean(report.periodEnd)} is attached.</p><p><a href="${clean(safeLink(path))}">Open the report in PMO</a></p>`;
  await graph.sendMail({ to: user.email, subject: `[PMO] Approved status report: ${report.periodStart}`, html,
    pdf, filename: `PMO_Status_${report.periodStart}.pdf` });
  return { accepted: true };
}

async function deliverDigest(group) {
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

async function finish(group, result, error = null) {
  const ids = group.map(row => row.id);
  if (!error) return ExternalDelivery.update({ status: result.skipped ? 'skipped' : 'accepted', acceptedAt: result.accepted ? new Date() : null }, { where: { id: { [Op.in]: ids } } });
  const retryable = [429, 500, 502, 503, 504].includes(error.status) || error.beforeSend === true;
  const uncertain = !error.status && !error.beforeSend;
  const attempts = Math.max(...group.map(row => row.attemptCount + 1));
  const retry = retryable && attempts < 5;
  const delay = Math.max(60, error.retryAfter || Math.min(3600, 60 * 2 ** attempts));
  const provider = group[0].channel === 'smtp' || (group[0].channel === 'auto' && !graph.config().configured) ? 'smtp' : 'graph';
  return ExternalDelivery.update({ status: uncertain ? 'uncertain' : retry ? 'queued' : 'failed',
    scheduledAt: retry ? new Date(Date.now() + delay * 1000) : group[0].scheduledAt,
    errorCode: error.smtpResponseCode ? `smtp_${error.smtpResponseCode}` : error.status ? `${provider}_${error.status}` : error.beforeSend ? (provider === 'graph' ? 'token_unavailable' : 'smtp_unavailable') : 'unknown_outcome' }, { where: { id: { [Op.in]: ids } } });
}

// Preserve the explicitly enabled kinds while preventing older queued mail
// from being released when the sender is first connected.
async function prepareApprovalOnlyDeliveries() {
  let preserved = 0;
  let skipped = 0;
  const allowedKinds = taskAssignmentEmailsEnabled() ? ['account_approval', 'task_assignment'] : ['account_approval'];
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
  if (!graphReady && (settings.approvalOnly || !accountEmail.realSmtpConfigured())) return { disabled: true };
  await ExternalDelivery.update({ status: 'uncertain', errorCode: 'worker_interrupted' }, { where: { status: 'processing', lastAttemptAt: { [Op.lt]: new Date(Date.now() - 15 * 60000) } } });
  const now = new Date();
  const restrictedKinds = [
    ...(!personalSettings.enabled || process.env.PUBLIC_APP_URL ? ['account_approval'] : []),
    ...(taskAssignmentEmailsEnabled() ? ['task_assignment'] : [])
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
    try { await finish([row], await (row.kind === 'report' ? deliverReport(row) : deliverNotification(row))); }
    catch (error) { await finish([row], null, error); }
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

module.exports = { queueNotification, queueReport, processDeliveries, recipientAllowed, nextDigestAt, notificationChannel, prepareApprovalOnlyDeliveries };
