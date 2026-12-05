const express = require('express');
const router = express.Router();
const { randomUUID } = require('crypto');
const { Op } = require('sequelize');
const { User, EmployeeIdClaim, WorkspaceMember, Project, Task, Notification, ExternalDelivery, sequelize } = require('../models/index');
const { verifyToken, isAllowedRequestOrigin } = require('../middleware/auth');
const { recordAudit } = require('../services/audit');
const { resolveWorkflowActions, notifyAccountDecision } = require('../services/workflowNotifications');
const { config: outlookConfig } = require('../services/outlookGraph');
const { reachableAppOrigin } = require('../services/externalDelivery');
const personalSender = require('../services/outlookPersonal');
const { realSmtpConfigured } = require('../utils/email');
const { validEmployeeId, submittedClaim } = require('../services/employeeIdentity');
const { revokeAllUserSessions } = require('../services/session');

const VALID_ROLES = ['user', 'manager', 'pmo', 'leadership'];
const approvalSenderConfigured = () => {
  const settings = outlookConfig();
  const personal = personalSender.config();
  return personal.enabled ? personal.connected && (personal.fullDelivery || Boolean(reachableAppOrigin()))
    : settings.configured || (!settings.approvalOnly && realSmtpConfigured());
};

// Middleware: Approver Verification
// For anyone who is not the active access_admin approver (or if no approver is set),
// return 404 with identical status and body as an unknown route.
async function requireApprover(req, res, next) {
  if (!req.user) {
    return res.status(404).json({ error: 'Not found' });
  }

  try {
    // Check database fresh to avoid stale session authorization
    const approver = await User.findOne({
      where: {
        id: req.user.id,
        is_access_approver: true,
        status: 'active',
        role: 'access_admin'
      }
    });

    if (!approver) {
      return res.status(404).json({ error: 'Not found' });
    }

    req.approver = approver;
    next();
  } catch (err) {
    console.error('[Account Requests] Approver check error:', err);
    return res.status(404).json({ error: 'Not found' });
  }
}

// Middleware: Origin validation for POST requests
function verifyOrigin(req, res, next) {
  const origin = req.headers.origin;
  if (!isAllowedRequestOrigin(origin)) {
    return res.status(403).json({ error: 'Forbidden: Invalid request origin.' });
  }
  next();
}

const pendingOutlookConnections = new Map();

router.get('/users', verifyToken, requireApprover, async (_req, res) => {
  try {
    const users = await User.findAll({ where: { deleted_at: null },
      attributes: ['id', 'name', 'email', 'role', 'status', 'employee_id', 'createdAt'],
      order: [['name', 'ASC'], ['createdAt', 'ASC']] });
    return res.json({ users });
  } catch { return res.status(500).json({ error: 'Unable to load accounts.' }); }
});

