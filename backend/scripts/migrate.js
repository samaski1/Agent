// Explicit additive migrations. No production schema changes happen at server startup.
const { DataTypes, QueryTypes } = require('sequelize');
const models = require('../models/index');
const db = models.sequelize;
const accountApprovalMigration = require('../migrations/20261010_account_approval');
const roleRequestMigration = require('../migrations/20261011_role_request_and_access_admin');
const taskForecastMigration = require('../migrations/20261012_task_forecast_data');
const masterDataSkillsMigration = require('../migrations/20261013_master_data_skills');
const masterDataCapabilitiesMigration = require('../migrations/20261014_master_data_capabilities');
const postProjectReviewMigration = require('../migrations/20261015_post_project_reviews');

const BASE_VERSION = '20261006_pmo_cloud_preferences';

async function migrate(options = {}) {
  const { down = false, test = false } = options;

  if (test) {
    let testName = '';
    try { testName = decodeURIComponent(new URL(process.env.DATABASE_URL || '').pathname.slice(1)); } catch (_) { /* rejected below */ }
    if (!/test/i.test(testName)) throw new Error('Migration test stopped: DATABASE_URL must name a test database.');
    console.log('[Migrator] Testing migration up and down lifecycle...');
    console.log('[Migrator] 1. Applying migration UP...');
    await runUp();
    console.log('[Migrator] 2. Applying migration DOWN...');
    await runDown();
    console.log('[Migrator] 3. Re-applying migration UP...');
    await runUp();
    console.log('[Migrator] UP & DOWN migration test passed successfully.');
    return;
  }

  if (down) {
    return await runDown();
  } else {
    return await runUp();
  }
}

async function runUp() {
  if (db.getDialect() !== 'postgres') {
    await db.sync();
    await accountApprovalMigration.up(db);
    await roleRequestMigration.up(db);
    await taskForecastMigration.up(db);
    await masterDataSkillsMigration.up(db);
    await masterDataCapabilitiesMigration.up(db);
    await postProjectReviewMigration.up(db);
    return;
  }

  await db.transaction(async transaction => {
    await db.query('SELECT pg_advisory_xact_lock(710062026)', { transaction });
    await db.query('CREATE TABLE IF NOT EXISTS public.pmo_schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())', { transaction });
    
    // 1. Run baseline schema sync and indexes if not yet applied
    const appliedBase = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: BASE_VERSION }, type: QueryTypes.SELECT, transaction });
    if (!appliedBase.length) {
      await db.sync({ transaction });
      const q = db.getQueryInterface();
      for (const model of Object.values(models)) {
        if (!model.tableName || !model.rawAttributes) continue;
        const columns = await q.describeTable(model.tableName, { transaction });
        for (const [key, definition] of Object.entries(model.rawAttributes)) {
          const field = definition.field || key;
          if (!columns[field]) await q.addColumn(model.tableName, field, { ...definition, type: definition.type }, { transaction });
        }
      }
      const quote = name => q.quoteIdentifier(name);
      for (const [table, fields] of [['tasks', ['projectId', 'assigneeId']], ['notifications', ['projectId', 'recipientId']], ['activity_requests', ['projectId']], ['audit_logs', ['userId']], ['meetings', ['workspace_id']], ['programs', ['workspace_id']], ['knowledge_articles', ['workspace_id']], ['vendors', ['workspace_id']]]) {
        for (const field of fields) await db.query(`CREATE INDEX IF NOT EXISTS ${quote(table + '_' + field + '_scope_idx')} ON public.${quote(table)} (${quote(field)})`, { transaction });
      }
      for (const table of ['programs', 'knowledge_articles', 'vendors']) {
        await db.query(`UPDATE public.${quote(table)} SET workspace_id = (SELECT id FROM public.workspaces WHERE workspace_code = 'PMO1-LEG8' LIMIT 1) WHERE workspace_id IS NULL AND EXISTS (SELECT 1 FROM public.workspaces WHERE workspace_code = 'PMO1-LEG8')`, { transaction });
      }
      // Ensure Row-Level Security on all tables for baseline setup
      await db.query(`DO $migration$
        DECLARE t record;
        BEGIN
          FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename = ANY(ARRAY['uploads','users','projects','milestones','tasks','dependencies','risks','escalations','budget_allocations','task_completion_history','notifications','activity_feed','audit_logs','knowledge_articles','vendors','change_requests','meetings','daily_plan_items','activity_requests','assumptions','issues','programs','benefits','documents','document_versions','contracts','chat_sessions','chat_messages','email_verifications','password_reset_tokens','access_requests','workspaces','workspace_members','workspace_access_requests','workspace_activities','workspace_invites','pmo_actions','pmo_action_events','pmo_policies','pmo_reports','pmo_schema_migrations']) LOOP
            EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
            EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM PUBLIC, anon, authenticated', t.tablename);
            EXECUTE format('DROP POLICY IF EXISTS "Allow all access to app backend" ON public.%I', t.tablename);
          END LOOP;
        END $migration$`, { transaction });
    }

    // 2. Run Account Approval migration (20261010_account_approval)
    const appliedApproval = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', {
      replacements: { version: accountApprovalMigration.VERSION },
      type: QueryTypes.SELECT,
      transaction
    });

    if (!appliedApproval.length) {
      console.log(`[Migrator] Applying migration: ${accountApprovalMigration.VERSION}...`);
      await accountApprovalMigration.up(db, transaction);
      console.log(`[Migrator] Migration ${accountApprovalMigration.VERSION} applied successfully.`);
    }

    // 3. Run Role Request & Access Admin migration (20261011_role_request_and_access_admin)
    const appliedRoleRequest = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', {
      replacements: { version: roleRequestMigration.VERSION },
      type: QueryTypes.SELECT,
      transaction
    });

    if (!appliedRoleRequest.length) {
      console.log(`[Migrator] Applying migration: ${roleRequestMigration.VERSION}...`);
      await roleRequestMigration.up(db, transaction);
      console.log(`[Migrator] Migration ${roleRequestMigration.VERSION} applied successfully.`);
    }

    const appliedTaskForecast = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', {
      replacements: { version: taskForecastMigration.VERSION }, type: QueryTypes.SELECT, transaction
    });
    if (!appliedTaskForecast.length) await taskForecastMigration.up(db, transaction);
    const appliedMasterDataSkills = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: masterDataSkillsMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (!appliedMasterDataSkills.length) await masterDataSkillsMigration.up(db, transaction);
    const appliedMasterDataCapabilities = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: masterDataCapabilitiesMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (!appliedMasterDataCapabilities.length) await masterDataCapabilitiesMigration.up(db, transaction);
    const appliedPostProjectReview = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: postProjectReviewMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (!appliedPostProjectReview.length) await postProjectReviewMigration.up(db, transaction);
  });
}

