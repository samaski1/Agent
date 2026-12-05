const { randomUUID } = require('crypto');
const { Op } = require('sequelize');
const {
  User, Workspace, WorkspaceMember, Project, OrgLeave,
  ExpenseClaim, ExpenseAuditEvent, ExpenseReceipt, ExpenseBudget, ExpensePolicy,
  ExpenseDelegation, ExpenseCounter
} = require('../models/index');
const { transaction } = require('./transactions');
const { dateKey, validDate, daysBetween } = require('./pmoDates');
const { accessibleWorkspaceIds, httpError } = require('./workspaceScope');
const { notifyWorkflow, resolveWorkflowActions } = require('./workflowNotifications');
const { calculate: projectFinancials } = require('./projectFinancials');

const CATEGORIES = new Set(['FOOD', 'TRAVEL', 'LODGING', 'CLIENT_ENTERTAINMENT', 'PROJECT_SUPPLIES', 'OTHER']);
const PENDING_MANAGER = 'PENDING_MANAGER_APPROVAL';
const PENDING_LEADERSHIP = 'PENDING_LEADERSHIP_APPROVAL';
const APPROVAL_STATUSES = new Set([PENDING_MANAGER, PENDING_LEADERSHIP, 'ESCALATED']);
const OPEN_PROJECT_STATUSES = ['In Progress', 'Active', 'Planning'];
const DEFAULT_POLICY = { categoryCapsPaise: { FOOD: 150000, LODGING: 600000 }, receiptThresholdPaise: 50000, lateDays: 60, reminderHours: 48, escalationHours: 96 };
const normRole = role => String(role || '').toLowerCase() === 'team member' ? 'user' : String(role || '').toLowerCase();
const short = (value, max) => typeof value === 'string' ? value.trim().slice(0, max + 1) : '';

function amountToPaise(amount) {
  const match = /^(?:0|[1-9]\d{0,11})(?:\.(\d{1,2}))?$/.exec(String(amount ?? '').trim());
  if (!match) throw httpError(400, 'Enter a positive INR amount with up to two decimal places.');
  const whole = String(amount).trim().split('.')[0];
  const paise = Number(whole) * 100 + Number((match[1] || '').padEnd(2, '0'));
  if (!Number.isSafeInteger(paise) || paise <= 0) throw httpError(400, 'Enter a positive INR amount.');
  return paise;
}
const asNumber = value => Number(value || 0);
const publicClaim = claim => ({ ...claim.toJSON(), amount: asNumber(claim.amountPaise) / 100 });
const policyFor = async (workspaceId, tx) => ({ ...DEFAULT_POLICY, ...((await ExpensePolicy.findByPk(workspaceId, { transaction: tx }))?.toJSON() || {}) });

async function audit(claim, actor, action, previousStatus, comments, tx) {
  return ExpenseAuditEvent.create({ id: randomUUID(), expenseClaimId: claim.id, actorId: actor?.id || null,
    actorRole: normRole(actor?.role) || 'system', action, previousStatus, newStatus: claim.status,
    comments: comments || null, createdAt: new Date() }, { transaction: tx });
}

async function notify(claim, recipientIds, title, message, tx) {
  const category = title === 'Expense needs info' ? 'decision'
    : /needed|needs|reassigned|rerouted|exception/i.test(title) ? 'action'
      : /approved|rejected|escalated/i.test(title) ? 'decision' : 'reminder';
  await notifyWorkflow({ eventKey: `expense:${claim.id}:${claim.version}:${title}`, type: 'expense', title, message,
    projectId: claim.projectId, workspaceId: claim.workspaceId, recipientIds, category,
    entityType: 'expense_claim', entityId: claim.id, priority: category === 'action' ? 'High' : 'Normal',
    navigateTo: `/expenses?claimId=${encodeURIComponent(claim.id)}`, transaction: tx });
}

async function leadershipIds(workspaceId, tx) {
  const members = await WorkspaceMember.findAll({ where: { workspace_id: workspaceId, status: 'active' }, attributes: ['user_id'], transaction: tx });
  if (!members.length) return [];
  const users = await User.findAll({ where: { id: { [Op.in]: members.map(item => item.user_id) }, status: 'active' }, attributes: ['id', 'role'], transaction: tx });
  return users.filter(user => normRole(user.role) === 'leadership').map(user => user.id);
}

