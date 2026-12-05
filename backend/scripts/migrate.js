// Explicit additive migrations. SQLite startup applies pending versions;
// PostgreSQL migrations run only through the db:migrate command.
const { DataTypes, QueryTypes } = require('sequelize');
const models = require('../models/index');
const db = models.sequelize;
const accountApprovalMigration = require('../migrations/20261010_account_approval');
const roleRequestMigration = require('../migrations/20261011_role_request_and_access_admin');
const taskForecastMigration = require('../migrations/20261012_task_forecast_data');
const masterDataSkillsMigration = require('../migrations/20261013_master_data_skills');
const masterDataCapabilitiesMigration = require('../migrations/20261014_master_data_capabilities');
const postProjectReviewMigration = require('../migrations/20261015_post_project_reviews');
const dailyTaskPlanMigration = require('../migrations/20261016_daily_task_plan');
const taskDelayReportsMigration = require('../migrations/20261017_task_delay_reports');
const taskDateChangeControlMigration = require('../migrations/20261018_task_date_change_control');
const taskStatusReasonsMigration = require('../migrations/20261019_task_status_reasons');
const expenseMigration = require('../migrations/20261020_expenses');
const expenseManagerRoutingMigration = require('../migrations/20261021_expense_manager_routing');
const pmoDashboardMigration = require('../migrations/20261022_pmo_dashboard');
const raidResolutionMigration = require('../migrations/20261023_raid_resolution');
const changeControlReviewMigration = require('../migrations/20261024_change_control_review');
const taskPlanTimesMigration = require('../migrations/20261025_task_plan_times');
const billingMigration = require('../migrations/20261026_billing');
const leavePlanningMigration = require('../migrations/20261027_leave_planning');
const billingCalendarMigration = require('../migrations/20261028_billing_calendar');
const billingAllocationsMigration = require('../migrations/20261029_billing_allocations');
const notificationWorkflowsMigration = require('../migrations/20261030_notification_workflows');
const projectFinancialsMigration = require('../migrations/20261031_project_financials');
const dailyPlanWorkspaceMigration = require('../migrations/20261101_daily_plan_workspace');
const microsoftPendingSqliteMigration = require('../migrations/20261102_microsoft_pending_sqlite');
const outlookDeliveryMigration = require('../migrations/20261103_outlook_delivery');
const outlookIntakeCopiesMigration = require('../migrations/20261104_outlook_intake_copies');
const workspaceInviteTokensMigration = require('../migrations/20261105_workspace_invite_tokens');
const employeeIdentityMigration = require('../migrations/20261106_employee_identity');
const adminUserDeletionMigration = require('../migrations/20261107_admin_user_deletion');
const workspaceOneDriveLinksMigration = require('../migrations/20261201_workspace_onedrive_links');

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
    await db.query('CREATE TABLE IF NOT EXISTS pmo_schema_migrations (version TEXT PRIMARY KEY, applied_at TEXT NOT NULL)');
    await db.query('INSERT OR IGNORE INTO pmo_schema_migrations (version, applied_at) VALUES (:version, :at)', { replacements: { version: BASE_VERSION, at: new Date().toISOString() } });
    for (const migration of [
      accountApprovalMigration, roleRequestMigration, taskForecastMigration,
      masterDataSkillsMigration, masterDataCapabilitiesMigration, postProjectReviewMigration,
      dailyTaskPlanMigration, taskDelayReportsMigration, taskDateChangeControlMigration,
      taskStatusReasonsMigration, expenseMigration, expenseManagerRoutingMigration, pmoDashboardMigration, raidResolutionMigration, changeControlReviewMigration, taskPlanTimesMigration, billingMigration, leavePlanningMigration, notificationWorkflowsMigration, projectFinancialsMigration, dailyPlanWorkspaceMigration, microsoftPendingSqliteMigration, outlookDeliveryMigration, outlookIntakeCopiesMigration, workspaceInviteTokensMigration, employeeIdentityMigration, adminUserDeletionMigration, workspaceOneDriveLinksMigration
    ]) {
      const [applied] = await db.query('SELECT version FROM pmo_schema_migrations WHERE version = :version', { replacements: { version: migration.VERSION }, type: QueryTypes.SELECT });
      if (applied) continue;
      await migration.up(db);
      await db.query('INSERT INTO pmo_schema_migrations (version, applied_at) VALUES (:version, :at)', { replacements: { version: migration.VERSION, at: new Date().toISOString() } });
    }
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
      await db.query('INSERT INTO public.pmo_schema_migrations (version) VALUES (:version) ON CONFLICT (version) DO NOTHING', { replacements: { version: BASE_VERSION }, transaction });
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
    const appliedDailyTaskPlan = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: dailyTaskPlanMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (!appliedDailyTaskPlan.length) {
      await dailyTaskPlanMigration.up(db, transaction);
      await db.query('INSERT INTO public.pmo_schema_migrations (version) VALUES (:version)', { replacements: { version: dailyTaskPlanMigration.VERSION }, transaction });
    }
    const appliedDelayReports = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: taskDelayReportsMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (!appliedDelayReports.length) {
      await taskDelayReportsMigration.up(db, transaction);
      await db.query('INSERT INTO public.pmo_schema_migrations (version) VALUES (:version)', { replacements: { version: taskDelayReportsMigration.VERSION }, transaction });
    }
    const appliedTaskDateChange = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: taskDateChangeControlMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (!appliedTaskDateChange.length) {
      await taskDateChangeControlMigration.up(db, transaction);
      await db.query('INSERT INTO public.pmo_schema_migrations (version) VALUES (:version)', { replacements: { version: taskDateChangeControlMigration.VERSION }, transaction });
    }
    const appliedTaskStatusReasons = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: taskStatusReasonsMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (!appliedTaskStatusReasons.length) {
      await taskStatusReasonsMigration.up(db, transaction);
      await db.query('INSERT INTO public.pmo_schema_migrations (version) VALUES (:version)', { replacements: { version: taskStatusReasonsMigration.VERSION }, transaction });
    }
    const appliedExpenses = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: expenseMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (!appliedExpenses.length) {
      await expenseMigration.up(db, transaction);
      await db.query('INSERT INTO public.pmo_schema_migrations (version) VALUES (:version)', { replacements: { version: expenseMigration.VERSION }, transaction });
    }
    const appliedExpenseManagerRouting = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: expenseManagerRoutingMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (!appliedExpenseManagerRouting.length) {
      await expenseManagerRoutingMigration.up(db, transaction);
      await db.query('INSERT INTO public.pmo_schema_migrations (version) VALUES (:version)', { replacements: { version: expenseManagerRoutingMigration.VERSION }, transaction });
    }
    const appliedPmoDashboard = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: pmoDashboardMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (!appliedPmoDashboard.length) {
      await pmoDashboardMigration.up(db, transaction);
      await db.query('INSERT INTO public.pmo_schema_migrations (version) VALUES (:version)', { replacements: { version: pmoDashboardMigration.VERSION }, transaction });
    }
    const appliedRaidResolution = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: raidResolutionMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (!appliedRaidResolution.length) {
      await raidResolutionMigration.up(db, transaction);
      await db.query('INSERT INTO public.pmo_schema_migrations (version) VALUES (:version)', { replacements: { version: raidResolutionMigration.VERSION }, transaction });
    }
    const appliedChangeControlReview = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: changeControlReviewMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (!appliedChangeControlReview.length) {
      await changeControlReviewMigration.up(db, transaction);
      await db.query('INSERT INTO public.pmo_schema_migrations (version) VALUES (:version)', { replacements: { version: changeControlReviewMigration.VERSION }, transaction });
    }
    const appliedTaskPlanTimes = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: taskPlanTimesMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (!appliedTaskPlanTimes.length) {
      await taskPlanTimesMigration.up(db, transaction);
      await db.query('INSERT INTO public.pmo_schema_migrations (version) VALUES (:version)', { replacements: { version: taskPlanTimesMigration.VERSION }, transaction });
    }
    const appliedBilling = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: billingMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (!appliedBilling.length) {
      await billingMigration.up(db, transaction);
      await db.query('INSERT INTO public.pmo_schema_migrations (version) VALUES (:version)', { replacements: { version: billingMigration.VERSION }, transaction });
    }
    const appliedLeavePlanning = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: leavePlanningMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (!appliedLeavePlanning.length) {
      await leavePlanningMigration.up(db, transaction);
      await db.query('INSERT INTO public.pmo_schema_migrations (version) VALUES (:version)', { replacements: { version: leavePlanningMigration.VERSION }, transaction });
    }
    const appliedBillingCalendar = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: billingCalendarMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (!appliedBillingCalendar.length) {
      await billingCalendarMigration.up(db, transaction);
      await db.query('INSERT INTO public.pmo_schema_migrations (version) VALUES (:version)', { replacements: { version: billingCalendarMigration.VERSION }, transaction });
    }
    const appliedBillingAllocations = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: billingAllocationsMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (!appliedBillingAllocations.length) {
      await billingAllocationsMigration.up(db, transaction);
      await db.query('INSERT INTO public.pmo_schema_migrations (version) VALUES (:version)', { replacements: { version: billingAllocationsMigration.VERSION }, transaction });
    }
    const appliedNotificationWorkflows = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: notificationWorkflowsMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (!appliedNotificationWorkflows.length) {
      await notificationWorkflowsMigration.up(db, transaction);
      await db.query('INSERT INTO public.pmo_schema_migrations (version) VALUES (:version)', { replacements: { version: notificationWorkflowsMigration.VERSION }, transaction });
    }
    const appliedProjectFinancials = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: projectFinancialsMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (!appliedProjectFinancials.length) {
      await projectFinancialsMigration.up(db, transaction);
      await db.query('INSERT INTO public.pmo_schema_migrations (version) VALUES (:version)', { replacements: { version: projectFinancialsMigration.VERSION }, transaction });
    }
    const appliedDailyPlanWorkspace = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: dailyPlanWorkspaceMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (!appliedDailyPlanWorkspace.length) {
      await dailyPlanWorkspaceMigration.up(db, transaction);
      await db.query('INSERT INTO public.pmo_schema_migrations (version) VALUES (:version)', { replacements: { version: dailyPlanWorkspaceMigration.VERSION }, transaction });
    }
    const appliedOutlookDelivery = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: outlookDeliveryMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (!appliedOutlookDelivery.length) {
      await outlookDeliveryMigration.up(db, transaction);
      await db.query('INSERT INTO public.pmo_schema_migrations (version) VALUES (:version)', { replacements: { version: outlookDeliveryMigration.VERSION }, transaction });
    }
    const appliedIntakeCopies = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: outlookIntakeCopiesMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (!appliedIntakeCopies.length) {
      await outlookIntakeCopiesMigration.up(db, transaction);
      await db.query('INSERT INTO public.pmo_schema_migrations (version) VALUES (:version)', { replacements: { version: outlookIntakeCopiesMigration.VERSION }, transaction });
    }
    const appliedInviteTokens = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: workspaceInviteTokensMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (!appliedInviteTokens.length) {
      await workspaceInviteTokensMigration.up(db, transaction);
      await db.query('INSERT INTO public.pmo_schema_migrations (version) VALUES (:version)', { replacements: { version: workspaceInviteTokensMigration.VERSION }, transaction });
    }
    const appliedEmployeeIdentity = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: employeeIdentityMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (!appliedEmployeeIdentity.length) {
      await employeeIdentityMigration.up(db, transaction);
      await db.query('INSERT INTO public.pmo_schema_migrations (version) VALUES (:version)', { replacements: { version: employeeIdentityMigration.VERSION }, transaction });
    }
    const appliedAdminUserDeletion = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: adminUserDeletionMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (!appliedAdminUserDeletion.length) {
      await adminUserDeletionMigration.up(db, transaction);
      await db.query('INSERT INTO public.pmo_schema_migrations (version) VALUES (:version)', { replacements: { version: adminUserDeletionMigration.VERSION }, transaction });
    }
    const appliedOneDriveLinks = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: workspaceOneDriveLinksMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (!appliedOneDriveLinks.length) {
      await workspaceOneDriveLinksMigration.up(db, transaction);
      await db.query('INSERT INTO public.pmo_schema_migrations (version) VALUES (:version)', { replacements: { version: workspaceOneDriveLinksMigration.VERSION }, transaction });
    }
  });
}

