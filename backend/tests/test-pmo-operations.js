// Isolated integration tests. Never connects to the organization's database.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = '';
const assert = require('node:assert/strict');
const express = require('express');
const { randomUUID } = require('crypto');
const { spawnSync } = require('child_process');
const os = require('os');
const path = require('path');
const fs = require('fs');
const m = require('../models/index');
const { runWorkspaceCycle, createReport, runAutomationTick, detectActions } = require('../services/pmoOperations');
const { buildPlan } = require('../services/pmoPlanning');
const { dateKey, validDate } = require('../services/pmoDates');
let assertions = 0;
const check = (condition, message) => { assert.ok(condition, message); assertions++; };

async function main() {
  const exceptionData = { projects: [{ id: 'forecast-p', name: 'Forecast project', status: 'Active',
    baselineEndDate: '2026-10-06', managerId: 'manager' }],
  tasks: [{ id: 'forecast-t', projectId: 'forecast-p', title: 'Heavy delivery', status: 'To Do',
    assigneeId: 'employee', deadline: '2026-10-06', estimatedHours: 100 }], dependencies: [],
  users: [{ id: 'manager', name: 'Manager', status: 'active', weeklyCapacityHours: 40 },
    { id: 'employee', name: 'Employee', status: 'active', weeklyCapacityHours: 40 }],
  milestones: [], risks: [], issues: [], assumptions: [], changes: [] };
  const exceptions = detectActions(exceptionData, { timezone: 'Asia/Kolkata' },
    new Date('2026-10-05T06:00:00Z'), { id: 'forecast-w', created_by: 'manager' });
  check(exceptions.some(action => action.rule === 'capacity' && action.ownerId === 'manager'),
    'Known work due this week beyond available capacity routes to the project manager');
  check(exceptions.some(action => action.rule === 'schedule_slip' && action.ownerId === 'manager'),
    'A forecast more than seven days beyond baseline routes to the project manager');
  await m.sequelize.sync({ force: true });
  await m.User.bulkCreate(['manager', 'employee', 'outsider', 'pmo', 'leader'].map(id => ({ id, name: id, email: id + '@example.test', password_hash: 'test-only', role: id === 'pmo' ? 'pmo' : id === 'leader' ? 'leadership' : id === 'employee' ? 'user' : 'manager' })));
  const w1 = await m.Workspace.create({ id: randomUUID(), name: 'Delivery', workspace_code: 'TEST-AAAA', status: 'active', created_by: 'manager' });
  const w2 = await m.Workspace.create({ id: randomUUID(), name: 'Private', workspace_code: 'TEST-BBBB', status: 'active', created_by: 'outsider' });
  await m.WorkspaceMember.bulkCreate(['manager', 'employee', 'leader', 'pmo'].map(user_id => ({ workspace_id: w1.id, user_id, status: 'active' })).concat([{ workspace_id: w2.id, user_id: 'outsider', status: 'active' }]));
  await m.Project.bulkCreate([{ id: 'p1', name: 'Delivery project', code: 'DEL', status: 'Active', workspace_id: w1.id, managerId: 'manager', startDate: '2026-10-01', endDate: '2026-10-30', budget: 1000, spent: 100 }, { id: 'p2', name: 'Private project', code: 'SEC', status: 'Active', workspace_id: w2.id, managerId: 'outsider' }]);
  await m.BudgetAllocation.create({ id: 'b1', projectId: 'p1', total: 1000, spent: 100 });
  const now = new Date('2026-10-05T06:00:00Z');
  await m.Task.bulkCreate([{ id: 't1', projectId: 'p1', title: 'Fix blocker', status: 'Blocked', assigneeId: 'employee', progress: 20, deadline: '2026-10-02', estimatedHours: 10, loggedHours: 2 }, { id: 't2', projectId: 'p1', title: 'Test delivery', status: 'To Do', assigneeId: 'employee', deadline: '2026-10-20', estimatedHours: 8 }, { id: 'secret', projectId: 'p2', title: 'Private work', status: 'To Do' }]);
  await m.PmoPolicy.create({ workspace_id: w1.id, reminderHours: 24, escalationHours: 48, staleDays: 3 });
  const app = express(); app.use(express.json());
  for (const route of ['pmo', 'tasks', 'projects', 'change-requests', 'dependencies', 'risks', 'budget', 'assumptions', 'issues', 'notifications', 'audit-logs', 'meetings']) app.use('/api/' + route, require('../routes/' + route));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port + '/api';
  async function request(route, method = 'GET', body, user = 'manager') {
    const response = await fetch(base + route, { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + require('jsonwebtoken').sign({ id: user }, require('../middleware/auth').JWT_SECRET) }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: response.status, data: await response.json() };
  }
  const ws = '/pmo/workspaces/' + w1.id;
  try {
    const first = await runWorkspaceCycle(w1.id, now);
    check(first.created === 2 && first.reminded === 2, 'Blocked and overdue exceptions create persisted reminders');
    const notifications = await m.Notification.count();
    const again = await runWorkspaceCycle(w1.id, now);
    check(again.created === 0 && again.reminded === 0 && await m.Notification.count() === notifications, 'Repeated scans do not duplicate reminders');
    await Promise.all([runWorkspaceCycle(w1.id, now), runWorkspaceCycle(w1.id, now)]);
    check(await m.Notification.count() === notifications, 'Concurrent scans do not duplicate reminders');
    await m.Task.update({ deadline: dateKey(now) }, { where: { id: 't2' } });
    await runWorkspaceCycle(w1.id, now);
    check(await m.Notification.count({ where: { type: 'task_due', taskId: 't2', recipientId: 'employee' } }) === 1,
      'A due-today task creates an addressed alert for its active assignee');
    await runWorkspaceCycle(w1.id, now);
    check(await m.Notification.count({ where: { type: 'task_due', taskId: 't2' } }) === 1,
      'Repeated scans do not duplicate due-today alerts');
    await m.Task.update({ assigneeId: 'manager' }, { where: { id: 't2' } });
    await runWorkspaceCycle(w1.id, now);
    check(await m.Notification.count({ where: { type: 'task_due', taskId: 't2', recipientId: 'manager' } }) === 1,
      'Same-day reassignment creates a due alert for the new assignee');
    check((await m.Notification.findOne({ where: { type: 'task_due', taskId: 't2', recipientId: 'employee' } })).resolvedAt,
      'The old assignee due action is resolved after reassignment');
    await m.Task.update({ assigneeId: 'employee' }, { where: { id: 't2' } });
    await m.Task.update({ deadline: '2026-10-20' }, { where: { id: 't2' } });
    const escalated = await runWorkspaceCycle(w1.id, new Date(now.getTime() + 49 * 3600000));
    check((await m.Notification.findOne({ where: { type: 'task_due', taskId: 't2' } })).resolvedAt,
      'A due-today action is cleared after the task date changes');
    check(escalated.escalated === 2, 'Unresolved actions escalate after configured interval');
    const escCount = await m.Escalation.count();
    await runWorkspaceCycle(w1.id, new Date(now.getTime() + 50 * 3600000));
    check(await m.Escalation.count() === escCount, 'Escalations are not duplicated');
    check((await request(ws + '/actions', 'GET', undefined, 'outsider')).status === 403, 'Non-member cannot read action inbox');
    check((await request(ws + '/policy', 'PUT', { reminderHours: 2 }, 'employee')).status === 403, 'Employee cannot change automation policy');
    check((await request(ws + '/policy', 'PUT', { reminderHours: 24, escalationHours: 12 })).status === 400, 'Policy validates reminder/escalation order');
    check((await request(ws + '/policy', 'PUT', { timezone: 'invalid-zone' })).status === 400, 'Policy validates timezone');
    const actions = await m.PmoAction.findAll({ where: { workspace_id: w1.id } });
    const action = actions.find(a => a.rule === 'blocked');
    check((await request(ws + '/actions/' + action.id + '/respond', 'POST', { note: 'Waiting for the test environment.' }, 'employee')).status === 200, 'Owner can respond with persisted evidence');
    check(await m.PmoActionEvent.count({ where: { actionId: action.id, type: 'respond' } }) === 1, 'Response history is saved');
    check((await request(ws + '/actions/' + action.id + '/snooze', 'POST', { note: 'Review tomorrow', hours: 500 }, 'employee')).status === 400, 'Postponement is bounded');
    check((await request('/tasks/secret')).status === 403, 'Direct task reads enforce workspace scope');
    check((await request('/tasks/secret', 'PUT', { title: 'tampered' })).status === 403, 'Direct task writes enforce workspace scope');
    const listed = await request('/tasks');
    check(listed.data.every(task => task.projectId === 'p1'), 'General task list is scoped');
    check((await request('/projects')).data.every(project => project.id === 'p1'), 'General project list is scoped');
    check((await request('/tasks/t2', 'PUT', { assigneeId: 'outsider' })).status === 400, 'Assignee must be a workspace member');
    check((await request('/tasks/t1', 'PUT', { status: 'Completed' }, 'employee')).status === 200, 'Kanban completion uses the persisted completion workflow');
    const completed = await m.Task.findByPk('t1');
    check(completed.progress === 100 && completed.completedAt && completed.remainingHours === 0, 'Completion records 100%, time and remaining effort');
    check(await m.TaskCompletionHistory.count() === 1, 'Completion creates history exactly once');
    await request('/tasks/t1/complete', 'POST', {}, 'employee');
    check(await m.TaskCompletionHistory.count() === 1, 'Retried completion does not duplicate history');
    check((await request('/tasks/t2/complete?simulate_failure=true', 'POST', {}, 'employee')).status === 500, 'Completion failure is surfaced');
    check((await m.Task.findByPk('t2')).status === 'To Do' && await m.TaskCompletionHistory.count() === 1, 'Failed completion rolls back task and history');
    await runWorkspaceCycle(w1.id, new Date());
    check(await m.PmoAction.count({ where: { workspace_id: w1.id, status: 'Resolved' } }) === 2, 'Cleared conditions close inbox actions automatically');
    check(await m.Escalation.count({ where: { status: 'Resolved' } }) === escCount, 'Related automated escalations close with their source');
    const dep = await request('/dependencies', 'POST', { fromTaskId: 't1', toTaskId: 't2' });
    check(dep.status === 201, 'Dependency link is saved');
    check((await request('/dependencies', 'POST', { fromTaskId: 't2', toTaskId: 't1' })).status === 400, 'Cycle creation is rejected');
    check((await request('/dependencies', 'POST', { fromTaskId: 'secret', toTaskId: 't2' })).status === 403, 'Cross-workspace dependency is rejected');
    const milestone = await request(ws + '/milestones', 'POST', { projectId: 'p1', title: 'Delivery acceptance', dueDate: '2026-10-20', taskIds: ['t2'], status: 'Planned' });
    check(milestone.status === 201, 'Milestone checkpoints and linked work are persisted');
    check((await request(ws + '/milestones/' + milestone.data.id, 'PUT', { status: 'Completed', completionEvidence: 'Accepted test evidence' })).status === 409, 'Incomplete linked work prevents milestone acceptance');
    check((await request(ws + '/milestones/' + milestone.data.id, 'PUT', { status: 'Completed' })).status === 400, 'Milestone acceptance requires evidence');
    check((await request(ws + '/milestones/' + milestone.data.id, 'PUT', { taskIds: ['secret'] })).status === 400, 'Milestones cannot link private project work');
    check((await request(ws + '/baselines/p1', 'POST', { note: 'Sponsor agreed the initial delivery plan.' })).status === 200, 'Baseline preserves agreed commitments');
    check((await request(ws + '/baselines/p1', 'POST', { note: 'Replace baseline' })).status === 409, 'Baseline cannot be silently replaced');
    check((await request('/projects/p1', 'PUT', { endDate: '2026-11-01' })).status === 409, 'Baseline commitment changes require approval');
    check((await request('/projects/p1', 'PUT', { ...(await m.Project.findByPk('p1')).toJSON(), name: 'Updated project name' })).status === 200, 'Full-record project edits preserve unchanged baseline fields');
    check((await request('/tasks/t2', 'PUT', { ...(await m.Task.findByPk('t2')).toJSON(), title: 'Updated task name' })).status === 200, 'Full-record task edits preserve unchanged dependency and baseline fields');
    const cr = await request('/change-requests', 'POST', { projectId: 'p1', title: 'Additional delivery scope', description: 'Add a delivery phase.', impactAnalysis: 'Add one delivery phase.', costImpact: 100, proposedEndDate: '2026-11-01' });
    check(cr.status === 201, 'Change request is persisted');
    check((await request('/change-requests/' + cr.data.id, 'PUT', { status: 'Approved' })).status === 400, 'Generic edits cannot bypass change authority');
    check((await request('/change-requests/' + cr.data.id + '/approve', 'POST', { approved: true, rationale: 'Agreed scope and impact' }, 'employee')).status === 403, 'Employee cannot approve changes');
    check((await request('/change-requests/' + cr.data.id + '/approve', 'POST', { approved: true, rationale: 'Sponsor approved the impact.' }, 'pmo')).status === 200, 'Independent reviewer applies approved changes');
    const changed = await m.Project.findByPk('p1');
    check(Number(changed.budget) === 1100 && changed.endDate === '2026-11-01' && changed.baselineEndDate === '2026-10-30', 'Approval applies target changes while preserving original baseline');
    check((await request('/change-requests/' + cr.data.id + '/approve', 'POST', { approved: true, rationale: 'Retry approval' }, 'pmo')).status === 409 && Number((await m.Project.findByPk('p1')).budget) === 1100, 'Approval cannot apply the same impact twice');
    check((await request('/budget/p1', 'PUT', { spent: 250 }, 'pmo')).status === 403, 'PMO cannot change financial allocations');
    check((await request('/budget/p1', 'PUT', { spent: 250 }, 'manager')).status === 400 && Number((await m.Project.findByPk('p1')).spent) === 100, 'Manual spent is preserved as legacy reference only');
    const risk = await request('/risks', 'POST', { projectId: 'p1', title: 'Delivery dependency', probability: 1, impact: 1, ownerId: 'manager', mitigation: 'Track the dependency.', reviewDate: '2026-10-09' });
    check(risk.data.score === 10, 'Risk scores consistently use the 0–10 scale');
    check((await request('/projects/p1', 'PUT', { progress: 37 })).status === 200, 'Manager sets manual progress for reports');
    check((await request('/projects/p1', 'PUT', { progress: 50 }, 'leader')).status === 403, 'Leadership cannot change manual progress');
    await request('/tasks/t2', 'PUT', { progress: 80 });
    check((await m.Project.findByPk('p1')).progress === 37, 'Task progress does not override the manually recorded project percentage');
    const report = await createReport(w1.id, 'manager', new Date(), true);
    check(report.snapshot.projects.find(p => p.id === 'p1').progress === 37, 'New report uses manual project progress rather than task averages');
    const snapshot = JSON.stringify(report.snapshot);
    check(report.snapshot.totals.spent === 0 && report.snapshot.projects.every(p => p.id === 'p1'), 'Saved report uses approved actual cost and scoped projects');
    const safeReports = await request(ws + '/reports');
    check(typeof safeReports.data[0].generatedAt === 'string' && !JSON.stringify(safeReports.data).includes('"budget"') && !JSON.stringify(safeReports.data).includes('"spent"'), 'PMO report API keeps dates while removing finance fields');
    check(safeReports.data[0].snapshot === undefined && safeReports.data[0].id === report.id, 'Report list transfers summary metadata instead of full snapshots');
    const reportDetail = await request(ws + '/reports/' + report.id);
    check(reportDetail.status === 200 && reportDetail.data.snapshot.projects.some(project => project.id === 'p1') && reportDetail.data.snapshot.totals.spent === 0, 'Manager report detail uses approved actual cost');
    check(!JSON.stringify((await request(ws + '/reports/' + report.id, 'GET', undefined, 'pmo')).data).includes('"budget"'), 'PMO report detail excludes finance fields');
    check((await request(ws + '/reports/' + report.id, 'GET', undefined, 'outsider')).status === 403, 'Non-member cannot read report detail');
    const privateReport = await createReport(w2.id, 'outsider', new Date(), true);
    check((await request(ws + '/reports/' + privateReport.id)).status === 404, 'Report detail cannot be opened through another workspace');
    check((await request(ws + '/reports/missing')).status === 404, 'Unknown report detail is not returned');
    const reportCountBeforeLeadership = await m.PmoReport.count({ where: { workspace_id: w1.id } });
    check((await request(ws + '/reports', 'POST', {}, 'leader')).status === 403 && await m.PmoReport.count({ where: { workspace_id: w1.id } }) === reportCountBeforeLeadership, 'Leadership cannot create report snapshots');
    await m.User.update({ role: 'Team Member' }, { where: { id: 'employee' } });
    check((await request(ws + '/reports', 'GET', undefined, 'employee')).status === 403 && (await request(ws + '/reports/' + report.id, 'GET', undefined, 'employee')).status === 403, 'Legacy Team Member role cannot read report list or detail');
    await m.User.update({ role: 'user' }, { where: { id: 'employee' } });
    await m.User.update({ role: 'Manager' }, { where: { id: 'manager' } });
    check((await request(ws + '/reports', 'POST', {}, 'manager')).status === 201, 'Legacy Manager role can create a report');
    await m.User.update({ role: 'manager' }, { where: { id: 'manager' } });
    check((await createReport(w1.id, null, new Date(), true)).id === report.id, 'Weekly automation produces only one draft per week');
    await m.Project.update({ name: 'Changed later' }, { where: { id: 'p1' } });
    check(JSON.stringify((await m.PmoReport.findByPk(report.id)).snapshot) === snapshot, 'Saved report is stable after live project edits');
    check((await request(ws + '/reports/' + report.id + '/sign-off', 'POST', { note: 'Reviewed delivery and outstanding decisions.' }, 'leader')).status === 200, 'Leadership can sign off a snapshot');
    check((await request('/notifications', 'GET', undefined, 'manager')).data.some(item => item.type === 'report' && item.recipientId === 'manager' && item.title === 'PMO report signed off'), 'Report creator receives the sign-off decision');
    check((await request(ws + '/reports/' + report.id + '/sign-off', 'POST', { note: 'Retry' })).status === 409, 'Report sign-off is immutable');
    check((await request(ws + '/reports', 'GET', undefined, 'employee')).status === 403, 'Leadership reports are not exposed to contributors');
    await runAutomationTick(new Date('2026-10-12T06:00:00Z'));
    check(await m.PmoReport.count({ where: { workspace_id: w1.id, periodStart: '2026-10-12' } }) === 1, 'Background tick prepares a new weekly draft without a browser');
    const users = [{ id: 'employee', name: 'Employee', weeklyCapacityHours: 40, unavailableDates: ['2026-10-06'], available: true }];
    const plan = buildPlan([{ id: 'p', endDate: '2026-10-09' }], [{ id: 'a', projectId: 'p', title: 'A', assigneeId: 'employee', status: 'To Do', estimatedHours: 16 }, { id: 'b', projectId: 'p', title: 'B', assigneeId: 'employee', status: 'To Do', estimatedHours: 8 }], [{ fromTaskId: 'a', toTaskId: 'b', status: 'Active' }], users, now);
    check(plan.tasks.find(t => t.id === 'a').forecastFinish === '2026-10-07' && plan.tasks.find(t => t.id === 'b').forecastFinish === '2026-10-08', 'Forecast respects effort, shared capacity, dependency and leave');
    check(dateKey('2026-10-04T20:00:00Z', 'Asia/Kolkata') === '2026-10-05' && !validDate('2026-02-30'), 'Date boundaries use configured timezone and reject invalid dates');
    const cycle = buildPlan([], [{ id: 'a', status: 'To Do' }, { id: 'b', status: 'To Do' }], [{ fromTaskId: 'a', toTaskId: 'b', status: 'Active' }, { fromTaskId: 'b', toTaskId: 'a', status: 'Active' }], [], now);
    check(cycle.cycles.length === 2 && cycle.tasks.every(t => !t.forecastFinish), 'Legacy cycles are surfaced without a manufactured forecast');
    const blocked = buildPlan([], [{ id: 'blocked', status: 'Blocked', assigneeId: 'employee', estimatedHours: 8 }, { id: 'old-done', status: 'Completed' }, { id: 'missing', status: 'To Do', assigneeId: 'employee', dependsOn: ['deleted-task'], estimatedHours: 8 }], [], users, now);
    check(blocked.tasks.every(task => !task.forecastFinish), 'Unresolved blockers, absent completion dates and missing prerequisites do not manufacture forecasts');
    const assumption = await request('/assumptions', 'POST', { projectId: 'p1', text: 'Environment will be available', ownerId: 'manager', targetValidationDate: '2026-10-09' });
    check((await request('/assumptions/' + assumption.data.id, 'PUT', { status: 'Validated' })).status === 400, 'Assumption decisions require validation evidence');
    check((await request('/assumptions/' + assumption.data.id, 'PUT', { status: 'Validated', validationEvidence: 'Environment readiness was verified.' })).status === 200, 'Assumption evidence is saved with its decision');
    check((await request('/tasks/t2/assign', 'POST', { candidateId: 'outsider' })).status === 400, 'Assignment endpoint cannot bypass workspace membership');
    check((await request('/tasks/candidate-suggestions', 'POST', { taskId: 'secret', candidate_ids: ['employee'] })).status === 403, 'Candidate recommendations cannot inspect inaccessible work');
    await m.Notification.create({ id: 'private-notification', projectId: 'p2', recipientId: 'outsider', title: 'Private delivery evidence' });
    check((await request('/notifications')).data.every(notification => notification.projectId !== 'p2'), 'Notification list respects workspace scope');
    check((await request('/notifications/private-notification/read', 'PUT')).status === 404, 'Private notifications cannot be marked through direct IDs');
    await m.AuditLog.create({ id: 'private-audit', userId: 'outsider', actionType: 'UPDATE_PROJECT', entity: 'Project (p2)', detail: 'Private evidence', timestamp: new Date().toISOString() });
    check((await request('/audit-logs')).data.every(log => log.id !== 'private-audit'), 'Audit trail does not expose another workspace activity');
    const zero = await request('/tasks', 'POST', { id: 'zero', projectId: 'p1', title: 'A zero-hour checkpoint', assigneeId: 'employee', estimatedHours: 0, taskType: 'QA', complexity: 'High' });
    check(zero.status === 201 && zero.data.estimatedHours === 0 && zero.data.taskType === 'QA' && zero.data.complexity === 'High', 'Task creation preserves supplied effort and classification');
    await Promise.all([runWorkspaceCycle(w1.id), request('/tasks/t2/progress', 'POST', { progress: 100, note: 'Tests passed and ready for acceptance.' }, 'employee')]);
    check((await m.Task.findByPk('t2')).status === 'Completed', '100% progress completes through the same transaction while automation runs');
    check((await request(ws + '/milestones/' + milestone.data.id, 'PUT', { status: 'Completed', dueDate: '2026-10-21', completionEvidence: 'Sponsor accepted the verified release.' })).status === 409, 'Baselined milestone date cannot change outside Change Control');
    check((await request(ws + '/milestones/' + milestone.data.id, 'PUT', { status: 'Completed', completionEvidence: 'Sponsor accepted the verified release.' })).status === 200 && (await m.Milestone.findByPk(milestone.data.id)).baselineDueDate === '2026-10-20', 'Milestone acceptance preserves its initial baseline');
    const meeting = await request('/meetings', 'POST', { workspace_id: w1.id, subject: 'Delivery review', date: '2026-10-09', startTime: '10:00', endTime: '11:00', synced: true });
    check(meeting.status === 201 && meeting.data.workspace_id === w1.id && meeting.data.synced === false, 'Meetings are saved in the workspace without claiming external booking');
    check((await request('/meetings/' + meeting.data.id, 'PUT', { subject: 'tampered' }, 'outsider')).status === 404, 'Meeting mutation enforces workspace access');
    check((await request('/meetings', 'GET', undefined, 'outsider')).data.length === 0, 'Meeting lists do not expose another workspace');
    const slaWs = await m.Workspace.create({ id: randomUUID(), name: 'SLA', workspace_code: 'TEST-SLAA', created_by: 'manager' });
    await m.WorkspaceMember.create({ workspace_id: slaWs.id, user_id: 'manager', status: 'active' });
    await m.Project.create({ id: 'sla-project', name: 'SLA project', code: 'SLA', workspace_id: slaWs.id, managerId: 'manager', status: 'Active' });
    await m.Task.create({ id: 'sla-task', projectId: 'sla-project', title: 'Due work', status: 'To Do', deadline: '2026-10-04', assigneeId: 'manager' });
    await m.PmoPolicy.create({ workspace_id: slaWs.id, reminderHours: 48, escalationHours: 72 });
    await runWorkspaceCycle(slaWs.id, now);
    await runWorkspaceCycle(slaWs.id, new Date(now.getTime() + 48 * 3600000));
    const sla = await runWorkspaceCycle(slaWs.id, new Date(now.getTime() + 4 * 86400000));
    check(sla.escalated === 1 && (await m.PmoAction.findOne({ where: { taskId: 'sla-task', rule: 'overdue' } })).escalationStage === 1, 'Day-five task reminder is recorded separately from routine follow-ups');
    await runWorkspaceCycle(slaWs.id, new Date(now.getTime() + 6 * 86400000));
    check((await m.PmoAction.findOne({ where: { taskId: 'sla-task', rule: 'overdue' } })).escalationStage === 2, 'Day-seven task escalation reaches the manager');
    const file = path.join(os.tmpdir(), 'pmo-restart-' + randomUUID() + '.sqlite');
    try {
      for (const phase of ['seed', 'verify']) {
        const child = spawnSync(process.execPath, [path.join(__dirname, 'test-pmo-restart.js'), phase], { env: { ...process.env, NODE_ENV: 'test', DATABASE_URL: '', PMO_TEST_DB_PATH: file }, encoding: 'utf8' });
        check(child.status === 0, 'Persistent state survives an actual process restart: ' + phase + '\n' + (child.error?.message || child.stderr || child.stdout || 'No child output'));
      }
    } finally { if (fs.existsSync(file)) fs.unlinkSync(file); }
    console.log('PASS: ' + assertions + ' PMO integration assertions.');
  } finally { server.close(); await m.sequelize.close(); }
}
main().catch(err => { console.error(err); process.exitCode = 1; });
