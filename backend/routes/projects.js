const { transaction: deliveryTransaction } = require('../services/transactions');
const express = require('express');
const router = express.Router();
const { Project, ProjectReview, BudgetAllocation, AuditLog, Milestone, Notification, WorkspaceMember, sequelize } = require('../models/index');
const { verifyToken, requireRole } = require('../middleware/auth');
const { domainScope } = require('../services/workspaceScope');
const { stripFinancialFields } = require('../services/operationalSerialization');
const projectFinancials = require('../services/projectFinancials');
const { deleteProject } = require('../services/deleteDelivery');
router.use(verifyToken, domainScope('Project'));

// GET all projects
router.get('/', verifyToken, async (req, res) => {
  try {
    // Return projects. We can also include Milestones
    const projects = await Project.findAll({ where: { id: req.scopeProjectIds },
      include: [{ model: Milestone, as: 'milestoneList' }],
      order: [['createdAt', 'DESC']]
    });
    const role = String(req.user.role || '').toLowerCase();
    const financialIds = projects.filter(project => role === 'leadership' || role === 'manager' && project.managerId === req.user.id).map(project => project.id);
    const financialById = new Map((await projectFinancials.calculate(financialIds)).projects.map(row => [row.projectId, row]));
    
    // Format to match frontend expected nested array structure
    const formatted = projects.map(p => {
      const data = p.toJSON();
      data.milestones = data.milestoneList || [];
      delete data.milestoneList;
      const finance = financialById.get(data.id);
      return finance ? { ...data, budget: finance.budgetPaise / 100, spent: finance.actualPaise / 100, legacySpent: finance.legacySpentPaise / 100 } : stripFinancialFields(data);
    });
    
    res.json(formatted);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch projects.' });
  }
});

// GET project by ID
router.get('/:id', verifyToken, async (req, res) => {
  try {
    const project = await Project.findByPk(req.params.id, {
      include: [{ model: Milestone, as: 'milestoneList' }]
    });
    if (!project) return res.status(404).json({ error: 'Project not found.' });
    
    const formatted = project.toJSON();
    formatted.milestones = formatted.milestoneList || [];
    delete formatted.milestoneList;
    
    const role = String(req.user.role || '').toLowerCase();
    const canSeeFinance = role === 'leadership' || role === 'manager' && project.managerId === req.user.id;
    const finance = canSeeFinance ? (await projectFinancials.calculate([project.id])).projects[0] : null;
    res.json(finance ? { ...formatted, budget: finance.budgetPaise / 100, spent: finance.actualPaise / 100, legacySpent: finance.legacySpentPaise / 100 } : stripFinancialFields(formatted));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch project.' });
  }
});

