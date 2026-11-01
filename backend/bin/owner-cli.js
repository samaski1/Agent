#!/usr/bin/env node
/**
 * Owner Break-Glass CLI Management Tools
 * 
 * Rules:
 * - Runs on the server; prints results only; NEVER prints secrets.
 * - Records all actions in the audit log with actor 'owner-cli'.
 * - Enforces state transitions and single-approver invariant atomically.
 */

const { Op } = require('sequelize');
const { User, sequelize } = require('../models/index');
const { revokeAllUserSessions } = require('../services/session');
const { recordAudit } = require('../services/audit');
const { validEmployeeId } = require('../services/employeeIdentity');

const VALID_ROLES = ['user', 'manager', 'pmo', 'leadership', 'access_admin'];

function parseArgs(args) {
  const options = { _: [] };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      if (key.includes('=')) {
        const [k, v] = key.split('=');
        options[k] = v;
      } else if (i + 1 < args.length && !args[i + 1].startsWith('--')) {
        options[key] = args[i + 1];
        i++;
      } else {
        options[key] = true;
      }
    } else {
      options._.push(arg);
    }
  }
  return options;
}

async function handleSetRole(opts) {
  const email = (opts.email || '').trim().toLowerCase();
  const role = (opts.role || '').trim().toLowerCase();

  if (!email) {
    console.error('Error: --email <addr> is required.');
    process.exitCode = 1;
    return;
  }

  if (!VALID_ROLES.includes(role)) {
    console.error(`Error: --role must be one of: ${VALID_ROLES.join(', ')}.`);
    process.exitCode = 1;
    return;
  }

  const user = await User.findOne({
    where: sequelize.where(sequelize.fn('LOWER', sequelize.col('email')), email)
  });

  if (!user) {
    console.error(`Error: User with email '${email}' not found.`);
    process.exitCode = 1;
    return;
  }

  if (user.status === 'deactivated') {
    console.error(`Error: User '${email}' is deactivated. Use reactivate-user command to restore access.`);
    process.exitCode = 1;
    return;
  }
  if (['pending', 'declined'].includes(user.status) && !user.employee_id) {
    console.error('Error: Assign and verify the employee ID before activating a new account.');
    process.exitCode = 1;
    return;
  }

  await sequelize.transaction(async (transaction) => {
    if (user.status === 'pending' || user.status === 'declined') {
      const prevStatus = user.status;
      user.status = 'active';
      user.role = role;
      user.is_access_approver = false; // set-role never sets approver flag
      user.decided_at = new Date();
      user.decided_by = null;
      user.decision_reason = null;
      await user.save({ transaction });

      await recordAudit({
        actor: 'owner-cli',
        user_id: user.id,
        event: 'account_approved',
        result: 'success',
        metadata: {
          email: user.email,
          role,
          previousStatus: prevStatus,
          command: 'set-role'
        },
        transaction
      });

      console.log(`Success: User '${user.email}' (${prevStatus}) approved as active with role '${role}'.`);
    } else if (user.status === 'active') {
      const oldRole = user.role;
      user.role = role;

      // If target is access admin and new role is not access_admin, clear flag in the same transaction
      if (user.is_access_approver && role !== 'access_admin') {
        user.is_access_approver = false;
        await recordAudit({
          actor: 'owner-cli',
          user_id: user.id,
          event: 'access_approver_cleared',
          result: 'success',
          metadata: {
            clearedApprover: user.email,
            reason: `Role changed from access_admin to ${role}`
          },
          transaction
        });
        console.log(`Notice: Cleared access approver flag for '${user.email}' because role changed away from 'access_admin'.`);
      }

      await user.save({ transaction });

      await recordAudit({
        actor: 'owner-cli',
        user_id: user.id,
        event: 'role_changed',
        result: 'success',
        metadata: {
          email: user.email,
          oldRole,
          newRole: role
        },
        transaction
      });

      console.log(`Success: User '${user.email}' role updated from '${oldRole}' to '${role}'.`);
    }
  });
}