async function eligibleProject(user, projectId, tx) {
  const project = await Project.findByPk(projectId, { transaction: tx });
  if (!project) throw httpError(404, 'Project not found.');
  const workspace = await Workspace.findByPk(project.workspace_id, { transaction: tx });
  if (!workspace || workspace.status !== 'active') throw httpError(400, 'Choose an active workspace.');
  const member = await WorkspaceMember.findOne({ where: { workspace_id: project.workspace_id, user_id: user.id, status: 'active' }, transaction: tx });
  if (!member) throw httpError(403, 'Join the project workspace before raising an expense.');
  if (!OPEN_PROJECT_STATUSES.some(status => status.toLowerCase() === String(project.status || '').toLowerCase()))
    throw httpError(400, 'Expenses require an open project.');
  return { project, workspace };
}

async function eligibleProjects(user) {
  const workspaces = await accessibleWorkspaceIds(user);
  const memberships = await WorkspaceMember.findAll({ where: { workspace_id: { [Op.in]: workspaces }, user_id: user.id, status: 'active' }, attributes: ['workspace_id'] });
  const projects = await Project.findAll({ where: { workspace_id: { [Op.in]: memberships.map(member => member.workspace_id) }, status: { [Op.in]: OPEN_PROJECT_STATUSES } }, order: [['name', 'ASC']] });
  return projects.map(project => ({ id: project.id, code: project.code, name: project.name, workspaceId: project.workspace_id, managerId: project.managerId }));
}

function validateFields(data) {
  const title = short(data.title, 200);
  const merchantName = short(data.merchantName, 200);
  const category = String(data.category || '').toUpperCase();
  if (!title || title.length > 200 || !merchantName || merchantName.length > 200) throw httpError(400, 'Enter a title and merchant of at most 200 characters.');
  if (!CATEGORIES.has(category)) throw httpError(400, 'Choose a valid expense category.');
  if (!validDate(data.spendDate)) throw httpError(400, 'Enter a valid spend date in YYYY-MM-DD format.');
  const descriptionNotes = short(data.descriptionNotes || '', 4000);
  const justification = short(data.justification || '', 2000);
  if (descriptionNotes.length > 4000 || justification.length > 2000) throw httpError(400, 'Notes or justification are too long.');
  return { title, merchantName, category, spendDate: data.spendDate,
    amountPaise: amountToPaise(data.amount), currency: 'INR',
    isBillableToClient: data.isBillableToClient === true,
    descriptionNotes: descriptionNotes || null, justification: justification || null };
}

async function createDraft(user, data) {
  return transaction(async tx => {
    const { project, workspace } = await eligibleProject(user, data.projectId, tx);
    const fields = validateFields(data);
    if (fields.spendDate > dateKey(new Date(), workspace.timezone)) throw httpError(400, 'Cannot raise expenses for future dates.');
    const year = Number(dateKey(new Date(), workspace.timezone).slice(0, 4));
    const [counter] = await ExpenseCounter.findOrCreate({ where: { year }, defaults: { nextNumber: 1 }, transaction: tx });
    await counter.reload({ transaction: tx, lock: tx.LOCK.UPDATE });
    const number = counter.nextNumber;
    await counter.update({ nextNumber: number + 1 }, { transaction: tx });
    const claim = await ExpenseClaim.create({ id: randomUUID(), claimNumber: `EXP-${year}-${String(number).padStart(5, '0')}`,
      workspaceId: workspace.id, projectId: project.id, claimantId: user.id, claimantRole: normRole(user.role),
      assignedManagerId: normRole(user.role) === 'manager' && data.assignToSelf === true ? user.id : project.managerId,
      status: 'DRAFT', ...fields }, { transaction: tx });
    await audit(claim, user, 'CREATED', null, null, tx);
    if (claim.assignedManagerId === user.id && normRole(user.role) === 'manager') await audit(claim, user, 'SELF_ASSIGNED_BY_MANAGER', 'DRAFT', null, tx);
    return publicClaim(claim);
  });
}

async function editableClaim(id, user, tx) {
  const claim = await ExpenseClaim.findByPk(id, { transaction: tx, lock: tx?.LOCK.UPDATE });
  if (!claim) throw httpError(404, 'Expense not found.');
  if (claim.claimantId !== user.id) throw httpError(403, 'Only the claimant can edit this expense.');
  if (!['DRAFT', 'NEEDS_INFO'].includes(claim.status)) throw httpError(409, 'This claim is already under review.');
  return claim;
}

