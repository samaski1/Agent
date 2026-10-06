const express = require('express');
const router = express.Router();
const { Program, AuditLog } = require('../models/index');
const { verifyToken } = require('../middleware/auth');

// GET all programs
const { workspaceEntityScope } = require('../services/workspaceScope');
router.use(verifyToken, workspaceEntityScope('Program'));
router.get('/', verifyToken, async (req, res) => {
  try {
    const list = await Program.findAll({ where: req.workspaceWhere, order: [['createdAt', 'DESC']] });
    res.json(list);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch programs.' });
  }
});

// POST create program
router.post('/', verifyToken, async (req, res) => {
  const { id: reqId, name, description, status, ownerId } = req.body;
  const id = reqId || `pr_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const item = await Program.create({
      workspace_id: req.body.workspace_id,
      id,
      name,
      description,
      status: status || 'Active',
      ownerId
    });

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'ADD_PROGRAM',
      entity: `Program (${id})`,
      detail: `Created program grouping: "${name}".`,
      ipAddress
    });

    res.status(201).json(item);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to create program.' });
  }
});

// PUT update program
router.put('/:id', verifyToken, async (req, res) => {
  const { id } = req.params;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const item = await Program.findByPk(id);
    if (!item) return res.status(404).json({ error: 'Program not found.' });

    await item.update(req.body);

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'UPDATE_PROGRAM',
      entity: `Program (${id})`,
      detail: `Updated program details: "${item.name}".`,
      ipAddress
    });

    res.json(item);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update program.' });
  }
});

// DELETE program
router.delete('/:id', verifyToken, async (req, res) => {
  const { id } = req.params;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const item = await Program.findByPk(id);
    if (!item) return res.status(404).json({ error: 'Program not found.' });

    const name = item.name;
    await item.destroy();

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'DELETE_PROGRAM',
      entity: `Program (${id})`,
      detail: `Deleted program grouping: "${name}".`,
      ipAddress
    });

    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete program.' });
  }
});

module.exports = router;
