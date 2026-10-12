// One-time, idempotent demo data for Sachin's SAP workspace Kanban.
// Run without --apply to preview. The script never edits existing tasks.
const { Workspace, WorkspaceMember, Project, User, Task, TaskType, Skill, TaskSkill, TaskCompletionHistory, AuditLog, sequelize } = require('../models/index');
const catalog = require('../../shared/master-data-skills.json');

const WORKSPACE_CODE = 'U5YR-QZHK';
const ASSIGNEE_ID = 'u3';
const STATUSES = ['To Do', 'In Progress', 'Blocked', 'Review', 'Completed'];
const TYPES = {
  mdg: ['other', 'documentation', 'documentation', 'frontend_ui', 'backend_api', 'integration', 'data_migration', 'qa_testing', 'frontend_ui'],
  mdm: ['documentation', 'data_migration', 'qa_testing', 'other', 'backend_api', 'frontend_ui', 'integration', 'frontend_ui', 'data_migration']
};

const datePlus = (day, offset) => new Date(Date.parse(day + 'T00:00:00Z') + offset * 86400000).toISOString().slice(0, 10);
const todayInZone = zone => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date()).filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
};
const titleCase = value => value.replace(/\b\w/g, letter => letter.toUpperCase());

async function seed({ apply = false } = {}) {
  if (sequelize.getDialect() !== 'postgres') throw new Error('This demo seed is for the configured Supabase PostgreSQL database only.');
  const workspace = await Workspace.findOne({ where: { workspace_code: WORKSPACE_CODE, status: 'active' } });
  const user = await User.findByPk(ASSIGNEE_ID);
  const member = workspace && await WorkspaceMember.findOne({ where: { workspace_id: workspace.id, user_id: ASSIGNEE_ID, status: 'active' } });
  if (!workspace || !user || user.name !== 'Sachin Maski' || user.status !== 'active' || !member) throw new Error('Sachin must be an active member of the SAP workspace.');
  const projects = await Project.findAll({ where: { workspace_id: workspace.id } });
  const implementation = projects.find(project => project.name === 'Implementation');
  const integration = projects.find(project => project.name === 'Integration');
  if (!implementation || !integration) throw new Error('SAP Implementation and Integration projects are required.');
  const skills = await Skill.findAll({ where: { name: [...catalog.governance, ...catalog.management] } });
  const bySkill = new Map(skills.map(skill => [skill.name, skill]));
  const typeRows = await TaskType.findAll({ where: { active: true } });
  const byType = new Map(typeRows.map(type => [type.code, type]));
  const today = todayInZone(workspace.timezone || 'Asia/Kolkata');
  const entries = [
    ...catalog.governance.map((name, index) => ({ domain: 'mdg', name, index, project: implementation })),
    ...catalog.management.map((name, index) => ({ domain: 'mdm', name, index, project: integration }))
  ];
  for (const entry of entries) {
    entry.skill = bySkill.get(entry.name);
    entry.type = byType.get(TYPES[entry.domain][entry.index]);
    entry.status = STATUSES[entry.index % STATUSES.length];
    entry.id = `demo_md_sap_u3_${entry.domain}_${String(entry.index + 1).padStart(2, '0')}`;
    if (!entry.skill || !entry.type) throw new Error(`Missing catalog value for ${entry.domain} item ${entry.index + 1}.`);
    const existing = await Task.findByPk(entry.id);
    if (existing && (existing.projectId !== entry.project.id || existing.assigneeId !== ASSIGNEE_ID)) throw new Error(`Demo ID ${entry.id} belongs to a different task.`);
    entry.exists = !!existing;
  }
  const preview = { workspace: workspace.name, assignee: user.name, tasks: entries.length, newTasks: entries.filter(entry => !entry.exists).length, byStatus: Object.fromEntries(STATUSES.map(status => [status, entries.filter(entry => entry.status === status).length])), byDomain: { MDG: catalog.governance.length, MDM: catalog.management.length }, taskTypes: [...new Set(entries.map(entry => entry.type.code))].sort() };
  if (!apply) return { ...preview, applied: false };

  await sequelize.transaction(async transaction => {
    for (const entry of entries) {
      if (!entry.exists) {
        const offset = entry.index;
        const start = entry.status === 'Completed' ? datePlus(today, -21 - offset) : entry.status === 'To Do' ? datePlus(today, 1 + offset) : datePlus(today, -5 - offset);
        const due = entry.status === 'Completed' ? datePlus(today, -7 - offset) : datePlus(today, 10 + offset);
        const estimate = 8 + (entry.index % 5) * 4;
        const progress = { 'To Do': 0, 'In Progress': 40, 'Blocked': 25, Review: 85, Completed: 100 }[entry.status];
        const logged = entry.status === 'Completed' ? estimate - 1 : entry.status === 'To Do' ? 0 : Math.round(estimate * progress / 100);
        const startedAt = entry.status === 'To Do' ? null : `${start}T09:00:00Z`;
        const completedAt = entry.status === 'Completed' ? `${due}T16:00:00Z` : null;
        await Task.create({
          id: entry.id, projectId: entry.project.id, assigneeId: ASSIGNEE_ID,
          title: `${entry.domain.toUpperCase()} demo: ${titleCase(entry.name)}`,
          description: `Demo task for testing ${entry.domain.toUpperCase()} Kanban, task types, skills, and capacity. Skill: ${entry.name}.`,
          status: entry.status, task_type: entry.type.code, taskType: entry.type.label,
          priority: ['Medium', 'High', 'Low'][entry.index % 3], complexity: ['Medium', 'High', 'Low'][entry.index % 3],
          start_date: start, due_date: due, plannedStart: start, deadline: due,
          estimatedHours: estimate, loggedHours: logged, remainingHours: entry.status === 'Completed' ? 0 : estimate - logged,
          progress, startedAt, completedAt, delayReason: entry.status === 'Blocked' ? 'Awaiting source data approval (demo)' : null,
          tags: ['demo-mdg-mdm', entry.domain.toUpperCase()], dependsOn: []
        }, { transaction });
        if (entry.status === 'Completed') await TaskCompletionHistory.create({
          id: `h_${entry.id}`, projectId: entry.project.id, title: `${entry.domain.toUpperCase()} demo: ${titleCase(entry.name)}`,
          taskType: entry.type.label, complexity: ['Medium', 'High', 'Low'][entry.index % 3], priority: ['Medium', 'High', 'Low'][entry.index % 3],
          assigneeId: ASSIGNEE_ID, estimatedHours: estimate, loggedHours: logged, startedAt, completedAt,
          status: 'Completed', progress: 100, tags: ['demo-mdg-mdm', entry.domain.toUpperCase()]
        }, { transaction });
      }
      await TaskSkill.findOrCreate({ where: { task_id: entry.id, skill_id: entry.skill.id }, defaults: { is_primary: true }, transaction });
    }
    if (preview.newTasks) await AuditLog.create({
      id: `audit_demo_md_sap_u3_${Date.now()}`, timestamp: new Date().toISOString(), userId: 'owner-cli',
      actionType: 'DEMO_TASKS_SEEDED', entity: 'SAP workspace',
      detail: `Seeded ${preview.newTasks} MDG/MDM demo tasks for Sachin Maski in SAP.`
    }, { transaction });
  });
  return { ...preview, applied: true };
}

if (require.main === module) seed({ apply: process.argv.includes('--apply') })
  .then(result => console.log(JSON.stringify(result)))
  .catch(error => { console.error(error.name, error.message); process.exitCode = 1; })
  .finally(() => sequelize.close());

module.exports = { seed };