async function editClaim(id, user, data) {
  return transaction(async tx => {
    const claim = await editableClaim(id, user, tx);
    const fields = validateFields({ ...publicClaim(claim), ...data });
    const { workspace } = await eligibleProject(user, claim.projectId, tx);
    if (fields.spendDate > dateKey(new Date(), workspace.timezone)) throw httpError(400, 'Cannot raise expenses for future dates.');
    await claim.update({ ...fields, version: claim.version + 1 }, { transaction: tx });
    await audit(claim, user, 'EDITED', claim.status, null, tx);
    return publicClaim(claim);
  });
}

async function policyCheck(claim, workspace, tx) {
  const policy = await policyFor(workspace.id, tx);
  const today = dateKey(new Date(), workspace.timezone);
  if (claim.spendDate > today) throw httpError(400, 'Cannot raise expenses for future dates.');
  const flags = [];
  if (daysBetween(claim.spendDate, today) > policy.lateDays) flags.push('LATE_SUBMISSION_WARNING');
  const cap = Number(policy.categoryCapsPaise?.[claim.category]);
  if (Number.isFinite(cap) && cap > 0) {
    const priorClaims = await ExpenseClaim.findAll({ where: { id: { [Op.ne]: claim.id }, claimantId: claim.claimantId,
      spendDate: claim.spendDate, category: claim.category, status: { [Op.notIn]: ['DRAFT', 'REJECTED'] } }, attributes: ['amountPaise'], transaction: tx });
    const dayTotal = priorClaims.reduce((sum, item) => sum + asNumber(item.amountPaise), asNumber(claim.amountPaise));
    if (dayTotal > cap) flags.push('WARNING_CAP_EXCEEDED');
  }
  const receiptRequired = asNumber(claim.amountPaise) > asNumber(policy.receiptThresholdPaise) || ['TRAVEL', 'LODGING'].includes(claim.category);
  if (receiptRequired && !claim.receiptId) throw httpError(400, 'Upload a receipt before submitting this expense.');
  const duplicate = await ExpenseClaim.findOne({ where: { id: { [Op.ne]: claim.id }, claimantId: claim.claimantId,
    spendDate: claim.spendDate, amountPaise: claim.amountPaise, category: claim.category,
    status: { [Op.notIn]: ['DRAFT', 'REJECTED'] } }, transaction: tx });
  if (duplicate) flags.push('DUPLICATE_POSSIBLE');
  if (claim.receiptHash) {
    const sameReceipt = await ExpenseClaim.findOne({ where: { id: { [Op.ne]: claim.id }, claimantId: claim.claimantId,
      receiptHash: claim.receiptHash, status: { [Op.notIn]: ['DRAFT', 'REJECTED'] } }, transaction: tx });
    if (sameReceipt) throw httpError(409, 'This receipt was already submitted in another claim.');
  }
  const budget = await ExpenseBudget.findByPk(claim.projectId, { transaction: tx });
  if (budget?.limitPaise != null && asNumber(budget.postedPaise) + asNumber(claim.amountPaise) > asNumber(budget.limitPaise)) flags.push('BUDGET_OVERFLOW');
  const projectFinancial = (await projectFinancials([claim.projectId], null, { transaction: tx })).projects[0];
  if (projectFinancial?.budgetPaise > 0 && projectFinancial.actualPaise + asNumber(claim.amountPaise) > projectFinancial.budgetPaise) flags.push('PROJECT_BUDGET_OVERFLOW');
  if (flags.length && (!claim.justification || claim.justification.trim().length < 10)) throw httpError(400, 'Explain the policy warning in at least 10 characters before submitting.');
  return flags;
}