router.delete('/users/:userId', verifyToken, requireApprover, verifyOrigin, async (req, res) => {
  if (req.body?.confirm !== true || typeof req.body?.expectedEmail !== 'string') {
    return res.status(400).json({ error: 'Confirm the account shown before deleting it.' });
  }
  if (req.params.userId === req.approver.id) return res.status(403).json({ error: 'You cannot delete your own admin account.' });
  try {
    const result = await sequelize.transaction(async transaction => {
      const target = await User.findByPk(req.params.userId, { transaction, lock: transaction.LOCK.UPDATE });
      if (!target || target.deleted_at) return 'not_found';
      if (target.role === 'access_admin' || target.is_access_approver) return 'protected';
      if (target.email !== req.body.expectedEmail) return 'changed';
      const ownedProjects = await Project.count({ where: {
        status: { [Op.ne]: 'Completed' },
        [Op.or]: [{ managerId: target.id }, { pmoId: target.id }]
      }, transaction });
      if (ownedProjects) return 'owns_projects';
      const now = new Date();
      await target.update({
        deleted_at: now, status: 'deactivated', is_access_approver: false,
        name: 'Deleted user', email: `deleted-${randomUUID()}@pmo.invalid`,
        entra_oid: null, entra_tid: null, upn: null, external_id: null,
        password_hash: null, avatar: null, avatar_url: null, job_title: null,
        department: null, skills: [], unavailableDates: [], available: false,
        request_note: null, decision_reason: null, notificationPreferences: { emailImmediate: false }
      }, { transaction });
      await revokeAllUserSessions(target.id, transaction);
      await WorkspaceMember.update({ status: 'removed' }, { where: { user_id: target.id, status: 'active' }, transaction });
      const [unassignedTaskCount] = await Task.update({ assigneeId: null }, {
        where: { assigneeId: target.id, status: { [Op.ne]: 'Completed' } }, transaction
      });
      await ExternalDelivery.update({ status: 'skipped', errorCode: 'account_deleted' }, {
        where: { recipientId: target.id, status: { [Op.in]: ['queued', 'failed'] } }, transaction
      });
      await resolveWorkflowActions({ entityType: 'account_request', entityId: target.id, transaction });
      await recordAudit({ actor: req.approver.email || req.approver.id, user_id: target.id,
        event: 'user_deleted', result: 'success', metadata: { approverId: req.approver.id, unassignedTaskCount }, transaction });
      return { unassignedTaskCount };
    });
    if (result === 'not_found') return res.status(404).json({ error: 'Account not found.' });
    if (result === 'protected') return res.status(403).json({ error: 'Access Admin accounts can only be managed by the owner.' });
    if (result === 'changed') return res.status(409).json({ error: 'Account details changed. Refresh and try again.' });
    if (result === 'owns_projects') return res.status(409).json({ error: 'Reassign active project manager and PMO ownership before deleting this user.' });
    return res.json({ success: true, unassignedTaskCount: result.unassignedTaskCount });
  } catch (error) {
    console.error('[Account Requests] Delete account failed:', error.name || 'UnknownError');
    return res.status(500).json({ error: 'Unable to delete this account.' });
  }
});

router.get('/employee-ids', verifyToken, requireApprover, async (_req, res) => {
  try {
    const active = await User.findAll({ where: { status: 'active', deleted_at: null },
      attributes: ['id', 'name', 'email', 'role', 'employee_id'], order: [['name', 'ASC']] });
    const counts = new Map();
    for (const user of active) {
      const key = String(user.name || '').trim().toLowerCase().replace(/\s+/g, ' ');
      if (key) counts.set(key, (counts.get(key) || 0) + 1);
    }
    const users = active.filter(user => !user.employee_id).map(user => ({
      id: user.id, name: user.name, email: user.email, role: user.role,
      possibleDuplicate: (counts.get(String(user.name || '').trim().toLowerCase().replace(/\s+/g, ' ')) || 0) > 1
    }));
    return res.json({ users, missingCount: users.length });
  } catch { return res.status(500).json({ error: 'Unable to load employee ID backfill.' }); }
});

router.post('/:userId/employee-id', verifyToken, requireApprover, verifyOrigin, async (req, res) => {
  const employeeId = req.body?.employee_id;
  if (!validEmployeeId(employeeId)) return res.status(400).json({ error: 'Enter an employee ID of 1 to 32 digits.' });
  if (employeeId !== req.body?.employee_id_confirmation) return res.status(400).json({ error: 'Employee ID confirmation does not match.' });
  if (req.params.userId === req.approver.id) return res.status(403).json({ error: 'Use the owner command to backfill the Access Admin account.' });
  try {
    const result = await sequelize.transaction(async transaction => {
      const target = await User.findByPk(req.params.userId, { transaction, lock: transaction.LOCK.UPDATE });
      if (!target) return 'not_found';
      if (target.status !== 'active' || target.employee_id !== null) return 'conflict';
      const [changed] = await User.update({ employee_id: employeeId }, { where: { id: target.id, status: 'active', employee_id: null }, transaction });
      if (!changed) return 'conflict';
      await recordAudit({ actor: req.approver.email || req.approver.id, user_id: target.id,
        event: 'employee_id_backfilled', result: 'success', metadata: { approverId: req.approver.id }, transaction });
      return 'saved';
    });
    if (result === 'not_found') return res.status(404).json({ error: 'User not found.' });
    if (result === 'conflict') return res.status(409).json({ error: 'Employee ID already assigned or account is not active.' });
    return res.json({ success: true });
  } catch (error) {
    if (error.name === 'SequelizeUniqueConstraintError' || /unique|duplicate/i.test(error.parent?.message || '')) {
      return res.status(409).json({ error: 'Employee ID is already assigned.' });
    }
    return res.status(500).json({ error: 'Unable to assign employee ID.' });
  }
});

