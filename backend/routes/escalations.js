const express = require('express');
const router = express.Router();
const { Escalation, AuditLog } = require('../models/index');
const { verifyToken } = require('../middleware/auth');
const { domainScope } = require('../services/workspaceScope');
const { transaction } = require('../services/transactions');
const { notifyRecipients } = require('../services/notifyRecipients');
const { resolveWorkflowActions } = require('../services/workflowNotifications');
router.use(verifyToken, domainScope('Escalation'));

router.get('/', verifyToken, async (req, res) => {
  try {
    const escalations = await Escalation.findAll({ where: req.scopeWhere, order: [['createdAt', 'DESC']] });
    res.json(escalations);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch escalations.' });
  }
});

router.post('/', verifyToken, async (req, res) => {
  const { id, projectId, title, detail, level, assignedToId, priority, raisedDate, dueDate } = req.body;
  const escId = id || `esc_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const escalation = await transaction(async tx => {
      const created = await Escalation.create({
      id: escId,
      projectId,
      title,
      detail,
      level: level || 'Manager',
      status: 'Open',
      raisedById: req.user.id,
      assignedToId,
      priority: priority || 'High',
      raisedDate: raisedDate || new Date().toISOString().substring(0, 10),
      dueDate
      }, { transaction: tx });

      await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'CREATE_ESCALATION',
      entity: `Escalation (${escId})`,
      detail: `Escalated issue: "${title}" under project ${projectId}.`,
      ipAddress
      }, { transaction: tx });
      await notifyRecipients({ eventKey: `escalation:${escId}:created`, type: 'escalation', title: 'Escalation assigned',
        message: `“${title}” needs your response.`, recipientIds: [assignedToId], projectId,
        sender: req.user, priority: priority || 'High', navigateTo: `/escalations?escalationId=${encodeURIComponent(escId)}`,
        transaction: tx });
      return created;
    });

    res.status(201).json(escalation);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to create escalation.' });
  }
});

router.put('/:id', verifyToken, async (req, res) => {
  const escId = req.params.id;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const escalation = await Escalation.findByPk(escId);
    if (!escalation) return res.status(404).json({ error: 'Escalation not found.' });

    if (req.body.status && !['Open', 'Acknowledged'].includes(req.body.status)) return res.status(400).json({ error: 'Use the resolution workflow to close an escalation.' });
    if (escalation.status === 'Resolved') return res.status(409).json({ error: 'A resolved escalation cannot be edited.' });
    const fields = Object.fromEntries(['title', 'detail', 'level', 'status', 'assignedToId', 'priority', 'dueDate']
      .filter(key => req.body[key] !== undefined).map(key => [key, req.body[key]]));
    const previousAssignee = escalation.assignedToId;
    const previousStatus = escalation.status;
    await transaction(async tx => {
      await escalation.update(fields, { transaction: tx });
      await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'UPDATE_ESCALATION',
      entity: `Escalation (${escId})`,
      detail: `Updated escalation item: "${escalation.title}".`,
      ipAddress
      }, { transaction: tx });
      if (escalation.assignedToId !== previousAssignee && previousAssignee) await resolveWorkflowActions({ entityType: 'escalation', entityId: escId, recipientIds: [previousAssignee], transaction: tx });
      if (escalation.assignedToId && escalation.assignedToId !== previousAssignee) await notifyRecipients({
        eventKey: `escalation:${escId}:assignee:${escalation.updatedAt.getTime()}`, type: 'escalation', title: 'Escalation assigned to you',
        message: `“${escalation.title}” needs your response.`, recipientIds: [escalation.assignedToId],
        projectId: escalation.projectId, sender: req.user, priority: escalation.priority || 'High',
        navigateTo: `/escalations?escalationId=${encodeURIComponent(escId)}`, transaction: tx });
      if (escalation.status === 'Acknowledged' && previousStatus !== escalation.status) await notifyRecipients({
        eventKey: `escalation:${escId}:acknowledged:${escalation.updatedAt.getTime()}`, type: 'escalation', title: 'Escalation acknowledged',
        message: `“${escalation.title}” is being handled.`, recipientIds: [escalation.raisedById],
        projectId: escalation.projectId, sender: req.user,
        navigateTo: `/escalations?escalationId=${encodeURIComponent(escId)}`, transaction: tx });
    });

    res.json(escalation);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update escalation.' });
  }
});

// POST resolve escalation
router.post('/:id/resolve', verifyToken, async (req, res) => {
  const escId = req.params.id;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const escalation = await Escalation.findByPk(escId);
    if (!escalation) return res.status(404).json({ error: 'Escalation not found.' });
    if (escalation.status === 'Resolved') return res.status(409).json({ error: 'This escalation is already resolved.' });

    if (typeof req.body.note !== 'string' || !req.body.note.trim()) return res.status(400).json({ error: 'Record resolution evidence before closing this escalation.' });
    await transaction(async tx => {
      await escalation.update({ status: 'Resolved', resolutionNote: req.body.note.trim(), resolvedAt: new Date() }, { transaction: tx });
      await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'RESOLVE_ESCALATION',
      entity: `Escalation (${escId})`,
      detail: `Resolved escalation: "${escalation.title}".`,
      ipAddress
      }, { transaction: tx });
      await resolveWorkflowActions({ entityType: 'escalation', entityId: escId, transaction: tx });
      await notifyRecipients({ eventKey: `escalation:${escId}:resolved`, type: 'escalation', title: 'Escalation resolved',
        message: `“${escalation.title}” was resolved: ${req.body.note.trim().slice(0, 160)}`,
        recipientIds: [escalation.raisedById, escalation.assignedToId], projectId: escalation.projectId,
        sender: req.user, navigateTo: `/escalations?escalationId=${encodeURIComponent(escId)}`, transaction: tx });
    });

    res.json(escalation);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to resolve escalation.' });
  }
});

module.exports = router;
