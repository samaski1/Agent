const { randomUUID } = require('crypto');
const { Op } = require('sequelize');
const { sequelize, Project, Workspace, WorkspaceMember, User, Task, TimeEntry, ExpenseClaim, Milestone,
  BillingTerms, BillingTimeCharge, BillingDocument, BilledSource, BillingEvent, ExtraExpenditure, BillingPayment } = require('../models/index');
const projectFinancials = require('./projectFinancials');
const { clientRatePaise } = require('./billingPolicy');
const { notifyWorkflow, resolveWorkflowActions } = require('./workflowNotifications');

const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const role = user => String(user?.role || '').toLowerCase();
const cents = value => Number.isSafeInteger(Number(value)) && Number(value) >= 0 && Number(value) <= 1e12;
const json = row => row?.toJSON ? row.toJSON() : row;

async function scope(user, projectId, mode = 'read', tx = null) {
  if (!['manager', 'leadership'].includes(role(user))) fail(403, 'Billing and costing is for Managers and Leadership.');
  const project = await Project.findByPk(projectId, { transaction: tx, lock: tx ? tx.LOCK.UPDATE : undefined });
  if (!project) fail(404, 'Project not found.');
  const workspace = await Workspace.findByPk(project.workspace_id, { transaction: tx });
  const member = await WorkspaceMember.findOne({ where: { workspace_id: project.workspace_id, user_id: user.id, status: 'active' }, transaction: tx });
  if (!workspace || workspace.status !== 'active' || !member) fail(404, 'Project not found in an active workspace membership.');
  if (role(user) === 'manager' && project.managerId !== user.id) fail(403, 'Only the assigned project manager can access these commercials.');
  if (mode === 'manager' && (role(user) !== 'manager' || project.managerId !== user.id)) fail(403, 'The assigned Manager must perform this action.');
  if (mode === 'leadership' && role(user) !== 'leadership') fail(403, 'Leadership approval is required.');
  return { project, workspace };
}

async function event(projectId, entityType, entityId, action, actorId, detail, tx) {
  await BillingEvent.create({ projectId, entityType, entityId, action, actorId, detail }, { transaction: tx });
}
async function notify(project, recipientIds, title, tx, tab = 'rates', meta = {}) {
  await notifyWorkflow({ eventKey: meta.eventKey, type: 'billing', category: meta.category || 'update',
    title, message: project.name, projectId: project.id, workspaceId: project.workspace_id,
    recipientIds, sender: meta.sender, priority: meta.category === 'action' ? 'High' : 'Normal',
    entityType: meta.entityType, entityId: meta.entityId, transaction: tx,
    navigateTo: '/budget?projectId=' + encodeURIComponent(project.id) + '&billingTab=' + encodeURIComponent(tab) });
}
async function leaders(workspaceId, tx) {
  const members = await WorkspaceMember.findAll({ where: { workspace_id: workspaceId, status: 'active' }, attributes: ['user_id'], transaction: tx });
  const users = await User.findAll({ where: { id: { [Op.in]: members.map(m => m.user_id) }, status: 'active' }, transaction: tx });
  return users.filter(user => role(user) === 'leadership').map(user => user.id);
}
async function approvedTerms(projectId, tx) {
  return BillingTerms.findOne({ where: { projectId, status: 'APPROVED' }, order: [['version', 'DESC']], transaction: tx });
}
function validateTerms(data) {
  const contractType = data.contractType;
  const wbsCode = String(data.wbsCode || '').trim().toUpperCase();
  const costCenterCode = String(data.costCenterCode || '').trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9._/-]{0,39}$/.test(wbsCode)) fail(400, 'Enter the approved project WBS code.');
  if (costCenterCode && !/^[A-Z0-9][A-Z0-9._/-]{0,39}$/.test(costCenterCode)) fail(400, 'Cost centre code contains invalid characters.');
  if (!['TIME_MATERIALS', 'FIXED_FEE'].includes(contractType)) fail(400, 'Choose Time & Materials or Fixed Fee.');
  if (!cents(data.contractValuePaise)) fail(400, 'Contract value must be a non-negative amount in paise.');
  if (contractType === 'FIXED_FEE' && Number(data.contractValuePaise) === 0) fail(400, 'Enter the agreed fixed-fee contract value.');
  if (!Array.isArray(data.levels) || !data.levels.length || data.levels.length > 20) fail(400, 'Add 1 to 20 project levels.');
  const codes = new Set(); const members = new Set();
  const levels = data.levels.map(item => {
    const code = String(item.code || '').trim().toUpperCase();
    const name = String(item.name || '').trim();
    if (!/^[A-Z0-9_-]{1,12}$/.test(code) || !name || name.length > 80 || codes.has(code)) fail(400, 'Every level needs a unique code and name.');
    codes.add(code);
    if (!cents(item.listRatePaise) || Number(item.listRatePaise) === 0) fail(400, 'Enter a positive client hourly rate.');
    const discountBps = Number(item.discountBps);
    if (!Number.isInteger(discountBps) || discountBps < 0 || discountBps > 10000) fail(400, 'Internal cost discount must be between 0% and 100%.');
    if (!Array.isArray(item.userIds) || item.userIds.length > 100) fail(400, 'Choose valid team members for each level.');
    const userIds = item.userIds.map(String);
    for (const id of userIds) { if (!id || members.has(id)) fail(400, 'A person may belong to only one level.'); members.add(id); }
    const listRatePaise = Number(item.listRatePaise);
    if (item.costRatePaise == null || String(item.costRatePaise).trim() === '' || !cents(item.costRatePaise)) fail(400, 'Enter a valid internal hourly cost.');
    const costRatePaise = Number(item.costRatePaise);
    return { code, name, userIds, listRatePaise, costRatePaise, discountBps };
  });
  if (!members.size) fail(400, 'Assign at least one project team member to a billing level.');
  return { contractType, contractValuePaise: Number(data.contractValuePaise), wbsCode, costCenterCode: costCenterCode || null, levels, memberIds: [...members] };
}

