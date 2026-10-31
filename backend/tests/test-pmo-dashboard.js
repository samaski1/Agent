process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = '';
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const { randomUUID } = require('crypto');
const m = require('../models/index');
const { buildOperationalDashboard, buildDependencyIndex, loadOperationalData, assertNoFinancialFields } = require('../services/pmoDashboard');
const { runWorkspaceCycle } = require('../services/pmoOperations');
const { JWT_SECRET } = require('../middleware/auth');
const { dateKey, addDays } = require('../services/pmoDates');

const now = new Date('2026-10-12T06:00:00Z');
const user = (id, role, extra = {}) => ({ id, name: id, email: id + '@example.test', password_hash: 'test-only', role, weeklyCapacityHours: 40, ...extra });
const task = (id, projectId, extra = {}) => ({ id, projectId, title: id, status: 'To Do', assigneeId: 'developer', estimatedHours: 20, remainingHours: 20, plannedStart: '2026-10-12', deadline: '2026-10-16', ...extra });

async function main() {
  await m.sequelize.sync({ force: true });
  const workspaceId = randomUUID();
  await m.User.bulkCreate([user('pmo', 'pmo'), user('manager', 'manager', { available: false }), user('developer', 'user'), user('replacement', 'user'), user('leaveperson', 'user'), user('leader', 'leadership')]);
  await m.Workspace.create({ id: workspaceId, name: 'Operational', workspace_code: 'OP-TEST1', status: 'active', created_by: 'pmo', timezone: 'Asia/Kolkata' });
  await m.WorkspaceMember.bulkCreate(['pmo', 'manager', 'developer', 'replacement', 'leaveperson', 'leader'].map(user_id => ({ workspace_id: workspaceId, user_id, status: 'active' })));
  await m.Project.bulkCreate(['p1', 'p2', 'p3'].map(id => ({ id, workspace_id: workspaceId, name: id, code: id.toUpperCase(), status: 'Active', managerId: 'manager', pmoId: 'pmo', endDate: '2026-10-20', baselineEndDate: '2026-10-14', budget: 9000, spent: 2000 })));
  await m.Task.bulkCreate([
    task('a', 'p1'), task('b', 'p2'), task('c', 'p3'),
    task('leave-overlap', 'p1', { assigneeId: 'leaveperson', estimatedHours: 32, remainingHours: 32 }),
    task('critical', 'p1', { status: 'Blocked', blocked_cause: 'client', deadline: '2026-10-05', remainingHours: 4 }),
    task('downstream', 'p1', { dependsOn: ['critical'], remainingHours: 2 }),
    task('complete', 'p1', { status: 'Completed', deadline: '2026-10-08', completedAt: new Date('2026-10-09T06:00:00Z'), startedAt: new Date('2026-10-01T06:00:00Z') })
  ]);
  await m.OrgLeave.create({ user_id: 'leaveperson', email_lower: 'leaveperson@example.test', start_date: '2026-10-12', end_date: '2026-10-13', imported_at: now });
  await m.Milestone.create({ id: 'milestone', projectId: 'p1', title: 'Critical release', status: 'Planned', dueDate: '2026-10-08', taskIds: ['critical'] });
  await m.TaskReviewEvent.bulkCreate([
    { task_id: 'complete', project_id: 'p1', event_type: 'status_change', from_status: 'In Progress', to_status: 'Blocked', blocked_cause: 'client', occurred_at: new Date('2026-10-05T06:00:00Z') },
    { task_id: 'complete', project_id: 'p1', event_type: 'status_change', from_status: 'Blocked', to_status: 'In Progress', blocked_cause: 'client', occurred_at: new Date('2026-10-07T06:00:00Z') }
  ]);
  const data = await loadOperationalData({ id: 'pmo', role: 'pmo' }, workspaceId, now);
  const snapshot = buildOperationalDashboard(data, { now });
  assertNoFinancialFields(snapshot);
  assert.equal(snapshot.workloadHeatmap.people.find(person => person.id === 'developer').weeks[0].tier, 'OVERLOADED', 'Three projects sum into one capacity collision');
  assert.equal(snapshot.workloadHeatmap.people.find(person => person.id === 'leaveperson').weeks[0].availableHours, 24, 'Recorded leave reduces weekly capacity');
  assert.equal(snapshot.projectsStatus.find(project => project.id === 'p1').deliveryStatus, 'DELAYED', 'Critical milestone overrides apparent task completion');
  assert.equal(snapshot.bottlenecks.roots.find(item => item.taskId === 'critical').downstreamBlocked, 1, 'Dependency blast radius is counted');
  assert.equal(snapshot.teamPerformance.find(person => person.userId === 'developer').onTimeRate, 100, 'Client-blocked days are excluded from on-time penalty');
  const overloadedHistory = { ...data, tasks: [...data.tasks, ...['late1', 'late2', 'late3'].map(id => ({ ...task(id, 'p1'), status: 'Completed', deadline: '2026-10-08', completedAt: new Date('2026-10-11T06:00:00Z') }))] };
  assert.equal(buildOperationalDashboard(overloadedHistory, { now }).teamPerformance.find(person => person.userId === 'developer').status, 'CAPACITY_OVERLOAD_IMPACT', 'Low on-time rate under overload is treated as a capacity problem');
  assert.ok(snapshot.overviewKpis.overdueTasks > 0);
  const graph = buildDependencyIndex([{ id: 'x', dependsOn: ['z'] }, { id: 'y', dependsOn: ['x'] }, { id: 'z', dependsOn: ['y'] }], []);
  assert.equal(graph.cycles.size, 3, 'Cycle detection terminates and marks every member');
  await m.PmoPolicy.create({ workspace_id: workspaceId, enabled: true, reminderHours: 24, escalationHours: 48 });
  await runWorkspaceCycle(workspaceId, now);
  const fastTracked = await m.PmoAction.findOne({ where: { taskId: 'critical', rule: 'overdue' } });
  assert.equal(fastTracked.escalationStage, 3, 'Unavailable manager fast-tracks a day-seven overdue task to PMO');
  assert.equal(fastTracked.evidence.fastTrackedManagerUnavailable, true);
  await m.User.update({ available: true }, { where: { id: 'manager' } });
  await m.Task.bulkCreate([
    task('staged', 'p2', { deadline: '2026-10-07' }),
    task('upstream-done', 'p2', { status: 'Completed', completedAt: now }),
    task('ready-after-upstream', 'p2', { status: 'Blocked', blocked_cause: 'dependency', dependsOn: ['upstream-done'], deadline: '2026-10-20' })
  ]);
  await runWorkspaceCycle(workspaceId, now);
  assert.equal((await m.PmoAction.findOne({ where: { taskId: 'staged', rule: 'overdue' } })).escalationStage, 1, 'Day-five reminder reaches assignee');
  assert.equal((await m.Task.findByPk('ready-after-upstream')).status, 'To Do', 'Completed prerequisite releases blocked task');
  assert.equal(await m.AuditLog.count({ where: { actionType: 'AUTO_RESOLVED_UPSTREAM_CLEARED' } }), 1);
  await runWorkspaceCycle(workspaceId, new Date('2026-10-14T06:00:00Z'));
  assert.equal((await m.PmoAction.findOne({ where: { taskId: 'staged', rule: 'overdue' } })).escalationStage, 2, 'Day-seven escalation reaches manager');
  await runWorkspaceCycle(workspaceId, new Date('2026-10-16T06:00:00Z'));
  assert.equal((await m.PmoAction.findOne({ where: { taskId: 'staged', rule: 'overdue' } })).escalationStage, 3, 'Day-nine escalation reaches PMO');
  const app = express(); app.use(express.json()); app.use('/api/pmo', require('../routes/pmo-dashboard')); app.use('/api/pmo', require('../routes/pmo'));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  const request = async (route, actor = 'pmo', method = 'GET', body) => {
    const response = await fetch(base + route, { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + jwt.sign({ id: actor }, JWT_SECRET) }, body: body && JSON.stringify(body) });
    return { status: response.status, body: await response.json() };
  };
  try {
    const forbidden = await request('/api/pmo/dashboard', 'manager');
    assert.equal(forbidden.status, 403, 'Only PMO may use the operational dashboard');
    const response = await request('/api/pmo/dashboard?workspaceId=' + workspaceId);
    assert.equal(response.status, 200);
    assertNoFinancialFields(response.body);
    const legacy = await request('/api/pmo/workspaces/' + workspaceId + '/reports');
    assert.equal(legacy.status, 200);
    assertNoFinancialFields(legacy.body);
    const currentAction = await m.PmoAction.findByPk(fastTracked.id);
    const version = currentAction.updatedAt.toISOString();
    const requestId = randomUUID();
    const command = { actionId: fastTracked.id, taskId: 'critical', type: 'escalate-leadership', reason: 'Client delay requires leadership decision.', expectedStatus: currentAction.status, expectedUpdatedAt: version, requestId };
    assert.equal((await request('/api/pmo/actions/execute-recovery', 'pmo', 'POST', command)).status, 200);
    assert.equal((await request('/api/pmo/actions/execute-recovery', 'pmo', 'POST', command)).body.alreadyApplied, true, 'Retry is idempotent');
    assert.equal((await request('/api/pmo/actions/execute-recovery', 'pmo', 'POST', { ...command, reason: 'Different action text must be rejected.' })).status, 409, 'Reused request ID with changed payload conflicts');
    assert.equal((await request('/api/pmo/actions/execute-recovery', 'pmo', 'POST', { ...command, requestId: randomUUID() })).status, 409, 'Stale second PMO action conflicts');
    assert.equal((await m.PmoAction.findByPk(fastTracked.id)).escalationStage, 4);
    assert.equal(await m.AuditLog.count({ where: { actionType: 'PMO_RECOVERY_ESCALATE_LEADERSHIP' } }), 1);
    const future = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    await m.Task.create(task('parallel', 'p2', { plannedStart: future, deadline: future, remainingHours: 3 }));
    const parallel = await m.Task.findByPk('parallel');
    const parallelCommand = { taskId: parallel.id, type: 'start-parallel-work', expectedStatus: parallel.status, expectedUpdatedAt: parallel.updatedAt.toISOString(), reason: 'Begin independent work while the blocker is reviewed.', requestId: randomUUID() };
    assert.equal((await request('/api/pmo/actions/execute-recovery', 'pmo', 'POST', parallelCommand)).status, 200, 'PMO can bring forward independent work with an audit trail');
    assert.equal((await request('/api/pmo/actions/execute-recovery', 'pmo', 'POST', { ...parallelCommand, requestId: randomUUID() })).status, 409, 'Stale parallel-work command cannot execute twice');
    const skill = await m.Skill.create({ name: 'Backend' });
    await m.User.update({ skills: ['Backend'] }, { where: { id: 'replacement' } });
    let nextWorkday = dateKey();
    while ([0, 6].includes(new Date(nextWorkday).getUTCDay())) nextWorkday = addDays(nextWorkday, 1);
    await m.Task.bulkCreate(['collision1', 'collision2', 'collision3'].map((id, index) => task(id, ['p1', 'p2', 'p3'][index], { plannedStart: nextWorkday, deadline: nextWorkday })));
    await m.TaskSkill.bulkCreate(['collision1', 'collision2', 'collision3'].map(task_id => ({ task_id, skill_id: skill.id })));
    for (const id of ['collision1', 'collision2']) {
      const current = await m.Task.findByPk(id);
      const command = { taskId: id, type: 'rebalance', targetUserId: 'replacement', expectedStatus: current.status, expectedUpdatedAt: current.updatedAt.toISOString(), reason: 'Move work to the matching available specialist.', requestId: randomUUID() };
      assert.equal((await request('/api/pmo/actions/execute-recovery', 'pmo', 'POST', command)).status, 200, 'Safe capacity reassignment applies');
    }
    const third = await m.Task.findByPk('collision3');
    const collision = { taskId: third.id, type: 'rebalance', targetUserId: 'replacement', expectedStatus: third.status, expectedUpdatedAt: third.updatedAt.toISOString(), reason: 'Move work to the matching available specialist.', requestId: randomUUID() };
    assert.equal((await request('/api/pmo/actions/execute-recovery', 'pmo', 'POST', collision)).status, 409, 'Third concurrent project cannot double-book the replacement');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
  console.log('PMO dashboard tests passed.');
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => m.sequelize.close());
