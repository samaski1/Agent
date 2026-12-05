const assert = require('node:assert/strict');
process.env.NODE_ENV = 'test';
process.env.USE_LOCAL_DB = 'true';
delete process.env.USE_POSTGRES;

const { sequelize, User, Workspace, WorkspaceMember, Project, Task, Dependency, DailyPlanItem } = require('../models/index');
const router = require('../routes/daily-plan');
const { validDateOnly, workspaceDate, addDays, buildDailyOverview } = require('../services/dailyPlanOverview');
const dailyTaskPlanMigration = require('../migrations/20261016_daily_task_plan');

function handler(path, method) {
  const layer = router.stack.find(item => item.route?.path === path && item.route.methods[method]);
  assert.ok(layer, `Missing ${method} ${path}`);
  return layer.route.stack.at(-1).handle;
}
async function call(fn, req) {
  const response = { statusCode: 200, body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; } };
  await fn({ ip: '127.0.0.1', ...req }, response);
  return response;
}

async function run() {
  assert.equal(validDateOnly('2026-02-29'), false);
  assert.equal(validDateOnly('2028-02-29'), true);
  assert.equal(validDateOnly('2026-2-2'), false);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(workspaceDate(new Date('2026-10-15T00:30:00Z'), 'America/Los_Angeles'), '2026-10-14');
  assert.equal(workspaceDate(new Date('2026-10-15T00:30:00Z'), 'Asia/Kolkata'), '2026-10-15');

  const today = '2026-10-15';
  const tasks = [
    { id: 'a', title: 'Prerequisite', projectId: 'p', assigneeId: 'u2', status: 'In Progress', due_date: today },
    { id: 'b', title: 'Blocked delivery', projectId: 'p', assigneeId: 'u1', status: 'To Do', due_date: addDays(today, 1), priority: 'High' },
    { id: 'c', title: 'Old task', projectId: 'p', assigneeId: 'u1', status: 'Completed', due_date: '2026-10-01', plannedWorkDate: addDays(today, 2) },
    { id: 'd', title: 'Due later', projectId: 'p', assigneeId: 'u1', status: 'Paused', due_date: addDays(today, 5) },
    { id: 'e', title: 'No due date', projectId: 'p', assigneeId: 'u1', status: 'To Do', plannedWorkDate: today },
    { id: 'f', title: 'Invalid due date', projectId: 'p', assigneeId: 'u1', status: 'To Do', deadline: '2026-99-99' }
  ];
  const overview = buildDailyOverview({ tasks: tasks.filter(task => task.assigneeId === 'u1'), lookupTasks: tasks,
    projects: [{ id: 'p', name: 'Delivery' }], users: [{ id: 'u1', name: 'One' }, { id: 'u2', name: 'Two' }],
    dependencies: [{ fromTaskId: 'a', toTaskId: 'b', status: 'Active' }, { fromTaskId: 'a', toTaskId: 'd', status: 'Removed' }], today, timezone: 'Asia/Kolkata' });
  assert.equal(overview.counts.today, 1);
  assert.equal(overview.counts.tomorrow, 1);
  assert.equal(overview.groups.tomorrow[0].blockers[0].owner, 'Two');
  assert.equal(overview.groups.tomorrow[0].blockers.length, 1);
  assert.equal(overview.groups.blocked.some(task => task.id === 'd'), true);
  assert.equal(overview.groups.blocked.some(task => task.id === 'b'), true);
  assert.equal(overview.groups.overdue.some(task => task.id === 'c'), false);
  assert.equal(overview.groups.nextTwoDays.some(task => task.id === 'c'), false);
  assert.equal(overview.groups.all.find(task => task.id === 'f').dueDate, null);

  await sequelize.sync({ force: true });
  const users = [
    { id: 'u1', name: 'One', email: 'one@example.test', role: 'user' },
    { id: 'u2', name: 'Two', email: 'two@example.test', role: 'user' },
    { id: 'pm', name: 'PMO', email: 'pmo@example.test', role: 'pmo' }
  ];
  await User.bulkCreate(users);
  await Workspace.create({ id: 'w1', name: 'Workspace One', workspace_code: 'ONE', timezone: 'America/Los_Angeles', created_by: 'pm' });
  await Workspace.create({ id: 'w2', name: 'Workspace Two', workspace_code: 'TWO', timezone: 'Asia/Kolkata', created_by: 'pm' });
  await Workspace.create({ id: 'w3', name: 'Workspace Three', workspace_code: 'THREE', timezone: 'Asia/Kolkata', created_by: 'pm' });
  await WorkspaceMember.bulkCreate([
    { workspace_id: 'w1', user_id: 'u1' }, { workspace_id: 'w1', user_id: 'u2' },
    { workspace_id: 'w1', user_id: 'pm' }, { workspace_id: 'w2', user_id: 'pm' },
    { workspace_id: 'w3', user_id: 'u2' }
  ]);
  await Project.create({ id: 'p1', name: 'Project One', code: 'PONE', status: 'Active', workspace_id: 'w1' });
  await Project.create({ id: 'p2', name: 'Project Two', code: 'PTWO', status: 'Active', workspace_id: 'w2' });
  await Task.bulkCreate([
    { id: 't1', projectId: 'p1', title: 'My task', status: 'To Do', assigneeId: 'u1' },
    { id: 't2', projectId: 'p1', title: 'Other task', status: 'To Do', assigneeId: 'u2' },
    { id: 't3', projectId: 'p2', title: 'Outside task', status: 'To Do', assigneeId: 'pm' }
  ]);
  await Dependency.create({ id: 'dep1', fromTaskId: 't2', toTaskId: 't1', status: 'Active' });
  const get = handler('/overview', 'get');
  const me = await call(get, { user: users[0], query: { workspaceId: 'w1' } });
  assert.equal(me.statusCode, 200);
  assert.deepEqual(me.body.groups.all.map(task => task.id), ['t1']);
  assert.equal(me.body.groups.all[0].blockers[0].title, 'Other task');
  assert.equal(me.body.timezone, 'America/Los_Angeles');
  assert.equal((await call(get, { user: users[0], query: { workspaceId: 'w1', scope: 'team' } })).statusCode, 403);
  assert.equal((await call(get, { user: users[0], query: { workspaceId: 'w1', userId: 'u2' } })).body.selectedUserId, 'u1');
  assert.equal((await call(get, { user: users[0], query: { workspaceId: 'w2' } })).statusCode, 403);
  const team = await call(get, { user: users[2], query: { workspaceId: 'w1', scope: 'team' } });
  assert.equal(team.statusCode, 200);
  assert.equal(team.body.groups.all.length, 2);
  assert.equal(team.body.groups.all.some(task => task.id === 't3'), false);
  assert.equal(team.body.teamSummary.some(person => person.userId === 'u1'), true);
  assert.equal((await call(get, { user: users[2], query: { workspaceId: 'w3' } })).statusCode, 200);
  await DailyPlanItem.bulkCreate([
    { id: 'personal2', userId: 'u2', title: 'Unassigned checklist item' },
    { id: 'personal2-w1', userId: 'u2', workspaceId: 'w1', title: 'Workspace One item' },
    { id: 'personal2-w3', userId: 'u2', workspaceId: 'w3', title: 'Workspace Three item' }
  ]);
  const checklist = handler('/', 'get');
  assert.equal((await call(checklist, { user: users[0], query: { userId: 'u2' } })).body.length, 0);
  assert.equal((await call(checklist, { user: users[2], query: { userId: 'u2' } })).statusCode, 400);
  assert.deepEqual((await call(checklist, { user: users[2], query: { workspaceId: 'w1', userId: 'u2' } })).body.map(item => item.id), ['personal2-w1']);
  assert.deepEqual((await call(checklist, { user: users[2], query: { workspaceId: 'w3', userId: 'u2' } })).body.map(item => item.id), ['personal2-w3']);
  assert.equal((await call(checklist, { user: users[2], query: { workspaceId: 'w2', userId: 'u2' } })).statusCode, 403);
  const unassigned = handler('/unassigned', 'get');
  assert.deepEqual((await call(unassigned, { user: users[1], query: {} })).body.map(item => item.id), ['personal2']);
  assert.deepEqual((await call(unassigned, { user: users[2], query: { userId: 'u2' } })).body, []);
  const put = handler('/tasks/:taskId/plan', 'put');
  assert.equal((await call(put, { user: users[0], params: { taskId: 't2' }, body: { workspaceId: 'w1', plannedDate: today } })).statusCode, 403);
  assert.equal((await call(put, { user: users[0], params: { taskId: 't1' }, body: { workspaceId: 'w2', plannedDate: today } })).statusCode, 403);
  assert.equal((await call(put, { user: users[0], params: { taskId: 't1' }, body: { workspaceId: 'w1', plannedDate: '2026-02-29' } })).statusCode, 400);
  assert.equal((await call(put, { user: users[0], params: { taskId: 't1' }, body: { workspaceId: 'w1', plannedDate: today } })).statusCode, 200);
  assert.equal((await Task.findByPk('t1')).plannedWorkDate, today);
  assert.equal((await call(put, { user: users[0], params: { taskId: 't1' }, body: { workspaceId: 'w1', plannedDate: null } })).statusCode, 200);
  assert.equal((await Task.findByPk('t1')).plannedWorkDate, null);
  await dailyTaskPlanMigration.up(sequelize);
  await dailyTaskPlanMigration.down(sequelize);
  assert.equal(Boolean((await sequelize.getQueryInterface().describeTable('tasks')).plannedWorkDate), false);
  await dailyTaskPlanMigration.up(sequelize);
  assert.equal(Boolean((await sequelize.getQueryInterface().describeTable('tasks')).plannedWorkDate), true);
  await sequelize.close();
  console.log('Daily plan overview edge cases passed.');
}

run().catch(error => { console.error(error); process.exitCode = 1; });