router.post('/:userId/reject-employee-id', verifyToken, requireApprover, verifyOrigin, async (req, res) => {
  try {
    const result = await sequelize.transaction(async transaction => {
      const target = await User.findByPk(req.params.userId, { transaction, lock: transaction.LOCK.UPDATE });
      if (!target) return 'not_found';
      if (target.status !== 'pending' || !target.entra_oid) return 'conflict';
      const claim = await submittedClaim(target.id, transaction);
      if (!claim) return 'conflict';
      await claim.update({ status: 'rejected', reviewed_by: req.approver.id, reviewed_at: new Date() }, { transaction });
      await recordAudit({ actor: req.approver.email || req.approver.id, user_id: target.id,
        event: 'employee_id_claim_rejected', result: 'success', metadata: { approverId: req.approver.id }, transaction });
      return 'rejected';
    });
    if (result === 'not_found') return res.status(404).json({ error: 'User not found.' });
    if (result === 'conflict') return res.status(409).json({ error: 'No current employee ID claim can be rejected.' });
    return res.json({ success: true });
  } catch { return res.status(500).json({ error: 'Unable to reject employee ID claim.' }); }
});

router.get('/outlook-sender', verifyToken, requireApprover, async (_req, res) => {
  const settings = personalSender.config();
  let sender = null;
  if (settings.connected) {
    try { sender = personalSender.loadConnection().email; } catch { /* Reconnect when the key or token file is invalid. */ }
  }
  return res.json({ mode: 'personal', enabled: settings.enabled, connected: Boolean(sender), sender,
    fullDelivery: settings.fullDelivery,
    linkConfigured: Boolean(process.env.PUBLIC_APP_URL),
    taskAssignmentsEnabled: process.env.OUTLOOK_TASK_ASSIGNMENT_EMAILS === 'true' });
});

router.post('/outlook-sender/connect', verifyToken, requireApprover, verifyOrigin, async (req, res) => {
  const settings = personalSender.config();
  if (!settings.enabled || !settings.keyValid) return res.status(503).json({ error: 'Personal Outlook sender storage is not configured on this server.' });
  const clientId = String(req.body?.clientId || '').trim();
  const senderEmail = String(req.body?.senderEmail || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(senderEmail)) return res.status(400).json({ error: 'Enter the Outlook sender email address.' });
  try {
    const challenge = await personalSender.beginDeviceCode(clientId);
    for (const [id, pending] of pendingOutlookConnections) {
      if (pending.adminId === req.approver.id || pending.expiresAt < Date.now()) pendingOutlookConnections.delete(id);
    }
    const id = randomUUID();
    const intervalMs = Math.max(5000, Number(challenge.interval || 5) * 1000);
    pendingOutlookConnections.set(id, { adminId: req.approver.id, clientId, senderEmail,
      deviceCode: challenge.device_code, intervalMs, nextPollAt: Date.now() + intervalMs,
      expiresAt: Date.now() + Number(challenge.expires_in || 900) * 1000, status: 'pending' });
    return res.status(202).json({ id, userCode: challenge.user_code,
      verificationUrl: challenge.verification_uri, expiresAt: new Date(pendingOutlookConnections.get(id).expiresAt).toISOString() });
  } catch (error) {
    return res.status(error.status === 400 ? 400 : 502).json({ error: error.message });
  }
});

