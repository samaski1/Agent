// Explicit additive migrations. No production schema changes happen at server startup.
const { DataTypes, QueryTypes } = require('sequelize');
const models = require('../models/index');
const db = models.sequelize;
const VERSION = '20261006_pmo_cloud_preferences';
async function migrate() {
  if (db.getDialect() !== 'postgres') {
    await db.sync();
    return;
  }
  await db.transaction(async transaction => {
    await db.query('SELECT pg_advisory_xact_lock(710062026)', { transaction });
    await db.query('CREATE TABLE IF NOT EXISTS public.pmo_schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())', { transaction });
    const applied = await db.query('SELECT version FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: VERSION }, type: QueryTypes.SELECT, transaction });
    if (!applied.length) {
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
      // Preserve the old shared library only in the already-established legacy
      // workspace. Never assign legacy records to an arbitrary customer's workspace.
      for (const table of ['programs', 'knowledge_articles', 'vendors']) await db.query(`UPDATE public.${quote(table)} SET workspace_id = (SELECT id FROM public.workspaces WHERE workspace_code = 'PMO1-LEG8' LIMIT 1) WHERE workspace_id IS NULL AND EXISTS (SELECT 1 FROM public.workspaces WHERE workspace_code = 'PMO1-LEG8')`, { transaction });
      await db.query('INSERT INTO public.pmo_schema_migrations(version) VALUES (:version)', { replacements: { version: VERSION }, transaction });
    }
    // This app authorizes through Express and a privileged server connection; no browser
    // should access these tables through anon/authenticated PostgREST credentials.
    await db.query(`DO $migration$
      DECLARE t record;
      BEGIN
        FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename = ANY(ARRAY['uploads','users','projects','milestones','tasks','dependencies','risks','escalations','budget_allocations','task_completion_history','notifications','activity_feed','audit_logs','knowledge_articles','vendors','change_requests','meetings','daily_plan_items','activity_requests','assumptions','issues','programs','benefits','documents','document_versions','contracts','chat_sessions','chat_messages','email_verifications','password_reset_tokens','access_requests','workspaces','workspace_members','workspace_access_requests','workspace_activities','workspace_invites','pmo_actions','pmo_action_events','pmo_policies','pmo_reports','pmo_schema_migrations']) LOOP
          EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.tablename);
          EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE public.%I FROM PUBLIC, anon, authenticated', t.tablename);
          EXECUTE format('DROP POLICY IF EXISTS "Allow all access to app backend" ON public.%I', t.tablename);
        END LOOP;
      END $migration$`, { transaction });

  });
}
if (require.main === module) migrate().then(() => console.log('Database migration applied.')).catch(error => { console.error('Migration failed:', error.name, error.message); process.exitCode = 1; }).finally(() => db.close());
module.exports = { migrate, VERSION };