async function handleDeactivateUser(opts) {
  const email = (opts.email || '').trim().toLowerCase();

  if (!email) {
    console.error('Error: --email <addr> is required.');
    process.exitCode = 1;
    return;
  }

  const user = await User.findOne({
    where: sequelize.where(sequelize.fn('LOWER', sequelize.col('email')), email)
  });

  if (!user) {
    console.error(`Error: User with email '${email}' not found.`);
    process.exitCode = 1;
    return;
  }

  await sequelize.transaction(async (transaction) => {
    const wasApprover = user.is_access_approver === true;
    user.status = 'deactivated';
    user.is_access_approver = false;
    await user.save({ transaction });

    // Revoke all their sessions in sessions table
    await revokeAllUserSessions(user.id, transaction);

    if (wasApprover) {
      await recordAudit({
        actor: 'owner-cli',
        user_id: user.id,
        event: 'access_approver_cleared',
        result: 'success',
        metadata: {
          clearedApprover: user.email,
          reason: 'User deactivated'
        },
        transaction
      });
      console.log(`Notice: Cleared access approver flag for '${user.email}' due to deactivation.`);
    }

    await recordAudit({
      actor: 'owner-cli',
      user_id: user.id,
      event: 'user_deactivated',
      result: 'success',
      metadata: {
        email: user.email
      },
      transaction
    });

    console.log(`Success: User '${user.email}' deactivated and all open sessions revoked.`);
  });
}

async function handleReactivateUser(opts) {
  const email = (opts.email || '').trim().toLowerCase();
  const role = (opts.role || '').trim().toLowerCase();

  if (!email) {
    console.error('Error: --email <addr> is required.');
    process.exitCode = 1;
    return;
  }

  if (!role) {
    console.error('Error: --role is required for reactivate-user. Refusing reactivation without role.');
    process.exitCode = 1;
    return;
  }

  if (!VALID_ROLES.includes(role)) {
    console.error(`Error: --role must be one of: ${VALID_ROLES.join(', ')}.`);
    process.exitCode = 1;
    return;
  }

  const user = await User.findOne({
    where: sequelize.where(sequelize.fn('LOWER', sequelize.col('email')), email)
  });

  if (!user) {
    console.error(`Error: User with email '${email}' not found.`);
    process.exitCode = 1;
    return;
  }

  if (user.deleted_at) {
    console.error('Error: Deleted accounts cannot be reactivated. Create a new access request.');
    process.exitCode = 1;
    return;
  }

  if (user.status !== 'deactivated') {
    console.error(`Error: User '${email}' is not deactivated (current status: ${user.status}).`);
    process.exitCode = 1;
    return;
  }

  await sequelize.transaction(async (transaction) => {
    user.status = 'active';
    user.role = role;
    await user.save({ transaction });

    await recordAudit({
      actor: 'owner-cli',
      user_id: user.id,
      event: 'user_reactivated',
      result: 'success',
      metadata: {
        email: user.email,
        assignedRole: role
      },
      transaction
    });

    console.log(`Success: User '${user.email}' reactivated as active with role '${role}'.`);
  });
}

