// Isolated integration test. Always uses an in-memory SQLite database.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = '';
delete process.env.PMO_TEST_DB_PATH;

const assert = require('node:assert/strict');
const express = require('express');
const { randomUUID } = require('node:crypto');
const jwt = require('jsonwebtoken');
const models = require('../models/index');
const { getBriefing } = require('../services/leadershipBriefing');
const billing = require('../services/billing');
const { JWT_SECRET } = require('../middleware/auth');

const month = '2026-10';
const now = new Date('2026-10-29T10:00:00Z');
const id = () => randomUUID();

async function main() {
  await models.sequelize.sync({ force: true });
  const users = [
    ['leader', 'leadership'], ['leader2', 'leadership'], ['manager', 'manager'],
    ['pmo', 'pmo'], ['member', 'user'], ['outsider', 'leadership']
  ];
  await models.User.bulkCreate(users.map(([userId, role]) => ({ id: userId, name: userId, email: `${userId}@example.test`, password_hash: 'test-only', role, status: 'active', weeklyCapacityHours: 45 })));
  const workspaceId = id();
  const privateId = id();
  await models.Workspace.bulkCreate([
    { id: workspaceId, name: 'Visible workspace', workspace_code: 'BRIEF-ONE', status: 'active', created_by: 'manager' },
    { id: privateId, name: 'Private workspace', workspace_code: 'BRIEF-TWO', status: 'active', created_by: 'outsider' }
  ]);
  await models.WorkspaceMember.bulkCreate(['leader', 'leader2', 'manager', 'pmo', 'member'].map(user_id => ({ workspace_id: workspaceId, user_id, status: 'active' })).concat([{ workspace_id: privateId, user_id: 'outsider', status: 'active' }]));
  await models.Project.bulkCreate([
    { id: 'brief-p1', name: 'Visible project', code: 'BRIEF-P1', status: 'Active', workspace_id: workspaceId, managerId: 'manager', startDate: '2026-10-01' },
    { id: 'brief-p2', name: 'No budget', code: 'BRIEF-P2', status: 'Active', workspace_id: workspaceId, managerId: 'manager' },
    { id: 'brief-private', name: 'Secret project', code: 'BRIEF-PRIVATE', status: 'Active', workspace_id: privateId, managerId: 'outsider' }
  ]);
  await models.BudgetAllocation.create({ id: 'brief-budget', projectId: 'brief-p1', total: 1000 });
  await models.ExtraExpenditure.create({ projectId: 'brief-p1', spendDate: '2026-10-10', category: 'Other', description: 'Approved project spend', amountPaise: 80000, postedById: 'manager' });
  await models.ChangeRequest.bulkCreate([
    { id: 'brief-change', projectId: 'brief-p1', title: 'Review scope', status: 'Pending Review', submittedById: 'manager', reviewerId: 'leader', reviewerRole: 'Leadership', reviewDueDate: '2026-10-28', costImpact: 100 },
    { id: 'brief-self', projectId: 'brief-p1', title: 'Self submitted', status: 'Pending Review', submittedById: 'leader', reviewerId: 'leader', reviewerRole: 'Leadership' },
    { id: 'brief-reassigned', projectId: 'brief-p1', title: 'Another reviewer', status: 'Pending Review', submittedById: 'manager', reviewerId: 'leader2', reviewerRole: 'Leadership' },
    { id: 'brief-approved', projectId: 'brief-p1', title: 'Already approved', status: 'Approved', submittedById: 'manager', reviewerId: 'leader', reviewerRole: 'Leadership' },
    { id: 'brief-private-change', projectId: 'brief-private', title: 'Secret decision', status: 'Pending Review', submittedById: 'outsider', reviewerId: 'leader', reviewerRole: 'Leadership' }
  ]);
  const expense = fields => ({ id: id(), claimNumber: `BRIEF-${id().slice(0, 8)}`, workspaceId, projectId: 'brief-p1', claimantId: 'member', claimantRole: 'user', title: 'Travel claim', category: 'TRAVEL', amountPaise: 1200, spendDate: '2026-10-12', merchantName: 'Rail', requiredApproverRole: 'leadership', status: 'PENDING_LEADERSHIP_APPROVAL', ...fields });
  const reviewClaim = expense({});
  await models.ExpenseClaim.bulkCreate([reviewClaim, expense({ claimantId: 'leader', claimantRole: 'leadership', title: 'Own claim' }), expense({ projectId: 'brief-p2', status: 'APPROVED', title: 'Closed claim' })]);
  const leave = await models.LeaveRequest.create({ workspaceId, userId: 'member', reviewerId: 'leader', startDate: '2026-10-30', endDate: '2026-10-30', dayPart: 'AM' });
  await models.LeaveRequest.create({ workspaceId, userId: 'member', reviewerId: 'leader2', startDate: '2026-10-31', endDate: '2026-10-31' });
  await models.PmoReport.bulkCreate([
    { id: 'brief-report-old', workspace_id: workspaceId, periodStart: '2026-10-19', periodEnd: '2026-10-25', generatedAt: new Date('2026-10-25'), status: 'Draft', snapshot: {} },
    { id: 'brief-report-new', workspace_id: workspaceId, periodStart: '2026-10-19', periodEnd: '2026-10-25', generatedAt: new Date('2026-10-26'), status: 'Draft', snapshot: {} },
    { id: 'brief-report-approved', workspace_id: workspaceId, periodStart: '2026-10-12', periodEnd: '2026-10-18', generatedAt: new Date('2026-10-19'), status: 'Approved', snapshot: {} },
    { id: 'brief-report-private', workspace_id: privateId, periodStart: '2026-10-19', periodEnd: '2026-10-25', generatedAt: new Date('2026-10-26'), status: 'Draft', snapshot: {} }
  ]);

  const app = express();
  app.use('/api/leadership', require('../routes/leadership'));
  app.use('/api/pmo', require('../routes/pmo-dashboard'));
  app.use('/api/pmo', require('../routes/pmo'));
  app.use('/api/leave', require('../routes/leave-planning'));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const root = `http://127.0.0.1:${server.address().port}/api/leadership/briefing`;
  const request = async (userId, query = `workspaceId=${workspaceId}&month=${month}`) => {
    const response = await fetch(`${root}?${query}`, { headers: { Authorization: `Bearer ${jwt.sign({ id: userId }, JWT_SECRET)}` } });
    return { status: response.status, body: await response.json() };
  };
  const read = async (userId, path) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api${path}`, { headers: { Authorization: `Bearer ${jwt.sign({ id: userId }, JWT_SECRET)}` } });
    return { status: response.status, body: await response.json() };
  };
  try {
    assert.equal((await fetch(root)).status, 401, 'anonymous briefing request is denied');
    for (const role of ['manager', 'pmo', 'member', 'outsider']) assert.equal((await request(role)).status, 403, `${role} denied`);
    assert.equal((await read('leader', `/pmo/dashboard?workspaceId=${workspaceId}`)).status, 403, 'PMO dashboard remains PMO-only');
    assert.equal((await request('leader', `workspaceId=${privateId}&month=${month}`)).status, 403);
    assert.equal((await request('leader', `workspaceId=${id()}&month=${month}`)).status, 404);
    assert.equal((await request('leader', `month=${month}`)).status, 400);
    assert.equal((await request('leader', `workspaceId=${workspaceId}&month=2026-13`)).status, 400);
    assert.equal((await request('leader', `workspaceId=${workspaceId}&month=2026-00`)).status, 400);

    const beforeWrites = [await models.Notification.count(), await models.AuditLog.count()];
    const { status, body } = await request('leader');
    assert.equal(status, 200);
    assert.equal(body.workspace.id, workspaceId);
    assert.equal(body.month, month);
    assert.ok(body.asOf);
    assert.deepEqual(body.decisions.map(item => item.key).sort(), ['change:brief-change', `expense:${reviewClaim.id}`, `leave:${leave.id}`, 'report:brief-report-new'].sort());
    assert.equal(body.decisions[0].key, 'change:brief-change', 'overdue decision is first');
    assert.equal(body.counts.decisions, 4);
    assert.ok(body.decisions.every(item => Object.hasOwn(item, 'dueDate') && (item.impactPaise != null || item.impact)), 'every decision has due date and impact fields');
    assert.ok(body.decisions.find(item => item.type === 'leave').href.includes(`leaveRequestId=${leave.id}`));
    assert.ok(body.decisions.find(item => item.type === 'report').href.includes('reportId=brief-report-new'));
    const leaveScreen = await read('leader', `/leave?workspaceId=${workspaceId}&month=${month}`);
    assert.equal(leaveScreen.status, 200);
    assert.ok(leaveScreen.body.review.some(item => item.id === leave.id), 'linked leave is in the assigned reviewer screen');
    assert.equal((await read('leader', `/pmo/workspaces/${workspaceId}/reports/brief-report-new`)).status, 200, 'linked report opens in Board Review');
    assert.equal((await read('leader', `/pmo/workspaces/${workspaceId}/reports/brief-report-private`)).status, 404, 'foreign report cannot be opened through current workspace');
    assert.ok(!JSON.stringify(body).includes('Secret project'));
    assert.ok(body.portfolio.find(item => item.projectId === 'brief-p2').deliveryStatus === 'Needs forecast');
    assert.ok(body.portfolio.find(item => item.projectId === 'brief-p2').budgetPaise === 0);
    assert.ok(body.portfolio.every(item => !Object.hasOwn(item, 'health')), 'default project health is not presented as measured health');
    assert.equal(body.counts.budgetAlerts, 1, '80 percent is included');
    assert.equal(body.portfolio.find(item => item.projectId === 'brief-p1').actualPaise, 80000, 'budget alert is at the exact threshold');
    await models.ExtraExpenditure.update({ amountPaise: 79999 }, { where: { projectId: 'brief-p1' } });
    assert.equal((await getBriefing(await models.User.findByPk('leader'), workspaceId, month, now)).counts.budgetAlerts, 0, 'one paise below 80 percent is excluded');
    await models.ExtraExpenditure.update({ amountPaise: 80000 }, { where: { projectId: 'brief-p1' } });
    assert.equal(body.counts.monthlyCostPaise, 81200);
    const source = await billing.portfolio(await models.User.findByPk('leader'), workspaceId, month);
    assert.equal(body.counts.monthlyCostPaise, source.projects.reduce((sum, project) => sum + project.monthly.actualPaise, 0));
    assert.deepEqual([await models.Notification.count(), await models.AuditLog.count()], beforeWrites, 'read creates no notifications or audit writes');
    const anotherLeader = await request('leader2');
    assert.equal(anotherLeader.status, 200);
    assert.ok(anotherLeader.body.decisions.some(item => item.key === 'change:brief-reassigned'), 'reassigned change appears for its current reviewer');
    assert.ok(!anotherLeader.body.decisions.some(item => item.key === 'change:brief-change' || item.key === `leave:${leave.id}`), 'assigned decisions are private to their reviewer');

    const allocation = await models.BillingAllocation.create({ projectId: 'brief-p1', workspaceId, userId: 'member', month, status: 'CONFIRMED', dailyHours: { '2026-10-26': 9 }, termsId: id(), levelCode: 'A', wbsCode: 'TEST-WBS', costRatePaise: 50000, netRatePaise: 70000, updatedById: 'manager', confirmedById: 'manager', confirmedAt: now });
    const booked = await getBriefing(await models.User.findByPk('leader'), workspaceId, month, now);
    assert.equal(booked.counts.monthlyCostPaise, 531200, 'nine booked hours add 450000 paise');
    assert.equal(booked.portfolio.find(item => item.projectId === 'brief-p1').monthlyBookedLaborPaise, 450000);
    const pending = await models.LeaveRequest.create({ workspaceId, userId: 'member', reviewerId: 'leader', startDate: '2026-10-26', endDate: '2026-10-26', status: 'PENDING' });
    assert.equal((await getBriefing(await models.User.findByPk('leader'), workspaceId, month, now)).counts.monthlyCostPaise, 531200, 'pending leave does not reduce booking cost');
    await pending.update({ status: 'CONFIRMED' });
    const reduced = await getBriefing(await models.User.findByPk('leader'), workspaceId, month, now);
    assert.equal(reduced.counts.monthlyCostPaise, 81200, 'approved leave removes ineffective booked cost');
    assert.ok(reduced.watch.some(item => item.type === 'booking' && item.projectId === 'brief-p1'));
    await allocation.update({ dailyHours: { '2026-10-26': 9, '2026-10-27': 9 } });
    await models.LeaveRequest.create({ workspaceId, userId: 'member', reviewerId: 'leader', startDate: '2026-10-27', endDate: '2026-10-27', dayPart: 'AM', status: 'CONFIRMED' });
    const halfDay = await getBriefing(await models.User.findByPk('leader'), workspaceId, month, now);
    assert.equal(halfDay.portfolio.find(item => item.projectId === 'brief-p1').monthlyBookedLaborPaise, 225000, 'half-day leave retains 4.5 booked hours');
    await models.BillingAllocation.create({ projectId: 'brief-p2', workspaceId, userId: 'member', month, status: 'CONFIRMED', dailyHours: { '2026-10-27': 9 }, termsId: id(), levelCode: 'A', wbsCode: 'TEST-WBS-2', costRatePaise: 60000, netRatePaise: 80000, updatedById: 'manager', confirmedById: 'manager', confirmedAt: new Date(now.getTime() + 1000) });
    const overlap = await getBriefing(await models.User.findByPk('leader'), workspaceId, month, now);
    assert.equal(overlap.portfolio.find(item => item.projectId === 'brief-p2').monthlyBookedLaborPaise, 0, 'later project cannot consume hours already booked');
    assert.ok(overlap.watch.some(item => item.type === 'booking' && item.projectId === 'brief-p2'));
    await models.BillingAllocation.create({ projectId: 'brief-p1', workspaceId, userId: 'member', month: '2026-11', status: 'CONFIRMED', dailyHours: { '2026-11-02': 9 }, termsId: id(), levelCode: 'A', wbsCode: 'TEST-WBS-3', costRatePaise: 50000, netRatePaise: 70000, updatedById: 'manager', confirmedById: 'manager', confirmedAt: now });
    assert.equal((await getBriefing(await models.User.findByPk('leader'), workspaceId, month, now)).counts.monthlyCostPaise, overlap.counts.monthlyCostPaise, 'future booking does not enter October cost');
    await allocation.update({ status: 'DRAFT' });
    const reopened = await getBriefing(await models.User.findByPk('leader'), workspaceId, month, now);
    assert.equal(reopened.portfolio.find(item => item.projectId === 'brief-p1').monthlyBookedLaborPaise, 0, 'reopening removes this project booking cost');
    assert.equal(reopened.portfolio.find(item => item.projectId === 'brief-p2').monthlyBookedLaborPaise, 270000, 'the other project can use the released half-day');
    await models.WorkspaceHoliday.create({ workspaceId, date: '2026-10-27', name: 'Workspace holiday', createdById: 'manager' });
    const holiday = await getBriefing(await models.User.findByPk('leader'), workspaceId, month, now);
    assert.equal(holiday.portfolio.find(item => item.projectId === 'brief-p2').monthlyBookedLaborPaise, 0, 'holiday removes booked cost');
    await models.PmoReport.create({ id: 'brief-report-final', workspace_id: workspaceId, periodStart: '2026-10-19', periodEnd: '2026-10-25', generatedAt: new Date('2026-10-27'), status: 'Approved', snapshot: {} });
    const final = await getBriefing(await models.User.findByPk('leader'), workspaceId, month, now);
    assert.ok(!final.decisions.some(item => item.type === 'report'), 'latest signed report closes its period');
    assert.equal((await getBriefing(await models.User.findByPk('leader'), workspaceId, '2026-11', now)).counts.monthlyCostPaise, 450000, 'future booking appears when its own month is selected');

    await allocation.update({ status: 'CONFIRMED', dailyHours: { '2026-10-28': 9 }, confirmedAt: now });
    const beforeApproval = await getBriefing(await models.User.findByPk('leader'), workspaceId, month, now);
    assert.equal(beforeApproval.portfolio.find(item => item.projectId === 'brief-p1').monthlyBookedLaborPaise, 450000);
    const task = await models.Task.create({ id: 'brief-time-task', projectId: 'brief-p1', title: 'Approved work', status: 'In Progress', assigneeId: 'member' });
    const entry = await models.TimeEntry.create({ workspace_id: workspaceId, task_id: task.id, user_id: 'member', entry_date: '2026-10-28', hours: 3 });
    await models.BillingTimeCharge.create({ timeEntryId: entry.id, projectId: 'brief-p1', termsId: id(), userId: 'member', levelCode: 'A', wbsCode: 'TEST-WBS', hours: 3,
      listRatePaise: 60000, discountBps: 0, billRatePaise: 60000, costRatePaise: 60000, billAmountPaise: 180000, costAmountPaise: 180000,
      approvedById: 'manager', approvedAt: now });
    const partial = await getBriefing(await models.User.findByPk('leader'), workspaceId, month, now);
    const partialProject = partial.portfolio.find(item => item.projectId === 'brief-p1');
    assert.equal(partialProject.monthlyBookedLaborPaise, 300000, 'three approved hours replace three booked hours');
    assert.equal(partialProject.monthlyApprovedLaborPaise, 180000, 'approved hours retain their own rate snapshot');
    assert.equal(partial.counts.monthlyCostPaise, (await billing.portfolio(await models.User.findByPk('leader'), workspaceId, month)).projects.reduce((sum, row) => sum + row.monthly.actualPaise, 0));

    await models.WorkspaceMember.create({ workspace_id: privateId, user_id: 'member', status: 'active' });
    await models.BillingAllocation.create({ projectId: 'brief-private', workspaceId: privateId, userId: 'member', month, status: 'CONFIRMED', dailyHours: { '2026-10-28': 9 },
      termsId: id(), levelCode: 'A', wbsCode: 'PRIVATE-WBS', costRatePaise: 90000, netRatePaise: 90000, updatedById: 'outsider', confirmedById: 'outsider', confirmedAt: new Date(now.getTime() - 1000) });
    const crossWorkspace = await getBriefing(await models.User.findByPk('leader'), workspaceId, month, now);
    assert.equal(crossWorkspace.portfolio.find(item => item.projectId === 'brief-p1').monthlyBookedLaborPaise, 0, 'other workspace booking consumes the same person capacity');
    assert.equal(crossWorkspace.portfolio.find(item => item.projectId === 'brief-p1').monthlyApprovedLaborPaise, 180000, 'approved time remains after later capacity conflict');
    assert.ok(crossWorkspace.watch.some(item => item.type === 'booking' && item.projectId === 'brief-p1'));
    assert.ok(!JSON.stringify(crossWorkspace).includes('Secret project') && !JSON.stringify(crossWorkspace).includes('PRIVATE-WBS'), 'other workspace details stay private');

    await models.ChangeRequest.update({ status: 'Approved' }, { where: { id: 'brief-change' } });
    await leave.update({ status: 'CANCELLED' });
    await models.ExpenseClaim.update({ status: 'APPROVED' }, { where: { id: reviewClaim.id } });
    assert.equal((await getBriefing(await models.User.findByPk('leader'), workspaceId, month, now)).counts.decisions, 0, 'resolved and withdrawn decisions disappear');
    const escalatedClaim = await models.ExpenseClaim.create(expense({ status: 'ESCALATED', title: 'Escalated cost' }));
    await models.ExpenseClaim.create(expense({ status: 'PENDING_MANAGER_APPROVAL', requiredApproverRole: 'manager', title: 'Manager review' }));
    const approvalTiers = await getBriefing(await models.User.findByPk('leader'), workspaceId, month, now);
    assert.deepEqual(approvalTiers.decisions.map(item => item.key), [`expense:${escalatedClaim.id}`], 'only Leadership tier expense is actionable');
    await escalatedClaim.update({ status: 'NEEDS_INFO' });
    assert.equal((await getBriefing(await models.User.findByPk('leader'), workspaceId, month, now)).counts.decisions, 0, 'request for information leaves the approval queue');
    const emptyId = id();
    await models.Workspace.create({ id: emptyId, name: 'Empty workspace', workspace_code: 'BRIEF-EMPTY', status: 'active', created_by: 'leader' });
    await models.WorkspaceMember.create({ workspace_id: emptyId, user_id: 'leader', status: 'active' });
    const empty = await request('leader', `workspaceId=${emptyId}&month=${month}`);
    assert.equal(empty.status, 200);
    assert.equal(empty.body.counts.monthlyCostPaise, 0);
    assert.deepEqual(empty.body.portfolio, []);
    await models.Task.create({ id: 'brief-blocked-task', projectId: 'brief-p1', title: 'Blocked delivery', status: 'Blocked', assigneeId: 'member', deadline: '2026-11-10' });
    await models.Escalation.create({ id: 'brief-escalation', projectId: 'brief-p1', title: 'Client decision needed', status: 'Open', priority: 'High' });
    await models.Escalation.create({ id: 'brief-critical', projectId: 'brief-p2', title: 'Critical client decision', status: 'Open', priority: 'Critical' });
    const attention = await getBriefing(await models.User.findByPk('leader'), workspaceId, month, now);
    assert.equal(attention.portfolio.find(item => item.projectId === 'brief-p1').deliveryStatus, 'At risk');
    assert.equal(attention.watch[0].key, 'escalation:brief-critical', 'Critical escalation appears before High and Medium exceptions');
    assert.ok(attention.watch.some(item => item.key === 'delivery:brief-p1'));
    assert.ok(attention.watch.some(item => item.key === 'escalation:brief-escalation' && item.href.includes('escalationId=brief-escalation')));

    await models.PmoReport.create({ id: 'brief-old-unlisted', workspace_id: workspaceId, periodStart: '2026-08-03', periodEnd: '2026-08-09', generatedAt: new Date('2026-08-10'), status: 'Draft', snapshot: {} });
    await models.PmoReport.bulkCreate(Array.from({ length: 53 }, (_, index) => ({ id: `brief-newer-${index}`, workspace_id: workspaceId, periodStart: '2026-09-01', periodEnd: '2026-09-07', generatedAt: new Date(Date.parse('2026-09-01T00:00:00Z') + index * 86400000), status: 'Approved', snapshot: {} })));
    const reportList = await read('leader', `/pmo/workspaces/${workspaceId}/reports`);
    assert.equal(reportList.status, 200);
    assert.ok(!reportList.body.some(item => item.id === 'brief-old-unlisted'), 'old report is outside the 52-item picker');
    const historical = await getBriefing(await models.User.findByPk('leader'), workspaceId, month, now);
    assert.ok(historical.decisions.some(item => item.key === 'report:brief-old-unlisted'));
    assert.equal((await read('leader', `/pmo/workspaces/${workspaceId}/reports/brief-old-unlisted`)).status, 200, 'older linked report can still be opened directly');
    await models.WorkspaceMember.update({ status: 'inactive' }, { where: { workspace_id: workspaceId, user_id: 'leader' } });
    assert.equal((await request('leader')).status, 403, 'inactive membership cannot read the briefing');
    console.log('Leadership briefing integration checks passed.');
  } finally {
    await new Promise(resolve => server.close(resolve));
    await models.sequelize.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
