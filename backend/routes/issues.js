const express = require('express');
const router = express.Router();
const { Issue, AuditLog } = require('../models/index');
const { verifyToken } = require('../middleware/auth');
const { domainScope } = require('../services/workspaceScope');
const { dateKey } = require('../services/pmoDates');
const { Project, Workspace } = require('../models/index');
const { transaction } = require('../services/transactions');
const { notifyRecipients } = require('../services/notifyRecipients');
const { resolveWorkflowActions } = require('../services/workflowNotifications');
router.use(verifyToken, domainScope('Issue'));
router.use((req, res, next) => {
  if (req.body.status !== undefined && !['Open', 'Resolved'].includes(req.body.status)) return res.status(400).json({ error: 'Invalid issue status.' });
  if (req.body.title !== undefined && (typeof req.body.title !== 'string' || !req.body.title.trim())) return res.status(400).json({ error: 'Enter an issue title.' });
  if (req.body.resolutionNote !== undefined && (typeof req.body.resolutionNote !== 'string' || req.body.resolutionNote.length > 4000)) return res.status(400).json({ error: 'Resolution note must be at most 4000 characters.' });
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
  const { projectId, title, detail, severity, assignedToId, resolutionPlan } = req.body;
  const id = `is_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const project = await Project.findByPk(projectId);
    const workspace = await Workspace.findByPk(project.workspace_id);
    const item = await transaction(async tx => {
      const created = await Issue.create({
      id,
      projectId,
      title,
      detail,
      status: 'Open',
      severity: severity || 'Medium',
      raisedById: req.user.id,
      assignedToId,
      resolutionPlan,
      dateRaised: dateKey(new Date(), workspace.timezone)
      }, { transaction: tx });

      await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'ADD_ISSUE',
      entity: `Issue (${id})`,
      detail: `Raised issue: "${title}" (Severity: ${severity}) under project ${projectId}.`,
      ipAddress
      }, { transaction: tx });
      await notifyRecipients({ eventKey: `issue:${id}:created`, type: 'issue', title: 'Issue assigned',
        message: `“${title}” needs a resolution plan.`, recipientIds: [assignedToId, ...(severity === 'Critical' || severity === 'High' ? [project.managerId, project.pmoId] : [])],
        projectId, workspaceId: project.workspace_id, sender: req.user, priority: severity === 'Critical' ? 'Critical' : 'High',
        navigateTo: `/raid?tab=issues&itemId=${encodeURIComponent(id)}`, transaction: tx });
      return created;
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

    const status = req.body.status || item.status;
    if (status === 'Resolved' && item.status !== 'Resolved' && !req.body.resolutionNote?.trim()) return res.status(400).json({ error: 'Record what resolved this issue.' });
    const project = await Project.findByPk(item.projectId);
    const workspace = await Workspace.findByPk(project.workspace_id);
    const fields = Object.fromEntries(['title', 'detail', 'status', 'severity', 'assignedToId', 'resolutionPlan', 'resolutionNote'].filter(key => req.body[key] !== undefined).map(key => [key, req.body[key]]));
    const previousStatus = item.status;
    const previousOwnerId = item.assignedToId;
    await transaction(async tx => {
      await item.update({ ...fields, dateResolved: status === 'Resolved' ?
        (previousStatus === 'Resolved' ? item.dateResolved : dateKey(new Date(), workspace.timezone)) : null }, { transaction: tx });
      await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'UPDATE_ISSUE',
      entity: `Issue (${id})`,
      detail: `Updated issue details. ${previousStatus} to ${item.status}. ${item.status === 'Resolved' ? 'Resolution: ' + item.resolutionNote : ''}`,
      ipAddress
      }, { transaction: tx });
      if (item.assignedToId !== previousOwnerId && previousOwnerId) await resolveWorkflowActions({ entityType: 'issue', entityId: id, recipientIds: [previousOwnerId], transaction: tx });
      if (item.status === 'Resolved') await resolveWorkflowActions({ entityType: 'issue', entityId: id, transaction: tx });
      if (item.assignedToId && item.assignedToId !== previousOwnerId) await notifyRecipients({
        eventKey: `issue:${id}:owner:${item.assignedToId}:${item.updatedAt.getTime()}`, type: 'issue', title: 'Issue assigned to you',
        message: `You now own “${item.title}”.`, recipientIds: [item.assignedToId], projectId: item.projectId,
        sender: req.user, navigateTo: `/raid?tab=issues&itemId=${encodeURIComponent(id)}`, transaction: tx });
      if (item.status !== previousStatus) await notifyRecipients({
        eventKey: `issue:${id}:status:${item.updatedAt.getTime()}`, type: 'issue', title: `Issue ${item.status.toLowerCase()}`,
        message: `“${item.title}” changed from ${previousStatus} to ${item.status}.`,
        recipientIds: [item.raisedById, item.assignedToId, project.managerId, project.pmoId], projectId: item.projectId,
        sender: req.user, navigateTo: `/raid?tab=issues&itemId=${encodeURIComponent(id)}`, transaction: tx });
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
    await resolveWorkflowActions({ entityType: 'issue', entityId: id });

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
