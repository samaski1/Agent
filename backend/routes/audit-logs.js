const express = require('express');
const router = express.Router();
const models = require('../models/index');
const { AuditLog, PmoAction, PmoReport, Meeting, Program, Vendor, KnowledgeArticle } = models;
const { Op } = require('sequelize');
const { accessibleProjects, accessibleWorkspaceIds, requireWorkspace } = require('../services/workspaceScope');
const { verifyToken, requireRole } = require('../middleware/auth');

// GET all audit logs (PMO, Manager, Leadership, Team Member)
router.get('/', verifyToken, requireRole(['PMO', 'Manager', 'Leadership', 'Team Member']), async (req, res) => {
  try {
    const logs = await AuditLog.findAll({ order: [['createdAt', 'DESC']] });
    const selectedWorkspaceId = req.query.workspaceId || null;
    if (selectedWorkspaceId) await requireWorkspace(req.user, selectedWorkspaceId);
    const projects = (await accessibleProjects(req.user)).filter(project => !selectedWorkspaceId || project.workspace_id === selectedWorkspaceId);
    const projectIds = projects.map(project => project.id);
    const workspaceIds = selectedWorkspaceId ? [selectedWorkspaceId] : await accessibleWorkspaceIds(req.user);
    const ids = new Set([...projectIds, ...workspaceIds]);
    const role = String(req.user.role || '').toLowerCase();
    const financialProjects = role === 'leadership' ? projectIds : role === 'manager' ? projects.filter(project => project.managerId === req.user.id).map(project => project.id) : [];
    const projectModels = ['Task', 'Milestone', 'Risk', 'Issue', 'Assumption', 'Escalation', 'ChangeRequest', 'ActivityFeed', 'Document', 'Contract', 'Benefit', 'TaskCompletionHistory'];
    const rows = await Promise.all(projectModels.map(name => models[name].findAll({ where: { projectId: { [Op.in]: projectIds } }, attributes: ['id'] })));
    for (const record of rows.flat()) ids.add(record.id);
    for (const record of await models.BudgetAllocation.findAll({ where: { projectId: { [Op.in]: financialProjects } }, attributes: ['id'] })) ids.add(record.id);
    for (const model of [PmoAction, PmoReport, Meeting]) for (const record of await model.findAll({ where: { workspace_id: { [Op.in]: workspaceIds } }, attributes: ['id'] })) ids.add(record.id);
    for (const model of [Program, Vendor, KnowledgeArticle]) for (const record of await model.findAll({ where: { workspace_id: { [Op.in]: workspaceIds } }, attributes: ['id'] })) ids.add(record.id);
    const visible = logs.filter(log => {
      if (role === 'user' && log.userId !== req.user.id) return false;
      if (['user', 'pmo'].includes(role) && /budget|billing|expense|financial/i.test(log.actionType || '')) return false;
      const entityType = String(log.entity || '').split(' (')[0];
      const entityId = /\(([^)]+)\)/.exec(log.entity || '')?.[1];
      if (entityType === 'User') return !selectedWorkspaceId && entityId === req.user.id;
      return entityId ? ids.has(entityId) : !selectedWorkspaceId && log.userId === req.user.id;
    });
    res.json(visible.map(log => ({ ...log.toJSON(), scopeWorkspaceId: selectedWorkspaceId })));
  } catch (err) {
    console.error(err);
    res.status(err.status || 500).json({ error: err.status ? err.message : 'Failed to fetch audit logs.' });
  }
});

module.exports = router;
