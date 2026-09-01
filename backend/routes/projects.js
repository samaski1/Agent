const express = require('express');
const router = express.Router();
const { Project, BudgetAllocation, AuditLog, Milestone, Notification, sequelize } = require('../models/index');
const { verifyToken, requireRole } = require('../middleware/auth');

// GET all projects
router.get('/', verifyToken, async (req, res) => {
  try {
    // Return projects. We can also include Milestones
    const projects = await Project.findAll({
      include: [{ model: Milestone, as: 'milestoneList' }],
      order: [['createdAt', 'DESC']]
    });
    
    // Format to match frontend expected nested array structure
    const formatted = projects.map(p => {
      const data = p.toJSON();
      data.milestones = data.milestoneList || [];
      delete data.milestoneList;
      return data;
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
    
    res.json(formatted);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch project.' });
  }
});

// POST create project (PMO / Manager / Leadership) (TRANSACTION RULE)
router.post('/', verifyToken, requireRole(['PMO', 'Manager', 'Leadership']), async (req, res) => {
  const { id, name, code, description, status, health, priority, budget, spent, startDate, endDate, managerId, pmoId, clientName, tags, teamIds } = req.body;
  const projectId = id || `p_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
  const ipAddress = req.ip || req.connection.remoteAddress;

  // Ensure unique code to prevent Supabase PostgreSQL unique constraint errors
  let finalCode = code || `IND-${(name || 'PRJ').substring(0, 3).toUpperCase()}`;
  const existingProjWithCode = await Project.findOne({ where: { code: finalCode } });
  if (existingProjWithCode) {
    finalCode = `${finalCode}-${Math.floor(100 + Math.random() * 900)}`;
  }

  const assignedManagerId = managerId || (req.user.role === 'Manager' ? req.user.id : null);
  const assignedPmoId = pmoId || (req.user.role === 'PMO' ? req.user.id : null);

  // Build team IDs containing manager, PMO, and creator
  const uniqueTeamIds = Array.from(new Set([
    ...(Array.isArray(teamIds) ? teamIds : []),
    assignedManagerId,
    assignedPmoId,
    req.user.id
  ].filter(Boolean)));

  const t = await sequelize.transaction();

  try {
    // 1. Create Project
    const project = await Project.create({
      id: projectId,
      name,
      code: finalCode,
      description,
      status: status || 'Planning',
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
    
    // Return project with empty milestones
    const projectJson = project.toJSON();
    projectJson.milestones = [];
    res.status(201).json(projectJson);
  } catch (err) {
    await t.rollback();
    console.error('[Transaction Failed] CREATE_PROJECT failed, rolled back:', err);
    res.status(500).json({ error: 'Failed to create project: ' + err.message });
  }
});

// PUT update project (PMO / Manager only)
router.put('/:id', verifyToken, requireRole(['PMO', 'Manager']), async (req, res) => {
  const projectId = req.params.id;
  const ipAddress = req.ip || req.connection.remoteAddress;

  const t = await sequelize.transaction();

  try {
    const project = await Project.findByPk(projectId, { transaction: t });
    if (!project) {
      await t.rollback();
      return res.status(404).json({ error: 'Project not found.' });
    }

    const oldBudget = project.budget;
    await project.update(req.body, { transaction: t });

    // Sync budget allocation if budget total changed
    if (req.body.budget !== undefined && req.body.budget !== oldBudget) {
      const budgetAlloc = await BudgetAllocation.findOne({ where: { projectId }, transaction: t });
      if (budgetAlloc) {
        await budgetAlloc.update({
          total: req.body.budget,
          categories: { ...budgetAlloc.categories, development: req.body.budget }
        }, { transaction: t });
      }
    }

    // Create Audit Log
    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'UPDATE_PROJECT',
      entity: `Project (${projectId})`,
      detail: `Project updated. Fields: ${Object.keys(req.body).join(', ')}`,
      ipAddress
    }, { transaction: t });

    await t.commit();
    res.json(project);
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
    const project = await Project.findByPk(projectId);
    if (!project) return res.status(404).json({ error: 'Project not found.' });

    const name = project.name;
    await project.destroy();

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'DELETE_PROJECT',
      entity: `Project (${projectId})`,
      detail: `Deleted project: "${name}".`,
      ipAddress
    });

    res.json({ success: true, message: 'Project deleted successfully.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete project.' });
  }
});

module.exports = router;
