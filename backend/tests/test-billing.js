process.env.NODE_ENV = 'test';
process.env.USE_LOCAL_DB = 'true';
process.env.JWT_SECRET = 'billing-test-secret-longer-than-32-characters';
delete process.env.USE_POSTGRES;

const assert = require('node:assert/strict');
const express = require('express');
const http = require('node:http');
const jwt = require('jsonwebtoken');
const billing = require('../services/billing');
const migration = require('../migrations/20261026_billing');
const { sequelize, User, Workspace, WorkspaceMember, Project, Task, TimeEntry, ExpenseClaim, Milestone, BillingTerms, BillingTimeCharge, BilledSource, BillingPayment, BudgetAllocation, Notification } = require('../models/index');
const rejects = (call, status) => assert.rejects(call, error => error.status === status);

async function main() {
  await sequelize.sync({ force: true });
  await migration.up(sequelize);
  const people = {};
  for (const [id, role] of [['worker', 'user'], ['manager', 'manager'], ['otherManager', 'manager'], ['leader', 'leadership'], ['pmo', 'pmo']]) {
    people[id] = await User.create({ id, name: id, email: `${id}@billing.test`, role, status: 'active' });
  }
  const workspace = await Workspace.create({ name: 'Billing workspace', workspace_code: 'BILLTEST', created_by: people.pmo.id, status: 'active' });
  for (const person of Object.values(people)) await WorkspaceMember.create({ workspace_id: workspace.id, user_id: person.id, status: 'active' });
  const project = await Project.create({ id: 'bill-p1', code: 'BILL-1', name: 'Client project', status: 'In Progress', managerId: people.manager.id, workspace_id: workspace.id });
  const task = await Task.create({ id: 'bill-t1', projectId: project.id, title: 'Implementation', status: 'In Progress', assigneeId: people.worker.id });
  const entry = await TimeEntry.create({ workspace_id: workspace.id, task_id: task.id, user_id: people.worker.id, entry_date: '2026-10-20', hours: 2.5 });
  const managerEntry = await TimeEntry.create({ workspace_id: workspace.id, task_id: task.id, user_id: people.manager.id, entry_date: '2026-10-20', hours: 1 });
  const termsInput = { contractType: 'TIME_MATERIALS', contractValuePaise: 1000000, wbsCode: 'ENG-001', costCenterCode: 'IND-CONSULTING', levels: [
    { code: 'A', name: 'Analyst', userIds: [people.worker.id], listRatePaise: 100000, costRatePaise: 45000, discountBps: 2000 },
    { code: 'M', name: 'Manager', userIds: [people.manager.id], listRatePaise: 200000, costRatePaise: 80000, discountBps: 0 }
  ] };
  await rejects(billing.summary(people.worker, project.id), 403);
  await rejects(billing.summary(people.otherManager, project.id), 403);
  await rejects(billing.saveTerms(people.pmo, project.id, termsInput), 403);
  await rejects(billing.saveTerms(people.worker, project.id, termsInput), 403);
  await rejects(billing.saveTerms(people.otherManager, project.id, termsInput), 403);
  await rejects(billing.saveTerms(people.manager, project.id, { ...termsInput, wbsCode: '' }), 400);
  await rejects(billing.saveTerms(people.manager, project.id, { ...termsInput, levels: [{ ...termsInput.levels[0], costRatePaise: undefined }] }), 400);
  await rejects(billing.saveTerms(people.manager, project.id, { ...termsInput, levels: [{ ...termsInput.levels[0], costRatePaise: -1 }] }), 400);
  await rejects(billing.saveTerms(people.manager, project.id, { ...termsInput, contractType: 'FIXED_FEE', contractValuePaise: 0 }), 400);
  await rejects(billing.saveTerms(people.manager, project.id, { ...termsInput, levels: termsInput.levels.map(level => ({ ...level, userIds: [] })) }), 400);
  await rejects(billing.saveTerms(people.manager, project.id, { ...termsInput, levels: [termsInput.levels[0], { ...termsInput.levels[1], userIds: [people.worker.id] }] }), 400);
  await people.leader.update({ status: 'deactivated' });
  const terms = await billing.saveTerms(people.manager, project.id, termsInput);
  assert.equal(terms.status, 'APPROVED', 'Manager can activate rates directly without an active Leadership reviewer');
  assert.equal(terms.version, 1);
  assert.equal(terms.levels[0].costRatePaise, 45000, 'internal cost is saved independently of the client rate');
  assert.equal(terms.levels[1].costRatePaise, 80000);
  assert.equal(terms.decidedById, people.manager.id);
  await people.leader.update({ status: 'active' });
  assert.equal(await Notification.count({ where: { type: 'billing', category: 'action', entityType: 'billing_terms' } }), 0,
    'Directly saved rates create no approval action');
  await rejects(billing.approveTime(people.worker, project.id, entry.id), 403);
  await rejects(billing.approveTime(people.manager, project.id, managerEntry.id), 403);
  const charge = await billing.approveTime(people.manager, project.id, entry.id);
  assert.equal(charge.wbsCode, 'ENG-001');
  assert.equal(Number(charge.billRatePaise), 100000);
  assert.equal(Number(charge.billAmountPaise), 250000);
  assert.equal(Number(charge.costRatePaise), 45000);
  assert.equal(Number(charge.costAmountPaise), 112500);
  const app = express();
  app.use(express.json());
  app.use('/api/time-entries', require('../routes/time-entries'));
  app.use('/api/billing', require('../routes/billing'));
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const workerToken = jwt.sign({ id: people.worker.id }, process.env.JWT_SECRET);
    const managerToken = jwt.sign({ id: people.manager.id }, process.env.JWT_SECRET);
    const leaderToken = jwt.sign({ id: people.leader.id }, process.env.JWT_SECRET);
    assert.equal((await fetch(`${base}/api/billing/pending-terms`, { headers: { Authorization: `Bearer ${leaderToken}` } })).status, 404);
    assert.equal((await fetch(`${base}/api/billing/projects/${project.id}/terms/${terms.id}/decision`,
      { method: 'POST', headers: { Authorization: `Bearer ${leaderToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ decision: 'approve' }) })).status, 404);
    const patch = await fetch(`${base}/api/time-entries/${entry.id}`, { method: 'PATCH', headers: { Authorization: `Bearer ${workerToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ entry_date: '2026-10-20', hours: 3 }) });
    assert.equal(patch.status, 409, 'approved time cannot be edited without reopening');
    const denied = await fetch(`${base}/api/billing/projects/${project.id}`, { headers: { Authorization: `Bearer ${workerToken}` } });
    assert.equal(denied.status, 403);
    const allowed = await fetch(`${base}/api/billing/projects/${project.id}`, { headers: { Authorization: `Bearer ${managerToken}` } });
    assert.equal(allowed.status, 200);
    const summary = await allowed.json();
    assert.equal(summary.terms.status, 'APPROVED');
    const leadershipSave = await fetch(`${base}/api/billing/projects/${project.id}/terms`, {
      method: 'POST', headers: { Authorization: `Bearer ${leaderToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify(termsInput) });
    assert.equal(leadershipSave.status, 200);
    assert.equal((await leadershipSave.json()).status, 'APPROVED', 'Leadership can save the rate card directly');
  } finally { await new Promise(resolve => server.close(resolve)); }
  const legacy = await BillingTerms.create({ projectId: project.id, version: 3, status: 'PENDING', submittedById: people.manager.id, ...termsInput });
  const legacyAction = await Notification.create({ id: 'legacy-rate-approval', type: 'billing', title: 'Project rates need approval',
    recipientId: people.leader.id, workspace_id: workspace.id, category: 'action', actionRequired: true,
    entityType: 'billing_terms', entityId: legacy.id });
  const recovered = await billing.saveTerms(people.manager, project.id, termsInput);
  assert.equal(recovered.version, 4, 'An old pending proposal can be replaced by a direct save');
  assert.equal((await BillingTerms.findByPk(legacy.id)).status, 'SUPERSEDED');
  await legacyAction.reload();
  assert.ok(legacyAction.resolvedAt, 'Old Leadership approval alert is cleared when rates are saved');
  assert.equal((await billing.summary(people.manager, project.id)).pendingTerms, null);
  await rejects(billing.approveTime(people.manager, project.id, entry.id), 409);
  const managerCharge = await billing.approveTime(people.leader, project.id, managerEntry.id);
  assert.equal(Number(managerCharge.billAmountPaise), 200000);
  const expense = await ExpenseClaim.create({ claimNumber: 'BILL-EXP-1', workspaceId: workspace.id, projectId: project.id,
    claimantId: people.worker.id, claimantRole: 'user', assignedManagerId: people.manager.id, title: 'Travel', category: 'TRAVEL',
    amountPaise: 12050, spendDate: '2026-10-20', merchantName: 'Rail', isBillableToClient: true, status: 'APPROVED', finalApproverId: people.manager.id });
  const totals = (await billing.summary(people.manager, project.id)).totals;
  assert.equal((await billing.summary(people.manager, project.id)).charges.find(item => item.timeEntryId === entry.id).entryDate, '2026-10-20');
  assert.equal(totals.deliveryCostPaise, 112500 + 80000 + 12050);
  assert.equal(totals.unbilledExpensePaise, 12050);
  const draft = await billing.createDraft(people.manager, project.id, { month: '2026-10' });
  assert.equal(draft.periodMonth, '2026-10');
  assert.ok(draft.lines.every(line => line.wbsCode === 'ENG-001'));
  assert.equal(draft.lines.length, 3);
  assert.equal(Number(draft.totalPaise), 462050);
  const duplicateDraft = await billing.createDraft(people.manager, project.id, { month: '2026-10' });
  await rejects(billing.decideDocument(people.leader, project.id, draft.id, 'approve'), 409);
  await billing.submitDraft(people.manager, project.id, draft.id);
  await billing.submitDraft(people.manager, project.id, duplicateDraft.id);
  await rejects(billing.decideDocument(people.manager, project.id, draft.id, 'approve'), 403);
  await billing.decideDocument(people.leader, project.id, draft.id, 'approve');
  assert.equal(await BilledSource.count({ where: { projectId: project.id } }), 3);
  await rejects(billing.decideDocument(people.leader, project.id, duplicateDraft.id, 'approve'), 409);
  assert.equal(await BilledSource.count({ where: { projectId: project.id } }), 3);
  await rejects(billing.revokeTime(people.manager, project.id, entry.id), 409);
  await rejects(billing.createDraft(people.manager, project.id, { month: '2026-10' }), 409);
  const novemberEntry = await TimeEntry.create({ workspace_id: workspace.id, task_id: task.id, user_id: people.worker.id, entry_date: '2026-11-05', hours: 1 });
  await billing.approveTime(people.manager, project.id, novemberEntry.id);
  await rejects(billing.createDraft(people.manager, project.id, { month: '2026-10' }), 409);
  const novemberDraft = await billing.createDraft(people.manager, project.id, { month: '2026-11' });
  assert.equal(novemberDraft.lines.length, 1, 'November draft excludes October charges');
  assert.equal(novemberDraft.periodMonth, '2026-11');
  await billing.recordIssue(people.manager, project.id, draft.id, 'INV-001');
  await rejects(billing.recordIssue(people.manager, project.id, draft.id, 'INV-002'), 409);
  await rejects(billing.recordPaid(people.leader, project.id, draft.id), 400);
  await billing.recordPaid(people.leader, project.id, draft.id, 'BANK-001');
  assert.equal((await billing.summary(people.leader, project.id)).totals.paidPaise, 0, 'legacy paid records do not invent collected cash');

  const second = await billing.saveTerms(people.manager, project.id, { ...termsInput, levels: [{ ...termsInput.levels[0], listRatePaise: 120000 }, termsInput.levels[1]] });
  assert.equal(second.status, 'APPROVED');
  assert.equal(second.levels[0].costRatePaise, 45000, 'changing the client rate preserves the independently entered internal cost');
  const updateNotice = await Notification.findOne({ where: { recipientId: people.leader.id, title: 'Project rate card updated', entityId: second.id } });
  assert.ok(updateNotice?.navigateTo.startsWith(`/budget?projectId=${project.id}&billingTab=rates&workspaceId=`));
  assert.equal(updateNotice?.category, 'update');
  assert.equal(updateNotice?.actionRequired, false);
  const managerNotice = await Notification.findOne({ where: { recipientId: people.manager.id, title: 'Project rate card updated' } });
  assert.ok(managerNotice, 'Manager sees a Leadership rate-card update');
  assert.equal(Number((await BillingTimeCharge.findByPk(entry.id)).billRatePaise), 100000, 'historical client rate is unchanged');
  assert.equal(Number((await BillingTimeCharge.findByPk(entry.id)).costRatePaise), 45000, 'approved cost retains its original rate snapshot');
  assert.equal((await BillingTerms.findByPk(terms.id)).status, 'SUPERSEDED');

  await rejects(billing.saveTerms(people.manager, project.id, { ...termsInput, contractType: 'FIXED_FEE', contractValuePaise: 400000 }), 409);
  assert.equal((await BillingTerms.findByPk(second.id)).status, 'APPROVED', 'Rejected ceiling leaves the active rate card intact');
  const fixed = await billing.saveTerms(people.manager, project.id, { ...termsInput, contractType: 'FIXED_FEE', contractValuePaise: 550000 });
  assert.equal(fixed.status, 'APPROVED');
  const milestone = await Milestone.create({ id: 'bill-m1', projectId: project.id, title: 'Handover', status: 'Completed' });
  await rejects(billing.createDraft(people.manager, project.id, { month: '2026-10', milestoneId: milestone.id, amountPaise: 90000 }), 409);
  const milestoneDraft = await billing.createDraft(people.manager, project.id, { month: '2026-10', milestoneId: milestone.id, amountPaise: 80000 });
  await billing.submitDraft(people.manager, project.id, milestoneDraft.id);
  await billing.decideDocument(people.leader, project.id, milestoneDraft.id, 'approve');
  assert.equal(await BilledSource.count({ where: { projectId: project.id } }), 4);
  await rejects(billing.createDraft(people.manager, project.id, { month: '2026-10', milestoneId: milestone.id, amountPaise: 1000 }), 409);
  const financeProject = await Project.create({ id: 'bill-finance', code: 'FIN-1', name: 'Finance test', status: 'In Progress', workspace_id: workspace.id, managerId: people.manager.id, budget: 1000, spent: 999 });
  await BudgetAllocation.create({ id: 'b_bill-finance', projectId: financeProject.id, total: 1000, spent: 999, monthlyBurn: 0, categories: {} });
  const financeTask = await Task.create({ id: 'bill-finance-task', projectId: financeProject.id, title: 'Delivery', status: 'In Progress', assigneeId: people.worker.id });
  const financeEntry = await TimeEntry.create({ workspace_id: workspace.id, task_id: financeTask.id, user_id: people.worker.id, entry_date: '2026-10-20', hours: 1 });
  await billing.saveTerms(people.manager, financeProject.id, termsInput);
  await billing.approveTime(people.manager, financeProject.id, financeEntry.id);
  await ExpenseClaim.create({ claimNumber: 'FIN-EXP-1', workspaceId: workspace.id, projectId: financeProject.id, claimantId: people.worker.id, claimantRole: 'user', title: 'Rail', category: 'TRAVEL', amountPaise: 10000, spendDate: '2026-10-20', merchantName: 'Rail', isBillableToClient: true, status: 'APPROVED' });
  await rejects(billing.postExpenditure(people.worker, financeProject.id, { spendDate: '2026-10-20', category: 'Other', description: 'Tool charge', amountPaise: 5000 }), 403);
  const extra = await billing.postExpenditure(people.manager, financeProject.id, { spendDate: '2026-10-21', category: 'Tools', description: 'Tool charge', amountPaise: 5000, reference: 'FIN-TOOL-1' });
  await rejects(billing.postExpenditure(people.manager, financeProject.id, { spendDate: '2026-10-21', category: 'Tools', description: 'Duplicate', amountPaise: 5000, reference: 'FIN-TOOL-1' }), 409);
  let financial = (await billing.expenditure(people.manager, financeProject.id, '2026-10')).projects[0];
  assert.equal(financial.actualPaise, 60000, 'internal labor cost, approved claim and extra counted once');
  assert.equal(financial.legacySpentPaise, 99900, 'manual spend is reference only');
  assert.equal(financial.remainingPaise, 40000);
  await billing.reverseExpenditure(people.leader, financeProject.id, extra.id, 'Incorrect posting');
  assert.equal((await billing.expenditure(people.manager, financeProject.id)).projects[0].actualPaise, 55000);
  await rejects(billing.reverseExpenditure(people.manager, financeProject.id, extra.id, 'Again'), 409);
  await billing.postExpenditure(people.manager, financeProject.id, { spendDate: '2026-11-01', category: 'Tools', description: 'November tool', amountPaise: 7000 });
  financial = (await billing.expenditure(people.manager, financeProject.id, '2026-10')).projects[0];
  assert.equal(financial.actualPaise, 55000, 'later spend does not enter October cumulative actual');
  assert.equal((await billing.expenditure(people.manager, financeProject.id)).projects[0].actualPaise, 62000);
  await rejects(billing.portfolio(people.pmo, workspace.id, '2026-10'), 403);
  await rejects(billing.portfolio(people.worker, workspace.id, '2026-10'), 403);
  assert.equal((await billing.portfolio(people.leader, workspace.id, '2026-10')).projects.length, 2);
  const financeDraft = await billing.createDraft(people.manager, financeProject.id, { month: '2026-10' });
  await rejects(billing.finalizeDocument(people.leader, financeProject.id, financeDraft.id, { invoiceReference: 'FIN-INV', externalInvoiceTotalPaise: 90000 }), 403);
  await billing.finalizeDocument(people.manager, financeProject.id, financeDraft.id, { invoiceReference: 'FIN-INV', externalInvoiceTotalPaise: 90000 });
  assert.equal((await billing.expenditure(people.manager, financeProject.id)).projects[0].invoicedPaise, 90000);
  assert.equal((await billing.expenditure(people.manager, financeProject.id)).projects[0].actualPaise, 62000, 'invoice is not expenditure');
  await rejects(billing.finalizeDocument(people.manager, financeProject.id, financeDraft.id, { invoiceReference: 'FIN-INV-2', externalInvoiceTotalPaise: 90000 }), 409);
  const firstPayment = await billing.recordPayment(people.manager, financeProject.id, financeDraft.id, { paidDate: '2026-10-22', amountPaise: 30000, reference: 'FIN-PAY-1' });
  await rejects(billing.recordPayment(people.manager, financeProject.id, financeDraft.id, { paidDate: '2026-10-22', amountPaise: 70000, reference: 'FIN-PAY-2' }), 409);
  assert.equal((await billing.expenditure(people.manager, financeProject.id)).projects[0].outstandingPaise, 60000);
  await billing.reversePayment(people.manager, financeProject.id, firstPayment.id, 'Incorrect bank entry');
  assert.equal((await billing.expenditure(people.manager, financeProject.id)).projects[0].collectedPaise, 0);
  assert.equal(await BillingPayment.count({ where: { projectId: financeProject.id } }), 1, 'reversal remains in audit history');
  await sequelize.close();
  console.log('Billing permissions, snapshots, cost calculations and duplicate billing passed.');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