async function saveTerms(user, projectId, data) {
  const fields = validateTerms(data);
  return sequelize.transaction(async tx => {
    const { project } = await scope(user, projectId, 'read', tx);
    const active = await WorkspaceMember.findAll({ where: { workspace_id: project.workspace_id, user_id: { [Op.in]: fields.memberIds }, status: 'active' }, transaction: tx });
    if (active.length !== fields.memberIds.length) fail(400, 'Each assigned person must be an active workspace member.');
    const latest = await BillingTerms.findOne({ where: { projectId }, order: [['version', 'DESC']], transaction: tx });
    if (fields.contractValuePaise > 0) {
      const billed = await BillingDocument.sum('totalPaise', { where: { projectId, status: { [Op.in]: ['APPROVED', 'ISSUED', 'PAID'] } }, transaction: tx });
      if (Number(billed || 0) > fields.contractValuePaise) fail(409, 'The contract ceiling is below amounts already billed.');
    }
    const previous = await BillingTerms.findAll({ where: { projectId, status: { [Op.in]: ['APPROVED', 'PENDING'] } }, transaction: tx });
    for (const row of previous) {
      if (row.status === 'PENDING') await resolveWorkflowActions({ entityType: 'billing_terms', entityId: row.id, transaction: tx });
      await row.update({ status: 'SUPERSEDED' }, { transaction: tx });
    }
    const terms = await BillingTerms.create({ projectId, version: (latest?.version || 0) + 1,
      status: 'APPROVED', submittedById: user.id, decidedById: user.id, decidedAt: new Date(), ...fields }, { transaction: tx });
    await event(projectId, 'terms', terms.id, 'SAVED', user.id, { version: terms.version, previousVersion: latest?.version || null }, tx);
    await notify(project, role(user) === 'manager' ? await leaders(project.workspace_id, tx) : [project.managerId],
      'Project rate card updated', tx, 'rates', { eventKey: `billing:terms:${terms.id}:saved`, category: 'update',
        entityType: 'billing_terms', entityId: terms.id, sender: user });
    return json(terms);
  });
}

