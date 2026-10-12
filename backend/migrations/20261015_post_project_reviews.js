const { QueryTypes } = require('sequelize');
const models = require('../models/index');

const VERSION = '20261015_post_project_reviews';
const TABLES = [
  ['project_reviews', models.ProjectReview],
  ['review_recommendations', models.ReviewRecommendation],
  ['recommendation_status_log', models.RecommendationStatusLog],
  ['task_review_events', models.TaskReviewEvent]
];
const PROJECT_COLUMNS = ['baseline_end_date', 'completed_at', 'cancelled_at'];

async function up(db, transaction = null) {
  const q = db.getQueryInterface();
  const projectColumns = await q.describeTable('projects', { transaction });
  for (const name of PROJECT_COLUMNS) {
    if (!projectColumns[name]) await q.addColumn('projects', name, models.Project.rawAttributes[name], { transaction });
  }
  const taskColumns = await q.describeTable('tasks', { transaction });
  if (!taskColumns.blocked_cause) await q.addColumn('tasks', 'blocked_cause', models.Task.rawAttributes.blocked_cause, { transaction });

  const existing = new Set((await q.showAllTables({ transaction })).map(item => String(item?.tableName || item).toLowerCase()));
  for (const [name, model] of TABLES) {
    if (!existing.has(name)) await q.createTable(name, model.rawAttributes, { transaction });
  }
  if (db.getDialect() === 'postgres') {
    for (const statement of [
      `CREATE UNIQUE INDEX IF NOT EXISTS project_reviews_project_version_uniq ON project_reviews (project_id, version)`,
      `CREATE UNIQUE INDEX IF NOT EXISTS project_reviews_inputs_uniq ON project_reviews (project_id, COALESCE(completion_key, '1970-01-01'::timestamptz), inputs_hash)`,
      `CREATE INDEX IF NOT EXISTS project_reviews_workspace_status_idx ON project_reviews (workspace_id, status)`,
      `CREATE INDEX IF NOT EXISTS review_recommendations_review_idx ON review_recommendations (review_id)`,
      `CREATE INDEX IF NOT EXISTS recommendation_status_log_lookup_idx ON recommendation_status_log (recommendation_id, changed_at)`,
      `CREATE INDEX IF NOT EXISTS task_review_events_project_time_idx ON task_review_events (project_id, occurred_at)`,
      `ALTER TABLE project_reviews DROP CONSTRAINT IF EXISTS project_reviews_status_check`,
      `ALTER TABLE project_reviews ADD CONSTRAINT project_reviews_status_check CHECK (status IN ('draft','published','superseded','note'))`,
      `ALTER TABLE project_reviews DROP CONSTRAINT IF EXISTS project_reviews_comment_check`,
      `ALTER TABLE project_reviews ADD CONSTRAINT project_reviews_comment_check CHECK (pmo_comment IS NULL OR char_length(pmo_comment) <= 1000)`,
      `ALTER TABLE review_recommendations DROP CONSTRAINT IF EXISTS review_recommendations_values_check`,
      `ALTER TABLE review_recommendations ADD CONSTRAINT review_recommendations_values_check CHECK (label IN ('indicative','pattern') AND severity IN ('High','Medium','Low') AND suggested_owner_role IN ('manager','pmo') AND applies_to IN ('estimation','planning','process','data') AND json_array_length(evidence_task_ids) <= 20)`,
      `ALTER TABLE recommendation_status_log DROP CONSTRAINT IF EXISTS recommendation_status_log_values_check`,
      `ALTER TABLE recommendation_status_log ADD CONSTRAINT recommendation_status_log_values_check CHECK (status IN ('accepted','declined','done') AND (note IS NULL OR char_length(note) <= 300))`,
      `ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_blocked_cause_check`,
      `ALTER TABLE tasks ADD CONSTRAINT tasks_blocked_cause_check CHECK (blocked_cause IS NULL OR blocked_cause IN ('dependency','approval','resource','client','unknown'))`,
      `ALTER TABLE task_review_events DROP CONSTRAINT IF EXISTS task_review_events_values_check`,
      `ALTER TABLE task_review_events ADD CONSTRAINT task_review_events_values_check CHECK (event_type IN ('status','assignment','deleted') AND (blocked_cause IS NULL OR blocked_cause IN ('dependency','approval','resource','client','unknown')))`
    ]) await db.query(statement, { transaction });

    await db.query(`CREATE OR REPLACE FUNCTION pmo_review_row_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
      BEGIN
        IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Project reviews cannot be deleted'; END IF;
        IF OLD.status IN ('published','superseded') AND NOT (
          OLD.status = 'published' AND NEW.status = 'superseded' AND
          (to_jsonb(NEW) - 'status') = (to_jsonb(OLD) - 'status')
        ) THEN RAISE EXCEPTION 'Published project reviews are immutable'; END IF;
        RETURN NEW;
      END $guard$`, { transaction });
    await db.query(`DROP TRIGGER IF EXISTS pmo_review_row_guard_trigger ON project_reviews`, { transaction });
    await db.query(`CREATE TRIGGER pmo_review_row_guard_trigger BEFORE UPDATE OR DELETE ON project_reviews FOR EACH ROW EXECUTE FUNCTION pmo_review_row_guard()`, { transaction });

    await db.query(`CREATE OR REPLACE FUNCTION pmo_recommendation_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
      DECLARE parent_status text;
      BEGIN
        SELECT status INTO parent_status FROM project_reviews WHERE id = CASE WHEN TG_OP = 'DELETE' THEN OLD.review_id ELSE NEW.review_id END;
        IF parent_status IN ('published','superseded') THEN RAISE EXCEPTION 'Published recommendations are immutable'; END IF;
        IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
        RETURN NEW;
      END $guard$`, { transaction });
    await db.query(`DROP TRIGGER IF EXISTS pmo_recommendation_guard_trigger ON review_recommendations`, { transaction });
    await db.query(`CREATE TRIGGER pmo_recommendation_guard_trigger BEFORE INSERT OR UPDATE OR DELETE ON review_recommendations FOR EACH ROW EXECUTE FUNCTION pmo_recommendation_guard()`, { transaction });

    await db.query(`CREATE OR REPLACE FUNCTION pmo_status_log_guard() RETURNS trigger LANGUAGE plpgsql AS $guard$
      BEGIN RAISE EXCEPTION 'Recommendation status history is append-only'; END $guard$`, { transaction });
    await db.query(`DROP TRIGGER IF EXISTS pmo_status_log_guard_trigger ON recommendation_status_log`, { transaction });
    await db.query(`CREATE TRIGGER pmo_status_log_guard_trigger BEFORE UPDATE OR DELETE ON recommendation_status_log FOR EACH ROW EXECUTE FUNCTION pmo_status_log_guard()`, { transaction });

    for (const [name] of TABLES) {
      await db.query(`ALTER TABLE public.${name} ENABLE ROW LEVEL SECURITY`, { transaction });
      await db.query(`REVOKE ALL PRIVILEGES ON TABLE public.${name} FROM PUBLIC`, { transaction });
      for (const role of ['anon', 'authenticated']) {
        const found = await db.query('SELECT 1 FROM pg_roles WHERE rolname = :role', { replacements: { role }, type: QueryTypes.SELECT, transaction });
        if (found.length) await db.query(`REVOKE ALL PRIVILEGES ON TABLE public.${name} FROM ${role}`, { transaction });
      }
    }
    await db.query('INSERT INTO public.pmo_schema_migrations (version, applied_at) VALUES (:version, NOW()) ON CONFLICT (version) DO NOTHING', { replacements: { version: VERSION }, transaction });
  }
}

async function down(db, transaction = null) {
  const q = db.getQueryInterface();
  if (db.getDialect() === 'postgres') {
    for (const name of ['pmo_status_log_guard', 'pmo_recommendation_guard', 'pmo_review_row_guard']) {
      await db.query(`DROP FUNCTION IF EXISTS ${name}() CASCADE`, { transaction });
    }
    await db.query('ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_blocked_cause_check', { transaction });
    await db.query('DELETE FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: VERSION }, type: QueryTypes.DELETE, transaction });
  }
  for (const [name] of [...TABLES].reverse()) await q.dropTable(name, { transaction });
  await q.removeColumn('tasks', 'blocked_cause', { transaction });
  for (const name of [...PROJECT_COLUMNS].reverse()) await q.removeColumn('projects', name, { transaction });
}

module.exports = { VERSION, up, down };
