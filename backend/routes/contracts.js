const express = require('express');
const router = express.Router();
const { Contract, AuditLog } = require('../models/index');
const { verifyToken } = require('../middleware/auth');
const { domainScope } = require('../services/workspaceScope');
router.use(verifyToken, domainScope('Contract'));

// GET all contracts
router.get('/', verifyToken, async (req, res) => {
  try {
    const list = await Contract.findAll({ where: req.scopeWhere, order: [['createdAt', 'DESC']] });
    res.json(list);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch contracts.' });
  }
});

// POST create contract
router.post('/', verifyToken, async (req, res) => {
  const { id: reqId, vendorId, projectId, title, value, startDate, endDate, status, renewalDeadline } = req.body;
  const id = reqId || `ct_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const item = await Contract.create({
      id,
      vendorId,
      projectId,
      title,
      value: value || 0,
      startDate,
      endDate,
      status: status || 'Active',
      renewalDeadline,
      actualSpend: 0
    });

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'ADD_CONTRACT',
      entity: `Contract (${id})`,
      detail: `Created contract: "${title}" (Value: ₹${(value || 0).toLocaleString()}) for vendor ${vendorId}.`,
      ipAddress
    });

    res.status(201).json(item);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to create contract.' });
  }
});

// PUT update contract
router.put('/:id', verifyToken, async (req, res) => {
  const { id } = req.params;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const item = await Contract.findByPk(id);
    if (!item) return res.status(404).json({ error: 'Contract not found.' });

    await item.update(req.body);

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'UPDATE_CONTRACT',
      entity: `Contract (${id})`,
      detail: `Updated contract: "${item.title}" (Status: ${item.status}).`,
      ipAddress
    });

    res.json(item);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update contract.' });
  }
});

// DELETE contract
router.delete('/:id', verifyToken, async (req, res) => {
  const { id } = req.params;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const item = await Contract.findByPk(id);
    if (!item) return res.status(404).json({ error: 'Contract not found.' });

    const title = item.title;
    await item.destroy();

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'DELETE_CONTRACT',
      entity: `Contract (${id})`,
      detail: `Deleted contract: "${title}".`,
      ipAddress
    });

    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete contract.' });
  }
});

module.exports = router;