async function approveTime(user, projectId, entryId) {
  return sequelize.transaction(async tx => {
    const { project } = await scope(user, projectId, role(user) === 'manager' ? 'manager' : 'leadership', tx);
    const entry = await TimeEntry.findByPk(entryId, { transaction: tx, lock: tx.LOCK.UPDATE });
    const task = entry && await Task.findByPk(entry.task_id, { transaction: tx });
    if (!task || task.projectId !== projectId || entry.workspace_id !== project.workspace_id) fail(404, 'Time entry not found in this project.');
    if (entry.user_id === user.id) fail(403, 'You cannot approve your own hours.');
    if (role(user) === 'manager' && entry.user_id === project.managerId) fail(403, 'Leadership must approve Manager hours.');
    if (await BillingTimeCharge.findByPk(entryId, { transaction: tx })) fail(409, 'These hours have already been approved.');
    const terms = await approvedTerms(projectId, tx);
    if (!terms) fail(409, 'Save the project rate card first.');
    if (!terms.wbsCode) fail(409, 'Add the project WBS code in a revised rate card before approving billable time.');
    const level = terms.levels.find(row => row.userIds.includes(entry.user_id));
    if (!level) fail(409, 'Assign this person to a level in the approved rate card.');
    const quarters = Number(entry.hours) * 4;
    if (!Number.isInteger(quarters) || quarters <= 0) fail(409, 'Time entry hours are invalid.');
    const billRatePaise = clientRatePaise(level);
    const charge = await BillingTimeCharge.create({ timeEntryId: entry.id, projectId, termsId: terms.id,
      userId: entry.user_id, levelCode: level.code, wbsCode: terms.wbsCode || null, hours: entry.hours, listRatePaise: level.listRatePaise,
      discountBps: level.discountBps, billRatePaise, costRatePaise: Number(level.costRatePaise),
      billAmountPaise: Math.round(billRatePaise * quarters / 4), costAmountPaise: Math.round(Number(level.costRatePaise) * quarters / 4),
      approvedById: user.id, approvedAt: new Date() }, { transaction: tx });
    await event(projectId, 'time', entry.id, 'APPROVED', user.id, { hours: entry.hours, levelCode: level.code, termsId: terms.id }, tx);
    return json(charge);
  });
}
async function revokeTime(user, projectId, entryId) {
  return sequelize.transaction(async tx => {
    await scope(user, projectId, role(user) === 'manager' ? 'manager' : 'leadership', tx);
    const charge = await BillingTimeCharge.findByPk(entryId, { transaction: tx, lock: tx.LOCK.UPDATE });
    if (!charge || charge.projectId !== projectId) fail(404, 'Approved time charge not found.');
    if (charge.billingDocumentId) fail(409, 'Billed hours cannot be reopened.');
    if (charge.userId === user.id) fail(403, 'You cannot reopen your own approved hours.');
    await charge.destroy({ transaction: tx });
    await event(projectId, 'time', entryId, 'REOPENED', user.id, {}, tx);
    return { success: true };
  });
}

async function summary(user, projectId, month = null) {
  const { project } = await scope(user, projectId);
  const [terms, pendingTerms, tasks, charges, expenses, documents, milestones, sources, members, events] = await Promise.all([
    approvedTerms(projectId), BillingTerms.findOne({ where: { projectId, status: 'PENDING' }, order: [['version', 'DESC']] }),
    Task.findAll({ where: { projectId }, attributes: ['id', 'title'] }), BillingTimeCharge.findAll({ where: { projectId } }),
    ExpenseClaim.findAll({ where: { projectId, status: { [Op.in]: ['APPROVED', 'PAID'] } }, attributes: ['id', 'title', 'amountPaise', 'isBillableToClient', 'spendDate'] }),
    BillingDocument.findAll({ where: { projectId }, order: [['createdAt', 'DESC']], limit: 100 }),
    Milestone.findAll({ where: { projectId, status: 'Completed' }, attributes: ['id', 'title', 'completedAt'] }),
    BilledSource.findAll({ where: { projectId }, attributes: ['sourceType', 'sourceId'] }),
    WorkspaceMember.findAll({ where: { workspace_id: project.workspace_id, status: 'active' }, attributes: ['user_id'] }),
    BillingEvent.findAll({ where: { projectId }, order: [['createdAt', 'DESC']], limit: 30 })
  ]);
  const entries = tasks.length ? await TimeEntry.findAll({ where: { task_id: { [Op.in]: tasks.map(t => t.id) }, workspace_id: project.workspace_id }, order: [['entry_date', 'DESC']] }) : [];
  const users = await User.findAll({ where: { id: { [Op.in]: members.map(m => m.user_id) } }, attributes: ['id', 'name', 'role', 'status'] });
  const chargeIds = new Set(charges.map(c => c.timeEntryId));
  const taskById = new Map(tasks.map(t => [t.id, t.title]));
  const entryDateById = new Map(entries.map(e => [e.id, e.entry_date]));
  const userById = new Map(users.map(u => [u.id, u.name]));
  const sourceKeys = new Set(sources.map(s => `${s.sourceType}:${s.sourceId}`));
  const sum = (items, key) => items.reduce((total, row) => total + Number(row[key] || 0), 0);
  const billableExpenses = expenses.filter(e => e.isBillableToClient);
  const laborBillPaise = sum(charges, 'billAmountPaise');
  const expenseBillPaise = sum(billableExpenses, 'amountPaise');
  const financials = await projectFinancials.calculate([projectId], month);
  const payments = await BillingPayment.findAll({ where: { projectId }, order: [['paidDate', 'DESC']] });
  return { project: { id: project.id, name: project.name, code: project.code, managerId: project.managerId, budget: Number(project.budget || 0), manualSpent: Number(project.spent || 0) },
    financial: financials.projects[0], ledger: financials.ledger, payments: payments.map(json),
    terms: json(terms), pendingTerms: json(pendingTerms), members: users.map(u => json(u)),
    pendingTime: entries.filter(e => !chargeIds.has(e.id)).map(e => ({ id: e.id, userId: e.user_id, userName: userById.get(e.user_id) || 'Unknown', taskTitle: taskById.get(e.task_id), date: e.entry_date, hours: Number(e.hours), levelCode: terms?.levels.find(level => level.userIds.includes(e.user_id))?.code || null })),
    charges: charges.map(c => ({ ...json(c), entryDate: entryDateById.get(c.timeEntryId) || null, userName: userById.get(c.userId) || 'Unknown' })),
    expenses: expenses.map(e => ({ ...json(e), billed: sourceKeys.has(`expense:${e.id}`) })),
    milestones: milestones.map(m => ({ ...json(m), billed: sourceKeys.has(`milestone:${m.id}`) })),
    documents: documents.map(json), events: events.map(json),
    totals: { laborCostPaise: financials.projects[0]?.cumulative.laborPaise || 0, expenseCostPaise: financials.projects[0]?.cumulative.claimsPaise || 0, extraCostPaise: financials.projects[0]?.cumulative.extraPaise || 0, deliveryCostPaise: financials.projects[0]?.actualPaise || 0,
      laborBillPaise, expenseBillPaise, potentialBillPaise: laborBillPaise + expenseBillPaise,
      billedPaise: financials.projects[0]?.invoicedPaise || 0, paidPaise: financials.projects[0]?.collectedPaise || 0,
      unbilledLaborPaise: sum(charges.filter(c => !c.billingDocumentId), 'billAmountPaise'),
      unbilledExpensePaise: sum(billableExpenses.filter(e => !sourceKeys.has(`expense:${e.id}`)), 'amountPaise') } };
}

