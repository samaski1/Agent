/**
 * Migration: 20261010_account_approval
 * 
 * Account approval and Microsoft Entra ID Authentication:
 * - users: id, name, email (stored lowercase), entra_oid, entra_tid, upn, role,
 *   status, is_access_approver (boolean, default false), access_requested_at,
 *   last_sign_in_attempt_at, decided_at, decided_by (references users),
 *   decision_reason (text, max 500 characters), created_at, updated_at.
 * - login_transactions: id, state, nonce, code_verifier, created_at, expires_at, used_at.
 * - sessions: id, token_hash, user_id, created_at, last_seen_at, expires_at, revoked_at.
 * - audit_log: id, occurred_at, actor, user_id, event, result, reason_code,
 *   request_id, metadata (JSON, max 2 KB). Never store tokens, codes, cookies,
 *   secrets or session IDs.
 * - Constraints: status in (pending, declined, active, deactivated). Role null
 *   or one of user, manager, pmo, leadership. Active users must have a role.
 *   Unique on lower(email). Unique on entra_oid where not null. Partial unique
 *   index on is_access_approver where true, so exactly one approver can exist.
 * - Data migration, before adding constraints, logging row counts before and after:
 *   any legacy status (including 'provisioned') with a role and not deactivated
 *   becomes active. Legacy rows with no role become pending. Deactivated stays
 *   deactivated.
 */

const { QueryTypes } = require('sequelize');

const VERSION = '20261010_account_approval';

