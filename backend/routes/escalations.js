const express = require('express');
const router = express.Router();
const { Escalation, AuditLog, Notification } = require('../models/index');
const { verifyToken } = require('../middleware/auth');
const { domainScope } = require('../services/workspaceScope');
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
  const { id, projectId, title, detail, level, raisedById, assignedToId, priority, raisedDate, dueDate } = req.body;
  const escId = id || `esc_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const escalation = await Escalation.create({
      id: escId,
      projectId,
      title,
      detail,
      level: level || 'Manager',
      status: 'Open',
      raisedById: raisedById || req.user.id,
      assignedToId,
      priority: priority || 'High',
      raisedDate: raisedDate || new Date().toISOString().substring(0, 10),
      dueDate
    });

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'CREATE_ESCALATION',
      entity: `Escalation (${escId})`,
      detail: `Escalated issue: "${title}" under project ${projectId}.`,
      ipAddress
    });

    // Notify assignee
    if (assignedToId) {
      await Notification.create({
        id: `notif_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
        type: 'escalation',
        title: 'Escalation Assigned',
        message: `An escalation has been assigned to you: "${title}".`,
        projectId,
        taskId: null,
        timestamp: new Date().toISOString(),
        priority: priority || 'High',
        read: false,
        recipientId: assignedToId,
        navigateTo: '/escalations'
      });
    }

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

    if (req.body.status === 'Resolved') return res.status(400).json({ error: 'Use the resolution workflow and record evidence.' });
    await escalation.update(req.body);

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'UPDATE_ESCALATION',
      entity: `Escalation (${escId})`,
      detail: `Updated escalation item: "${escalation.title}".`,
      ipAddress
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

    if (typeof req.body.note !== 'string' || !req.body.note.trim()) return res.status(400).json({ error: 'Record resolution evidence before closing this escalation.' });
    await escalation.update({ status: 'Resolved', resolutionNote: req.body.note.trim(), resolvedAt: new Date() });

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'RESOLVE_ESCALATION',
      entity: `Escalation (${escId})`,
      detail: `Resolved escalation: "${escalation.title}".`,
      ipAddress
    });

    res.json(escalation);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to resolve escalation.' });
  }
});

module.exports = router;