async function createDraft(user, projectId, data = {}) {
  const periodMonth = String(data.month || '').trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(periodMonth)) fail(400, 'Choose a billing month in YYYY-MM format.');
  return sequelize.transaction(async tx => {
    await scope(user, projectId, 'manager', tx);
    const terms = await approvedTerms(projectId, tx);
    if (!terms) fail(409, 'Save the project rate card first.');
    if (!terms.wbsCode) fail(409, 'Add the project WBS code in a revised rate card before drafting a bill.');
    const existing = await BilledSource.findAll({ where: { projectId }, transaction: tx });
    const used = new Set(existing.map(s => `${s.sourceType}:${s.sourceId}`));
    let lines = [];
    if (terms.contractType === 'TIME_MATERIALS') {
      const charges = await BillingTimeCharge.findAll({ where: { projectId, billingDocumentId: null }, transaction: tx });
      const entries = await TimeEntry.findAll({ where: { id: { [Op.in]: charges.map(c => c.timeEntryId) } }, attributes: ['id', 'entry_date'], transaction: tx });
      const entryMonth = new Map(entries.map(entry => [entry.id, String(entry.entry_date || '').slice(0, 7)]));
      lines = charges.filter(c => !used.has(`time:${c.timeEntryId}`) && entryMonth.get(c.timeEntryId) === periodMonth)
        .map(c => ({ sourceType: 'time', sourceId: c.timeEntryId, wbsCode: c.wbsCode || terms.wbsCode || null, label: `${c.levelCode} · ${Number(c.hours)} hours`, amountPaise: Number(c.billAmountPaise) }));
      const expenses = await ExpenseClaim.findAll({ where: { projectId, status: { [Op.in]: ['APPROVED', 'PAID'] }, isBillableToClient: true, spendDate: { [Op.between]: [`${periodMonth}-01`, `${periodMonth}-31`] } }, transaction: tx });
      lines.push(...expenses.filter(e => !used.has(`expense:${e.id}`)).map(e => ({ sourceType: 'expense', sourceId: e.id, wbsCode: terms.wbsCode || null, label: e.title, amountPaise: Number(e.amountPaise) })));
    } else {
      const milestone = await Milestone.findOne({ where: { id: data.milestoneId, projectId, status: 'Completed' }, transaction: tx });
      if (!milestone || used.has(`milestone:${milestone.id}`)) fail(409, 'Choose a completed, unbilled milestone.');
      if (!cents(data.amountPaise) || Number(data.amountPaise) <= 0) fail(400, 'Enter a positive milestone billing amount.');
      const billed = await BillingDocument.sum('totalPaise', { where: { projectId, status: { [Op.in]: ['APPROVED', 'ISSUED', 'PAID'] } }, transaction: tx });
      if (Number(billed || 0) + Number(data.amountPaise) > Number(terms.contractValuePaise)) fail(409, 'This bill would exceed the approved fixed fee.');
      lines = [{ sourceType: 'milestone', sourceId: milestone.id, wbsCode: terms.wbsCode || null, label: milestone.title, amountPaise: Number(data.amountPaise) }];
    }
    if (!lines.length) fail(409, 'There are no approved, unbilled items for this project.');
    const totalPaise = lines.reduce((sum, line) => sum + line.amountPaise, 0);
    if (!Number.isSafeInteger(totalPaise)) fail(400, 'Billing total is too large.');
    if (Number(terms.contractValuePaise) > 0) {
      const billed = await BillingDocument.sum('totalPaise', { where: { projectId, status: { [Op.in]: ['APPROVED', 'ISSUED', 'PAID'] } }, transaction: tx });
      if (Number(billed || 0) + totalPaise > Number(terms.contractValuePaise)) fail(409, 'This bill would exceed the approved contract value.');
    }
    const document = await BillingDocument.create({ projectId, termsId: terms.id, periodMonth, lines, totalPaise, preparedById: user.id }, { transaction: tx });
    await event(projectId, 'document', document.id, 'DRAFTED', user.id, { totalPaise, lineCount: lines.length }, tx);
    return json(document);
  });
}
async function submitDraft(user, projectId, id) {
  return sequelize.transaction(async tx => {
    const { project } = await scope(user, projectId, 'manager', tx);
    const document = await BillingDocument.findOne({ where: { id, projectId }, transaction: tx, lock: tx.LOCK.UPDATE });
    if (!document || document.status !== 'DRAFT') fail(409, 'This billing draft is no longer editable.');
    await document.update({ status: 'SUBMITTED', submittedAt: new Date() }, { transaction: tx });
    await event(projectId, 'document', id, 'SUBMITTED', user.id, {}, tx);
    await notify(project, await leaders(project.workspace_id, tx), 'Billing draft needs approval', tx, 'documents', {
      eventKey: `billing:document:${id}:submitted`, category: 'action', entityType: 'billing_document', entityId: id, sender: user });
    return json(document);
  });
}
async function decideDocument(user, projectId, id, decision, reason = '') {
  if (!['approve', 'reject'].includes(decision)) fail(400, 'Choose approve or reject.');
  if (decision === 'reject' && String(reason).trim().length < 5) fail(400, 'Give a reason for rejection.');
  return sequelize.transaction(async tx => {
    const { project } = await scope(user, projectId, 'leadership', tx);
    const document = await BillingDocument.findOne({ where: { id, projectId }, transaction: tx, lock: tx.LOCK.UPDATE });
    if (!document || document.status !== 'SUBMITTED') fail(409, 'This billing draft is no longer pending.');
    if (document.preparedById === user.id) fail(403, 'You cannot approve your own billing draft.');
    if (decision === 'approve') {
      const terms = await BillingTerms.findByPk(document.termsId, { transaction: tx });
      if (!terms || terms.status !== 'APPROVED') fail(409, 'The rate card changed. Create a fresh billing draft.');
      for (const line of document.lines) {
        if (await BilledSource.findOne({ where: { sourceType: line.sourceType, sourceId: line.sourceId }, transaction: tx })) fail(409, 'An item in this draft has already been billed. Create a fresh draft.');
        if (line.sourceType === 'time') {
          const charge = await BillingTimeCharge.findByPk(line.sourceId, { transaction: tx, lock: tx.LOCK.UPDATE });
          if (!charge || charge.projectId !== projectId || charge.billingDocumentId || Number(charge.billAmountPaise) !== line.amountPaise) fail(409, 'A time charge changed. Create a fresh draft.');
          await charge.update({ billingDocumentId: id }, { transaction: tx });
        } else if (line.sourceType === 'expense') {
          const expense = await ExpenseClaim.findByPk(line.sourceId, { transaction: tx });
          if (!expense || expense.projectId !== projectId || !['APPROVED', 'PAID'].includes(expense.status) || !expense.isBillableToClient || Number(expense.amountPaise) !== line.amountPaise) fail(409, 'An expense changed. Create a fresh draft.');
        } else if (line.sourceType === 'milestone') {
          const milestone = await Milestone.findByPk(line.sourceId, { transaction: tx });
          if (!milestone || milestone.projectId !== projectId || milestone.status !== 'Completed') fail(409, 'The milestone is no longer completed.');
        } else fail(409, 'Unknown billing source.');
        await BilledSource.create({ documentId: id, projectId, sourceType: line.sourceType, sourceId: line.sourceId, amountPaise: line.amountPaise }, { transaction: tx });
      }
      if (Number(terms.contractValuePaise) > 0) {
        const previous = await BillingDocument.sum('totalPaise', { where: { projectId, id: { [Op.ne]: id }, status: { [Op.in]: ['APPROVED', 'ISSUED', 'PAID'] } }, transaction: tx });
        if (Number(previous || 0) + Number(document.totalPaise) > Number(terms.contractValuePaise)) fail(409, 'Approved bills would exceed the contract value.');
      }
    }
    await document.update({ status: decision === 'approve' ? 'APPROVED' : 'REJECTED', approvedById: user.id, approvedAt: new Date() }, { transaction: tx });
    await event(projectId, 'document', id, decision.toUpperCase(), user.id, { reason: String(reason).trim() }, tx);
    await resolveWorkflowActions({ entityType: 'billing_document', entityId: id, transaction: tx });
    await notify(project, [document.submittedById || project.managerId], 'Billing draft ' + (decision === 'approve' ? 'approved' : 'rejected'), tx, 'documents', {
      eventKey: `billing:document:${id}:${decision}`, category: 'decision', entityType: 'billing_document', entityId: id, sender: user });
    return json(document);
  });
}
async function recordIssue(user, projectId, id, reference) {
  const clean = String(reference || '').trim();
  if (!clean || clean.length > 100) fail(400, 'Enter the external invoice reference.');
  return sequelize.transaction(async tx => {
    await scope(user, projectId, 'manager', tx);
    const document = await BillingDocument.findOne({ where: { id, projectId }, transaction: tx, lock: tx.LOCK.UPDATE });
    if (!document || document.status !== 'APPROVED') fail(409, 'Approve the billing draft before recording issuance.');
    if (await BillingDocument.findOne({ where: { invoiceReference: clean }, transaction: tx })) fail(409, 'Invoice reference already recorded.');
    await document.update({ status: 'ISSUED', invoiceReference: clean, issuedAt: new Date() }, { transaction: tx });
    await event(projectId, 'document', id, 'ISSUED', user.id, { invoiceReference: clean }, tx);
    return json(document);
  });
}
async function recordPaid(user, projectId, id, reference) {
  const clean = String(reference || '').trim();
  if (!clean || clean.length > 100) fail(400, 'Enter a payment reference before marking the bill paid.');
  return sequelize.transaction(async tx => {
    await scope(user, projectId, 'leadership', tx);
    const document = await BillingDocument.findOne({ where: { id, projectId }, transaction: tx, lock: tx.LOCK.UPDATE });
    if (!document || document.status !== 'ISSUED') fail(409, 'Only an issued bill can be marked paid.');
    await document.update({ status: 'PAID', paidAt: new Date(), paymentReference: clean }, { transaction: tx });
    await event(projectId, 'document', id, 'PAID', user.id, { paymentReference: clean }, tx);
    return json(document);
  });
}

