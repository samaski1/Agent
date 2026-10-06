const express = require('express');
const router = express.Router();
const { Issue, AuditLog } = require('../models/index');
const { verifyToken } = require('../middleware/auth');
const { domainScope } = require('../services/workspaceScope');
router.use(verifyToken, domainScope('Issue'));
router.use((req, res, next) => {
  if (req.body.status !== undefined && !['Open', 'Resolved'].includes(req.body.status)) return res.status(400).json({ error: 'Invalid issue status.' });
  if (req.body.title !== undefined && (typeof req.body.title !== 'string' || !req.body.title.trim())) return res.status(400).json({ error: 'Enter an issue title.' });
  next();
});

// GET all issues
router.get('/', verifyToken, async (req, res) => {
  try {
    const list = await Issue.findAll({ where: req.scopeWhere, order: [['createdAt', 'DESC']] });
    res.json(list);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch issues.' });
  }
});

// POST create issue
router.post('/', verifyToken, async (req, res) => {
  const { projectId, title, detail, severity, raisedById, assignedToId, resolutionPlan } = req.body;
  const id = `is_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const item = await Issue.create({
      id,
      projectId,
      title,
      detail,
      status: 'Open',
      severity: severity || 'Medium',
      raisedById: raisedById || req.user.id,
      assignedToId,
      resolutionPlan,
      dateRaised: new Date().toISOString().substring(0, 10)
    });

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'ADD_ISSUE',
      entity: `Issue (${id})`,
      detail: `Raised issue: "${title}" (Severity: ${severity}) under project ${projectId}.`,
      ipAddress
    });

    res.status(201).json(item);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to create issue.' });
  }
});

// PUT update issue
router.put('/:id', verifyToken, async (req, res) => {
  const { id } = req.params;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const item = await Issue.findByPk(id);
    if (!item) return res.status(404).json({ error: 'Issue not found.' });

    const originalStatus = item.status;
    if (req.body.status === 'Resolved' && !(req.body.resolutionPlan || item.resolutionPlan)?.trim()) return res.status(400).json({ error: 'Record closure evidence in the resolution plan.' });
    await item.update({ ...req.body, ...(req.body.status === 'Resolved' ? { dateResolved: new Date().toISOString().slice(0, 10) } : {}) });

    // If marked as resolved, set resolution date automatically
    if (originalStatus === 'Open' && req.body.status === 'Resolved') {
      await item.update({ dateResolved: new Date().toISOString().substring(0, 10) });
    }

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'UPDATE_ISSUE',
      entity: `Issue (${id})`,
      detail: `Updated issue details. Status: ${item.status}`,
      ipAddress
    });

    res.json(item);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update issue.' });
  }
});

// DELETE issue
router.delete('/:id', verifyToken, async (req, res) => {
  const { id } = req.params;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const item = await Issue.findByPk(id);
    if (!item) return res.status(404).json({ error: 'Issue not found.' });

    const title = item.title;
    await item.destroy();

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'DELETE_ISSUE',
      entity: `Issue (${id})`,
      detail: `Deleted issue: "${title}"`,
      ipAddress
    });

    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete issue.' });
  }
});

module.exports = router;