router.get('/outlook-sender/connect/:id', verifyToken, requireApprover, async (req, res) => {
  const pending = pendingOutlookConnections.get(req.params.id);
  if (!pending || pending.adminId !== req.approver.id) return res.status(404).json({ error: 'Connection attempt not found.' });
  if (pending.status !== 'pending') return res.json({ status: pending.status, error: pending.error || null,
    sender: pending.status === 'connected' ? pending.senderEmail : null });
  if (Date.now() >= pending.expiresAt) {
    pending.status = 'expired';
    pending.deviceCode = null;
    return res.json({ status: 'expired' });
  }
  if (Date.now() < pending.nextPollAt) return res.json({ status: 'pending' });
  pending.nextPollAt = Date.now() + pending.intervalMs;
  try {
    const result = await personalSender.pollDeviceCode(pending.clientId, pending.deviceCode);
    if (result.status === 'slow_down') pending.intervalMs += 5000;
    if (result.status === 'authorized') {
      await personalSender.finishDeviceCode(pending.clientId, pending.senderEmail, result.token);
      pending.status = 'connected';
      pending.deviceCode = null;
      try {
        await recordAudit({ actor: req.approver.email || req.approver.id, user_id: req.approver.id,
          event: 'outlook_personal_sender_connected', result: 'success', metadata: { sender: pending.senderEmail } });
      } catch (auditError) {
        console.error('[Outlook sender] Connection audit failed:', auditError);
      }
      if (process.env.NODE_ENV !== 'test') setImmediate(() => void require('../services/outlookWorker').tick());
    }
    return res.json({ status: pending.status, sender: pending.status === 'connected' ? pending.senderEmail : null });
  } catch (error) {
    pending.status = 'failed';
    pending.error = error.message;
    pending.deviceCode = null;
    return res.json({ status: 'failed', error: pending.error });
  }
});