async function submitClaim(id, user) {
  return transaction(async tx => {
    const claim = await editableClaim(id, user, tx);
    const previous = claim.status;
    const { project, workspace } = await eligibleProject(user, claim.projectId, tx);
    const flags = await policyCheck(claim, workspace, tx);
    const currentRole = normRole(user.role);
    const manager = project.managerId && await User.findByPk(project.managerId, { transaction: tx });
    const managerMember = manager && await WorkspaceMember.findOne({ where: { workspace_id: workspace.id, user_id: manager.id, status: 'active' }, transaction: tx });
    const activeManager = manager?.status === 'active' && normRole(manager.role) === 'manager' && !!managerMember;
    const managerClaim = ['user', 'pmo'].includes(currentRole);
    if (managerClaim && (!activeManager || project.managerId === user.id))
      throw httpError(409, 'Assign an active project manager in this workspace before submitting this claim.');
    let tier = managerClaim ? 'manager' : 'leadership';
    if (previous === 'NEEDS_INFO' && claim.needsInfoTier === 'leadership' &&
        (!managerClaim || claim.escalatedAt || flags.includes('BUDGET_OVERFLOW'))) tier = 'leadership';
    const executives = tier === 'leadership' ? (await leadershipIds(workspace.id, tx)).filter(id => id !== user.id) : [];
    if (tier === 'leadership' && !executives.length) throw httpError(409, 'An active peer Leadership approver must be assigned to this workspace.');
    const status = tier === 'manager' ? PENDING_MANAGER : PENDING_LEADERSHIP;
    await claim.update({ claimantRole: currentRole, assignedManagerId: currentRole === 'manager' && claim.assignedManagerId === user.id ? user.id : project.managerId,
      requiredApproverRole: tier, status, policyFlags: flags,
      policyStatus: flags.includes('BUDGET_OVERFLOW') ? 'BUDGET_OVERFLOW' : flags[0] || 'PASS',
      needsInfoTier: null, needsInfoById: null, rejectionOrQueryReason: null,
      submittedAt: new Date(), lastReminderAt: null, escalatedAt: null, version: claim.version + 1 }, { transaction: tx });
    await audit(claim, user, previous === 'NEEDS_INFO' ? 'RESUBMITTED' : 'SUBMITTED', previous, claim.justification, tx);
    if (tier === 'leadership') await audit(claim, user, 'ROUTED_TO_LEADERSHIP', status, null, tx);
    await notify(claim, tier === 'manager' ? [project.managerId] : executives,
      'Expense approval needed', `${claim.claimNumber}: ${claim.title}`, tx);
    return publicClaim(claim);
  });
}

async function canView(claim, user, tx) {
  if (claim.claimantId === user.id) return true;
  const ids = await accessibleWorkspaceIds(user);
  if (!ids.includes(claim.workspaceId)) return false;
  const role = normRole(user.role);
  if (role === 'pmo' || role === 'leadership') return true;
  if (role !== 'manager') return false;
  const project = await Project.findByPk(claim.projectId, { transaction: tx });
  return claim.assignedManagerId === user.id || project?.managerId === user.id;
}

async function detail(id, user) {
  const claim = await ExpenseClaim.findByPk(id);
  if (!claim || !await canView(claim, user)) throw httpError(404, 'Expense not found.');
  const history = await ExpenseAuditEvent.findAll({ where: { expenseClaimId: claim.id }, order: [['createdAt', 'ASC']] });
  const receipt = claim.receiptId ? await ExpenseReceipt.findByPk(claim.receiptId) : null;
  return { ...publicClaim(claim), history, receipt: receipt ? { id: receipt.id, originalName: receipt.originalName, size: receipt.size, mimeType: receipt.mimeType } : null };
}

async function listClaims(user, queue = false, workspaceId = null, page = 0, status = null) {
  const pageNumber = Number(page);
  if (!Number.isInteger(pageNumber) || pageNumber < 0 || pageNumber > 10000) throw httpError(400, 'Invalid expense page.');
  const validStatuses = new Set(['DRAFT', PENDING_MANAGER, PENDING_LEADERSHIP, 'NEEDS_INFO', 'APPROVED', 'REJECTED', 'ESCALATED', 'PAID']);
  if (status && !validStatuses.has(status)) throw httpError(400, 'Invalid expense status filter.');
  const ids = await accessibleWorkspaceIds(user);
  if (workspaceId && !ids.includes(workspaceId)) throw httpError(403, 'Workspace is outside your access.');
  const where = { workspaceId: { [Op.in]: workspaceId ? [workspaceId] : ids } };
  if (!queue) { where.claimantId = user.id; if (status) where.status = status; }
  else {
    const role = normRole(user.role);
    if (role === 'user') throw httpError(403, 'Approval queue is for reviewers.');
    if (role === 'manager') {
      const managed = await Project.findAll({ where: { managerId: user.id, workspace_id: { [Op.in]: ids } }, attributes: ['id'] });
      where[Op.or] = [{ assignedManagerId: user.id }, { projectId: { [Op.in]: managed.map(project => project.id) } }];
    }
    where.status = status ? (APPROVAL_STATUSES.has(status) ? status : { [Op.in]: [] }) : { [Op.in]: [PENDING_MANAGER, PENDING_LEADERSHIP, 'ESCALATED'] };
  }
  const records = await ExpenseClaim.findAll({ where, order: [['createdAt', 'DESC'], ['id', 'DESC']], limit: 100, offset: pageNumber * 100 });
  return records.map(publicClaim);
}

