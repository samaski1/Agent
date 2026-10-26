const express = require('express');
const router = express.Router();
const { Assumption, AuditLog } = require('../models/index');
const { verifyToken } = require('../middleware/auth');
const { domainScope } = require('../services/workspaceScope');
const { transaction } = require('../services/transactions');
const { notifyRecipients } = require('../services/notifyRecipients');
const { resolveWorkflowActions } = require('../services/workflowNotifications');
router.use(verifyToken, domainScope('Assumption'));
router.use((req, res, next) => {
  const { validDate } = require('../services/pmoDates');
  if (req.body.targetValidationDate && !validDate(req.body.targetValidationDate)) return res.status(400).json({ error: 'Validation date must use YYYY-MM-DD.' });
  if (req.body.status !== undefined && !['Draft', 'Validated', 'Rejected'].includes(req.body.status)) return res.status(400).json({ error: 'Invalid assumption status.' });
  if (req.body.text !== undefined && (typeof req.body.text !== 'string' || !req.body.text.trim())) return res.status(400).json({ error: 'Enter the assumption to validate.' });
  next();
});

// GET all assumptions
router.get('/', verifyToken, async (req, res) => {
  try {
    const list = await Assumption.findAll({ where: req.scopeWhere, order: [['createdAt', 'DESC']] });
    res.json(list);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch assumptions.' });
  }
});

// POST create assumption
router.post('/', verifyToken, async (req, res) => {
  const { projectId, text, category, targetValidationDate, ownerId } = req.body;
  const id = `as_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const item = await transaction(async tx => {
      const created = await Assumption.create({
      id,
      projectId,
      text,
      category,
      status: 'Draft',
      ownerId,
      targetValidationDate
      }, { transaction: tx });

      await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'ADD_ASSUMPTION',
      entity: `Assumption (${id})`,
      detail: `Added assumption: "${text.substring(0, 50)}..." for project ${projectId}.`,
      ipAddress
      }, { transaction: tx });
      await notifyRecipients({ eventKey: `assumption:${id}:created`, type: 'assumption', title: 'Assumption needs validation',
        message: text.slice(0, 160), recipientIds: [ownerId], projectId, sender: req.user,
        navigateTo: `/raid?tab=assumptions&itemId=${encodeURIComponent(id)}`, transaction: tx });
      return created;
    });

    res.status(201).json(item);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to create assumption.' });
  }
});

// PUT update assumption
router.put('/:id', verifyToken, async (req, res) => {
  const { id } = req.params;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const item = await Assumption.findByPk(id);
    if (!item) return res.status(404).json({ error: 'Assumption not found.' });

    const status = req.body.status || item.status;
    if (['Validated', 'Rejected'].includes(status) && status !== item.status && !req.body.validationEvidence?.trim()) return res.status(400).json({ error: 'Record the evidence for validating or rejecting this assumption.' });
    const fields = Object.fromEntries(['text', 'category', 'status', 'ownerId', 'targetValidationDate', 'validationEvidence'].filter(key => req.body[key] !== undefined).map(key => [key, req.body[key]]));
    const previousStatus = item.status;
    const previousOwnerId = item.ownerId;
    await transaction(async tx => {
      await item.update({ ...fields, resolvedAt: ['Validated', 'Rejected'].includes(status) ?
        (['Validated', 'Rejected'].includes(previousStatus) ? item.resolvedAt : new Date()) : null }, { transaction: tx });
      await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'UPDATE_ASSUMPTION',
      entity: `Assumption (${id})`,
      detail: `Updated assumption. ${previousStatus} to ${item.status}. ${['Validated', 'Rejected'].includes(item.status) ? 'Evidence: ' + item.validationEvidence : ''}`,
      ipAddress
      }, { transaction: tx });
      if (item.ownerId !== previousOwnerId && previousOwnerId) await resolveWorkflowActions({ entityType: 'assumption', entityId: id, recipientIds: [previousOwnerId], transaction: tx });
      if (['Validated', 'Rejected'].includes(item.status)) await resolveWorkflowActions({ entityType: 'assumption', entityId: id, transaction: tx });
      if (item.ownerId && item.ownerId !== previousOwnerId) await notifyRecipients({
        eventKey: `assumption:${id}:owner:${item.ownerId}:${item.updatedAt.getTime()}`, type: 'assumption', title: 'Assumption assigned to you',
        message: item.text.slice(0, 160), recipientIds: [item.ownerId], projectId: item.projectId,
        sender: req.user, navigateTo: `/raid?tab=assumptions&itemId=${encodeURIComponent(id)}`, transaction: tx });
      if (item.status !== previousStatus) await notifyRecipients({
        eventKey: `assumption:${id}:status:${item.updatedAt.getTime()}`, type: 'assumption', title: `Assumption ${item.status.toLowerCase()}`,
        message: item.text.slice(0, 160), recipientIds: [item.ownerId, previousOwnerId], projectId: item.projectId,
        sender: req.user, navigateTo: `/raid?tab=assumptions&itemId=${encodeURIComponent(id)}`, transaction: tx });
    });

    res.json(item);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update assumption.' });
  }
});

// DELETE assumption
router.delete('/:id', verifyToken, async (req, res) => {
  const { id } = req.params;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const item = await Assumption.findByPk(id);
    if (!item) return res.status(404).json({ error: 'Assumption not found.' });

    const text = item.text;
    await item.destroy();
    await resolveWorkflowActions({ entityType: 'assumption', entityId: id });

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'DELETE_ASSUMPTION',
      entity: `Assumption (${id})`,
      detail: `Deleted assumption: "${text.substring(0, 50)}..."`,
      ipAddress
    });

    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete assumption.' });
  }
});

module.exports = router;