const dateOnly = value => /^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) && (() => { const date = new Date(`${value}T00:00:00Z`); return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value; })();

async function portfolio(user, workspaceId, month) {
  if (!['manager', 'leadership'].includes(role(user))) fail(403, 'Financial data is restricted to Managers and Leadership.');
  if (!workspaceId) fail(400, 'Choose a workspace.');
  const member = await WorkspaceMember.findOne({ where: { workspace_id: workspaceId, user_id: user.id, status: 'active' } });
  const workspace = await Workspace.findByPk(workspaceId);
  if (!member || workspace?.status !== 'active') fail(404, 'Workspace not found.');
  const where = { workspace_id: workspaceId, ...(role(user) === 'manager' ? { managerId: user.id } : {}) };
  const projects = await Project.findAll({ where, attributes: ['id'] });
  return projectFinancials.calculate(projects.map(project => project.id), month || null);
}

async function expenditure(user, projectId, month) {
  await scope(user, projectId);
  return projectFinancials.calculate([projectId], month || null);
}

async function postExpenditure(user, projectId, data) {
  const amountPaise = Number(data.amountPaise);
  const spendDate = String(data.spendDate || '');
  const category = String(data.category || '').trim();
  const description = String(data.description || '').trim();
  const reference = String(data.reference || '').trim() || null;
  const evidence = String(data.evidence || '').trim() || null;
  if (!cents(amountPaise) || amountPaise <= 0 || !dateOnly(spendDate) || !category || category.length > 60 || description.length < 3 || description.length > 500 || (reference && reference.length > 120) || (evidence && evidence.length > 500)) fail(400, 'Enter a valid date, positive amount, category and description.');
  return sequelize.transaction(async tx => {
    const { project } = await scope(user, projectId, 'read', tx);
    if (reference && await ExtraExpenditure.findOne({ where: { projectId, reference }, transaction: tx })) fail(409, 'This reference was already recorded. Use a new reference for a correction.');
    const row = await ExtraExpenditure.create({ projectId, amountPaise, spendDate, category, description, reference, evidence, postedById: user.id }, { transaction: tx });
    await event(projectId, 'expenditure', row.id, 'POSTED', user.id, { amountPaise, spendDate }, tx);
    await notify(project, role(user) === 'manager' ? await leaders(project.workspace_id, tx) : [project.managerId], 'Extra expenditure posted', tx, 'expenditure', {
      eventKey: `billing:extra:${row.id}:posted`, entityType: 'extra_expenditure', entityId: row.id, sender: user });
    return json(row);
  });
}