async function delegatedPmo(user, claim, tx) {
  if (normRole(user.role) !== 'pmo' || claim.claimantRole === 'leadership') return false;
  const record = await ExpenseDelegation.findOne({ where: { workspaceId: claim.workspaceId, delegateId: user.id, active: true,
    startsAt: { [Op.lte]: new Date() }, endsAt: { [Op.gte]: new Date() } }, transaction: tx });
  if (!record) return false;
  const executive = await User.findByPk(record.executiveId, { transaction: tx });
  return executive?.status === 'active' && normRole(executive.role) === 'leadership';
}

async function decide(id, user, action, expectedVersion, comment) {
  if (!Number.isInteger(expectedVersion)) throw httpError(400, 'Send the current claim version.');
  if (!['approve', 'reject', 'request-info', 'verify'].includes(action)) throw httpError(400, 'Invalid decision.');
  const note = short(comment || '', 2000);
  if (['reject', 'request-info'].includes(action) && (note.length < 10 || note.length > 2000)) throw httpError(400, 'Enter a reason of 10 to 2000 characters.');
  return transaction(async tx => {
    const claim = await ExpenseClaim.findByPk(id, { transaction: tx, lock: tx.LOCK.UPDATE });
    if (!claim) throw httpError(404, 'Expense not found.');
    if (!await canView(claim, user, tx)) throw httpError(403, 'You cannot review this claim.');
    if (claim.version !== expectedVersion || !APPROVAL_STATUSES.has(claim.status)) throw httpError(409, 'This claim has already changed. Refresh before deciding.');
    if (claim.claimantId === user.id && action !== 'verify') throw httpError(403, 'Self-approval is strictly prohibited; this claim must go to another approver.');
    const project = await Project.findByPk(claim.projectId, { transaction: tx });
    const currentClaimant = await User.findByPk(claim.claimantId, { transaction: tx });
    const role = normRole(user.role);
    const prior = claim.status;
    const managerTier = claim.status === PENDING_MANAGER && claim.requiredApproverRole === 'manager';
    const authorizedManager = role === 'manager' && project?.managerId === user.id && claim.assignedManagerId === user.id;
    if (action === 'verify' && managerTier) throw httpError(400, 'Manager verification only applies to a manager-raised expense awaiting Leadership.');
    if (managerTier && (!['user', 'pmo'].includes(normRole(currentClaimant?.role)) || project.managerId === claim.claimantId)) {
      await claim.update({ status: PENDING_LEADERSHIP, claimantRole: normRole(currentClaimant?.role), requiredApproverRole: 'leadership', version: claim.version + 1 }, { transaction: tx });
      await audit(claim, user, 'ROUTED_TO_LEADERSHIP', prior, 'Claimant role or project ownership changed during approval.', tx);
      await resolveWorkflowActions({ entityType: 'expense_claim', entityId: claim.id, transaction: tx });
      await notify(claim, await leadershipIds(claim.workspaceId, tx), 'Expense rerouted to Leadership', claim.claimNumber, tx);
      return { claim: publicClaim(claim), rerouted: true };
    }
    if (managerTier && project?.managerId !== claim.assignedManagerId) {
      await resolveWorkflowActions({ entityType: 'expense_claim', entityId: claim.id, transaction: tx });
      if (!project?.managerId) {
        await claim.update({ status: 'ESCALATED', requiredApproverRole: 'leadership', escalatedAt: new Date(), version: claim.version + 1 }, { transaction: tx });
        await audit(claim, user, 'AUTO_ESCALATED', prior, 'The project has no current manager.', tx);
        await notify(claim, await leadershipIds(claim.workspaceId, tx), 'Expense needs Leadership review', claim.claimNumber, tx);
      } else {
        await claim.update({ assignedManagerId: project.managerId, version: claim.version + 1 }, { transaction: tx });
        await audit(claim, user, 'MANAGER_REASSIGNED', prior, 'Project manager changed while this claim was pending.', tx);
        await notify(claim, [project.managerId], 'Expense approval reassigned', claim.claimNumber, tx);
      }
      return { claim: publicClaim(claim), rerouted: true };
    }
    if (managerTier && !authorizedManager) throw httpError(403, 'Only the current assigned project manager can review this claim.');
    if (!managerTier && !(role === 'leadership' || await delegatedPmo(user, claim, tx))) {
      if (action === 'verify' && authorizedManager && claim.claimantRole === 'manager') {
        if (claim.managerVerifiedById) throw httpError(409, 'Project allocation was already verified. Refresh this claim.');
        await claim.update({ managerVerifiedById: user.id, managerVerifiedAt: new Date(), version: claim.version + 1 }, { transaction: tx });
        await audit(claim, user, 'MANAGER_VERIFIED', prior, note, tx);
        return { claim: publicClaim(claim) };
      }
      throw httpError(403, 'Leadership approval or an active executive delegation is required.');
    }
    if (action === 'verify') throw httpError(400, 'Only project manager verification is available at this stage.');
    if (action === 'request-info') {
      await claim.update({ status: 'NEEDS_INFO', needsInfoTier: managerTier ? 'manager' : 'leadership',
        needsInfoById: user.id, rejectionOrQueryReason: note, version: claim.version + 1 }, { transaction: tx });
      await audit(claim, user, 'INFO_REQUESTED', prior, note, tx);
    } else if (action === 'reject') {
      await claim.update({ status: 'REJECTED', rejectionOrQueryReason: note, version: claim.version + 1 }, { transaction: tx });
      await audit(claim, user, 'REJECTED', prior, note, tx);
    } else if (managerTier) {
      const budget = await ExpenseBudget.findByPk(claim.projectId, { transaction: tx, lock: tx.LOCK.UPDATE });
      const projectFinancial = (await projectFinancials([claim.projectId], null, { transaction: tx })).projects[0];
      const exceeds = budget?.limitPaise != null && asNumber(budget.postedPaise) + asNumber(claim.amountPaise) > asNumber(budget.limitPaise);
      const exceedsProject = projectFinancial?.budgetPaise > 0 && projectFinancial.actualPaise + asNumber(claim.amountPaise) > projectFinancial.budgetPaise;
      if (exceeds || exceedsProject || (claim.policyFlags || []).includes('BUDGET_OVERFLOW') || (claim.policyFlags || []).includes('PROJECT_BUDGET_OVERFLOW')) {
        await claim.update({ status: PENDING_LEADERSHIP, requiredApproverRole: 'leadership',
          policyStatus: exceedsProject ? 'PROJECT_BUDGET_OVERFLOW' : 'BUDGET_OVERFLOW', policyFlags: [...new Set([...(claim.policyFlags || []), exceedsProject ? 'PROJECT_BUDGET_OVERFLOW' : 'BUDGET_OVERFLOW'])],
          managerVerifiedById: user.id, managerVerifiedAt: new Date(), version: claim.version + 1 }, { transaction: tx });
        await audit(claim, user, 'ROUTED_TO_LEADERSHIP', prior, 'Project expense allocation exceeded.', tx);
        await resolveWorkflowActions({ entityType: 'expense_claim', entityId: claim.id, transaction: tx });
        await notify(claim, await leadershipIds(claim.workspaceId, tx), 'Expense exception needs Leadership', claim.claimNumber, tx);
        return { claim: publicClaim(claim) };
      }
    }
    if (action === 'approve' && claim.status === prior) {
      const [budget] = await ExpenseBudget.findOrCreate({ where: { projectId: claim.projectId }, defaults: { postedPaise: 0 }, transaction: tx });
      await budget.reload({ transaction: tx, lock: tx.LOCK.UPDATE });
      await budget.update({ postedPaise: asNumber(budget.postedPaise) + asNumber(claim.amountPaise) }, { transaction: tx });
      await claim.update({ status: 'APPROVED', finalApproverId: user.id, approvedAt: new Date(), budgetPostedAt: new Date(), version: claim.version + 1 }, { transaction: tx });
      await audit(claim, user, 'APPROVED', prior, note, tx);
    }
    await resolveWorkflowActions({ entityType: 'expense_claim', entityId: claim.id, transaction: tx });
    await notify(claim, [claim.claimantId], `Expense ${claim.status.toLowerCase().replaceAll('_', ' ')}`, `${claim.claimNumber}: ${note || claim.title}`, tx);
    return { claim: publicClaim(claim) };
  });
}

