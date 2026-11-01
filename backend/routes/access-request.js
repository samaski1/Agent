const express = require('express');
const router = express.Router();
const { User, sequelize } = require('../models/index');
const { verifyToken, isAllowedRequestOrigin } = require('../middleware/auth');
const { recordAudit } = require('../services/audit');
const { notifyAccessAdmins, resolveWorkflowActions } = require('../services/workflowNotifications');
const { validEmployeeId, submittedClaim, submitClaim } = require('../services/employeeIdentity');

const ALLOWED_REQUEST_ROLES = ['user', 'manager', 'pmo', 'leadership'];

router.post('/', verifyToken, async (req, res) => {
  // 1. Origin must be allowed for this deployment if an Origin header is sent.
  const origin = req.headers.origin;
  if (!isAllowedRequestOrigin(origin)) {
    return res.status(403).json({ error: 'Forbidden: Invalid request origin.' });
  }

  const user = req.user;
  if (!user) {
    return res.status(401).json({ error: 'Not logged in' });
  }

  // 2. Pending users only. Declined: 403. Active: 409. Access admin: 403.
  if (user.role === 'access_admin') {
    return res.status(403).json({ error: 'Forbidden: Access admin cannot request access.' });
  }
  if (user.status === 'declined') {
    return res.status(403).json({ error: 'Forbidden: Declined accounts cannot submit access requests.' });
  }
  if (user.status === 'active') {
    return res.status(409).json({ error: 'Conflict: Active accounts cannot submit access requests.' });
  }
  if (user.status !== 'pending') {
    return res.status(403).json({ error: 'Forbidden: Access requests can only be submitted while pending.' });
  }

  // 3. requested_role must be user, manager, pmo or leadership. Anything else (including access_admin) gets 400.
  const requestedRole = String(req.body?.requested_role || '').trim().toLowerCase();
  if (!ALLOWED_REQUEST_ROLES.includes(requestedRole)) {
    return res.status(400).json({
      error: `Invalid requested role. Must be one of: ${ALLOWED_REQUEST_ROLES.join(', ')}.`
    });
  }

  // 4. note: trimmed. Empty becomes null. Over 300 characters gets 400. Stored as plain text.
  let note = null;
  const rawNote = req.body?.note;
  if (typeof rawNote === 'string') {
    const trimmed = rawNote.trim();
    if (trimmed.length > 300) {
      return res.status(400).json({ error: 'Note must not exceed 300 characters.' });
    }
    note = trimmed.length > 0 ? trimmed : null;
  } else if (rawNote !== null && rawNote !== undefined) {
    return res.status(400).json({ error: 'Invalid note parameter.' });
  }

  // Ignore status, role, email, name and is_access_approver in the body.
  try {
    const result = await sequelize.transaction(async (transaction) => {
      // Find fresh user with row lock to handle race conditions
      const freshUser = await User.findByPk(user.id, {
        transaction,
        lock: transaction.LOCK ? transaction.LOCK.UPDATE : undefined
      });

      if (!freshUser || freshUser.status !== 'pending') {
        return { conflict: true };
      }

      const existingClaim = await submittedClaim(user.id, transaction);
      const employeeId = req.body?.employee_id;
      if (existingClaim && employeeId !== undefined && employeeId !== existingClaim.employee_id) {
        return { lockedClaim: true };
      }
      if (!existingClaim) {
        if (!validEmployeeId(employeeId)) return { invalidEmployeeId: true };
        await submitClaim(user.id, employeeId, transaction);
      }

      const previousRequestedRole = freshUser.requested_role;

      // UPDATE users SET requested_role=:role, request_note=:note, requested_at=now()
      // WHERE id=:me AND status='pending'. Zero rows: 409.
      const [affectedRows] = await User.update(
        {
          requested_role: requestedRole,
          request_note: note,
          requested_at: new Date()
        },
        {
          where: {
            id: user.id,
            status: 'pending'
          },
          transaction
        }
      );

      if (affectedRows === 0) {
        return { conflict: true };
      }

      // Re-submitting while pending replaces the earlier request.
      // Audit access_requested for the first request and access_request_changed after that, with old and new role.
      if (previousRequestedRole) {
        await recordAudit({
          actor: freshUser.email || user.id,
          user_id: user.id,
          event: 'access_request_changed',
          result: 'success',
          metadata: {
            old_role: previousRequestedRole,
            new_role: requestedRole,
            oldRole: previousRequestedRole,
            newRole: requestedRole
          },
          transaction
        });
      } else {
        await recordAudit({
          actor: freshUser.email || user.id,
          user_id: user.id,
          event: 'access_requested',
          result: 'success',
          metadata: {
            requested_role: requestedRole
          },
          transaction
        });
      }

      await resolveWorkflowActions({ entityType: 'account_request', entityId: user.id, transaction });
      await notifyAccessAdmins({ applicantId: user.id, applicantName: freshUser.name || freshUser.email,
        requestedRole, transaction });

      return { success: true, requested_role: requestedRole };
    });

    if (result.conflict) {
      return res.status(409).json({ error: 'This request was already decided or cannot be processed.' });
    }
    if (result.lockedClaim) return res.status(409).json({ error: 'The submitted employee ID cannot be changed.' });
    if (result.invalidEmployeeId) return res.status(400).json({ error: 'Enter an employee ID of 1 to 32 digits.' });

    // Response: { requested_role }. The note is never returned to the requester.
    return res.json({ requested_role: result.requested_role });

  } catch (err) {
    console.error('[Access Request API] Error:', err.name || 'UnknownError');
    return res.status(500).json({ error: 'Failed to process access request.' });
  }
});

module.exports = router;