// =========================================================================
// 1. GET /api/account-requests?status=pending|approved|declined
// =========================================================================
router.get('/', verifyToken, requireApprover, async (req, res) => {
  try {
    const { status } = req.query;
    let statusFilter = ['pending', 'declined'];

    if (status) {
      const requestedStatuses = status.split(',').map(s => s.trim().toLowerCase());
      statusFilter = requestedStatuses.filter(s => ['pending', 'approved', 'declined'].includes(s));
      if (!statusFilter.length) {
        return res.status(400).json({ error: 'Invalid status filter. Allowed values: pending, approved, declined.' });
      }
    }

    const statusConditions = [];
    if (statusFilter.includes('pending')) {
      statusConditions.push({
        status: 'pending',
        requested_role: { [Op.ne]: null },
        entra_oid: { [Op.ne]: null }
      });
    }
    if (statusFilter.includes('approved')) {
      // Only completed access requests belong here, not every seeded or
      // pre-existing active user. An active account cannot be approved again.
      statusConditions.push({
        status: 'active',
        requested_role: { [Op.ne]: null },
        entra_oid: { [Op.ne]: null },
        decided_at: { [Op.ne]: null },
        is_access_approver: false
      });
    }
    if (statusFilter.includes('declined')) {
      statusConditions.push({ status: 'declined' });
    }

    const requests = await User.findAll({
      where: {
        [Op.or]: statusConditions,
        deleted_at: null
      },
      attributes: [
        'id',
        'name',
        'email',
        'status',
        'role',
        'employee_id',
        'requested_role',
        'request_note',
        'requested_at',
        'access_requested_at',
        'last_sign_in_attempt_at',
        'decided_at',
        'decided_by',
        'decision_reason'
      ],
      order: [
        ['requested_at', 'DESC'],
        ['access_requested_at', 'DESC'],
        ['createdAt', 'DESC']
      ]
    });
    const claims = await EmployeeIdClaim.findAll({ where: { user_id: { [Op.in]: requests.map(r => r.id) } },
      attributes: ['user_id', 'employee_id', 'status', 'createdAt'], order: [['createdAt', 'DESC'], ['id', 'DESC']] });
    const latestClaim = new Map();
    for (const claim of claims) if (!latestClaim.has(claim.user_id)) latestClaim.set(claim.user_id, claim);
    for (const claim of claims) if (claim.status === 'submitted') latestClaim.set(claim.user_id, claim);

    const approverIds = [...new Set(requests.map(r => r.decided_by).filter(Boolean))];
    let approverMap = {};
    if (approverIds.length > 0) {
      const approverUsers = await User.findAll({
        where: { id: { [Op.in]: approverIds } },
        attributes: ['id', 'name']
      });
      approverMap = Object.fromEntries(approverUsers.map(u => [u.id, u.name]));
    }

    const approvedIds = requests.filter(item => item.status === 'active').map(item => item.id);
    const latestApproval = new Map();
    if (approvedIds.length) {
      const notifications = await Notification.findAll({ where: {
        recipientId: { [Op.in]: approvedIds }, type: 'account_request', title: 'Account request approved',
        entityType: 'account_request', entityId: { [Op.in]: approvedIds }
      }, attributes: ['id', 'recipientId', 'entityId', 'workspace_id', 'projectId', 'createdAt'],
      order: [['createdAt', 'DESC']] });
      for (const notification of notifications) {
        if (notification.entityId === notification.recipientId && !notification.workspace_id && !notification.projectId
          && !latestApproval.has(notification.recipientId)) latestApproval.set(notification.recipientId, notification.id);
      }
    }
    const deliveryByNotification = new Map();
    if (latestApproval.size) {
      const deliveries = await ExternalDelivery.findAll({ where: { notificationId: { [Op.in]: [...latestApproval.values()] } },
        attributes: ['notificationId', 'recipientId', 'channel', 'status', 'acceptedAt', 'errorCode'] });
      for (const delivery of deliveries) deliveryByNotification.set(delivery.notificationId, delivery);
    }
    const mailReady = approvalSenderConfigured();

    return res.json({
      success: true,
      approvalEmailConfigured: mailReady,
      requests: requests.map(r => {
        const latestDelivery = deliveryByNotification.get(latestApproval.get(r.id));
        const delivery = latestDelivery?.recipientId === r.id ? latestDelivery : null;
        return {
        id: r.id,
        name: r.name,
        email: r.email,
        status: r.status,
        role: r.role,
        employee_id: r.employee_id,
        requested_employee_id: latestClaim.get(r.id)?.employee_id || null,
        employee_id_claim_status: latestClaim.get(r.id)?.status || null,
        requested_role: r.requested_role,
        request_note: r.request_note,
        requested_at: r.requested_at || r.access_requested_at,
        access_requested_at: r.access_requested_at,
        last_sign_in_attempt_at: r.last_sign_in_attempt_at,
        decided_at: r.decided_at,
        decided_by: r.decided_by,
        decided_by_name: approverMap[r.decided_by] || r.decided_by || null,
        decision_reason: r.decision_reason,
        ...(r.status === 'active' ? { emailDeliveryStatus: delivery ? delivery.status === 'queued' && !mailReady
            ? 'awaiting_configuration' : delivery.status : 'not_queued',
          emailDeliveryChannel: delivery?.channel || null,
          emailAcceptedAt: delivery?.acceptedAt || null,
          emailErrorCode: delivery?.errorCode || null } : {})
        };
      })
    });
  } catch (err) {
    console.error('[Account Requests] Get requests error:', err);
    return res.status(500).json({ error: 'Failed to fetch account requests.' });
  }
});