// POST create project (PMO / Manager / Leadership) (TRANSACTION RULE)
async function createProject(req, res) {
  const { id, name, code, description, status, health, priority, budget, spent, startDate, endDate, managerId, pmoId, clientName, tags, teamIds } = req.body;
  if (Number(spent || 0) !== 0) return res.status(400).json({ error: 'Manual spend is retired. Record actual cost through approved time, claims or Extra expenditure.' });
  if (String(req.user.role || '').toLowerCase() === 'pmo' && (Number(budget || 0) > 0 || Number(spent || 0) > 0)) return res.status(403).json({ error: 'Project financials are managed by the project manager.' });
  const projectId = id || `p_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
  const ipAddress = req.ip || req.connection.remoteAddress;

  const { validDate } = require('../services/pmoDates');
  if (typeof name !== 'string' || !name.trim() || name.length > 200) return res.status(400).json({ error: 'Enter a project name of 1 to 200 characters.' });
  if (![startDate, endDate].every(date => !date || validDate(date)) || (startDate && endDate && endDate < startDate)) return res.status(400).json({ error: 'Enter valid project dates, with the end on or after the start.' });
  if ([budget ?? 0, spent ?? 0].some(value => !Number.isFinite(Number(value)) || Number(value) < 0)) return res.status(400).json({ error: 'Budget and spend must be nonnegative numbers.' });

  // Ensure unique code to prevent Supabase PostgreSQL unique constraint errors
  let finalCode = code || `IND-${(name || 'PRJ').substring(0, 3).toUpperCase()}`;
  const existingProjWithCode = await Project.findOne({ where: { code: finalCode } });
  if (existingProjWithCode) {
    finalCode = `${finalCode}-${Math.floor(100 + Math.random() * 900)}`;
  }

  const creatorIsMember = !!await WorkspaceMember.findOne({ where: { workspace_id: req.body.workspace_id, user_id: req.user.id, status: 'active' } });
  const assignedManagerId = managerId !== undefined ? managerId || null : (creatorIsMember && req.user.role === 'manager' ? req.user.id : null);
  const assignedPmoId = pmoId !== undefined ? pmoId || null : (creatorIsMember && req.user.role === 'pmo' ? req.user.id : null);
  const pmoJoiningAsOwner = assignedPmoId === req.user.id && String(req.user.role || '').toLowerCase() === 'pmo' && !creatorIsMember;

  // Build team IDs containing manager, PMO, and creator
  const uniqueTeamIds = Array.from(new Set([
    ...(Array.isArray(teamIds) ? teamIds : []),
    assignedManagerId,
    assignedPmoId,
    creatorIsMember ? req.user.id : null
  ].filter(Boolean)));

  const t = await deliveryTransaction();

  try {
    if (pmoJoiningAsOwner) {
      const [member] = await WorkspaceMember.findOrCreate({
        where: { workspace_id: req.body.workspace_id, user_id: req.user.id },
        defaults: { status: 'active', joined_at: new Date() },
        transaction: t
      });
      if (member.status !== 'active') await member.update({ status: 'active', joined_at: new Date() }, { transaction: t });
    }

    // 1. Create Project
    const project = await Project.create({
      id: projectId,
      name,
      code: finalCode,
      description,
      status: status || 'Planning',
      baseline_end_date: status === 'In Progress' ? endDate || null : null,
      completed_at: status === 'Completed' ? new Date() : null,
      cancelled_at: status === 'Cancelled' ? new Date() : null,
      health: health || 'On Track',
      priority: priority || 'Medium',
      progress: 0,
      budget: budget || 0,
      spent: spent || 0,
      startDate,
      endDate,
      managerId: assignedManagerId,
      pmoId: assignedPmoId,
      clientName,
      tags: tags || [],
      teamIds: uniqueTeamIds,
      workspace_id: req.body.workspace_id || null
    }, { transaction: t });

    // 2. Create BudgetAllocation
    await BudgetAllocation.create({
      id: `b_${projectId}`,
      projectId: projectId,
      total: budget || 0,
      spent: spent || 0,
      monthlyBurn: Math.round((budget || 0) / 6),
      monthsRemaining: 6,
      categories: { design: 0, development: budget || 0, qa: 0, infrastructure: 0, management: 0 }
    }, { transaction: t });

    // Save the supplied kickoff milestones in the same transaction.
    if (req.body.milestones !== undefined && (!Array.isArray(req.body.milestones) || req.body.milestones.length > 100)) throw new Error('Select up to 100 milestones.');
    for (const [index, milestone] of (req.body.milestones || []).entries()) {
      if (typeof milestone.title !== 'string' || !milestone.title.trim() || milestone.title.length > 200 || !validDate(milestone.dueDate)) throw new Error('Enter a milestone title and valid due date.');
      await Milestone.create({ id: 'milestone_' + require('crypto').randomUUID(), projectId, title: milestone.title.trim(), dueDate: milestone.dueDate, status: 'Planned', taskIds: [] }, { transaction: t });
    }
    // 3. Create Audit Log
    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'CREATE_PROJECT',
      entity: `Project (${projectId})`,
      detail: `Project "${name}" (${finalCode}) provisioned. Initial budget allocations set.`,
      ipAddress
    }, { transaction: t });
    if (pmoJoiningAsOwner) {
      await AuditLog.create({
        id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
        timestamp: new Date().toISOString(),
        userId: req.user.id,
        actionType: 'JOIN_WORKSPACE_AS_PMO_OWNER',
        entity: `Workspace (${req.body.workspace_id})`,
        detail: `PMO joined the workspace as owner of project "${name}" (${finalCode}).`,
        ipAddress
      }, { transaction: t });
    }

    // 4. Create Notifications for manager and PMO
    const recipients = new Set([assignedManagerId, assignedPmoId].filter(Boolean));
    for (const recipientId of recipients) {
      await Notification.create({
        id: `notif_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
        type: 'project_creation',
        title: 'New Project Provisioned',
        message: `Project "${name}" (${finalCode}) has been successfully provisioned.`,
        projectId: projectId,
        timestamp: new Date().toISOString(),
        priority: 'High',
        read: false,
        recipientId,
        navigateTo: '/projects'
      }, { transaction: t });
    }

    await t.commit();
    if (['Completed', 'Cancelled'].includes(status)) {
      try { await require('../services/postProjectReviewStore').generateDraft(projectId); }
      catch (reviewError) { console.error('[Post-project review] Draft generation failed:', reviewError.message); }
    }
    
    // Return project with empty milestones
    const projectJson = project.toJSON();
    projectJson.milestones = (await Milestone.findAll({ where: { projectId } })).map(item => item.toJSON());
    res.status(201).json(['manager', 'leadership'].includes(String(req.user.role || '').toLowerCase()) ? projectJson : stripFinancialFields(projectJson));
  } catch (err) {
    await t.rollback();
    console.error('[Transaction Failed] CREATE_PROJECT failed, rolled back:', err);
    res.status(500).json({ error: 'Failed to create project: ' + err.message });
  }
}
router.post('/', verifyToken, requireRole('PMO', 'Manager'), createProject);
router.createProject = createProject;


