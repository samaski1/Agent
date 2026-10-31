const assert = require('node:assert/strict');
process.env.NODE_ENV = 'test';
process.env.USE_LOCAL_DB = 'true';
delete process.env.USE_POSTGRES;

const { sequelize, User, Workspace, WorkspaceMember, Project, Task, TaskDelayReport, ChangeRequest, Milestone, Notification } = require('../models/index');
const router = require('../routes/task-delay-reports');
const changeRouter = require('../routes/change-requests');
const pmoRouter = require('../routes/pmo');
const { updateTask } = require('../services/taskUpdate');
const { workspaceDate, addDays } = require('../services/dailyPlanOverview');
const migration = require('../migrations/20261017_task_delay_reports');
const dateMigration = require('../migrations/20261018_task_date_change_control');

function handler(path, method, source = router) {
  const layer = source.stack.find(item => item.route?.path === path && item.route.methods[method]);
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
  await sequelize.sync({ force: true });
  const people = [
    { id: 'owner', name: 'Owner', email: 'owner@example.test', role: 'user' },
    { id: 'other', name: 'Other', email: 'other@example.test', role: 'user' },
    { id: 'manager', name: 'Manager', email: 'manager@example.test', role: 'manager' },
    { id: 'pmo', name: 'PMO', email: 'pmo@example.test', role: 'pmo' },
    { id: 'leader', name: 'Leader', email: 'leader@example.test', role: 'leadership' }
  ];
  await User.bulkCreate(people);
  await Workspace.bulkCreate([
    { id: 'w1', name: 'One', workspace_code: 'ONE', timezone: 'America/Los_Angeles', created_by: 'pmo' },
    { id: 'w2', name: 'Two', workspace_code: 'TWO', timezone: 'Asia/Kolkata', created_by: 'pmo' }
  ]);
  await WorkspaceMember.bulkCreate(people.map(person => ({ workspace_id: 'w1', user_id: person.id })).concat([{ workspace_id: 'w2', user_id: 'other' }]));
  await Project.bulkCreate([
    { id: 'p1', name: 'One', code: 'PONE', status: 'Active', workspace_id: 'w1', managerId: 'manager', pmoId: 'pmo' },
    { id: 'p2', name: 'Two', code: 'PTWO', status: 'Active', workspace_id: 'w2' }
  ]);
  const today = workspaceDate(new Date(), 'America/Los_Angeles');
  const past = addDays(today, -1);
  const future = addDays(today, 2);
  await Task.bulkCreate([
    { id: 'overdue', projectId: 'p1', title: 'Overdue task', status: 'To Do', assigneeId: 'owner', deadline: past, due_date: past, baselineDeadline: past },
    { id: 'today', projectId: 'p1', title: 'Due today', status: 'To Do', assigneeId: 'owner', deadline: today },
    { id: 'done', projectId: 'p1', title: 'Done', status: 'Completed', assigneeId: 'owner', deadline: past },
    { id: 'no-date', projectId: 'p1', title: 'No recovery date', status: 'To Do', assigneeId: 'owner', deadline: past },
    { id: 'unbaselined', projectId: 'p1', title: 'No captured baseline', status: 'To Do', assigneeId: 'owner', deadline: past },
    { id: 'stale', projectId: 'p1', title: 'Deadline changed meanwhile', status: 'To Do', assigneeId: 'owner', deadline: past },
    { id: 'other-task', projectId: 'p1', title: 'Other task', status: 'To Do', assigneeId: 'other', deadline: past },
    { id: 'outside', projectId: 'p2', title: 'Outside task', status: 'To Do', assigneeId: 'other', deadline: past }
  ]);
  const post = handler('/tasks/:taskId', 'post');
  const payload = { reasonCode: 'dependency', description: 'Waiting for upstream API delivery.', proposedDate: future };
  const request = (user, taskId, body = payload) => ({ user, params: { taskId }, body });
  assert.equal((await call(post, request(people[1], 'overdue'))).statusCode, 403);
  assert.equal((await call(post, request(people[0], 'outside'))).statusCode, 403);
  assert.equal((await call(post, request(people[1], 'outside'))).statusCode, 409);
  assert.equal((await call(post, request(people[0], 'today'))).statusCode, 409);
  assert.equal((await call(post, request(people[0], 'done'))).statusCode, 409);
  assert.equal((await call(post, request(people[0], 'overdue', { ...payload, reasonCode: 'bogus' }))).statusCode, 400);
  assert.equal((await call(post, request(people[0], 'overdue', { ...payload, description: 'short' }))).statusCode, 400);
  assert.equal((await call(post, request(people[0], 'overdue', { ...payload, proposedDate: '2026-02-29' }))).statusCode, 400);
  assert.equal((await call(post, request(people[0], 'overdue', { ...payload, proposedDate: today }))).statusCode, 400);
  assert.equal((await call(post, request(people[0], 'overdue', { ...payload, proposedDate: null, requestType: 'date_proposal' }))).statusCode, 400);
  const created = await call(post, request(people[0], 'overdue'));
  assert.equal(created.statusCode, 201);
  assert.equal(created.body.status, 'Open');
  assert.equal((await call(post, request(people[0], 'overdue'))).statusCode, 409);
  assert.equal((await Task.findByPk('overdue')).deadline, past);
  const recipients = (await Notification.findAll({ where: { taskId: 'overdue' } })).map(notification => notification.recipientId).sort();
  assert.deepEqual(recipients, ['manager', 'pmo']);
  const mine = handler('/mine', 'get');
  assert.deepEqual((await call(mine, { user: people[0], query: { workspaceId: 'w1' } })).body.map(report => report.taskId), ['overdue']);
  assert.equal((await call(mine, { user: people[0], query: { workspaceId: 'w2' } })).statusCode, 403);
  assert.deepEqual((await call(mine, { user: people[1], query: { workspaceId: 'w1' } })).body, []);
  const list = handler('/workspaces/:workspaceId', 'get');
  assert.equal((await call(list, { user: people[0], params: { workspaceId: 'w1' } })).statusCode, 403);
  assert.equal((await call(list, { user: people[4], params: { workspaceId: 'w1' } })).body.length, 1);
  assert.equal((await call(list, { user: people[2], params: { workspaceId: 'w2' } })).statusCode, 403);
  const decision = handler('/:id/decision', 'post');
  const review = (user, status, note = 'Reviewed the recovery plan.') => ({ user, params: { id: created.body.id }, body: { status, note } });
  assert.equal((await call(decision, review(people[0], 'Date Approved'))).statusCode, 403);
  assert.equal((await call(decision, review(people[4], 'Date Approved'))).statusCode, 403);
  assert.equal((await call(decision, review(people[2], 'Date Approved', 'no'))).statusCode, 400);
  assert.equal((await call(decision, review(people[2], 'Acknowledged'))).statusCode, 200);
  assert.equal((await Task.findByPk('overdue')).deadline, past);
  assert.equal((await call(decision, review(people[2], 'More Info Requested'))).statusCode, 200);
  const reply = handler('/:id/reply', 'post');
  assert.equal((await call(reply, { user: people[1], params: { id: created.body.id }, body: { note: 'Here is the requested API dependency detail.' } })).statusCode, 403);
  assert.equal((await call(reply, { user: people[0], params: { id: created.body.id }, body: { note: 'short' } })).statusCode, 400);
  assert.equal((await call(reply, { user: people[0], params: { id: created.body.id }, body: { note: 'Here is the requested API dependency detail.' } })).statusCode, 200);
  assert.equal((await TaskDelayReport.findByPk(created.body.id)).status, 'Open');
  assert.equal((await TaskDelayReport.findByPk(created.body.id)).discussion.length, 3);
  assert.equal((await call(decision, review(people[3], 'Date Approved'))).statusCode, 200);
  const task = await Task.findByPk('overdue');
  assert.equal(task.deadline, future);
  assert.equal(task.due_date, future);
  assert.equal(task.baselineDeadline, past);
  assert.equal((await call(decision, review(people[2], 'Date Approved'))).statusCode, 409);
  assert.equal((await TaskDelayReport.findByPk(created.body.id)).status, 'Date Approved');
  const unbaselined = await call(post, request(people[0], 'unbaselined'));
  assert.equal((await call(decision, { user: people[2], params: { id: unbaselined.body.id }, body: { status: 'Date Approved', note: 'Accept the recovery date.' } })).statusCode, 200);
  assert.equal((await Task.findByPk('unbaselined')).baselineDeadline, past);
  const noDate = await call(post, request(people[0], 'no-date', { ...payload, proposedDate: null }));
  assert.equal(noDate.statusCode, 201);
  assert.equal((await call(decision, { user: people[2], params: { id: noDate.body.id }, body: { status: 'Date Approved', note: 'Cannot approve without a proposed date.' } })).statusCode, 409);
  const stale = await call(post, request(people[0], 'stale'));
  assert.equal(stale.statusCode, 201);
  await Task.update({ deadline: today }, { where: { id: 'stale' } });
  assert.equal((await call(decision, { user: people[2], params: { id: stale.body.id }, body: { status: 'Date Approved', note: 'Confirm the task deadline first.' } })).statusCode, 409);
  assert.equal((await TaskDelayReport.findByPk(stale.body.id)).status, 'Open');

  await Project.create({ id: 'governed', name: 'Governed project', code: 'GOV', status: 'Active', workspace_id: 'w1',
    managerId: 'manager', pmoId: 'pmo', endDate: today, baselineEndDate: today, baselineCapturedAt: new Date() });
  await Task.bulkCreate(['milestone-task', 'rejected-task', 'stale-milestone-task'].map(id => ({
    id, projectId: 'governed', title: id, status: 'To Do', assigneeId: 'owner', deadline: past, due_date: past, baselineDeadline: past
  })));
  await Milestone.bulkCreate(['milestone-task', 'rejected-task', 'stale-milestone-task'].map(id => ({
    id: 'milestone-' + id, projectId: 'governed', title: id, status: 'Planned', dueDate: today,
    baselineDueDate: today, taskIds: [id]
  })));
  await assert.rejects(() => updateTask('milestone-task', people[2], { deadline: future }, '127.0.0.1'), error => error.status === 409);
  const milestoneEdit = handler('/workspaces/:workspaceId/milestones/:id', 'put', pmoRouter);
  assert.equal((await call(milestoneEdit, { user: people[2], workspace: { id: 'w1' }, params: { workspaceId: 'w1', id: 'milestone-milestone-task' }, body: { dueDate: future } })).statusCode, 409);
  const changeDecision = handler('/:id/approve', 'post', changeRouter);
  const changeEdit = handler('/:id', 'put', changeRouter);
  const proposal = await call(post, request(people[0], 'milestone-task', { ...payload, requestType: 'date_proposal' }));
  assert.equal(proposal.statusCode, 201);
  const queued = await call(decision, { user: people[2], params: { id: proposal.body.id }, body: { status: 'Date Approved', note: 'Task completion would move the accepted project milestone.' } });
  assert.equal(queued.statusCode, 200);
  assert.equal(queued.body.status, 'Change Control Pending');
  assert.equal((await Task.findByPk('milestone-task')).deadline, past);
  assert.equal((await Milestone.findByPk('milestone-milestone-task')).dueDate, today);
  const change = await ChangeRequest.findByPk(queued.body.changeRequestId);
  assert.equal(change.status, 'Pending Review');
  assert.equal(change.linkedDelayReportId, proposal.body.id);
  assert.equal(change.milestoneChanges.length, 1);
  assert.equal(change.submittedById, 'manager');
  assert.equal(change.reviewerId, 'pmo');
  assert.equal((await call(decision, { user: people[2], params: { id: proposal.body.id }, body: { status: 'Date Approved', note: 'Duplicate decision must fail.' } })).statusCode, 409);
  assert.equal((await call(changeEdit, { user: people[2], params: { id: change.id }, body: { title: 'Bypass', description: 'Bypass' } })).statusCode, 409);
  assert.equal((await call(changeDecision, { user: people[0], params: { id: change.id }, body: { approved: true, rationale: 'Not authorized.' } })).statusCode, 403);
  assert.equal((await call(changeDecision, { user: people[2], params: { id: change.id }, body: { approved: true, rationale: 'Reviewing my own request is not allowed.' } })).statusCode, 403);
  assert.equal((await call(changeDecision, { user: people[3], params: { id: change.id }, body: { approved: true, rationale: 'Reviewed the milestone impact and approved the recovery plan.' } })).statusCode, 200);
  assert.equal((await Task.findByPk('milestone-task')).deadline, future);
  assert.equal((await Task.findByPk('milestone-task')).due_date, future);
  assert.equal((await Task.findByPk('milestone-task')).baselineDeadline, past);
  assert.equal((await Milestone.findByPk('milestone-milestone-task')).dueDate, future);
  assert.equal((await Milestone.findByPk('milestone-milestone-task')).baselineDueDate, today);
  assert.equal((await TaskDelayReport.findByPk(proposal.body.id)).status, 'Date Approved');
  assert.equal((await call(changeDecision, { user: people[3], params: { id: change.id }, body: { approved: true, rationale: 'Duplicate approval must fail.' } })).statusCode, 409);

  const rejected = await call(post, request(people[0], 'rejected-task'));
  const rejectedQueue = await call(decision, { user: people[3], params: { id: rejected.body.id }, body: { status: 'Date Approved', note: 'Needs formal schedule review.' } });
  assert.equal(rejectedQueue.body.status, 'Change Control Pending');
  assert.equal((await call(changeDecision, { user: people[2], params: { id: rejectedQueue.body.changeRequestId }, body: { approved: false, rationale: 'Keep the agreed milestone date.' } })).statusCode, 200);
  assert.equal((await Task.findByPk('rejected-task')).deadline, past);
  assert.equal((await Milestone.findByPk('milestone-rejected-task')).dueDate, today);
  assert.equal((await TaskDelayReport.findByPk(rejected.body.id)).status, 'Change Rejected');
  assert.equal((await call(post, request(people[0], 'rejected-task'))).statusCode, 201);

  const staleMilestone = await call(post, request(people[0], 'stale-milestone-task'));
  const staleQueue = await call(decision, { user: people[2], params: { id: staleMilestone.body.id }, body: { status: 'Date Approved', note: 'Formal review required.' } });
  await Milestone.update({ dueDate: addDays(today, 1) }, { where: { id: 'milestone-stale-milestone-task' } });
  assert.equal((await call(changeDecision, { user: people[3], params: { id: staleQueue.body.changeRequestId }, body: { approved: true, rationale: 'This now conflicts with the changed milestone.' } })).statusCode, 409);
  assert.equal((await Task.findByPk('stale-milestone-task')).deadline, past);
  assert.equal((await call(changeDecision, { user: people[3], params: { id: staleQueue.body.changeRequestId }, body: { approved: false, rationale: 'Request a fresh proposal.' } })).statusCode, 200);

  await dateMigration.up(sequelize);
  await dateMigration.down(sequelize);
  const changeColumns = await sequelize.getQueryInterface().describeTable('change_requests');
  assert.equal(Boolean(changeColumns.linkedDelayReportId), false);
  await dateMigration.up(sequelize);
  await migration.up(sequelize);
  await migration.down(sequelize);
  assert.equal((await sequelize.getQueryInterface().showAllTables()).includes('task_delay_reports'), false);
  await migration.up(sequelize);
  assert.equal((await sequelize.getQueryInterface().showAllTables()).includes('task_delay_reports'), true);
  await sequelize.close();
  console.log('Task delay report edge cases passed.');
}

run().catch(error => { console.error(error); process.exitCode = 1; });