async function reverseExpenditure(user, projectId, id, reason) {
  const clean = String(reason || '').trim();
  if (clean.length < 5 || clean.length > 500) fail(400, 'Enter a reversal reason of at least five characters.');
  return sequelize.transaction(async tx => {
    const { project } = await scope(user, projectId, 'read', tx);
    const row = await ExtraExpenditure.findOne({ where: { id, projectId }, transaction: tx, lock: tx.LOCK.UPDATE });
    if (!row || row.reversedAt) fail(409, 'This expenditure is unavailable or already reversed.');
    await row.update({ reversedAt: new Date(), reversedById: user.id, reversalReason: clean }, { transaction: tx });
    await event(projectId, 'expenditure', id, 'REVERSED', user.id, { reason: clean, amountPaise: Number(row.amountPaise) }, tx);
    await notify(project, role(user) === 'manager' ? await leaders(project.workspace_id, tx) : [project.managerId], 'Extra expenditure reversed', tx, 'expenditure', {
      eventKey: `billing:extra:${id}:reversed`, entityType: 'extra_expenditure', entityId: id, sender: user });
    return json(row);
  });
}

async function reserveSources(document, projectId, tx) {
  const terms = await BillingTerms.findByPk(document.termsId, { transaction: tx });
  if (!terms || terms.status !== 'APPROVED') fail(409, 'The rate card changed. Create a fresh billing draft.');
  const prior = await BillingDocument.sum('totalPaise', { where: { projectId, id: { [Op.ne]: document.id }, status: { [Op.in]: ['APPROVED', 'ISSUED', 'PAID'] } }, transaction: tx });
  if (Number(terms.contractValuePaise) > 0 && Number(prior || 0) + Number(document.totalPaise) > Number(terms.contractValuePaise)) fail(409, 'The bill exceeds the approved contract value.');
  for (const line of document.lines) {
    if (await BilledSource.findOne({ where: { sourceType: line.sourceType, sourceId: line.sourceId }, transaction: tx })) fail(409, 'An item in this draft was already billed. Create a fresh draft.');
    if (line.sourceType === 'time') {
      const charge = await BillingTimeCharge.findByPk(line.sourceId, { transaction: tx, lock: tx.LOCK.UPDATE });
      if (!charge || charge.projectId !== projectId || charge.billingDocumentId || Number(charge.billAmountPaise) !== Number(line.amountPaise)) fail(409, 'A time charge changed. Create a fresh draft.');
      await charge.update({ billingDocumentId: document.id }, { transaction: tx });
    } else if (line.sourceType === 'expense') {
      const claim = await ExpenseClaim.findByPk(line.sourceId, { transaction: tx });
      if (!claim || claim.projectId !== projectId || !['APPROVED', 'PAID'].includes(claim.status) || !claim.isBillableToClient || Number(claim.amountPaise) !== Number(line.amountPaise)) fail(409, 'A claim changed. Create a fresh draft.');
    } else if (line.sourceType === 'milestone') {
      const milestone = await Milestone.findByPk(line.sourceId, { transaction: tx });
      if (!milestone || milestone.projectId !== projectId || milestone.status !== 'Completed') fail(409, 'The milestone is no longer complete.');
    } else fail(409, 'Unknown billing source.');
    await BilledSource.create({ documentId: document.id, projectId, sourceType: line.sourceType, sourceId: line.sourceId, amountPaise: line.amountPaise }, { transaction: tx });
  }
}

