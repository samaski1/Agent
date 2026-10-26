const express = require('express');
const router = express.Router();
const { Op } = require('sequelize');
const { User, sequelize } = require('../models/index');
const { verifyToken, isAllowedRequestOrigin } = require('../middleware/auth');
const { recordAudit } = require('../services/audit');
const { resolveWorkflowActions, notifyAccountDecision } = require('../services/workflowNotifications');

const VALID_ROLES = ['user', 'manager', 'pmo', 'leadership'];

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
        [Op.or]: statusConditions
      },
      attributes: [
        'id',
        'name',
        'email',
        'status',
        'role',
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

    const approverIds = [...new Set(requests.map(r => r.decided_by).filter(Boolean))];
    let approverMap = {};
    if (approverIds.length > 0) {
      const approverUsers = await User.findAll({
        where: { id: { [Op.in]: approverIds } },
        attributes: ['id', 'name']
      });
      approverMap = Object.fromEntries(approverUsers.map(u => [u.id, u.name]));
    }

    return res.json({
      success: true,
      requests: requests.map(r => ({
        id: r.id,
        name: r.name,
        email: r.email,
        status: r.status,
        role: r.role,
        requested_role: r.requested_role,
        request_note: r.request_note,
        requested_at: r.requested_at || r.access_requested_at,
        access_requested_at: r.access_requested_at,
        last_sign_in_attempt_at: r.last_sign_in_attempt_at,
        decided_at: r.decided_at,
        decided_by: r.decided_by,
        decided_by_name: approverMap[r.decided_by] || r.decided_by || null,
        decision_reason: r.decision_reason
      }))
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

      // Atomic update
      const [affectedRows] = await User.update(
        {
          status: 'active',
          role: targetRole,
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
      await notifyAccountDecision({ applicantId: userId, decision: 'approved', approver: req.approver, transaction });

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
      message: `Account approved successfully with role '${targetRole}'.`
    });

  } catch (err) {
    console.error('[Account Requests] Approve error:', err);
    return res.status(500).json({ error: 'Failed to process account approval.' });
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