async function handleSetAccessApprover(opts) {
  const email = (opts.email || '').trim().toLowerCase();
  const replace = Boolean(opts.replace);

  if (!email) {
    console.error('Error: --email <addr> is required.');
    process.exitCode = 1;
    return;
  }

  const target = await User.findOne({
    where: sequelize.where(sequelize.fn('LOWER', sequelize.col('email')), email)
  });

  if (!target) {
    console.error(`Error: User with email '${email}' not found.`);
    process.exitCode = 1;
    return;
  }

  if (target.status !== 'active' || target.role !== 'access_admin') {
    console.error(`Error: Target user '${email}' must be active with role 'access_admin' (current: status='${target.status}', role='${target.role}').`);
    process.exitCode = 1;
    return;
  }

  const currentApprover = await User.findOne({
    where: { is_access_approver: true }
  });

  if (currentApprover && currentApprover.id !== target.id) {
    if (!replace) {
      console.error(`Error: Access approver is currently '${currentApprover.name}' (${currentApprover.email}). To replace, pass --replace.`);
      process.exitCode = 1;
      return;
    }

    await sequelize.transaction(async (transaction) => {
      // Clear old approver
      await User.update(
        { is_access_approver: false },
        { where: { id: currentApprover.id }, transaction }
      );

      // Set new approver
      await User.update(
        { is_access_approver: true },
        { where: { id: target.id }, transaction }
      );

      await recordAudit({
        actor: 'owner-cli',
        user_id: currentApprover.id,
        event: 'access_approver_cleared',
        result: 'success',
        metadata: {
          clearedApprover: currentApprover.email,
          replacedBy: target.email
        },
        transaction
      });

      await recordAudit({
        actor: 'owner-cli',
        user_id: target.id,
        event: 'access_approver_set',
        result: 'success',
        metadata: {
          newApprover: target.email,
          replacedApprover: currentApprover.email
        },
        transaction
      });

      console.log(`Success: Replaced access approver from '${currentApprover.email}' to '${target.email}'.`);
    });
  } else {
    await sequelize.transaction(async (transaction) => {
      target.is_access_approver = true;
      await target.save({ transaction });

      await recordAudit({
        actor: 'owner-cli',
        user_id: target.id,
        event: 'access_approver_set',
        result: 'success',
        metadata: {
          newApprover: target.email
        },
        transaction
      });

      console.log(`Success: User '${target.email}' designated as access approver.`);
    });
  }
}

async function handleClearAccessApprover() {
  const currentApprover = await User.findOne({
    where: { is_access_approver: true }
  });

  if (!currentApprover) {
    console.log('Notice: No access approver is currently set.');
    return;
  }

  await sequelize.transaction(async (transaction) => {
    await User.update(
      { is_access_approver: false },
      { where: { is_access_approver: true }, transaction }
    );

    await recordAudit({
      actor: 'owner-cli',
      user_id: currentApprover.id,
      event: 'access_approver_cleared',
      result: 'success',
      metadata: {
        clearedApprover: currentApprover.email
      },
      transaction
    });

    console.log(`Success: Access approver flag cleared (was '${currentApprover.email}').`);
  });
}

async function handleListAccountRequests() {
  const approver = await User.findOne({
    where: {
      is_access_approver: true,
      status: 'active',
      role: 'access_admin'
    }
  });

  console.log('\n--- ACCESS APPROVER ---');
  if (approver) {
    console.log(`Current Approver: ${approver.name} <${approver.email}>`);
  } else {
    console.log('No approver set.');
  }

  const requests = await User.findAll({
    where: {
      status: { [Op.in]: ['pending', 'declined'] }
    },
    order: [
      ['requested_at', 'ASC'],
      ['access_requested_at', 'ASC'],
      ['createdAt', 'ASC']
    ]
  });

  const unlinkedCount = await User.count({
    where: {
      status: 'pending',
      entra_oid: null
    }
  });

  console.log(`\n--- ACCOUNT REQUESTS (${requests.length}) ---`);
  console.log(`${unlinkedCount} awaiting Microsoft sign-in.`);
  if (requests.length === 0) {
    console.log('No pending or declined requests found.');
  } else {
    for (const r of requests) {
      const reqRole = r.requested_role ? ` | Requested Role: ${r.requested_role}` : '';
      const reqDate = r.requested_at || r.access_requested_at;
      console.log(`- [${r.status.toUpperCase()}] ${r.email} | Name: ${r.name}${reqRole} | Requested: ${reqDate ? reqDate.toISOString() : 'N/A'} | Last Attempt: ${r.last_sign_in_attempt_at ? r.last_sign_in_attempt_at.toISOString() : 'Never'}`);
    }
  }
  console.log('');

  await recordAudit({
    actor: 'owner-cli',
    event: 'list_account_requests',
    result: 'success',
    metadata: {
      requestCount: requests.length,
      unlinkedCount,
      currentApprover: approver ? approver.email : null
    }
  });
}

