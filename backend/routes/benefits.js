const express = require('express');
const router = express.Router();
const { Benefit, AuditLog } = require('../models/index');
const { verifyToken } = require('../middleware/auth');
const { domainScope } = require('../services/workspaceScope');
router.use(verifyToken, domainScope('Benefit'));

// GET all benefits
router.get('/', verifyToken, async (req, res) => {
  try {
    const list = await Benefit.findAll({ where: req.scopeWhere, order: [['createdAt', 'DESC']] });
    res.json(list);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch benefits.' });
  }
});

// POST create benefit metric
router.post('/', verifyToken, async (req, res) => {
  const { id: reqId, projectId, metricName, title, targetValue, actualValue, measurementDate, ownerId, status } = req.body;
  const id = reqId || `bf_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const item = await Benefit.create({
      id,
      projectId,
      metricName,
      targetValue,
      actualValue,
      measurementDate,
      ownerId,
      status: status || 'Pending'
    });

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'ADD_BENEFIT',
      entity: `Benefit (${id})`,
      detail: `Added benefit tracking metric: "${metricName}" for project ${projectId}.`,
      ipAddress
    });

    res.status(201).json(item);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to create benefit metric.' });
  }
});

// PUT update benefit metric
router.put('/:id', verifyToken, async (req, res) => {
  const { id } = req.params;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const item = await Benefit.findByPk(id);
    if (!item) return res.status(404).json({ error: 'Benefit metric not found.' });

    await item.update(req.body);

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'UPDATE_BENEFIT',
      entity: `Benefit (${id})`,
      detail: `Updated benefit metric: "${item.metricName}" Status: ${item.status}`,
      ipAddress
    });

    res.json(item);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update benefit metric.' });
  }
});

// DELETE benefit metric
router.delete('/:id', verifyToken, async (req, res) => {
  const { id } = req.params;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const item = await Benefit.findByPk(id);
    if (!item) return res.status(404).json({ error: 'Benefit metric not found.' });

    const metricName = item.metricName;
    await item.destroy();

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'DELETE_BENEFIT',
      entity: `Benefit (${id})`,
      detail: `Deleted benefit metric: "${metricName}"`,
      ipAddress
    });

    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete benefit metric.' });
  }
});

module.exports = router;