async function runDown() {
  if (db.getDialect() !== 'postgres') {
    await postProjectReviewMigration.down(db);
    await masterDataCapabilitiesMigration.down(db);
    await masterDataSkillsMigration.down(db);
    await taskForecastMigration.down(db);
    await roleRequestMigration.down(db);
    await accountApprovalMigration.down(db);
    return;
  }

  await db.transaction(async transaction => {
    await db.query('SELECT pg_advisory_xact_lock(710062026)', { transaction });
    const appliedPostProjectReview = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: postProjectReviewMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (appliedPostProjectReview.length) await postProjectReviewMigration.down(db, transaction);
    const masterDataCapabilitiesApplied = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: masterDataCapabilitiesMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (masterDataCapabilitiesApplied.length) await masterDataCapabilitiesMigration.down(db, transaction);
    const masterDataSkillsApplied = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: masterDataSkillsMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (masterDataSkillsApplied.length) await masterDataSkillsMigration.down(db, transaction);
    const forecastApplied = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: taskForecastMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (forecastApplied.length) await taskForecastMigration.down(db, transaction);
    console.log(`[Migrator] Rolling back migration: ${roleRequestMigration.VERSION}...`);
    await roleRequestMigration.down(db, transaction);
    console.log(`[Migrator] Rollback ${roleRequestMigration.VERSION} completed.`);

    console.log(`[Migrator] Rolling back migration: ${accountApprovalMigration.VERSION}...`);
    await accountApprovalMigration.down(db, transaction);
    console.log(`[Migrator] Rollback ${accountApprovalMigration.VERSION} completed.`);
  });
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const isDown = args.includes('--down');
  const isTest = args.includes('--test');

  migrate({ down: isDown, test: isTest })
    .then(() => console.log('Database migration execution finished.'))
    .catch(error => {
      console.error('Migration failed:', error.name, error.message, error.stack);
      process.exitCode = 1;
    })
    .finally(() => db.close());
}

module.exports = { migrate, BASE_VERSION, accountApprovalMigration };
