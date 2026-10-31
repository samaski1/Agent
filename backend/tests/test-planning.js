// Disposable database only. No live organizational records are written.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = '';
delete process.env.PMO_TEST_DB_PATH;
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const { randomUUID } = require('crypto');
const m = require('../models/index');
const { buildPlan } = require('../services/pmoPlanning');
let checks = 0;
const check = (value, message) => { assert.ok(value, message); checks++; };
const now = new Date('2026-10-05T06:00:00Z');
const person = { id: 'member', name: 'Member', weeklyCapacityHours: 40, unavailableDates: [], available: true };
const task = (id, overrides = {}) => ({ id, projectId: 'p', title: id, assigneeId: 'member', status: 'To Do', remainingHours: 8, ...overrides });
const plan = (tasks, users = [person], deps = [], projects = [{ id: 'p', baselineEndDate: '2026-10-05' }], date = now) => buildPlan(projects, tasks, deps, users, date);
async function main() {
  const weekday = plan([task('a', { remainingHours: 16 })]);
  check(weekday.tasks[0].forecastFinish === '2026-10-06' && weekday.projects[0].varianceDays === 1, 'Effort, weekday capacity and baseline variance');
  check(plan([task('a')], [person], [], undefined, new Date('2026-10-10T06:00:00Z')).tasks[0].forecastFinish === '2026-10-12', 'Weekend start skips to Monday');
  check(plan([task('a')], [{ ...person, unavailableDates: ['2026-10-05'] }]).tasks[0].forecastFinish === '2026-10-06', 'Leave excludes allocation');
  const shared = plan([task('a'), task('b')]);
  check(new Set(shared.tasks.map(t => t.forecastFinish)).size === 2 && shared.capacity[0].allocatedHours === 16, 'Independent tasks share one persons capacity');
  const dependent = plan([task('a'), task('b', { assigneeId: 'other' })], [person, { ...person, id: 'other' }], [{ fromTaskId: 'a', toTaskId: 'b', status: 'Active' }]);
  check(dependent.tasks.find(t => t.id === 'b').forecastFinish === '2026-10-06', 'Different owners cannot schedule a full day of work before the prerequisite finishes');
  for (const overrides of [{ weeklyCapacityHours: 0 }, { available: false }]) check(!plan([task('a')], [{ ...person, ...overrides }]).tasks[0].forecastFinish, 'Unavailable capacity produces no invented date');
  const fractional = plan([task('a')], [{ ...person, weeklyCapacityHours: 37.5 }]);
  check(fractional.tasks[0].forecastFinish === '2026-10-06' && fractional.capacity[0].availableHours === 37.5, 'Fractional weekly hours are honored');
  const missing = plan([task('a', { remainingHours: null, estimatedHours: 0 })]);
  check(!missing.tasks[0].forecastFinish && missing.tasks[0].remainingHours === null && missing.capacity[0].missingEffortTasks === 1, 'Missing effort is visible instead of an immediate finish');
  check(plan([task('a', { remainingHours: 0 })]).tasks[0].remainingHours === 0, 'Explicit zero remaining effort is retained');
  check(!plan([task('a', { plannedStart: 'bad-date' })]).tasks[0].forecastFinish, 'Invalid legacy start date cannot crash or invent a forecast');
  check(!plan([task('a', { status: 'Paused' })]).tasks[0].forecastFinish, 'Paused task requires a resume date');
  check(plan([task('a', { status: 'Blocked', plannedStart: '2026-10-07' })]).tasks[0].forecastFinish === '2026-10-07', 'Expected unblock date is an explicit forecast assumption');
  check(!plan([task('a', { dependsOn: ['missing'] })]).tasks[0].forecastFinish, 'Missing prerequisite is visible');
  check(!plan([task('a')], [person], [{ fromTaskId:'deleted-task', toTaskId:'a', status:'Active' }]).tasks[0].forecastFinish, 'A broken dependency record cannot be silently ignored');
  check(plan([task('a'), task('b')], [person], [{ fromTaskId: 'a', toTaskId: 'b', status: 'Active' }, { fromTaskId: 'b', toTaskId: 'a', status: 'Active' }]).cycles.length === 2, 'Cycle detection');
  const closed = plan([task('a')], [person], [], [{ id: 'p', status: 'Archived' }]);
  check(closed.capacity[0].allocatedHours === 0 && closed.capacity[0].outstandingHours === 0, 'Closed projects do not consume future capacity');
  check(plan([task('a', { remainingHours: 100000 })]).tasks[0].forecastFinish === null, 'Finite horizon produces an unknown finish');
  check(plan([task('a', { status: 'Completed', completedAt: '2026-10-04T20:00:00Z' })]).tasks[0].forecastFinish === '2026-10-05', 'Actual completion dates use workspace timezone');
  check(plan([]).tasks.length === 0 && plan([]).capacity[0].allocatedHours === 0, 'Empty task list');

  await m.sequelize.sync({ force: true });
  for (const [id, role] of [['manager','manager'],['pmo','pmo'],['member','user'],['leader','leadership'],['outsider','manager']]) await m.User.create({ id, name: id, role, email: id + '@example.test', password_hash: 'test-only' });
  const workspace = await m.Workspace.create({ id: randomUUID(), name: 'Planning test', workspace_code: 'PLAN-TEST', created_by: 'manager' });
  for (const user_id of ['manager','pmo','member','leader']) await m.WorkspaceMember.create({ workspace_id: workspace.id, user_id, status: 'active' });
  await m.Project.create({ id: 'p', name: 'Plan', code: 'PLAN', status: 'Active', workspace_id: workspace.id, startDate: '2026-10-01', endDate: '2026-10-30', managerId: 'manager' });
  await m.Project.create({ id: 'other', name: 'Other', code: 'OTHER', status: 'Active', workspace_id: workspace.id });
  await m.Task.create(task('a', { plannedStart: '2026-10-10', deadline: '2026-10-20' }));
  await m.Task.create(task('other-task', { projectId: 'other' }));
  const app = express(); app.use(express.json());
  app.use('/api/pmo', require('../routes/pmo-dashboard')); app.use('/api/pmo', require('../routes/pmo')); app.use('/api/tasks', require('../routes/tasks'));
  const server = app.listen(0, '127.0.0.1'); await new Promise(r => server.once('listening', r));
  const base = 'http://127.0.0.1:' + server.address().port + '/api';
  const scope = '/pmo/workspaces/' + workspace.id;
  async function request(path, method = 'GET', body, user = 'manager') {
    const response = await fetch(base + path, { method, headers: { 'Content-Type':'application/json', Authorization: 'Bearer ' + jwt.sign({ id: user }, require('../middleware/auth').JWT_SECRET) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, data: await response.json() };
  }
  try {
    for (const actor of ['pmo', 'manager', 'leader']) {
      for (const endpoint of ['/planning', '/reports', '/register', '/actions', '/policy']) {
        check((await request(scope + endpoint, 'GET', null, actor)).status === 200,
          actor + ' can read ' + endpoint + ' after PMO dashboard router');
      }
    }
    check((await request('/pmo/dashboard', 'GET', null, 'pmo')).status === 200, 'PMO dashboard still loads for PMO');
    check((await request('/pmo/dashboard', 'GET', null, 'manager')).status === 403, 'PMO dashboard remains restricted to PMO');
    check((await request(scope + '/planning', 'GET', null, 'outsider')).status === 403, 'Nonmember cannot read planning');
    check((await request(scope + '/capacity/member', 'PUT', { weeklyCapacityHours: 37.5, unavailableDates: ['2026-10-12','2026-10-12'] })).status === 200, 'Capacity editor saves fractional hours');
    const member = await m.User.findByPk('member');
    check(member.weeklyCapacityHours === 37.5 && member.unavailableDates.length === 1, 'Capacity and deduplicated leave persist');
    for (const body of [{ weeklyCapacityHours: null }, { weeklyCapacityHours: '' }, { weeklyCapacityHours: true }, { weeklyCapacityHours: 81 }, { weeklyCapacityHours: 40, unavailableDates: ['2026-02-30'] }]) check((await request(scope + '/capacity/member', 'PUT', body)).status === 400, 'Reject invalid capacity or leave');
    check((await request(scope + '/capacity/member', 'PUT', { weeklyCapacityHours: 40 }, 'leader')).status === 403, 'Leadership cannot modify capacity');
    for (const [path, method, body] of [['/capacity/member','PUT',{weeklyCapacityHours:40}],['/baselines/p','POST',{note:'Unauthorized'}],['/milestones','POST',{projectId:'p',title:'Unauthorized',dueDate:'2026-10-30'}]]) check((await request(scope + path, method, body, 'member')).status === 403, 'Contributor cannot modify planning: ' + path);
    check((await request(scope + '/capacity/outsider', 'PUT', { weeklyCapacityHours: 40 })).status === 404, 'Capacity target must be an active member');
    check((await request(scope + '/baselines/p', 'POST', { note: 'Approved delivery dates' })).status === 200, 'Capture agreed baseline');
    const captured = await m.Task.findByPk('a');
    check(captured.baselineDeadline === '2026-10-20' && captured.baselineStart === '2026-10-10', 'Task commitments persisted in baseline');
    check((await request(scope + '/baselines/p', 'POST', { note: 'Replacement' })).status === 409, 'Cannot replace original baseline');
    check((await request('/tasks/a', 'PUT', { plannedStart: '2026-10-13', remainingHours: 12.5, deadline: '2026-10-22' })).status === 409, 'Direct edits cannot bypass a baselined task date approval');
    check((await request('/tasks/a', 'PUT', { plannedStart: '2026-10-13', remainingHours: 12.5, deadline: '2026-10-20' })).status === 200, 'Task plan editor saves start date and fractional effort');
    check((await m.Task.findByPk('a')).baselineDeadline === '2026-10-20', 'Original task baseline is preserved');
    check((await request('/tasks/a', 'PUT', { remainingHours: -1 })).status === 400, 'Invalid task effort rejected');
    const checkpoint = await request(scope + '/milestones', 'POST', { projectId: 'p', title: 'Acceptance', dueDate: '2026-10-22', taskIds: ['a'], status: 'Planned' });
    check(checkpoint.status === 201, 'Add milestone and link task');
    check((await request(scope + '/milestones/' + checkpoint.data.id, 'PUT', { status: 'Completed', completionEvidence: 'Validated' })).status === 409, 'Unfinished tasks block acceptance');
    check((await request(scope + '/milestones/' + checkpoint.data.id, 'PUT', { taskIds: ['other-task'] })).status === 400, 'Cannot link another projects task');
    await m.Task.update({ status: 'Cancelled' }, { where: { id: 'a' } });
    check((await request(scope + '/milestones/' + checkpoint.data.id, 'PUT', { status: 'Completed', completionEvidence: 'Validated' })).status === 409, 'Cancelled work is not treated as accepted deliverables');
    await m.Task.update({ status: 'Completed', completedAt: new Date().toISOString() }, { where: { id: 'a' } });
    check((await request(scope + '/milestones/' + checkpoint.data.id, 'PUT', { status: 'Completed', completionEvidence: '' })).status === 400, 'Acceptance requires evidence');
    check((await request(scope + '/milestones/' + checkpoint.data.id, 'PUT', { status: 'Completed', completionEvidence: 'Sponsor accepted documented test results' })).status === 200, 'Accept milestone once evidence and completed tasks are recorded');
    const accepted = await m.Milestone.findByPk(checkpoint.data.id);
    check(accepted.completedAt && accepted.completionEvidence.includes('Sponsor'), 'Acceptance persists date and evidence');
    check((await request(scope + '/milestones', 'POST', { projectId:'p', title:'Not allowed', dueDate:'2026-10-30' }, 'leader')).status === 403, 'Leadership milestones are read only');
    const createAudit = m.AuditLog.create; m.AuditLog.create = async () => { throw new Error('Simulated planning audit failure'); };
    try { check((await request(scope + '/capacity/member', 'PUT', { weeklyCapacityHours: 30 })).status === 500, 'Capacity audit failure returns a save error'); }
    finally { m.AuditLog.create = createAudit; }
    check((await m.User.findByPk('member')).weeklyCapacityHours === 37.5, 'Failed capacity transaction rolls back');
    console.log('PASS: ' + checks + ' Schedule & Capacity assertions.');
  } finally { await new Promise(r => server.close(r)); await m.sequelize.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