// =========================================================================
// 2. POST /api/account-requests/:userId/approve
// Body: { "role": "user|manager|pmo|leadership" }
// =========================================================================
router.post('/:userId/approve', verifyToken, requireApprover, verifyOrigin, async (req, res) => {
  const { userId } = req.params;
  const { role } = req.body;

  // The access admin cannot approve or decline their own account
  if (req.approver.id === userId) {
    return res.status(403).json({ error: 'Access admin cannot approve their own account.' });
  }

  // Ignore any status, decided_by or is_access_approver in request bodies
  const targetRole = String(role || '').trim().toLowerCase();

  if (!VALID_ROLES.includes(targetRole)) {
    return res.status(400).json({
      error: `Invalid role specified. Role must be one of: ${VALID_ROLES.join(', ')}.`
    });
  }

  const approverId = req.approver.id;

  try {
    const result = await sequelize.transaction(async (transaction) => {
      // Find target user with row locking
      const targetUser = await User.findByPk(userId, {
        transaction,
        lock: transaction.LOCK ? transaction.LOCK.UPDATE : undefined
      });
      if (!targetUser) {
        return { notFound: true };
      }

      // Check current state: (status = 'declined') OR (status = 'pending' AND requested_role IS NOT NULL AND entra_oid IS NOT NULL)
      const canApprove = (targetUser.status === 'declined') ||
        (targetUser.status === 'pending' && targetUser.requested_role !== null && targetUser.entra_oid !== null);

      if (!canApprove) {
        return {
          conflict: true,
          status: targetUser.status
        };
      }

      const claim = await submittedClaim(userId, transaction);
      if (!claim || !validEmployeeId(claim.employee_id) || req.body?.employee_id_confirmation !== claim.employee_id) {
        return { employeeIdMissing: true };
      }

      // Atomic update
      const [affectedRows] = await User.update(
        {
          status: 'active',
          role: targetRole,
          employee_id: claim.employee_id,
          decided_at: new Date(),
          decided_by: approverId,
          decision_reason: null
        },
        {
          where: {
            id: userId,
            [Op.or]: [
              { status: 'declined' },
              {
                status: 'pending',
                requested_role: { [Op.ne]: null },
                entra_oid: { [Op.ne]: null }
              }
            ]
          },
          transaction
        }
      );


      if (affectedRows === 0) {
        const refreshed = await User.findByPk(userId, { transaction });
        return {
          conflict: true,
          status: refreshed ? refreshed.status : 'unknown'
        };
      }
      await claim.update({ status: 'verified', reviewed_by: approverId, reviewed_at: new Date() }, { transaction });

      // Audit log: account_approved with requested role and granted role
      await recordAudit({
        actor: req.approver.email || approverId,
        user_id: userId,
        event: 'account_approved',
        result: 'success',
        metadata: {
          requested_role: targetUser.requested_role,
          granted_role: targetRole,
          role: targetRole,
          previousStatus: targetUser.status,
          approverId
        },
        transaction
      });

      await resolveWorkflowActions({ entityType: 'account_request', entityId: userId, transaction });
      const notification = await notifyAccountDecision({ applicantId: userId, decision: 'approved', approver: req.approver, transaction });

      return { success: true, notificationId: notification.id };
    });

    if (result.notFound) {
      return res.status(404).json({ error: 'User not found.' });
    }
    if (result.employeeIdMissing) return res.status(409).json({ error: 'Verify and confirm the submitted employee ID before approval.' });

    if (result.conflict) {
      return res.status(409).json({
        error: 'This request was already decided.',
        status: result.status
      });
    }

    let delivery = null;
    try {
      delivery = await ExternalDelivery.findOne({ where: { notificationId: result.notificationId, recipientId: userId } });
    } catch (lookupError) {
      console.error('[Account Requests] Approval email status lookup failed:', lookupError);
    }
    if (delivery && process.env.NODE_ENV !== 'test') setImmediate(() => void require('../services/outlookWorker').tick());

    return res.json({
      success: true,
      message: `Account approved successfully with role '${targetRole}'.`,
      emailDelivery: delivery ? (approvalSenderConfigured() ? 'queued' : 'awaiting_configuration') : 'unavailable'
    });

  } catch (err) {
    if (err.name === 'SequelizeUniqueConstraintError' || /unique|duplicate/i.test(err.parent?.message || '')) {
      return res.status(409).json({ error: 'Employee ID is already assigned to another account.' });
    }
    console.error('[Account Requests] Approve error:', err.name || 'UnknownError');
    return res.status(500).json({ error: 'Failed to process account approval.' });
  }
});

