/**
 * Migration: 20261011_role_request_and_access_admin
 * 
 * - users.role: null, or one of user, manager, pmo, leadership, access_admin.
 * - users.requested_role: null, or one of user, manager, pmo, leadership. Never access_admin.
 * - users.requested_at: timestamp, nullable.
 * - users.request_note: text, max 300 characters, nullable, plain text.
 * - Constraint: if is_access_approver is true, then role = access_admin and status = active.
 * - Keep partial unique index that allows only one row with is_access_approver = true.
 * - Data migration, with row counts logged before and after:
 *   - Clear is_access_approver on every user who is not an access admin.
 *   - Rows with a role and not deactivated stay active. Rows with no role stay pending.
 */

const { QueryTypes } = require('sequelize');

const VERSION = '20261011_role_request_and_access_admin';

async function up(db, transaction = null) {
  const dialect = db.getDialect();

  if (dialect === 'postgres') {
    await db.query('SELECT pg_advisory_xact_lock(710112026);', { transaction });

    // 1. Add new columns
    const columnsResult = await db.query(
      "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'users';",
      { transaction }
    );
    const existingColumns = new Set((columnsResult[0] || []).map(r => r.column_name.toLowerCase()));

    if (!existingColumns.has('requested_role')) {
      await db.query("ALTER TABLE public.users ADD COLUMN requested_role VARCHAR(50);", { transaction });
    }
    if (!existingColumns.has('requested_at')) {
      await db.query("ALTER TABLE public.users ADD COLUMN requested_at TIMESTAMPTZ;", { transaction });
    }
    if (!existingColumns.has('request_note')) {
      await db.query("ALTER TABLE public.users ADD COLUMN request_note VARCHAR(300);", { transaction });
    }

    // 2. Data migration, with row counts logged before and after
    const beforeCounts = await db.query(
      "SELECT status, count(*)::int as count FROM public.users GROUP BY status ORDER BY status;",
      { type: QueryTypes.SELECT, transaction }
    );
    console.log('[Migration 20261011] Row counts by status before data migration:', beforeCounts);

    // Clear is_access_approver on every user who is not an access admin. Leave their role unchanged.
    const flagsToClear = await db.query(
      "SELECT count(*)::int as count FROM public.users WHERE is_access_approver = true AND (role IS NULL OR role != 'access_admin');",
      { type: QueryTypes.SELECT, transaction }
    );
    const clearedFlagsCount = flagsToClear[0]?.count || 0;

    await db.query(
      "UPDATE public.users SET is_access_approver = false WHERE is_access_approver = true AND (role IS NULL OR role != 'access_admin');",
      { transaction }
    );
    console.log(`[Migration 20261011] Cleared ${clearedFlagsCount} access approver flag(s) on non-access_admin users.`);

    // Rows with a role and not deactivated stay active. Rows with no role stay pending.
    await db.query(
      "UPDATE public.users SET status = 'active' WHERE role IS NOT NULL AND status != 'deactivated';",
      { transaction }
    );
    await db.query(
      "UPDATE public.users SET status = 'pending', role = NULL WHERE role IS NULL AND status != 'deactivated';",
      { transaction }
    );

    const afterCounts = await db.query(
      "SELECT status, count(*)::int as count FROM public.users GROUP BY status ORDER BY status;",
      { type: QueryTypes.SELECT, transaction }
    );
    console.log('[Migration 20261011] Row counts by status after data migration:', afterCounts);

    // 3. Drop & recreate check constraints
    await db.query("ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_role_check;", { transaction });
    await db.query("ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_requested_role_check;", { transaction });
    await db.query("ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_access_approver_role_check;", { transaction });
    await db.query("ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_active_role_check;", { transaction });

    // users.role: null, or one of user, manager, pmo, leadership, access_admin
    await db.query(
      "ALTER TABLE public.users ADD CONSTRAINT users_role_check CHECK (role IS NULL OR role IN ('user', 'manager', 'pmo', 'leadership', 'access_admin'));",
      { transaction }
    );

    // users.requested_role: null, or one of user, manager, pmo, leadership. Never access_admin
    await db.query(
      "ALTER TABLE public.users ADD CONSTRAINT users_requested_role_check CHECK (requested_role IS NULL OR requested_role IN ('user', 'manager', 'pmo', 'leadership'));",
      { transaction }
    );

    // Constraint: if is_access_approver is true, then role = access_admin and status = active
    await db.query(
      "ALTER TABLE public.users ADD CONSTRAINT users_access_approver_role_check CHECK (is_access_approver = false OR (role = 'access_admin' AND status = 'active'));",
      { transaction }
    );

    // Active users must have a role
    await db.query(
      "ALTER TABLE public.users ADD CONSTRAINT users_active_role_check CHECK (status != 'active' OR role IS NOT NULL);",
      { transaction }
    );

    // Ensure partial unique index on is_access_approver exists
    await db.query(
      "CREATE UNIQUE INDEX IF NOT EXISTS users_single_access_approver_uidx ON public.users (is_access_approver) WHERE is_access_approver = true;",
      { transaction }
    );

    // 4. Record in pmo_schema_migrations
    await db.query(
      "INSERT INTO public.pmo_schema_migrations (version, applied_at) VALUES (:version, NOW()) ON CONFLICT (version) DO UPDATE SET applied_at = NOW();",
      { replacements: { version: VERSION }, transaction }
    );
  } else {
    // SQLite implementation
    const tableInfo = await db.query("PRAGMA table_info('users');", { transaction });
    const colNames = new Set((tableInfo[0] || []).map(c => c.name.toLowerCase()));

    if (!colNames.has('requested_role')) {
      await db.query("ALTER TABLE users ADD COLUMN requested_role VARCHAR(50);", { transaction });
    }
    if (!colNames.has('requested_at')) {
      await db.query("ALTER TABLE users ADD COLUMN requested_at DATETIME;", { transaction });
    }
    if (!colNames.has('request_note')) {
      await db.query("ALTER TABLE users ADD COLUMN request_note VARCHAR(300);", { transaction });
    }

    const beforeCounts = await db.query(
      "SELECT status, count(*) as count FROM users GROUP BY status;",
      { transaction }
    );
    console.log('[Migration 20261011] SQLite row counts before data migration:', beforeCounts[0] || beforeCounts);

    const flagsToClear = await db.query(
      "SELECT count(*) as count FROM users WHERE is_access_approver = 1 AND (role IS NULL OR role != 'access_admin');",
      { transaction }
    );
    const clearedFlagsCount = (flagsToClear[0] && flagsToClear[0][0]?.count) || 0;

    await db.query(
      "UPDATE users SET is_access_approver = 0 WHERE is_access_approver = 1 AND (role IS NULL OR role != 'access_admin');",
      { transaction }
    );
    console.log(`[Migration 20261011] Cleared ${clearedFlagsCount} access approver flag(s) on SQLite.`);

    await db.query("UPDATE users SET status = 'active' WHERE role IS NOT NULL AND status != 'deactivated';", { transaction });
    await db.query("UPDATE users SET status = 'pending', role = NULL WHERE role IS NULL AND status != 'deactivated';", { transaction });

    const afterCounts = await db.query(
      "SELECT status, count(*) as count FROM users GROUP BY status;",
      { transaction }
    );
    console.log('[Migration 20261011] SQLite row counts after data migration:', afterCounts[0] || afterCounts);

    await db.query("CREATE UNIQUE INDEX IF NOT EXISTS users_single_access_approver_uidx ON users (is_access_approver) WHERE is_access_approver = 1;", { transaction });
  }

  return true;
}

