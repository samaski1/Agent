const express = require('express');
const router = express.Router();
const { Assumption, AuditLog } = require('../models/index');
const { verifyToken } = require('../middleware/auth');
const { domainScope } = require('../services/workspaceScope');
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
    const item = await Assumption.create({
      id,
      projectId,
      text,
      category,
      status: 'Draft',
      ownerId,
      targetValidationDate
    });

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'ADD_ASSUMPTION',
      entity: `Assumption (${id})`,
      detail: `Added assumption: "${text.substring(0, 50)}..." for project ${projectId}.`,
      ipAddress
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

    if (['Validated', 'Rejected'].includes(req.body.status) && !(req.body.validationEvidence || item.validationEvidence)?.trim()) return res.status(400).json({ error: 'Record the evidence for validating or rejecting this assumption.' });
    await item.update(req.body);

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'UPDATE_ASSUMPTION',
      entity: `Assumption (${id})`,
      detail: `Updated assumption. Status: ${item.status}`,
      ipAddress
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