async function up(db, transaction = null) {
  const dialect = db.getDialect();

  if (dialect === 'postgres') {
    await db.query('SELECT pg_advisory_xact_lock(710102026);', { transaction });

    // 1. Create login_transactions table
    await db.query(`
      CREATE TABLE IF NOT EXISTS public.login_transactions (
        id VARCHAR(255) PRIMARY KEY,
        state VARCHAR(255) NOT NULL,
        nonce VARCHAR(255) NOT NULL,
        code_verifier VARCHAR(255) NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        expires_at TIMESTAMPTZ NOT NULL,
        used_at TIMESTAMPTZ
      );
    `, { transaction });

    // 2. Create sessions table
    await db.query(`
      CREATE TABLE IF NOT EXISTS public.sessions (
        id VARCHAR(255) PRIMARY KEY,
        token_hash VARCHAR(255) NOT NULL UNIQUE,
        user_id VARCHAR(255) NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        expires_at TIMESTAMPTZ NOT NULL,
        revoked_at TIMESTAMPTZ
      );
      CREATE INDEX IF NOT EXISTS sessions_user_id_idx ON public.sessions (user_id);
    `, { transaction });

    // 3. Create audit_log table
    await db.query(`
      CREATE TABLE IF NOT EXISTS public.audit_log (
        id VARCHAR(255) PRIMARY KEY,
        occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        actor VARCHAR(255) NOT NULL,
        user_id VARCHAR(255) REFERENCES public.users(id) ON DELETE SET NULL,
        event VARCHAR(255) NOT NULL,
        result VARCHAR(50) NOT NULL,
        reason_code VARCHAR(255),
        request_id VARCHAR(255),
        metadata JSONB
      );
      CREATE INDEX IF NOT EXISTS audit_log_user_id_idx ON public.audit_log (user_id);
      CREATE INDEX IF NOT EXISTS audit_log_occurred_at_idx ON public.audit_log (occurred_at);
    `, { transaction });

    // 4. Ensure all specified columns exist in users table
    const columnsResult = await db.query(
      "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'users';",
      { transaction }
    );
    const existingColumns = new Set((columnsResult[0] || []).map(r => r.column_name.toLowerCase()));

    if (!existingColumns.has('status')) {
      await db.query("ALTER TABLE public.users ADD COLUMN status VARCHAR(20) NOT NULL DEFAULT 'pending';", { transaction });
    }
    if (!existingColumns.has('access_requested_at')) {
      await db.query("ALTER TABLE public.users ADD COLUMN access_requested_at TIMESTAMPTZ;", { transaction });
    }
    if (!existingColumns.has('last_sign_in_attempt_at')) {
      await db.query("ALTER TABLE public.users ADD COLUMN last_sign_in_attempt_at TIMESTAMPTZ;", { transaction });
    }
    if (!existingColumns.has('decided_at')) {
      await db.query("ALTER TABLE public.users ADD COLUMN decided_at TIMESTAMPTZ;", { transaction });
    }
    if (!existingColumns.has('decided_by')) {
      await db.query("ALTER TABLE public.users ADD COLUMN decided_by VARCHAR(255) REFERENCES public.users(id) ON DELETE SET NULL;", { transaction });
    }
    if (!existingColumns.has('decision_reason')) {
      await db.query("ALTER TABLE public.users ADD COLUMN decision_reason VARCHAR(500);", { transaction });
    }
    if (!existingColumns.has('is_access_approver')) {
      await db.query("ALTER TABLE public.users ADD COLUMN is_access_approver BOOLEAN NOT NULL DEFAULT false;", { transaction });
    }
    if (!existingColumns.has('entra_oid')) {
      await db.query("ALTER TABLE public.users ADD COLUMN entra_oid VARCHAR(255);", { transaction });
    }
    if (!existingColumns.has('entra_tid')) {
      await db.query("ALTER TABLE public.users ADD COLUMN entra_tid VARCHAR(255);", { transaction });
    }
    if (!existingColumns.has('upn')) {
      await db.query("ALTER TABLE public.users ADD COLUMN upn VARCHAR(255);", { transaction });
    }

    // Role and password_hash must be nullable
    await db.query("ALTER TABLE public.users ALTER COLUMN role DROP NOT NULL;", { transaction });
    if (existingColumns.has('password_hash')) {
      await db.query("ALTER TABLE public.users ALTER COLUMN password_hash DROP NOT NULL;", { transaction });
    }

    // 5. Data migration: log row counts before and after
    const beforeCounts = await db.query(
      "SELECT status, count(*)::int as count FROM public.users GROUP BY status ORDER BY status;",
      { type: QueryTypes.SELECT, transaction }
    );
    console.log('[Migration 20261010_account_approval] Row counts before data migration:', beforeCounts);

    // Normalize email to lowercase
    await db.query("UPDATE public.users SET email = LOWER(email);", { transaction });

    // Normalize existing roles
    await db.query("UPDATE public.users SET role = 'pmo' WHERE LOWER(role) = 'pmo';", { transaction });
    await db.query("UPDATE public.users SET role = 'manager' WHERE LOWER(role) = 'manager';", { transaction });
    await db.query("UPDATE public.users SET role = 'user' WHERE LOWER(role) IN ('team member', 'user');", { transaction });
    await db.query("UPDATE public.users SET role = 'leadership' WHERE LOWER(role) = 'leadership';", { transaction });

    // Any legacy status (including 'provisioned') with a role and not deactivated becomes active
    await db.query("UPDATE public.users SET status = 'active' WHERE role IS NOT NULL AND status != 'deactivated';", { transaction });

    // Legacy rows with no role become pending (deactivated stays deactivated)
    await db.query("UPDATE public.users SET status = 'pending', role = NULL WHERE (role IS NULL OR role = '') AND status != 'deactivated';", { transaction });

    // Ensure initial designated PMO approver is u1 if exists
    await db.query("UPDATE public.users SET is_access_approver = false WHERE is_access_approver = true;", { transaction });
    await db.query("UPDATE public.users SET is_access_approver = true WHERE id = 'u1' AND role = 'pmo' AND status = 'active';", { transaction });

    const afterCounts = await db.query(
      "SELECT status, count(*)::int as count FROM public.users GROUP BY status ORDER BY status;",
      { type: QueryTypes.SELECT, transaction }
    );
    console.log('[Migration 20261010_account_approval] Row counts after data migration:', afterCounts);

    // 6. Constraints on users
    await db.query("ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_status_check;", { transaction });
    await db.query("ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_role_check;", { transaction });
    await db.query("ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_active_role_check;", { transaction });

    await db.query(
      "ALTER TABLE public.users ADD CONSTRAINT users_status_check CHECK (status IN ('pending', 'declined', 'active', 'deactivated'));",
      { transaction }
    );
    await db.query(
      "ALTER TABLE public.users ADD CONSTRAINT users_role_check CHECK (role IS NULL OR role IN ('user', 'manager', 'pmo', 'leadership'));",
      { transaction }
    );
    await db.query(
      "ALTER TABLE public.users ADD CONSTRAINT users_active_role_check CHECK (status != 'active' OR role IS NOT NULL);",
      { transaction }
    );

    // 7. Unique indexes
    await db.query("CREATE UNIQUE INDEX IF NOT EXISTS users_lower_email_uidx ON public.users (LOWER(email));", { transaction });
    await db.query("CREATE UNIQUE INDEX IF NOT EXISTS users_entra_oid_uidx ON public.users (entra_oid) WHERE entra_oid IS NOT NULL;", { transaction });
    await db.query("CREATE UNIQUE INDEX IF NOT EXISTS users_single_access_approver_uidx ON public.users (is_access_approver) WHERE is_access_approver = true;", { transaction });

    // 8. Record in pmo_schema_migrations
    await db.query(
      "INSERT INTO public.pmo_schema_migrations (version, applied_at) VALUES (:version, NOW()) ON CONFLICT (version) DO UPDATE SET applied_at = NOW();",
      { replacements: { version: VERSION }, transaction }
    );
  } else {
    // SQLite implementation
    await db.query(`
      CREATE TABLE IF NOT EXISTS login_transactions (
        id VARCHAR(255) PRIMARY KEY,
        state VARCHAR(255) NOT NULL,
        nonce VARCHAR(255) NOT NULL,
        code_verifier VARCHAR(255) NOT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        expires_at DATETIME NOT NULL,
        used_at DATETIME
      );
    `, { transaction });

    await db.query(`
      CREATE TABLE IF NOT EXISTS sessions (
        id VARCHAR(255) PRIMARY KEY,
        token_hash VARCHAR(255) NOT NULL UNIQUE,
        user_id VARCHAR(255) NOT NULL,
        created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        last_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        expires_at DATETIME NOT NULL,
        revoked_at DATETIME
      );
    `, { transaction });

    await db.query(`
      CREATE TABLE IF NOT EXISTS audit_log (
        id VARCHAR(255) PRIMARY KEY,
        occurred_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        actor VARCHAR(255) NOT NULL,
        user_id VARCHAR(255),
        event VARCHAR(255) NOT NULL,
        result VARCHAR(50) NOT NULL,
        reason_code VARCHAR(255),
        request_id VARCHAR(255),
        metadata TEXT
      );
    `, { transaction });

    const tableInfo = await db.query("PRAGMA table_info('users');", { transaction });
    const colNames = new Set((tableInfo[0] || []).map(c => c.name.toLowerCase()));

    if (!colNames.has('status')) {
      await db.query("ALTER TABLE users ADD COLUMN status VARCHAR(20) NOT NULL DEFAULT 'pending';", { transaction });
    }
    if (!colNames.has('access_requested_at')) {
      await db.query("ALTER TABLE users ADD COLUMN access_requested_at DATETIME;", { transaction });
    }
    if (!colNames.has('last_sign_in_attempt_at')) {
      await db.query("ALTER TABLE users ADD COLUMN last_sign_in_attempt_at DATETIME;", { transaction });
    }
    if (!colNames.has('decided_at')) {
      await db.query("ALTER TABLE users ADD COLUMN decided_at DATETIME;", { transaction });
    }
    if (!colNames.has('decided_by')) {
      await db.query("ALTER TABLE users ADD COLUMN decided_by VARCHAR(255);", { transaction });
    }
    if (!colNames.has('decision_reason')) {
      await db.query("ALTER TABLE users ADD COLUMN decision_reason VARCHAR(500);", { transaction });
    }
    if (!colNames.has('is_access_approver')) {
      await db.query("ALTER TABLE users ADD COLUMN is_access_approver BOOLEAN NOT NULL DEFAULT 0;", { transaction });
    }
    if (!colNames.has('entra_oid')) {
      await db.query("ALTER TABLE users ADD COLUMN entra_oid VARCHAR(255);", { transaction });
    }
    if (!colNames.has('entra_tid')) {
      await db.query("ALTER TABLE users ADD COLUMN entra_tid VARCHAR(255);", { transaction });
    }
    if (!colNames.has('upn')) {
      await db.query("ALTER TABLE users ADD COLUMN upn VARCHAR(255);", { transaction });
    }

    const beforeCounts = await db.query(
      "SELECT status, count(*) as count FROM users GROUP BY status;",
      { transaction }
    );
    console.log('[Migration 20261010_account_approval] SQLite row counts before data migration:', beforeCounts[0] || beforeCounts);

    await db.query("UPDATE users SET email = LOWER(email);", { transaction });
    await db.query("UPDATE users SET role = 'pmo' WHERE LOWER(role) = 'pmo';", { transaction });
    await db.query("UPDATE users SET role = 'manager' WHERE LOWER(role) = 'manager';", { transaction });
    await db.query("UPDATE users SET role = 'user' WHERE LOWER(role) IN ('team member', 'user');", { transaction });
    await db.query("UPDATE users SET role = 'leadership' WHERE LOWER(role) = 'leadership';", { transaction });
    await db.query("UPDATE users SET status = 'active' WHERE role IS NOT NULL AND status != 'deactivated';", { transaction });
    await db.query("UPDATE users SET status = 'pending', role = NULL WHERE (role IS NULL OR role = '') AND status != 'deactivated';", { transaction });

    await db.query("UPDATE users SET is_access_approver = 0 WHERE is_access_approver = 1;", { transaction });
    await db.query("UPDATE users SET is_access_approver = 1 WHERE id = 'u1' AND role = 'pmo' AND status = 'active';", { transaction });

    const afterCounts = await db.query(
      "SELECT status, count(*) as count FROM users GROUP BY status;",
      { transaction }
    );
    console.log('[Migration 20261010_account_approval] SQLite row counts after data migration:', afterCounts[0] || afterCounts);

    await db.query("CREATE UNIQUE INDEX IF NOT EXISTS users_entra_oid_uidx ON users (entra_oid) WHERE entra_oid IS NOT NULL;", { transaction });
    await db.query("CREATE UNIQUE INDEX IF NOT EXISTS users_single_access_approver_uidx ON users (is_access_approver) WHERE is_access_approver = 1;", { transaction });
  }

  return true;
}

