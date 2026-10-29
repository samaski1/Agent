// Idempotent October 2026 task examples for the User quick login.
// Preview with `node scripts/seed-october-user-calendar.js`; add rows with `--apply`.
const { randomUUID } = require('node:crypto');
const { Workspace, WorkspaceMember, Project, User, Task, TaskCompletionHistory, AuditLog, sequelize } = require('../models/index');

const WORKSPACE_CODE = 'PMO1-LEG8';
const PROJECT_CODE = 'IND-SUD';
const USER_ID = 'u3';
const EXAMPLES = [
  {
    id: 'demo_oct26_u3_kyc_mapping',
    title: 'Calendar demo: Complete KYC field mapping',
    due: '2026-10-20', status: 'Completed', progress: 100,
    startedAt: '2026-10-19T09:00:00+05:30', completedAt: '2026-10-20T16:00:00+05:30',
    estimatedHours: 8, loggedHours: 8, priority: 'Medium'
  },
  {
    id: 'demo_oct26_u3_credit_api',
    title: 'Calendar demo: Resolve credit decision API issue',
    due: '2026-10-20', status: 'In Progress', progress: 60,
    startedAt: '2026-10-19T09:00:00+05:30', completedAt: null,
    estimatedHours: 12, loggedHours: 7, priority: 'High'
  },
  {
    id: 'demo_oct26_u3_repayment_cases',
    title: 'Calendar demo: Validate repayment schedule cases',
    due: '2026-10-20', status: 'To Do', progress: 0,
    startedAt: null, completedAt: null,
    estimatedHours: 6, loggedHours: 0, priority: 'Medium'
  },
  {
    id: 'demo_oct26_u3_uat_evidence',
    title: 'Calendar demo: Prepare UAT test evidence',
    due: '2026-10-28', status: 'Completed', progress: 100,
    startedAt: '2026-10-23T09:00:00+05:30', completedAt: '2026-10-25T16:00:00+05:30',
    estimatedHours: 5, loggedHours: 5, priority: 'Low'
  },
  {
    id: 'demo_oct26_u3_uat_checklist',
    title: 'Calendar demo: Review UAT acceptance checklist',
    due: '2026-10-28', status: 'To Do', progress: 0,
    startedAt: null, completedAt: null,
    estimatedHours: 4, loggedHours: 0, priority: 'Medium'
  }
];

async function seed({ apply = false } = {}) {
  const workspace = await Workspace.findOne({ where: { workspace_code: WORKSPACE_CODE, status: 'active' } });
  const user = await User.findByPk(USER_ID);
  const membership = workspace && await WorkspaceMember.findOne({ where: { workspace_id: workspace.id, user_id: USER_ID, status: 'active' } });
  const project = workspace && await Project.findOne({ where: { workspace_id: workspace.id, code: PROJECT_CODE } });
  if (!workspace || !user || user.role !== 'user' || user.status !== 'active' || !membership || !project) {
    throw new Error('The active User quick login, Deloitte workspace, and IND-SUD project are required.');
  }

  const existing = await Task.findAll({ where: { id: EXAMPLES.map(item => item.id) } });
  const byId = new Map(existing.map(task => [task.id, task]));
  for (const item of EXAMPLES) {
    const task = byId.get(item.id);
    if (task && (task.projectId !== project.id || task.assigneeId !== USER_ID || task.title !== item.title)) {
      throw new Error(`Task ID ${item.id} is already used by another task.`);
    }
  }

  const preview = {
    workspace: workspace.name,
    project: project.name,
    assignee: user.name,
    examples: EXAMPLES.map(item => ({ date: item.due, title: item.title, status: item.status, exists: byId.has(item.id) })),
    newTasks: EXAMPLES.filter(item => !byId.has(item.id)).length
  };
  if (!apply) return { ...preview, applied: false };

  await sequelize.transaction(async transaction => {
    for (const item of EXAMPLES) {
      if (byId.has(item.id)) continue;
      await Task.create({
        id: item.id, projectId: project.id, assigneeId: USER_ID,
        title: item.title,
        description: 'Example task for seeing mixed task statuses on the October calendar. This is demo data.',
        status: item.status, approvalStatus: 'Approved', priority: item.priority,
        start_date: item.startedAt?.slice(0, 10) || item.due,
        due_date: item.due, plannedStart: item.startedAt?.slice(0, 10) || item.due, deadline: item.due,
        progress: item.progress, estimatedHours: item.estimatedHours,
        loggedHours: item.loggedHours, remainingHours: Math.max(0, item.estimatedHours - item.loggedHours),
        startedAt: item.startedAt, completedAt: item.completedAt,
        tags: ['calendar-demo', 'october-2026'], dependsOn: []
      }, { transaction });
      if (item.status === 'Completed') {
        await TaskCompletionHistory.create({
          id: `h_${item.id}`, projectId: project.id, title: item.title,
          assigneeId: USER_ID, priority: item.priority,
          estimatedHours: item.estimatedHours, loggedHours: item.loggedHours,
          startedAt: item.startedAt, completedAt: item.completedAt,
          tags: ['calendar-demo', 'october-2026'], status: 'Completed', progress: 100
        }, { transaction });
      }
    }
    if (preview.newTasks) {
      await AuditLog.create({
        id: `audit_calendar_demo_${randomUUID()}`, timestamp: new Date().toISOString(),
        userId: 'owner-cli', actionType: 'DEMO_TASKS_SEEDED', entity: project.name,
        detail: `Added ${preview.newTasks} October 2026 calendar demo tasks for ${user.name} in ${workspace.name}.`
      }, { transaction });
    }
  });
  return { ...preview, applied: true };
}

if (require.main === module) seed({ apply: process.argv.includes('--apply') })
  .then(result => console.log(JSON.stringify(result, null, 2)))
  .catch(error => { console.error(error.name, error.message); process.exitCode = 1; })
  .finally(() => sequelize.close());

module.exports = { seed };