async function finalizeDocument(user, projectId, id, data) {
  const reference = String(data.invoiceReference || '').trim();
  const externalInvoiceTotalPaise = Number(data.externalInvoiceTotalPaise);
  if (!reference || reference.length > 100 || !cents(externalInvoiceTotalPaise) || externalInvoiceTotalPaise <= 0) fail(400, 'Enter the external invoice reference and actual gross total.');
  return sequelize.transaction(async tx => {
    const { project } = await scope(user, projectId, 'manager', tx);
    const document = await BillingDocument.findOne({ where: { id, projectId }, transaction: tx, lock: tx.LOCK.UPDATE });
    if (!document || !['DRAFT', 'SUBMITTED', 'APPROVED'].includes(document.status)) fail(409, 'Only an open billing draft or approved legacy bill can be finalized.');
    if (await BillingDocument.findOne({ where: { invoiceReference: reference }, transaction: tx })) fail(409, 'Invoice reference already recorded.');
    if (document.status !== 'APPROVED') await reserveSources(document, projectId, tx);
    await document.update({ status: 'ISSUED', invoiceReference: reference, externalInvoiceTotalPaise, issuedAt: new Date() }, { transaction: tx });
    await event(projectId, 'document', id, 'FINALIZED', user.id, { invoiceReference: reference, externalInvoiceTotalPaise }, tx);
    await notify(project, await leaders(project.workspace_id, tx), 'External invoice finalized', tx, 'billing', {
      eventKey: `billing:document:${id}:finalized`, entityType: 'billing_document', entityId: id, sender: user });
    await resolveWorkflowActions({ entityType: 'billing_document', entityId: id, transaction: tx });
    return json(document);
  });
}

