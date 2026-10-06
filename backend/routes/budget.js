const { transaction: deliveryTransaction } = require('../services/transactions');
const express = require('express');
const router = express.Router();
const { BudgetAllocation, Project, AuditLog, sequelize } = require('../models/index');
const { verifyToken, requireRole } = require('../middleware/auth');
const { domainScope } = require('../services/workspaceScope');
router.use(verifyToken, domainScope('BudgetAllocation'));

// GET all budgets (PMO, Leadership, Manager, Team Member)
router.get('/', verifyToken, requireRole(['PMO', 'Leadership', 'Manager', 'Team Member']), async (req, res) => {
  try {
    const budgets = await BudgetAllocation.findAll({ where: req.scopeWhere });
    res.json(budgets);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch budget allocations.' });
  }
});

// PUT update budget allocation (PMO only) (TRANSACTION RULE)
router.put('/:projectId', verifyToken, requireRole(['PMO']), async (req, res) => {
  const { projectId } = req.params;
  const ipAddress = req.ip || req.connection.remoteAddress;

  const t = await deliveryTransaction();

  try {
    const budgetAlloc = await BudgetAllocation.findOne({ where: { projectId }, transaction: t });
    if (!budgetAlloc) {
      await t.rollback();
      return res.status(404).json({ error: 'Budget allocation not found.' });
    }

    for (const key of ['total', 'spent']) if (req.body[key] !== undefined && (!Number.isFinite(Number(req.body[key])) || Number(req.body[key]) < 0)) {
      await t.rollback();
      return res.status(400).json({ error: 'Budget values must be non-negative numbers.' });
    }
    const existingProject = await Project.findByPk(projectId, { transaction: t });
    if (existingProject?.baselineCapturedAt && req.body.total !== undefined && Number(req.body.total) !== Number(budgetAlloc.total)) {
      await t.rollback(); return res.status(409).json({ error: 'Use Change Control to change the approved budget.' });
    }
    await budgetAlloc.update(req.body, { transaction: t });
    const project = await Project.findByPk(projectId, { transaction: t });
    if (project) await project.update({ budget: budgetAlloc.total, spent: budgetAlloc.spent }, { transaction: t });

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'UPDATE_BUDGET',
      entity: `Budget (b_${projectId})`,
      detail: `Budget allocation updated for project ${projectId}. Total adjusted.`,
      ipAddress
    }, { transaction: t });

    await t.commit();
    res.json(budgetAlloc);
  } catch (err) {
    await t.rollback();
    console.error('[Transaction Failed] UPDATE_BUDGET failed, rolled back:', err);
    res.status(500).json({ error: 'Failed to update budget. Transaction rolled back.' });
  }
});

module.exports = router;
