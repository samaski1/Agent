const { QueryTypes } = require('sequelize');
const models = require('../models/index');

const VERSION = '20261012_task_forecast_data';
const TABLES = [
  ['skills', models.Skill], ['task_types', models.TaskType], ['task_skills', models.TaskSkill],
  ['time_entries', models.TimeEntry], ['org_leave', models.OrgLeave],
  ['org_leave_imports', models.OrgLeaveImport], ['task_suggestions', models.TaskSuggestion],
  ['assignment_decisions', models.AssignmentDecision]
];
const COLUMNS = {
  task_type: models.Task.rawAttributes.task_type,
  start_date: models.Task.rawAttributes.start_date,
  due_date: models.Task.rawAttributes.due_date,
  ai_estimate_hours: models.Task.rawAttributes.ai_estimate_hours
};
const TYPE_SEEDS = [
  ['backend_api', 'Backend API'], ['frontend_ui', 'Frontend UI'],
  ['qa_testing', 'QA Testing'], ['integration', 'Integration'],
  ['data_migration', 'Data Migration'], ['documentation', 'Documentation'],
  ['other', 'Other']
];

function parseSkillValues(value) {
  if (value == null) return { names: [], invalid: [] };
  const source = Array.isArray(value) ? value : typeof value === 'string' ? value.split(',') : [value];
  const names = [];
  const invalid = [];
  for (const item of source) {
    if (typeof item !== 'string') { invalid.push(String(item)); continue; }
    for (const part of item.split(',')) {
      const name = part.trim().toLowerCase();
      if (name && name.length <= 200) names.push(name);
      else if (name) invalid.push(part);
    }
  }
  return { names: [...new Set(names)], invalid };
}

async function up(db, transaction = null) {
  const q = db.getQueryInterface();
  const existing = new Set((await q.showAllTables({ transaction })).map(value => String(value?.tableName || value).toLowerCase()));
  for (const [table, model] of TABLES) {
    if (!existing.has(table)) await q.createTable(table, model.rawAttributes, { transaction });
  }
  const suggestionColumns = await q.describeTable('task_suggestions', { transaction });
  if (!suggestionColumns.top_estimate_hours) await q.addColumn('task_suggestions', 'top_estimate_hours', models.TaskSuggestion.rawAttributes.top_estimate_hours, { transaction });
  const taskColumns = await q.describeTable('tasks', { transaction });
  for (const [name, definition] of Object.entries(COLUMNS)) {
    if (!taskColumns[name]) await q.addColumn('tasks', name, definition, { transaction });
  }
  const workspaceColumns = await q.describeTable('workspaces', { transaction });
  if (!workspaceColumns.timezone) await q.addColumn('workspaces', 'timezone', models.Workspace.rawAttributes.timezone, { transaction });
  if (db.getDialect() === 'postgres') {
    for (const [name, statement] of [
      ['skills_normalized_check', "ALTER TABLE skills ADD CONSTRAINT skills_normalized_check CHECK (name = lower(btrim(name)) AND name <> '')"],
      ['tasks_forecast_dates_check', 'ALTER TABLE tasks ADD CONSTRAINT tasks_forecast_dates_check CHECK (start_date IS NULL OR due_date IS NULL OR due_date >= start_date)'],
      ['tasks_human_estimate_check', 'ALTER TABLE tasks ADD CONSTRAINT tasks_human_estimate_check CHECK (task_type IS NULL OR "estimatedHours" IS NULL OR ("estimatedHours" > 0 AND "estimatedHours" <= 500))'],
      ['time_entries_hours_check', 'ALTER TABLE time_entries ADD CONSTRAINT time_entries_hours_check CHECK (hours > 0 AND hours <= 12 AND hours * 4 = trunc(hours * 4))'],
      ['org_leave_dates_check', 'ALTER TABLE org_leave ADD CONSTRAINT org_leave_dates_check CHECK (end_date >= start_date)']
    ]) {
      const found = await db.query('SELECT 1 FROM pg_constraint WHERE conname = :name', { replacements: { name }, type: QueryTypes.SELECT, transaction });
      if (!found.length) await db.query(statement, { transaction });
    }
    for (const statement of [
      'CREATE UNIQUE INDEX IF NOT EXISTS task_skills_one_primary_idx ON task_skills (task_id) WHERE is_primary = true',
      'CREATE INDEX IF NOT EXISTS time_entries_workspace_date_idx ON time_entries (workspace_id, entry_date)',
      'CREATE INDEX IF NOT EXISTS time_entries_task_idx ON time_entries (task_id)',
      'CREATE INDEX IF NOT EXISTS time_entries_user_date_idx ON time_entries (user_id, entry_date)',
      'CREATE INDEX IF NOT EXISTS org_leave_user_dates_idx ON org_leave (user_id, start_date, end_date)',
      'CREATE INDEX IF NOT EXISTS task_suggestions_workspace_created_idx ON task_suggestions (workspace_id, created_at)',
      'CREATE INDEX IF NOT EXISTS assignment_decisions_workspace_decided_idx ON assignment_decisions (workspace_id, decided_at)'
    ]) await db.query(statement, { transaction });
    for (const [table] of TABLES) {
      await db.query(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY`, { transaction });
      await db.query(`REVOKE ALL PRIVILEGES ON TABLE public.${table} FROM PUBLIC`, { transaction });
      for (const role of ['anon', 'authenticated']) {
        const exists = await db.query('SELECT 1 FROM pg_roles WHERE rolname = :role', { replacements: { role }, type: QueryTypes.SELECT, transaction });
        if (exists.length) await db.query(`REVOKE ALL PRIVILEGES ON TABLE public.${table} FROM ${role}`, { transaction });
      }
    }
  }
  const users = await models.User.findAll({ attributes: ['id', 'skills'], transaction });
  const names = new Set();
  const invalid = [];
  for (const user of users) {
    const parsed = parseSkillValues(user.skills);
    parsed.names.forEach(name => names.add(name));
    invalid.push(...parsed.invalid.map(value => ({ user_id: user.id, value })));
  }
  for (const name of [...names].sort()) await models.Skill.findOrCreate({ where: { name }, defaults: { name }, transaction });
  for (const [code, label] of TYPE_SEEDS) await models.TaskType.findOrCreate({ where: { code }, defaults: { code, label, active: true }, transaction });
  if (db.getDialect() === 'postgres') {
    await db.query('INSERT INTO public.pmo_schema_migrations (version, applied_at) VALUES (:version, NOW()) ON CONFLICT (version) DO NOTHING', { replacements: { version: VERSION }, transaction });
  }
  console.log(`[Migration ${VERSION}] Seeded ${names.size} skills; unparsed values: ${JSON.stringify(invalid)}.`);
  return { seededSkills: names.size, invalid };
}

async function down(db, transaction = null) {
  const q = db.getQueryInterface();
  const existing = new Set((await q.showAllTables({ transaction })).map(value => String(value?.tableName || value).toLowerCase()));
  for (const [table] of [...TABLES].reverse()) if (existing.has(table)) await q.dropTable(table, { transaction });
  const columns = await q.describeTable('tasks', { transaction });
  for (const name of Object.keys(COLUMNS)) if (columns[name]) await q.removeColumn('tasks', name, { transaction });
  const workspaceColumns = await q.describeTable('workspaces', { transaction });
  if (workspaceColumns.timezone) await q.removeColumn('workspaces', 'timezone', { transaction });
  if (db.getDialect() === 'postgres') {
    await db.query('DELETE FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: VERSION }, type: QueryTypes.DELETE, transaction });
  }
}

module.exports = { VERSION, up, down, parseSkillValues, TYPE_SEEDS };