async function addReceipt(id, user, file) {
  if (!file?.buffer || file.size > 10 * 1024 * 1024) throw httpError(400, 'Choose a receipt under 10 MB.');
  const { createHash } = require('crypto');
  const bytes = file.buffer;
  const pdf = bytes.subarray(0, 5).toString() === '%PDF-';
  const png = bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  const jpg = bytes.subarray(0, 3).equals(Buffer.from([255,216,255]));
  const mimeType = pdf ? 'application/pdf' : png ? 'image/png' : jpg ? 'image/jpeg' : null;
  if (!mimeType) throw httpError(400, 'Receipt must be a valid PDF, PNG, or JPG file.');
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  return transaction(async tx => {
    const claim = await editableClaim(id, user, tx);
    if (claim.receiptId) await ExpenseReceipt.destroy({ where: { id: claim.receiptId }, transaction: tx });
    const receipt = await ExpenseReceipt.create({ id: randomUUID(), expenseClaimId: claim.id, ownerId: user.id,
      projectId: claim.projectId, originalName: String(file.originalname || 'receipt').slice(0, 255), mimeType,
      size: file.size, sha256, content: bytes }, { transaction: tx });
    await claim.update({ receiptId: receipt.id, receiptHash: sha256, version: claim.version + 1 }, { transaction: tx });
    await audit(claim, user, 'RECEIPT_UPLOADED', claim.status, receipt.originalName, tx);
    return { id: receipt.id, originalName: receipt.originalName, mimeType, size: receipt.size };
  });
}

