const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const { User, sequelize } = require('../models/index');
const { isAllowedRequestOrigin } = require('../middleware/auth');
const { recordAudit } = require('../services/audit');
const { validEmployeeId, submitClaim } = require('../services/employeeIdentity');

const ALLOWED_REQUEST_ROLES = ['user', 'manager', 'pmo', 'leadership'];
const signUpRateKey = req => ipKeyGenerator(req.ip || req.socket?.remoteAddress || '127.0.0.1');

// Sign-up rate limiter: 5 requests per IP per hour, then 429
const signUpLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: process.env.NODE_ENV === 'test' ? 1000 : 5,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: signUpRateKey,
  handler: (req, res) => {
    return res.status(429).json({ error: 'Too many requests. Try again later.' });
  }
});


router.post('/', signUpLimiter, async (req, res) => {
  // 1. Reject browser origins that are not allowed for this deployment.
  const origin = req.headers.origin;
  if (!isAllowedRequestOrigin(origin)) {
    return res.status(403).json({ error: 'Forbidden: Invalid request origin.' });
  }

  // 3. Validation
  // Validate name: trimmed, 2 to 100 characters, plain text
  const rawName = req.body?.name;
  if (typeof rawName !== 'string') {
    return res.status(400).json({ error: 'Name is required and must be plain text.' });
  }
  const trimmedName = rawName.trim();
  if (trimmedName.length < 2 || trimmedName.length > 100) {
    return res.status(400).json({ error: 'Name must be between 2 and 100 characters.' });
  }

  // Validate email: trimmed, lowercased, valid format, domain equal to ALLOWED_EMAIL_DOMAIN
  const rawEmail = req.body?.email;
  if (typeof rawEmail !== 'string') {
    return res.status(400).json({ error: 'Email is required.' });
  }
  const trimmedEmail = rawEmail.trim().toLowerCase();
  const allowedDomain = (process.env.ALLOWED_EMAIL_DOMAIN || 'deloitte.com').trim().toLowerCase();

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const domainMessage = `Use your work email ending in @${allowedDomain}`;

  if (!emailRegex.test(trimmedEmail)) {
    return res.status(400).json({ error: domainMessage });
  }

  const emailParts = trimmedEmail.split('@');
  if (emailParts.length !== 2 || emailParts[1].toLowerCase() !== allowedDomain) {
    return res.status(400).json({ error: domainMessage });
  }

  // Validate requested_role: user, manager, pmo or leadership. Anything else (including access_admin) returns 400.
  const rawRole = req.body?.requested_role;
  if (typeof rawRole !== 'string') {
    return res.status(400).json({ error: 'Invalid requested role.' });
  }
  const trimmedRole = rawRole.trim().toLowerCase();
  if (!ALLOWED_REQUEST_ROLES.includes(trimmedRole)) {
    return res.status(400).json({ error: 'Invalid requested role.' });
  }
  const employeeId = req.body?.employee_id;
  if (!validEmployeeId(employeeId)) return res.status(400).json({ error: 'Enter an employee ID of 1 to 32 digits.' });

  // Validate note: trimmed, empty becomes null, max 300 characters, plain text. Over 300 returns 400.
  let note = null;
  const rawNote = req.body?.note;
  if (typeof rawNote === 'string') {
    const trimmedNote = rawNote.trim();
    if (trimmedNote.length > 300) {
      return res.status(400).json({ error: 'Note must not exceed 300 characters.' });
    }
    note = trimmedNote.length > 0 ? trimmedNote : null;
  } else if (rawNote !== null && rawNote !== undefined) {
    return res.status(400).json({ error: 'Invalid note parameter.' });
  }

  // Neutral response body returned for every outcome that passes validation:
  const neutralResponse = {
    message: 'Request received. Sign in with Microsoft using the same work email to finish.'
  };

  // 4. In one transaction, find the row by lower(email):
  try {
    await sequelize.transaction(async (transaction) => {
      // Find row by lower(email) with row locking
      let existingUser = await User.findOne({
        where: sequelize.where(sequelize.fn('LOWER', sequelize.col('email')), trimmedEmail),
        transaction,
        lock: transaction.LOCK ? transaction.LOCK.UPDATE : undefined
      });

      if (!existingUser) {
        // No row: insert status 'pending', role NULL, entra_oid NULL, with request fields and requested_at = now()
        // Use INSERT ... ON CONFLICT DO NOTHING, then re-read, so simultaneous submits create one row.
        const newUserId = 'u_' + Date.now() + '_' + crypto.randomBytes(4).toString('hex');
        const now = new Date();

        await sequelize.query(
          `INSERT INTO users (id, name, email, role, status, requested_role, request_note, requested_at, "createdAt", "updatedAt")
           VALUES (:id, :name, :email, NULL, 'pending', :requested_role, :request_note, :requested_at, :now, :now)
           ON CONFLICT (email) DO NOTHING`,
          {
            replacements: {
              id: newUserId,
              name: trimmedName,
              email: trimmedEmail,
              requested_role: trimmedRole,
              request_note: note,
              requested_at: now,
              now
            },
            transaction
          }
        );

        // Re-read row
        const reloadedUser = await User.findOne({
          where: sequelize.where(sequelize.fn('LOWER', sequelize.col('email')), trimmedEmail),
          transaction
        });

        if (reloadedUser && reloadedUser.id === newUserId) {
          // This submit created the row
          await submitClaim(reloadedUser.id, employeeId, transaction);
          await recordAudit({
            actor: 'system',
            user_id: reloadedUser.id,
            event: 'sign_up_created',
            result: 'success',
            metadata: {
              email: trimmedEmail,
              requested_role: trimmedRole
            },
            transaction
          });
        } else if (reloadedUser) {
          // Simultaneous submit created the row first
          if (reloadedUser.status === 'pending' && reloadedUser.entra_oid === null) {
            await submitClaim(reloadedUser.id, employeeId, transaction);
            const oldRole = reloadedUser.requested_role;
            reloadedUser.name = trimmedName;
            reloadedUser.requested_role = trimmedRole;
            reloadedUser.request_note = note;
            reloadedUser.requested_at = new Date();
            await reloadedUser.save({ transaction });

            await recordAudit({
              actor: 'system',
              user_id: reloadedUser.id,
              event: 'sign_up_replaced',
              result: 'success',
              metadata: {
                email: trimmedEmail,
                old_role: oldRole,
                new_role: trimmedRole,
                oldRole,
                newRole: trimmedRole
              },
              transaction
            });
          } else {
            await recordAudit({
              actor: 'system',
              user_id: reloadedUser.id,
              event: 'sign_up_ignored',
              result: 'success',
              metadata: {
                email: trimmedEmail,
                status: reloadedUser.status
              },
              transaction
            });
          }
        }
      } else if (existingUser.status === 'pending' && existingUser.entra_oid === null) {
        // Row is pending AND entra_oid IS NULL: replace name, requested_role, note and requested_at
        await submitClaim(existingUser.id, employeeId, transaction);
        const oldRole = existingUser.requested_role;
        existingUser.name = trimmedName;
        existingUser.requested_role = trimmedRole;
        existingUser.request_note = note;
        existingUser.requested_at = new Date();
        await existingUser.save({ transaction });

        // Audit sign_up_replaced with old and new role
        await recordAudit({
          actor: 'system',
          user_id: existingUser.id,
          event: 'sign_up_replaced',
          result: 'success',
          metadata: {
            email: trimmedEmail,
            old_role: oldRole,
            new_role: trimmedRole,
            oldRole,
            newRole: trimmedRole
          },
          transaction
        });
      } else {
        // Any other row (linked, active, declined, deactivated): change nothing.
        // Audit sign_up_ignored with the existing status.
        await recordAudit({
          actor: 'system',
          user_id: existingUser.id,
          event: 'sign_up_ignored',
          result: 'success',
          metadata: {
            email: trimmedEmail,
            status: existingUser.status
          },
          transaction
        });
      }
    });

    return res.status(200).json(neutralResponse);

  } catch (err) {
    console.error('[Sign-up API] Error:', err.name || 'UnknownError');
    return res.status(500).json({ error: 'Unable to process request.' });
  }
});

module.exports = router;
module.exports.router = router;
module.exports.signUpLimiter = signUpLimiter;
module.exports.signUpRateKey = signUpRateKey;

