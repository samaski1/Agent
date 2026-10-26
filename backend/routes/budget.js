const { transaction: deliveryTransaction } = require('../services/transactions');
const express = require('express');
const router = express.Router();
const { BudgetAllocation, Project, AuditLog } = require('../models/index');
const { verifyToken, requireRole } = require('../middleware/auth');
const { domainScope } = require('../services/workspaceScope');
const projectFinancials = require('../services/projectFinancials');
router.use(verifyToken, domainScope('BudgetAllocation'));

// Financial allocations are visible only to delivery managers and leadership.
router.get('/', verifyToken, requireRole(['Leadership', 'Manager']), async (req, res) => {
  try {
    const permittedIds = req.user.role.toLowerCase() === 'manager'
      ? (await Project.findAll({ where: { id: req.scopeProjectIds, managerId: req.user.id }, attributes: ['id'] })).map(project => project.id)
      : req.scopeProjectIds;
    const budgets = await BudgetAllocation.findAll({ where: { projectId: permittedIds } });
    const calculated = await projectFinancials.calculate(permittedIds);
    const budgetById = new Map(budgets.map(row => [row.projectId, row.toJSON()]));
    res.json(calculated.projects.map(row => ({ ...budgetById.get(row.projectId), projectId: row.projectId,
      total: row.budgetPaise / 100, spent: row.actualPaise / 100, legacySpent: row.legacySpentPaise / 100 })));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch budget allocations.' });
  }
});

router.put('/:projectId', verifyToken, requireRole('Manager'), async (req, res) => {
  const { projectId } = req.params;
  const ipAddress = req.ip || req.connection.remoteAddress;

  let t;
  try {
    const allowed = ['total', 'monthlyBurn', 'monthsRemaining', 'categories'];
    if (Object.keys(req.body).some(key => !allowed.includes(key))) return res.status(400).json({ error: 'Only financial allocation fields can be updated.' });
    const updates = {};
    for (const key of ['total', 'monthlyBurn', 'monthsRemaining']) if (req.body[key] !== undefined) {
      if (req.body[key] === null || req.body[key] === '' || !Number.isSafeInteger(Number(req.body[key])) || Number(req.body[key]) < 0) return res.status(400).json({ error: 'Budget values must be non-negative whole numbers in rupees.' });
      updates[key] = Number(req.body[key]);
    }
    if (req.body.categories !== undefined) {
      if (!req.body.categories || Array.isArray(req.body.categories) || typeof req.body.categories !== 'object' || Object.entries(req.body.categories).some(([key, value]) => !['design','development','qa','infrastructure','management'].includes(key) || value === null || value === '' || !Number.isSafeInteger(Number(value)) || Number(value) < 0)) return res.status(400).json({ error: 'Category allocations must be non-negative whole rupee amounts.' });
      updates.categories = Object.fromEntries(Object.entries(req.body.categories).map(([key, value]) => [key, Number(value)]));
    }
    t = await deliveryTransaction();
    const project = await Project.findByPk(projectId, { transaction: t, lock: t.LOCK.UPDATE });
    if (!project) { await t.rollback(); return res.status(404).json({ error: 'Project not found.' }); }
    if (project.managerId !== req.user.id) { await t.rollback(); return res.status(403).json({ error: 'Only the assigned project manager can update this budget.' }); }
    if (project.baselineCapturedAt && updates.total !== undefined && updates.total !== Number(project.budget)) {
      await t.rollback(); return res.status(409).json({ error: 'Use Change Control to change the approved budget.' });
    }
    const [budgetAlloc] = await BudgetAllocation.findOrCreate({ where: { projectId }, defaults: { id: `b_${projectId}`, total: project.budget || 0, spent: project.spent || 0, monthlyBurn: 0, categories: {} }, transaction: t });
    if (updates.categories) updates.categories = { ...(budgetAlloc.categories || {}), ...updates.categories };
    await budgetAlloc.update(updates, { transaction: t });
    await project.update({ budget: budgetAlloc.total }, { transaction: t });

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'UPDATE_BUDGET',
      entity: `Budget (b_${projectId})`,
      detail: `Budget allocation updated for project ${projectId}: ${Object.keys(updates).join(', ')}.`,
      ipAddress
    }, { transaction: t });

    await t.commit();
    res.json(budgetAlloc);
  } catch (err) {
    if (t && !t.finished) await t.rollback();
    console.error('[Transaction Failed] UPDATE_BUDGET failed, rolled back:', err);
    res.status(500).json({ error: 'Failed to update budget. Transaction rolled back.' });
  }
});

module.exports = router;