async function handlePurgeSignUps() {
  const expiryDays = process.env.SIGNUP_EXPIRY_DAYS ? Number(process.env.SIGNUP_EXPIRY_DAYS) : 14;
  const cutoffDate = new Date(Date.now() - expiryDays * 24 * 60 * 60 * 1000);

  const deletedCount = await User.destroy({
    where: {
      entra_oid: null,
      status: 'pending',
      requested_at: { [Op.lt]: cutoffDate }
    }
  });

  await recordAudit({
    actor: 'owner-cli',
    event: 'sign_ups_purged',
    result: 'success',
    metadata: {
      deletedCount,
      cutoffDate,
      expiryDays
    }
  });

  console.log(deletedCount);
}

async function handleSetEmployeeId(opts) {
  const email = String(opts.email || '').trim().toLowerCase();
  const employeeId = opts['employee-id'];
  if (!email || !validEmployeeId(employeeId) || employeeId !== opts.confirm) {
    console.error('Error: Provide --email, a 1-32 digit --employee-id, and matching --confirm.');
    process.exitCode = 1;
    return;
  }
  try {
    const outcome = await sequelize.transaction(async transaction => {
      const user = await User.findOne({ where: sequelize.where(sequelize.fn('LOWER', sequelize.col('email')), email),
        transaction, lock: transaction.LOCK.UPDATE });
      if (!user) return 'not_found';
      if (user.employee_id !== null) return 'already_set';
      const [changed] = await User.update({ employee_id: employeeId }, { where: { id: user.id, employee_id: null }, transaction });
      if (!changed) return 'already_set';
      await recordAudit({ actor: 'owner-cli', user_id: user.id, event: 'employee_id_backfilled',
        result: 'success', metadata: { command: 'set-employee-id' }, transaction });
      return 'saved';
    });
    if (outcome === 'saved') console.log('Success: Employee ID assigned once.');
    else { console.error(outcome === 'not_found' ? 'Error: Account not found.' : 'Error: Employee ID is already set.'); process.exitCode = 1; }
  } catch (error) {
    console.error(error.name === 'SequelizeUniqueConstraintError' || /unique|duplicate/i.test(error.parent?.message || '')
      ? 'Error: Employee ID is already assigned.' : 'Error: Could not assign employee ID.');
    process.exitCode = 1;
  }
}

async function main() {
  const args = process.argv.slice(2);
  const command = args[0];
  const opts = parseArgs(args.slice(1));

  try {
    switch (command) {
      case 'set-role':
        await handleSetRole(opts);
        break;
      case 'set-employee-id':
        await handleSetEmployeeId(opts);
        break;
      case 'deactivate-user':
        await handleDeactivateUser(opts);
        break;
      case 'reactivate-user':
        await handleReactivateUser(opts);
        break;
      case 'set-access-approver':
        await handleSetAccessApprover(opts);
        break;
      case 'clear-access-approver':
        await handleClearAccessApprover();
        break;
      case 'list-account-requests':
        await handleListAccountRequests();
        break;
      case 'purge-sign-ups':
        await handlePurgeSignUps();
        break;
      default:
        console.log(`
Deloitte PMO - Owner Break-Glass CLI Management

Usage:
  node bin/owner-cli.js <command> [options]

Commands:
  set-role              --email <addr> --role <user|manager|pmo|leadership|access_admin>
  set-employee-id       --email <addr> --employee-id <1-32 digits> --confirm <same ID>
  deactivate-user       --email <addr>
  reactivate-user       --email <addr> --role <role>
  set-access-approver   --email <addr> [--replace]
  clear-access-approver
  list-account-requests
  purge-sign-ups
        `);
        process.exitCode = 1;
    }
  } catch (err) {
    console.error('[Owner CLI] Command error:', err.message);
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main().finally(() => sequelize.close());
}

module.exports = {
  handleSetRole,
  handleSetEmployeeId,
  handleDeactivateUser,
  handleReactivateUser,
  handleSetAccessApprover,
  handleClearAccessApprover,
  handleListAccountRequests,
  handlePurgeSignUps
};