async function down(db, transaction = null) {
  const dialect = db.getDialect();

  if (dialect === 'postgres') {
    await db.query('SELECT pg_advisory_xact_lock(710102026);', { transaction });

    // 1. Drop unique indexes
    await db.query("DROP INDEX IF EXISTS public.users_single_access_approver_uidx;", { transaction });
    await db.query("DROP INDEX IF EXISTS public.users_entra_oid_uidx;", { transaction });
    await db.query("DROP INDEX IF EXISTS public.users_lower_email_uidx;", { transaction });

    // 2. Drop constraints
    await db.query("ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_status_check;", { transaction });
    await db.query("ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_role_check;", { transaction });
    await db.query("ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_active_role_check;", { transaction });

    // 3. Drop columns
    await db.query("ALTER TABLE public.users DROP COLUMN IF EXISTS upn;", { transaction });
    await db.query("ALTER TABLE public.users DROP COLUMN IF EXISTS entra_tid;", { transaction });
    await db.query("ALTER TABLE public.users DROP COLUMN IF EXISTS entra_oid;", { transaction });
    await db.query("ALTER TABLE public.users DROP COLUMN IF EXISTS is_access_approver;", { transaction });
    await db.query("ALTER TABLE public.users DROP COLUMN IF EXISTS decision_reason;", { transaction });
    await db.query("ALTER TABLE public.users DROP COLUMN IF EXISTS decided_by;", { transaction });
    await db.query("ALTER TABLE public.users DROP COLUMN IF EXISTS decided_at;", { transaction });
    await db.query("ALTER TABLE public.users DROP COLUMN IF EXISTS last_sign_in_attempt_at;", { transaction });
    await db.query("ALTER TABLE public.users DROP COLUMN IF EXISTS access_requested_at;", { transaction });
    await db.query("ALTER TABLE public.users DROP COLUMN IF EXISTS status;", { transaction });

    // 4. Drop tables
    await db.query("DROP TABLE IF EXISTS public.audit_log CASCADE;", { transaction });
    await db.query("DROP TABLE IF EXISTS public.sessions CASCADE;", { transaction });
    await db.query("DROP TABLE IF EXISTS public.login_transactions CASCADE;", { transaction });

    // 5. Remove from schema migrations
    await db.query("DELETE FROM public.pmo_schema_migrations WHERE version = :version;", {
      replacements: { version: VERSION },
      transaction
    });
  } else {
    // SQLite rollback
    await db.query("DROP INDEX IF EXISTS users_single_access_approver_uidx;", { transaction });
    await db.query("DROP INDEX IF EXISTS users_entra_oid_uidx;", { transaction });
    await db.query("DROP TABLE IF EXISTS audit_log;", { transaction });
    await db.query("DROP TABLE IF EXISTS sessions;", { transaction });
    await db.query("DROP TABLE IF EXISTS login_transactions;", { transaction });
  }

  return true;
}

module.exports = {
  VERSION,
  up,
  down
};