// PUT update project (PMO / Manager only)
router.put('/:id', verifyToken, requireRole(['PMO', 'Manager']), async (req, res) => {
  if (String(req.user.role || '').toLowerCase() === 'pmo' && req.body.budget !== undefined) return res.status(403).json({ error: 'Project financials are managed by the project manager.' });
  const projectId = req.params.id;
  const ipAddress = req.ip || req.connection.remoteAddress;

  const t = await deliveryTransaction();

  try {
    const project = await Project.findByPk(projectId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!project) {
      await t.rollback();
      return res.status(404).json({ error: 'Project not found.' });
    }
    const role = String(req.user.role || '').toLowerCase();
    const assignedManager = role === 'manager' && project.managerId === req.user.id;
    if (role === 'manager' && !assignedManager &&
      (req.body.budget !== undefined || (req.body.managerId !== undefined && req.body.managerId !== project.managerId))) {
      await t.rollback();
      return res.status(403).json({ error: 'Only the assigned project manager can change its budget or manager assignment.' });
    }
    if (req.body.spent !== undefined && Number(req.body.spent) !== Number(project.spent || 0)) {
      await t.rollback(); return res.status(400).json({ error: 'Manual spend is retired. Use the expenditure ledger.' });
    }
    delete req.body.spent;

    for (const key of ['id', 'baselineEndDate', 'baselineStartDate', 'baselineCapturedAt', 'baseline_end_date', 'completed_at', 'cancelled_at']) {
      const same = key === 'baselineCapturedAt' ? new Date(req.body[key]).getTime() === new Date(project[key]).getTime() : String(req.body[key] ?? '') === String(project[key] ?? '');
      if (req.body[key] !== undefined && !same) { await t.rollback(); return res.status(400).json({ error: 'Record identity and baseline fields are managed by the workflow.' }); }
      delete req.body[key];
    }
    delete req.body.milestones;
    if (req.body.workspace_id !== undefined && req.body.workspace_id !== project.workspace_id) { await t.rollback(); return res.status(400).json({ error: 'A project cannot be moved to another workspace.' }); }
    const { validDate } = require('../services/pmoDates');
    if (req.body.progress !== undefined && (req.body.progress === null || typeof req.body.progress === 'boolean' || String(req.body.progress).trim() === '' || !Number.isInteger(Number(req.body.progress)) || Number(req.body.progress) < 0 || Number(req.body.progress) > 100)) {
      await t.rollback(); return res.status(400).json({ error: 'Project progress must be a whole percentage from 0 to 100.' });
    }
    const previousProgress = project.progress;
    if (req.body.progress !== undefined) req.body.progress = Number(req.body.progress);
    for (const key of ['startDate', 'endDate']) if (req.body[key] && !validDate(req.body[key])) { await t.rollback(); return res.status(400).json({ error: key + ' must use YYYY-MM-DD.' }); }
    for (const key of ['budget']) if (req.body[key] !== undefined && (req.body[key] === null || req.body[key] === '' || !Number.isSafeInteger(Number(req.body[key])) || Number(req.body[key]) < 0)) { await t.rollback(); return res.status(400).json({ error: 'Enter a non-negative whole rupee amount for ' + key + '.' }); }
    if (project.baselineCapturedAt && ((req.body.endDate !== undefined && req.body.endDate !== project.endDate) || (req.body.budget !== undefined && Number(req.body.budget) !== Number(project.budget)))) {
      await t.rollback(); return res.status(409).json({ error: 'Use Change Control to change the agreed project end date or budget.' });
    }
    const priorStatus = project.status;
    const transitions = {};
    if (priorStatus !== 'In Progress' && req.body.status === 'In Progress' && !project.baseline_end_date) {
      transitions.baseline_end_date = req.body.endDate || project.endDate || null;
    }
    if (priorStatus !== 'Completed' && req.body.status === 'Completed') transitions.completed_at = new Date();
    else if (priorStatus === 'Completed' && req.body.status && req.body.status !== 'Completed') transitions.completed_at = null;
    if (priorStatus !== 'Cancelled' && req.body.status === 'Cancelled') transitions.cancelled_at = new Date();
    else if (priorStatus === 'Cancelled' && req.body.status && req.body.status !== 'Cancelled') transitions.cancelled_at = null;
    await project.update({ ...req.body, ...transitions }, { transaction: t });

    // Sync budget allocation if budget total changed
    if (req.body.budget !== undefined) {
      const [budgetAlloc] = await BudgetAllocation.findOrCreate({ where: { projectId }, defaults: { id: `b_${projectId}`, total: project.budget || 0, spent: project.spent || 0, monthlyBurn: 0, categories: {} }, transaction: t });
        await budgetAlloc.update({
          ...(req.body.budget !== undefined ? { total: Number(req.body.budget) } : {})
        }, { transaction: t });
    }

    // Create Audit Log
    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'UPDATE_PROJECT',
      entity: `Project (${projectId})`,
      detail: `Project updated. Fields: ${Object.keys(req.body).join(', ')}${req.body.progress !== undefined ? `. Progress: ${previousProgress}% to ${project.progress}%` : ''}`,
      ipAddress
    }, { transaction: t });

    await t.commit();
    if (['Completed', 'Cancelled'].includes(req.body.status) && priorStatus !== req.body.status) {
      try { await require('../services/postProjectReviewStore').generateDraft(projectId); }
      catch (reviewError) { console.error('[Post-project review] Draft generation failed:', reviewError.message); }
    }
    res.json(role === 'manager' && project.managerId === req.user.id ? project : stripFinancialFields(project));
  } catch (err) {
    await t.rollback();
    console.error('[Transaction Failed] UPDATE_PROJECT failed, rolled back:', err);
    res.status(500).json({ error: 'Failed to update project. Transaction rolled back.' });
  }
});

// DELETE project (PMO / Manager only)
router.delete('/:id', verifyToken, requireRole(['PMO', 'Manager']), async (req, res) => {
  const projectId = req.params.id;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const result = await deliveryTransaction(async transaction => {
      const project = await Project.findByPk(projectId, { transaction, lock: transaction.LOCK.UPDATE });
      if (!project) return { status: 404, error: 'Project not found.' };
      if (req.body?.confirmName !== project.name) return { status: 400, error: 'Type the exact project name to confirm deletion.' };
      if (await ProjectReview.count({ where: { project_id: projectId }, transaction })) {
        return { status: 409, error: 'This project has an immutable review and cannot be deleted.' };
      }
      const removed = await deleteProject(project, transaction);
      await AuditLog.create({
        id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
        timestamp: new Date().toISOString(),
        userId: req.user.id,
        actionType: 'DELETE_PROJECT',
        entity: `Project (${projectId})`,
        detail: `Deleted project: "${project.name}" (${removed.taskCount} tasks).`,
        ipAddress
      }, { transaction });
      return { success: true, ...removed };
    });
    if (result.status) return res.status(result.status).json({ error: result.error });
    res.json({ ...result, message: 'Project deleted successfully.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete project.' });
  }
});

module.exports = router;
