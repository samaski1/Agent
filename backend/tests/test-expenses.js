process.env.NODE_ENV = 'test';
process.env.OUTLOOK_PERSONAL_ENABLED = 'false';
delete process.env.USE_POSTGRES;

const assert = require('node:assert/strict');
const models = require('../models/index');
const migration = require('../migrations/20261020_expenses');
const expenses = require('../services/expenses');
const { dateKey } = require('../services/pmoDates');
const graph = require('../services/outlookGraph');
const { processDeliveries } = require('../services/externalDelivery');

const { sequelize, User, Workspace, WorkspaceMember, Project, Notification, ExternalDelivery, ExpenseClaim, ExpenseBudget, ExpenseAuditEvent, ExpenseDelegation, ExpensePolicy } = models;
const expenseEmails = [];
graph.config = () => ({ configured: true, approvalOnly: false });
graph.sendMail = async message => { expenseEmails.push(message); };
const today = () => dateKey(new Date(), 'Asia/Kolkata');
const makeForm = (projectId, overrides = {}) => ({ projectId, title: 'Client visit meal', category: 'FOOD', amount: '120.50', spendDate: today(), merchantName: 'Cafe', ...overrides });
async function fails(operation, status) {
  await assert.rejects(operation, error => error.status === status);
}

async function main() {
  await sequelize.sync({ force: true });
  await migration.up(sequelize);
  await migration.up(sequelize);
  const [employee, manager, managerB, pmo, leader, leaderB, outsider] = await Promise.all([
    ['employee', 'user'], ['manager', 'manager'], ['managerB', 'manager'], ['pmo', 'pmo'],
    ['leader', 'leadership'], ['leaderB', 'leadership'], ['outsider', 'user']
  ].map(([id, role]) => User.create({ id, name: id, email: `${id}@example.test`, role, status: 'active' })));
  const workspace = await Workspace.create({ name: 'Expense tests', workspace_code: 'EXPTEST', created_by: pmo.id, status: 'active', timezone: 'Asia/Kolkata' });
  for (const person of [employee, manager, managerB, pmo, leader, leaderB]) await WorkspaceMember.create({ workspace_id: workspace.id, user_id: person.id, status: 'active' });
  const project = await Project.create({ id: 'expense-project', name: 'Client delivery', code: 'EXP-1', status: 'In Progress', workspace_id: workspace.id, managerId: manager.id, pmoId: pmo.id, teamIds: [employee.id, managerB.id, leader.id, leaderB.id] });
  const closed = await Project.create({ id: 'closed-expense-project', name: 'Closed', code: 'EXP-2', status: 'Completed', workspace_id: workspace.id, managerId: manager.id, teamIds: [employee.id] });
  const shared = await Project.create({ id: 'shared-expense-project', name: 'Shared delivery', code: 'EXP-3', status: 'In Progress', workspace_id: workspace.id, managerId: manager.id, teamIds: [manager.id] });
  const planning = await Project.create({ id: 'planning-expense-project', name: 'Planning work', code: 'EXP-4', status: 'Planning', workspace_id: workspace.id, teamIds: [] });
  assert.deepEqual((await expenses.eligibleProjects(employee)).map(item => item.id).sort(), [project.id, shared.id, planning.id].sort());
  await fails(expenses.createDraft(outsider, makeForm(project.id)), 403);
  await fails(expenses.createDraft(employee, makeForm(closed.id)), 400);
  await fails(expenses.createDraft(employee, makeForm(project.id, { spendDate: '2999-01-01' })), 400);

  const employeeDraft = await expenses.createDraft(employee, makeForm(project.id));
  const employeeSubmitted = await expenses.submitClaim(employeeDraft.id, employee);
  assert.equal(employeeSubmitted.status, 'PENDING_MANAGER_APPROVAL');
  assert.equal(employeeSubmitted.assignedManagerId, manager.id);
  assert.equal((await expenses.listClaims(employee)).length, 1);
  assert.equal((await expenses.listClaims(outsider)).length, 0);
  await fails(expenses.detail(employeeDraft.id, outsider), 404);
  await fails(expenses.decide(employeeDraft.id, employee, 'approve', employeeSubmitted.version), 403);
  await fails(expenses.decide(employeeDraft.id, managerB, 'approve', employeeSubmitted.version), 403);
  const employeeApproved = await expenses.decide(employeeDraft.id, manager, 'approve', employeeSubmitted.version);
  assert.equal(employeeApproved.claim.status, 'APPROVED');
  assert.equal((await expenses.listClaims(employee, false, workspace.id, 0, 'APPROVED')).length, 1);
  assert.equal((await expenses.listClaims(employee, false, workspace.id, 1)).length, 0);
  await fails(expenses.listClaims(employee, false, workspace.id, -1), 400);
  assert.equal(Number((await ExpenseBudget.findByPk(project.id)).postedPaise), 12050);
  const pmoDraft = await expenses.createDraft(pmo, makeForm(project.id, { title: 'PMO project supply', category: 'OTHER', amount: '18.00' }));
  const pmoSubmitted = await expenses.submitClaim(pmoDraft.id, pmo);
  assert.equal(pmoSubmitted.status, 'PENDING_MANAGER_APPROVAL');
  assert.equal(pmoSubmitted.assignedManagerId, manager.id);
  const approvalNotice = await Notification.findOne({ where: { recipientId: manager.id, entityType: 'expense_claim', entityId: pmoDraft.id } });
  assert.ok(approvalNotice?.navigateTo.startsWith(`/expenses?claimId=${pmoDraft.id}&workspaceId=`));
  assert.equal(approvalNotice.category, 'action');
  await processDeliveries();
  assert.equal((await ExternalDelivery.findOne({ where: { notificationId: approvalNotice.id } }))?.status, 'accepted');
  assert.ok(expenseEmails.some(mail => mail.to === manager.email && mail.subject.includes('Expense approval needed')
    && mail.text.includes('PMO project supply')));
  await fails(expenses.decide(pmoDraft.id, leader, 'approve', pmoSubmitted.version), 403);
  await fails(expenses.decide(pmoDraft.id, pmo, 'approve', pmoSubmitted.version), 403);
  await assert.rejects(ExpenseClaim.update({ status: 'APPROVED', finalApproverId: managerB.id }, { where: { id: pmoDraft.id } }));
  assert.equal((await expenses.decide(pmoDraft.id, manager, 'approve', pmoSubmitted.version)).claim.status, 'APPROVED');
  const pmoRevision = await expenses.createDraft(pmo, makeForm(project.id, { title: 'PMO expense needing detail', category: 'OTHER', amount: '19.00' }));
  const pmoPending = await expenses.submitClaim(pmoRevision.id, pmo);
  const pmoQuery = await expenses.decide(pmoRevision.id, manager, 'request-info', pmoPending.version, 'Please add a project context note.');
  assert.equal(pmoQuery.claim.status, 'NEEDS_INFO');
  const queryNotice = await Notification.findOne({ where: {
    recipientId: pmo.id, entityType: 'expense_claim', entityId: pmoRevision.id, title: 'Expense needs info'
  } });
  assert.equal(queryNotice?.category, 'decision');
  await processDeliveries();
  assert.equal((await ExternalDelivery.findOne({ where: { notificationId: queryNotice.id } }))?.status, 'accepted');
  const queryMail = expenseEmails.find(mail => mail.to === pmo.email && mail.subject.includes('Expense needs info'));
  assert.match(queryMail?.text || '', /Please add a project context note\./);
  await expenses.editClaim(pmoRevision.id, pmo, { descriptionNotes: 'Approved client meeting materials.' });
  const pmoResubmitted = await expenses.submitClaim(pmoRevision.id, pmo);
  assert.equal(pmoResubmitted.status, 'PENDING_MANAGER_APPROVAL');
  const sharedDraft = await expenses.createDraft(employee, makeForm(shared.id, { title: 'Shared project expense', category: 'OTHER', amount: '17.33' }));
  const sharedSubmitted = await expenses.submitClaim(sharedDraft.id, employee);
  assert.equal(sharedSubmitted.status, 'PENDING_MANAGER_APPROVAL');
  assert.equal((await expenses.decide(sharedDraft.id, manager, 'approve', sharedSubmitted.version)).claim.status, 'APPROVED');
  const planningDraft = await expenses.createDraft(employee, makeForm(planning.id, { title: 'Planning project expense', category: 'OTHER', amount: '13.71' }));
  await fails(expenses.submitClaim(planningDraft.id, employee), 409);
  await planning.update({ managerId: manager.id });
  const planningSubmitted = await expenses.submitClaim(planningDraft.id, employee);
  assert.equal(planningSubmitted.status, 'PENDING_MANAGER_APPROVAL');
  assert.equal((await expenses.decide(planningDraft.id, manager, 'approve', planningSubmitted.version)).claim.status, 'APPROVED');
  await fails(expenses.decide(employeeDraft.id, manager, 'approve', employeeSubmitted.version), 409);
  await assert.rejects(ExpenseClaim.update({ finalApproverId: employee.id }, { where: { id: employeeDraft.id } }));
  await assert.rejects(ExpenseAuditEvent.destroy({ where: { expenseClaimId: employeeDraft.id } }));

  await ExpensePolicy.create({ workspaceId: workspace.id, categoryCapsPaise: { FOOD: 15000, LODGING: 600000 } });
  const dayDraft = await expenses.createDraft(employee, makeForm(project.id, { title: 'Second meal', amount: '40.00' }));
  await fails(expenses.submitClaim(dayDraft.id, employee), 400);
  await expenses.editClaim(dayDraft.id, employee, { justification: 'Second client meal on the same day.' });
  assert.ok((await expenses.submitClaim(dayDraft.id, employee)).policyFlags.includes('WARNING_CAP_EXCEEDED'));
  await ExpensePolicy.update({ categoryCapsPaise: { FOOD: 150000, LODGING: 600000 } }, { where: { workspaceId: workspace.id } });

  const managerDraft = await expenses.createDraft(manager, makeForm(project.id, { title: 'Manager travel', category: 'TRAVEL', amount: '420.00', assignToSelf: true }));
  assert.equal(managerDraft.assignedManagerId, manager.id);
  await assert.rejects(ExpenseClaim.update({ status: 'APPROVED', finalApproverId: managerB.id }, { where: { id: managerDraft.id } }));
  await fails(expenses.submitClaim(managerDraft.id, manager), 400);
  await fails(expenses.addReceipt(managerDraft.id, manager, { buffer: Buffer.from('not-an-image'), size: 12, originalname: 'fake.png' }), 400);
  await fails(expenses.addReceipt(managerDraft.id, manager, { buffer: Buffer.from('%PDF-'), size: 11 * 1024 * 1024, originalname: 'large.pdf' }), 400);
  const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2]);
  await expenses.addReceipt(managerDraft.id, manager, { buffer: png, size: png.length, originalname: 'ticket.png' });
  const managerSubmitted = await expenses.submitClaim(managerDraft.id, manager);
  assert.equal(managerSubmitted.status, 'PENDING_LEADERSHIP_APPROVAL');
  await processDeliveries();
  const leadershipEmails = expenseEmails.filter(mail => mail.subject.includes('Expense approval needed') && mail.text.includes('Manager travel'));
  assert.deepEqual(leadershipEmails.map(mail => mail.to).sort(), [leader.email, leaderB.email].sort());
  await fails(expenses.decide(managerDraft.id, outsider, 'approve', managerSubmitted.version - 1), 403);
  await fails(expenses.decide(managerDraft.id, manager, 'approve', managerSubmitted.version), 403);
  await fails(expenses.decide(managerDraft.id, pmo, 'approve', managerSubmitted.version), 403);
  await fails(expenses.decide(managerDraft.id, leader, 'reject', managerSubmitted.version, 'short'), 400);
  const clarification = await expenses.decide(managerDraft.id, leader, 'request-info', managerSubmitted.version, 'Please clarify the receipt.');
  assert.equal(clarification.claim.status, 'NEEDS_INFO');
  await expenses.editClaim(managerDraft.id, manager, { descriptionNotes: 'Travel for a client meeting.' });
  const replacementPng = Buffer.concat([png, Buffer.from('replacement')]);
  await expenses.addReceipt(managerDraft.id, manager, { buffer: replacementPng, size: replacementPng.length, originalname: 'updated-ticket.png' });
  assert.deepEqual((await expenses.getReceipt(managerDraft.id, manager)).content, replacementPng);
  const resubmitted = await expenses.submitClaim(managerDraft.id, manager);
  assert.equal(resubmitted.status, 'PENDING_LEADERSHIP_APPROVAL');
  const [first, second] = await Promise.allSettled([
    expenses.decide(managerDraft.id, leader, 'approve', resubmitted.version),
    expenses.decide(managerDraft.id, leaderB, 'reject', resubmitted.version, 'Not eligible for reimbursement.')
  ]);
  assert.equal([first, second].filter(result => result.status === 'fulfilled').length, 1);
  assert.equal([first, second].find(result => result.status === 'rejected').reason.status, 409);
  assert.equal((await ExpenseClaim.findByPk(managerDraft.id)).status, first.status === 'fulfilled' ? 'APPROVED' : 'REJECTED');

  const duplicateReceipt = await expenses.createDraft(manager, makeForm(project.id, { title: 'Duplicate receipt', category: 'TRAVEL', amount: '420.00' }));
  await expenses.addReceipt(duplicateReceipt.id, manager, { buffer: replacementPng, size: replacementPng.length, originalname: 'same.png' });
  await fails(expenses.submitClaim(duplicateReceipt.id, manager), 409);
  const capClaim = await expenses.createDraft(employee, makeForm(project.id, { title: 'High meal', amount: '2200', justification: 'Client event approved by account lead.' }));
  await expenses.addReceipt(capClaim.id, employee, { buffer: Buffer.concat([png, Buffer.from('new')]), size: png.length + 3, originalname: 'meal.png' });
  const warned = await expenses.submitClaim(capClaim.id, employee);
  assert.ok(warned.policyFlags.includes('WARNING_CAP_EXCEEDED'));
  await fails(expenses.decide(capClaim.id, leader, 'approve', warned.version), 403);

  const pending = await expenses.createDraft(employee, makeForm(project.id, { title: 'Reassigned manager', category: 'OTHER', amount: '90.00' }));
  const submitted = await expenses.submitClaim(pending.id, employee);
  await project.update({ managerId: managerB.id });
  const reassigned = await expenses.decide(pending.id, managerB, 'approve', submitted.version);
  assert.equal(reassigned.rerouted, true);
  assert.equal(reassigned.claim.assignedManagerId, managerB.id);
  const approved = await expenses.decide(pending.id, managerB, 'approve', reassigned.claim.version);
  assert.equal(approved.claim.status, 'APPROVED');

  await ExpenseBudget.update({ limitPaise: 24000 }, { where: { projectId: project.id } });
  const overflowDraft = await expenses.createDraft(employee, makeForm(project.id, { title: 'Budget exception', amount: '150.00', justification: 'Approved client requirement beyond allocation.' }));
  const overflow = await expenses.submitClaim(overflowDraft.id, employee);
  assert.ok(overflow.policyFlags.includes('BUDGET_OVERFLOW'));
  const routed = await expenses.decide(overflowDraft.id, managerB, 'approve', overflow.version);
  assert.equal(routed.claim.status, 'PENDING_LEADERSHIP_APPROVAL');
  const signed = await expenses.decide(overflowDraft.id, leader, 'approve', routed.claim.version);
  assert.equal(signed.claim.status, 'APPROVED');
  await ExpenseBudget.update({ limitPaise: 100000 }, { where: { projectId: project.id } });

  const promotedDraft = await expenses.createDraft(employee, makeForm(project.id, { title: 'Promoted owner', category: 'OTHER', amount: '5.00' }));
  const promotedSubmitted = await expenses.submitClaim(promotedDraft.id, employee);
  await employee.update({ role: 'manager' });
  const promotion = await expenses.decide(promotedDraft.id, managerB, 'approve', promotedSubmitted.version);
  assert.equal(promotion.claim.status, 'PENDING_LEADERSHIP_APPROVAL');
  await employee.update({ role: 'user' });

  const staleDate = new Date(Date.now() - 70 * 86400000).toISOString().slice(0, 10);
  const lateDraft = await expenses.createDraft(employee, makeForm(project.id, { title: 'Late meal', amount: '11.00', spendDate: staleDate }));
  await fails(expenses.submitClaim(lateDraft.id, employee), 400);
  await expenses.editClaim(lateDraft.id, employee, { justification: 'Expense was delayed by external billing.' });
  assert.ok((await expenses.submitClaim(lateDraft.id, employee)).policyFlags.includes('LATE_SUBMISSION_WARNING'));

  const delegatedDraft = await expenses.createDraft(managerB, makeForm(project.id, { title: 'Delegated review', amount: '22.00' }));
  const delegated = await expenses.submitClaim(delegatedDraft.id, managerB);
  await fails(expenses.decide(delegatedDraft.id, pmo, 'approve', delegated.version), 403);
  await ExpenseDelegation.create({ workspaceId: workspace.id, executiveId: leader.id, delegateId: pmo.id,
    startsAt: new Date(Date.now() - 3600000), endsAt: new Date(Date.now() + 3600000), active: true });
  assert.equal((await expenses.decide(delegatedDraft.id, pmo, 'approve', delegated.version)).claim.status, 'APPROVED');

  const leaderDraft = await expenses.createDraft(leader, makeForm(project.id, { title: 'Executive expense', amount: '24.00' }));
  const leaderSubmitted = await expenses.submitClaim(leaderDraft.id, leader);
  await fails(expenses.decide(leaderDraft.id, pmo, 'approve', leaderSubmitted.version), 403);
  await fails(expenses.decide(leaderDraft.id, leader, 'approve', leaderSubmitted.version), 403);
  assert.equal((await expenses.decide(leaderDraft.id, leaderB, 'approve', leaderSubmitted.version)).claim.status, 'APPROVED');

  const reminderDraft = await expenses.createDraft(employee, makeForm(project.id, { title: 'Slow review', category: 'OTHER', amount: '30.00' }));
  await expenses.submitClaim(reminderDraft.id, employee);
  await ExpenseClaim.update({ submittedAt: new Date(Date.now() - 49 * 3600000) }, { where: { id: reminderDraft.id } });
  assert.equal((await expenses.processExpenseEscalations(new Date())).reminded, 1);
  const old = new Date(Date.now() - 100 * 3600000);
  await ExpenseClaim.update({ submittedAt: old }, { where: { id: reminderDraft.id } });
  const automation = await expenses.processExpenseEscalations(new Date());
  assert.equal(automation.escalated, 1);
  assert.equal((await ExpenseClaim.findByPk(reminderDraft.id)).status, 'ESCALATED');
  const leaveDraft = await expenses.createDraft(employee, makeForm(project.id, { title: 'Manager leave', category: 'OTHER', amount: '31.00' }));
  await expenses.submitClaim(leaveDraft.id, employee);
  await managerB.update({ unavailableDates: [today()] });
  assert.ok((await expenses.processExpenseEscalations(new Date())).escalated >= 1);
  assert.equal((await ExpenseClaim.findByPk(leaveDraft.id)).status, 'ESCALATED');
  const changedManagerDraft = await expenses.createDraft(employee, makeForm(project.id, { title: 'Manager role changed', category: 'OTHER', amount: '2.21' }));
  await managerB.update({ role: 'user' });
  await fails(expenses.submitClaim(changedManagerDraft.id, employee), 409);
  await managerB.update({ role: 'manager' });
  assert.equal((await expenses.submitClaim(changedManagerDraft.id, employee)).status, 'PENDING_MANAGER_APPROVAL');
  const soloWorkspace = await Workspace.create({ name: 'One executive', workspace_code: 'EXPSOLO', created_by: leader.id, status: 'active' });
  await WorkspaceMember.create({ workspace_id: soloWorkspace.id, user_id: leader.id, status: 'active' });
  const soloProject = await Project.create({ id: 'solo-expense', code: 'EXP-SOLO', name: 'Solo', status: 'In Progress', workspace_id: soloWorkspace.id, teamIds: [leader.id] });
  const soloDraft = await expenses.createDraft(leader, makeForm(soloProject.id, { title: 'Needs executive peer' }));
  await fails(expenses.submitClaim(soloDraft.id, leader), 409);

  const express = require('express');
  const jwt = require('jsonwebtoken');
  const app = express(); app.use(express.json()); app.use('/api/expenses', require('../routes/expenses'));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const endpoint = `http://127.0.0.1:${server.address().port}/api/expenses`;
  async function request(path, method = 'GET', body, user = employee.id) {
    const headers = user ? { Authorization: 'Bearer ' + jwt.sign({ id: user }, require('../middleware/auth').JWT_SECRET) } : {};
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await fetch(endpoint + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: response.status, body: await response.json() };
  }
  try {
    assert.equal((await request('/my-claims', 'GET', undefined, null)).status, 401);
    const eligibleHttp = await request('/eligible-projects');
    assert.equal(eligibleHttp.status, 200);
    assert.ok(eligibleHttp.body.some(item => item.id === shared.id));
    assert.ok(eligibleHttp.body.some(item => item.id === planning.id));
    const created = await request('/', 'POST', makeForm(project.id, { title: 'HTTP expense claim', category: 'OTHER', amount: '2.25' }));
    assert.equal(created.status, 201);
    const file = new FormData(); file.append('file', new Blob(['%PDF-example'], { type: 'application/pdf' }), 'proof.pdf');
    const uploadResponse = await fetch(`${endpoint}/${created.body.id}/receipt`, { method: 'POST', headers: { Authorization: 'Bearer ' + jwt.sign({ id: employee.id }, require('../middleware/auth').JWT_SECRET) }, body: file });
    assert.equal(uploadResponse.status, 201);
    assert.equal((await request(`/${created.body.id}`, 'GET', undefined, outsider.id)).status, 404);
    const submittedHttp = await request(`/${created.body.id}/submit`, 'POST', {});
    assert.equal(submittedHttp.status, 200);
    assert.equal((await request(`/${created.body.id}/approve`, 'POST', { version: submittedHttp.body.version })).status, 403);
    assert.equal((await request(`/${created.body.id}/approve`, 'POST', { version: submittedHttp.body.version }, managerB.id)).status, 200);
    assert.equal((await request(`/${created.body.id}/receipt`, 'GET', undefined, outsider.id)).status, 404);
  } finally { await new Promise(resolve => server.close(resolve)); }
  console.log('Expense workflow, RBAC, receipt, approval race, audit and escalation tests passed.');
}

main().catch(error => { console.error(error); process.exitCode = 1; }).finally(async () => sequelize.close());