async function recordPayment(user, projectId, id, data) {
  const amountPaise = Number(data.amountPaise);
  const paidDate = String(data.paidDate || '');
  const reference = String(data.reference || '').trim();
  if (!cents(amountPaise) || amountPaise <= 0 || !dateOnly(paidDate) || !reference || reference.length > 120) fail(400, 'Enter the payment date, amount and reference.');
  return sequelize.transaction(async tx => {
    const { project } = await scope(user, projectId, 'manager', tx);
    const document = await BillingDocument.findOne({ where: { id, projectId }, transaction: tx, lock: tx.LOCK.UPDATE });
    if (!document || !['ISSUED', 'PAID'].includes(document.status) || document.externalInvoiceTotalPaise == null) fail(409, 'This invoice needs a verified gross total before recording payments.');
    const payments = await BillingPayment.findAll({ where: { documentId: id, reversedAt: null }, transaction: tx });
    if (payments.reduce((sum, row) => sum + Number(row.amountPaise), 0) + amountPaise > Number(document.externalInvoiceTotalPaise)) fail(409, 'Payment would exceed the external invoice total.');
    if (await BillingPayment.findOne({ where: { projectId, reference }, transaction: tx })) fail(409, 'This payment reference is already recorded.');
    const payment = await BillingPayment.create({ documentId: id, projectId, paidDate, amountPaise, reference, recordedById: user.id }, { transaction: tx });
    const collected = payments.reduce((sum, row) => sum + Number(row.amountPaise), amountPaise);
    await document.update({ status: collected === Number(document.externalInvoiceTotalPaise) ? 'PAID' : 'ISSUED', paidAt: collected === Number(document.externalInvoiceTotalPaise) ? new Date() : null }, { transaction: tx });
    await event(projectId, 'payment', payment.id, 'RECORDED', user.id, { documentId: id, amountPaise, reference }, tx);
    await notify(project, await leaders(project.workspace_id, tx), 'Client payment recorded', tx, 'billing', {
      eventKey: `billing:payment:${payment.id}:recorded`, entityType: 'billing_payment', entityId: payment.id, sender: user });
    return json(payment);
  });
}

async function reversePayment(user, projectId, id, reason) {
  const clean = String(reason || '').trim();
  if (clean.length < 5 || clean.length > 500) fail(400, 'Enter a reversal reason of at least five characters.');
  return sequelize.transaction(async tx => {
    await scope(user, projectId, 'manager', tx);
    const payment = await BillingPayment.findOne({ where: { id, projectId }, transaction: tx, lock: tx.LOCK.UPDATE });
    if (!payment || payment.reversedAt) fail(409, 'Payment is unavailable or already reversed.');
    const document = await BillingDocument.findByPk(payment.documentId, { transaction: tx, lock: tx.LOCK.UPDATE });
    await payment.update({ reversedAt: new Date(), reversedById: user.id, reversalReason: clean }, { transaction: tx });
    await document.update({ status: 'ISSUED', paidAt: null }, { transaction: tx });
    await event(projectId, 'payment', id, 'REVERSED', user.id, { reason: clean, documentId: payment.documentId }, tx);
    return json(payment);
  });
}

module.exports = { scope, summary, portfolio, expenditure, postExpenditure, reverseExpenditure, saveTerms, approveTime, revokeTime, createDraft, submitDraft, decideDocument, recordIssue, recordPaid, finalizeDocument, recordPayment, reversePayment };