async function getReceipt(id, user) {
  const claim = await ExpenseClaim.findByPk(id);
  if (!claim || !await canView(claim, user)) throw httpError(404, 'Receipt not found.');
  const receipt = claim.receiptId && await ExpenseReceipt.unscoped().findByPk(claim.receiptId);
  if (!receipt) throw httpError(404, 'Receipt not found.');
  return receipt;
}

async function setBudget(projectId, user, amount) {
  const role = normRole(user.role);
  if (!['manager', 'pmo'].includes(role)) throw httpError(403, 'Only Manager or PMO can set the project expense allocation.');
  const project = await Project.findByPk(projectId);
  if (!project) throw httpError(404, 'Project not found.');
  const ids = await accessibleWorkspaceIds(user);
  if (!ids.includes(project.workspace_id)) throw httpError(403, 'Project is outside your workspace access.');
  if (!OPEN_PROJECT_STATUSES.some(status => status.toLowerCase() === String(project.status || '').toLowerCase())) throw httpError(400, 'Expenses require an open project.');
  if (role === 'manager' && project.managerId !== user.id) throw httpError(403, 'Only the project manager can set its expense allocation.');
  const limitPaise = amountToPaise(amount);
  return transaction(async tx => {
    const [budget] = await ExpenseBudget.findOrCreate({ where: { projectId }, defaults: { limitPaise }, transaction: tx });
    if (budget.limitPaise !== limitPaise) await budget.update({ limitPaise }, { transaction: tx });
    return budget;
  });
}

async function budgetSummary(user, workspaceId) {
  const ids = await accessibleWorkspaceIds(user);
  if (workspaceId && !ids.includes(workspaceId)) throw httpError(403, 'Workspace is outside your access.');
  const role = normRole(user.role);
  if (!['manager', 'pmo', 'leadership'].includes(role)) throw httpError(403, 'Expense allocation is restricted to reviewers.');
  const records = await Project.findAll({ where: { workspace_id: { [Op.in]: workspaceId ? [workspaceId] : ids }, status: { [Op.in]: OPEN_PROJECT_STATUSES } }, order: [['name', 'ASC']] });
  const selected = records.filter(project => role !== 'manager' || project.managerId === user.id).map(project => ({ id: project.id, code: project.code, name: project.name, workspaceId: project.workspace_id, managerId: project.managerId }));
  const budgets = await ExpenseBudget.findAll({ where: { projectId: { [Op.in]: selected.map(project => project.id) } } });
  const byProject = new Map(budgets.map(item => [item.projectId, item]));
  return selected.map(project => ({ ...project, limitPaise: byProject.get(project.id)?.limitPaise ?? null,
    postedPaise: asNumber(byProject.get(project.id)?.postedPaise) }));
}