async function runDown() {
  if (db.getDialect() !== 'postgres') {
    await workspaceOneDriveLinksMigration.down(db);
    await adminUserDeletionMigration.down(db);
    await employeeIdentityMigration.down(db);
    await workspaceInviteTokensMigration.down(db);
    await outlookIntakeCopiesMigration.down(db);
    await outlookDeliveryMigration.down(db);
    await dailyPlanWorkspaceMigration.down(db);
    await projectFinancialsMigration.down(db);
    await notificationWorkflowsMigration.down(db);
    await billingAllocationsMigration.down(db);
    await billingCalendarMigration.down(db);
    await leavePlanningMigration.down(db);
    await billingMigration.down(db);
    await taskPlanTimesMigration.down(db);
    await changeControlReviewMigration.down(db);
    await raidResolutionMigration.down(db);
    await pmoDashboardMigration.down(db);
    await expenseMigration.down(db);
    await taskStatusReasonsMigration.down(db);
    await taskDateChangeControlMigration.down(db);
    await taskDelayReportsMigration.down(db);
    await dailyTaskPlanMigration.down(db);
    await postProjectReviewMigration.down(db);
    await masterDataCapabilitiesMigration.down(db);
    await masterDataSkillsMigration.down(db);
    await taskForecastMigration.down(db);
    await roleRequestMigration.down(db);
    await accountApprovalMigration.down(db);
    await db.query('DROP TABLE IF EXISTS pmo_schema_migrations');
    return;
  }

  await db.transaction(async transaction => {
    await db.query('SELECT pg_advisory_xact_lock(710062026)', { transaction });
    const appliedOneDriveLinks = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: workspaceOneDriveLinksMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (appliedOneDriveLinks.length) {
      await workspaceOneDriveLinksMigration.down(db, transaction);
      await db.query('DELETE FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: workspaceOneDriveLinksMigration.VERSION }, transaction });
    }
    const appliedAdminUserDeletion = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: adminUserDeletionMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (appliedAdminUserDeletion.length) {
      await adminUserDeletionMigration.down(db, transaction);
      await db.query('DELETE FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: adminUserDeletionMigration.VERSION }, transaction });
    }
    const appliedEmployeeIdentity = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: employeeIdentityMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (appliedEmployeeIdentity.length) {
      await employeeIdentityMigration.down(db, transaction);
      await db.query('DELETE FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: employeeIdentityMigration.VERSION }, transaction });
    }
    const appliedInviteTokens = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: workspaceInviteTokensMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (appliedInviteTokens.length) {
      await workspaceInviteTokensMigration.down(db, transaction);
      await db.query('DELETE FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: workspaceInviteTokensMigration.VERSION }, transaction });
    }
    const appliedIntakeCopies = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: outlookIntakeCopiesMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (appliedIntakeCopies.length) {
      await outlookIntakeCopiesMigration.down(db, transaction);
      await db.query('DELETE FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: outlookIntakeCopiesMigration.VERSION }, transaction });
    }
    const appliedOutlookDelivery = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: outlookDeliveryMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (appliedOutlookDelivery.length) {
      await outlookDeliveryMigration.down(db, transaction);
      await db.query('DELETE FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: outlookDeliveryMigration.VERSION }, transaction });
    }
    const appliedDailyPlanWorkspace = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: dailyPlanWorkspaceMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (appliedDailyPlanWorkspace.length) {
      await dailyPlanWorkspaceMigration.down(db, transaction);
      await db.query('DELETE FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: dailyPlanWorkspaceMigration.VERSION }, transaction });
    }
    const appliedProjectFinancials = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: projectFinancialsMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (appliedProjectFinancials.length) {
      await projectFinancialsMigration.down(db, transaction);
      await db.query('DELETE FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: projectFinancialsMigration.VERSION }, transaction });
    }
    const appliedNotificationWorkflows = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: notificationWorkflowsMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (appliedNotificationWorkflows.length) {
      await notificationWorkflowsMigration.down(db, transaction);
      await db.query('DELETE FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: notificationWorkflowsMigration.VERSION }, transaction });
    }
    const appliedBillingAllocations = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: billingAllocationsMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (appliedBillingAllocations.length) {
      await billingAllocationsMigration.down(db, transaction);
      await db.query('DELETE FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: billingAllocationsMigration.VERSION }, transaction });
    }
    const appliedBillingCalendar = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: billingCalendarMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (appliedBillingCalendar.length) {
      await billingCalendarMigration.down(db, transaction);
      await db.query('DELETE FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: billingCalendarMigration.VERSION }, transaction });
    }
    const appliedLeavePlanning = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: leavePlanningMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (appliedLeavePlanning.length) {
      await leavePlanningMigration.down(db, transaction);
      await db.query('DELETE FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: leavePlanningMigration.VERSION }, transaction });
    }
    const appliedBilling = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: billingMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (appliedBilling.length) {
      await billingMigration.down(db, transaction);
      await db.query('DELETE FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: billingMigration.VERSION }, transaction });
    }
    const appliedTaskPlanTimes = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: taskPlanTimesMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (appliedTaskPlanTimes.length) {
      await taskPlanTimesMigration.down(db, transaction);
      await db.query('DELETE FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: taskPlanTimesMigration.VERSION }, transaction });
    }
    const appliedChangeControlReview = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: changeControlReviewMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (appliedChangeControlReview.length) {
      await changeControlReviewMigration.down(db, transaction);
      await db.query('DELETE FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: changeControlReviewMigration.VERSION }, transaction });
    }
    const appliedRaidResolution = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: raidResolutionMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (appliedRaidResolution.length) {
      await raidResolutionMigration.down(db, transaction);
      await db.query('DELETE FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: raidResolutionMigration.VERSION }, transaction });
    }
    const appliedPmoDashboard = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: pmoDashboardMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (appliedPmoDashboard.length) {
      await pmoDashboardMigration.down(db, transaction);
      await db.query('DELETE FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: pmoDashboardMigration.VERSION }, transaction });
    }
    await db.query('DELETE FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: expenseManagerRoutingMigration.VERSION }, transaction });
    const appliedExpenses = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: expenseMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (appliedExpenses.length) {
      await expenseMigration.down(db, transaction);
      await db.query('DELETE FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: expenseMigration.VERSION }, transaction });
    }
    const appliedTaskStatusReasons = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: taskStatusReasonsMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (appliedTaskStatusReasons.length) {
      await taskStatusReasonsMigration.down(db, transaction);
      await db.query('DELETE FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: taskStatusReasonsMigration.VERSION }, transaction });
    }
    const appliedTaskDateChange = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: taskDateChangeControlMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (appliedTaskDateChange.length) {
      await taskDateChangeControlMigration.down(db, transaction);
      await db.query('DELETE FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: taskDateChangeControlMigration.VERSION }, transaction });
    }
    const appliedDelayReports = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: taskDelayReportsMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (appliedDelayReports.length) {
      await taskDelayReportsMigration.down(db, transaction);
      await db.query('DELETE FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: taskDelayReportsMigration.VERSION }, transaction });
    }
    const appliedDailyTaskPlan = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: dailyTaskPlanMigration.VERSION }, type: QueryTypes.SELECT, transaction });
    if (appliedDailyTaskPlan.length) {
      await dailyTaskPlanMigration.down(db, transaction);
      await db.query('DELETE FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: dailyTaskPlanMigration.VERSION }, transaction });
    }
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
