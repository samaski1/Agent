const express = require('express');
const router = express.Router();
const models = require('../models/index');
const { AuditLog, WorkspaceMember, PmoAction, PmoReport, Meeting } = models;
const { Op } = require('sequelize');
const { accessibleProjects, accessibleWorkspaceIds } = require('../services/workspaceScope');
const { verifyToken, requireRole } = require('../middleware/auth');

// GET all audit logs (PMO, Manager, Leadership, Team Member)
router.get('/', verifyToken, requireRole(['PMO', 'Manager', 'Leadership', 'Team Member']), async (req, res) => {
  try {
    const logs = await AuditLog.findAll({ order: [['createdAt', 'DESC']] });
    const projects = await accessibleProjects(req.user);
    const projectIds = projects.map(project => project.id);
    const workspaceIds = await accessibleWorkspaceIds(req.user);
    const ids = new Set([...projectIds, ...workspaceIds]);
    const rows = await Promise.all(['Task', 'Milestone', 'Risk', 'Issue', 'Assumption', 'Escalation', 'ChangeRequest', 'BudgetAllocation', 'ActivityFeed', 'Document', 'Contract', 'Benefit', 'TaskCompletionHistory'].map(name => models[name].findAll({ where: { projectId: { [Op.in]: projectIds } }, attributes: ['id'] })));
    for (const record of rows.flat()) ids.add(record.id);
    for (const model of [PmoAction, PmoReport, Meeting]) for (const record of await model.findAll({ where: { workspace_id: { [Op.in]: workspaceIds } }, attributes: ['id'] })) ids.add(record.id);
    for (const member of await WorkspaceMember.findAll({ where: { workspace_id: { [Op.in]: workspaceIds }, status: 'active' } })) ids.add(member.user_id);
    res.json(logs.filter(log => {
      const entityId = /\(([^)]+)\)/.exec(log.entity || '')?.[1];
      return entityId ? ids.has(entityId) || log.userId === req.user.id : log.userId === req.user.id;
    }));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch audit logs.' });
  }
});

module.exports = router;