async function down(db, transaction = null) {
  const dialect = db.getDialect();

  if (dialect === 'postgres') {
    await db.query('SELECT pg_advisory_xact_lock(710112026);', { transaction });

    // 1. Drop constraints
    await db.query("ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_access_approver_role_check;", { transaction });
    await db.query("ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_requested_role_check;", { transaction });
    await db.query("ALTER TABLE public.users DROP CONSTRAINT IF EXISTS users_role_check;", { transaction });

    // If any user had role access_admin, clear their role before restoring constraint
    await db.query("UPDATE public.users SET role = NULL, status = 'pending' WHERE role = 'access_admin';", { transaction });

    await db.query(
      "ALTER TABLE public.users ADD CONSTRAINT users_role_check CHECK (role IS NULL OR role IN ('user', 'manager', 'pmo', 'leadership'));",
      { transaction }
    );

    // 2. Drop columns
    await db.query("ALTER TABLE public.users DROP COLUMN IF EXISTS request_note;", { transaction });
    await db.query("ALTER TABLE public.users DROP COLUMN IF EXISTS requested_at;", { transaction });
    await db.query("ALTER TABLE public.users DROP COLUMN IF EXISTS requested_role;", { transaction });

    // 3. Remove version
    await db.query("DELETE FROM public.pmo_schema_migrations WHERE version = :version;", {
      replacements: { version: VERSION },
      transaction
    });
  } else {
    // SQLite rollback
    await db.query("UPDATE users SET role = NULL, status = 'pending' WHERE role = 'access_admin';", { transaction });
  }

  return true;
}

module.exports = {
  VERSION,
  up,
  down
};