// A definite provider rejection may be retried after fixing the mailbox
// setup. Unknown outcomes stay uncertain to avoid duplicate inbox messages.
router.post('/:userId/confirmation/retry', verifyToken, requireApprover, verifyOrigin, async (req, res) => {
  try {
    if (!approvalSenderConfigured()) return res.status(503).json({ error: 'Outlook approval email is not configured.' });
    const target = await User.findOne({ where: { id: req.params.userId, status: 'active',
      requested_role: { [Op.ne]: null }, entra_oid: { [Op.ne]: null }, decided_at: { [Op.ne]: null },
      is_access_approver: false } });
    if (!target) return res.status(404).json({ error: 'Approved account not found.' });
    const notifications = await Notification.findAll({ where: { recipientId: target.id,
      type: 'account_request', title: 'Account request approved', entityType: 'account_request', entityId: target.id },
      order: [['createdAt', 'DESC']] });
    const notification = notifications.find(item => !item.workspace_id && !item.projectId);
    if (!notification) return res.status(404).json({ error: 'Approval confirmation not found.' });
    const delivery = await ExternalDelivery.findOne({ where: { notificationId: notification.id, recipientId: target.id } });
    if (!delivery) return res.status(404).json({ error: 'Approval email record not found.' });
    if (delivery.status !== 'failed') return res.status(409).json({ error: 'Only failed confirmation emails can be retried.' });
    const [changed] = await ExternalDelivery.update({ status: 'queued', attemptCount: 0,
      lastAttemptAt: null, acceptedAt: null, errorCode: null, scheduledAt: new Date() },
    { where: { id: delivery.id, status: 'failed' } });
    if (!changed) return res.status(409).json({ error: 'This confirmation is already being retried.' });
    if (process.env.NODE_ENV !== 'test') setImmediate(() => void require('../services/outlookWorker').tick());
    return res.status(202).json({ success: true, emailDelivery: 'queued' });
  } catch (error) {
    console.error('[Account Requests] Retry approval email error:', error);
    return res.status(500).json({ error: 'Failed to retry the approval email.' });
  }
});

// =========================================================================
// 3. POST /api/account-requests/:userId/decline
// Body: { "reason": "..." }
// =========================================================================
router.post('/:userId/decline', verifyToken, requireApprover, verifyOrigin, async (req, res) => {
  const { userId } = req.params;
  const { reason } = req.body;

  // The access admin cannot approve or decline their own account
  if (req.approver.id === userId) {
    return res.status(403).json({ error: 'Access admin cannot decline their own account.' });
  }

  // Reason required: trimmed, 1 to 500 characters, plain text. Otherwise 400.
  // Ignore any status, decided_by or is_access_approver in request bodies
  const trimmedReason = typeof reason === 'string' ? reason.trim() : '';

  if (!trimmedReason || trimmedReason.length < 1) {
    return res.status(400).json({ error: 'A decline reason is required.' });
  }

  if (trimmedReason.length > 500) {
    return res.status(400).json({ error: 'Decline reason must not exceed 500 characters.' });
  }

  const approverId = req.approver.id;

  try {
    const result = await sequelize.transaction(async (transaction) => {
      const targetUser = await User.findByPk(userId, {
        transaction,
        lock: transaction.LOCK ? transaction.LOCK.UPDATE : undefined
      });
      if (!targetUser) {
        return { notFound: true };
      }

      // Can only transition from pending to declined
      if (targetUser.status !== 'pending') {
        return {
          conflict: true,
          status: targetUser.status
        };
      }

      // Atomic update
      const [affectedRows] = await User.update(
        {
          status: 'declined',
          decided_at: new Date(),
          decided_by: approverId,
          decision_reason: trimmedReason
        },
        {
          where: {
            id: userId,
            status: 'pending'
          },
          transaction
        }
      );

      if (affectedRows === 0) {
        const refreshed = await User.findByPk(userId, { transaction });
        return {
          conflict: true,
          status: refreshed ? refreshed.status : 'unknown'
        };
      }

      // Audit log: account_declined with reason in audit_log table
      await recordAudit({
        actor: req.approver.email || approverId,
        user_id: userId,
        event: 'account_declined',
        result: 'success',
        metadata: {
          reason: trimmedReason,
          approverId
        },
        transaction
      });

      await resolveWorkflowActions({ entityType: 'account_request', entityId: userId, transaction });
      await notifyAccountDecision({ applicantId: userId, decision: 'declined', reason: trimmedReason,
        approver: req.approver, transaction });

      return { success: true };
    });

    if (result.notFound) {
      return res.status(404).json({ error: 'User not found.' });
    }

    if (result.conflict) {
      return res.status(409).json({
        error: 'This request was already decided.',
        status: result.status
      });
    }

    return res.json({
      success: true,
      message: 'Account request declined.'
    });

  } catch (err) {
    console.error('[Account Requests] Decline error:', err);
    return res.status(500).json({ error: 'Failed to process account decline.' });
  }
});

module.exports = router;