async function processExpenseEscalations(now = new Date()) {
  const totals = { reminded: 0, escalated: 0, reassigned: 0 };
  let lastId = null;
  while (true) {
    const where = { status: PENDING_MANAGER };
    if (lastId) where.id = { [Op.gt]: lastId };
    const pending = await ExpenseClaim.findAll({ where, attributes: ['id'], order: [['id', 'ASC']], limit: 500 });
    if (!pending.length) break;
    for (const item of pending) {
      await transaction(async tx => {
        const claim = await ExpenseClaim.findByPk(item.id, { transaction: tx, lock: tx.LOCK.UPDATE });
        if (!claim || claim.status !== PENDING_MANAGER) return;
        const project = await Project.findByPk(claim.projectId, { transaction: tx });
        const claimant = await User.findByPk(claim.claimantId, { transaction: tx });
        const manager = project?.managerId && await User.findByPk(project.managerId, { transaction: tx });
        const policy = await policyFor(claim.workspaceId, tx);
        const workspace = await Workspace.findByPk(claim.workspaceId, { transaction: tx });
        const today = dateKey(now, workspace?.timezone || 'Asia/Kolkata');
        const scheduledLeave = manager && await OrgLeave.findOne({ where: {
          [Op.or]: [{ user_id: manager.id }, { email_lower: String(manager.email || '').toLowerCase() }],
          start_date: { [Op.lte]: today }, end_date: { [Op.gte]: today }
        }, attributes: ['id'], transaction: tx });
        const ageHours = (now - new Date(claim.submittedAt || claim.updatedAt)) / 3600000;
        const managerUnavailable = !manager || manager.status !== 'active' || normRole(manager.role) !== 'manager' || manager.available === false ||
          !!scheduledLeave || (Array.isArray(manager.unavailableDates) && manager.unavailableDates.includes(today));
        if (!['user', 'pmo'].includes(normRole(claimant?.role)) || project?.managerId === claim.claimantId || managerUnavailable || ageHours >= policy.escalationHours) {
          const prior = claim.status;
          await claim.update({ status: 'ESCALATED', claimantRole: normRole(claimant?.role) || claim.claimantRole, requiredApproverRole: 'leadership', escalatedAt: now,
            version: claim.version + 1 }, { transaction: tx });
          await audit(claim, null, 'AUTO_ESCALATED', prior, managerUnavailable ? 'Manager is unavailable.' : 'Approval deadline or role changed.', tx);
          await notify(claim, await leadershipIds(claim.workspaceId, tx), 'Expense escalated for approval', claim.claimNumber, tx);
          await notify(claim, [claim.claimantId], 'Expense escalated to Leadership', claim.claimNumber, tx);
          totals.escalated++;
        } else if (project.managerId !== claim.assignedManagerId) {
          await claim.update({ assignedManagerId: project.managerId, version: claim.version + 1 }, { transaction: tx });
          await audit(claim, null, 'MANAGER_REASSIGNED', claim.status, 'Project manager changed.', tx);
          await notify(claim, [project.managerId], 'Expense approval reassigned', claim.claimNumber, tx);
          totals.reassigned++;
        } else if (ageHours >= policy.reminderHours && !claim.lastReminderAt) {
          await claim.update({ lastReminderAt: now }, { transaction: tx });
          await audit(claim, null, 'REMINDER_SENT', claim.status, 'Approval pending beyond reminder threshold.', tx);
          await notify(claim, [project.managerId], 'Expense approval reminder', claim.claimNumber, tx);
          totals.reminded++;
        }
      });
    }
    lastId = pending[pending.length - 1].id;
  }
  return totals;
}

module.exports = { CATEGORIES, PENDING_MANAGER, PENDING_LEADERSHIP, amountToPaise, eligibleProjects, eligibleProject, createDraft, editClaim, submitClaim,
  detail, listClaims, decide, addReceipt, getReceipt, setBudget, budgetSummary, policyFor,
  publicClaim, audit, notify, leadershipIds, delegatedPmo, processExpenseEscalations };
