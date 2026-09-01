const express = require('express');
const router = express.Router();
const { Dependency, AuditLog } = require('../models/index');
const { verifyToken } = require('../middleware/auth');

router.get('/', verifyToken, async (req, res) => {
  try {
    const deps = await Dependency.findAll();
    res.json(deps);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch dependencies.' });
  }
});

router.post('/', verifyToken, async (req, res) => {
  const { id, fromTaskId, toTaskId, type, impact, status } = req.body;
  const depId = id || `d_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const dep = await Dependency.create({
      id: depId,
      fromTaskId,
      toTaskId,
      type: type || 'Finish-to-Start',
      impact: impact || 'Normal',
      status: status || 'Active'
    });

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'ADD_DEPENDENCY',
      entity: `Dependency (${depId})`,
      detail: `Created dependency link from task ${fromTaskId} to task ${toTaskId}.`,
      ipAddress
    });

    res.status(201).json(dep);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to create dependency.' });
  }
});

router.delete('/:id', verifyToken, async (req, res) => {
  const depId = req.params.id;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const dep = await Dependency.findByPk(depId);
    if (!dep) return res.status(404).json({ error: 'Dependency not found.' });

    await dep.destroy();

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'DELETE_DEPENDENCY',
      entity: `Dependency (${depId})`,
      detail: `Deleted dependency link from task ${dep.fromTaskId} to task ${dep.toTaskId}.`,
      ipAddress
    });

    res.json({ success: true, message: 'Dependency deleted.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete dependency.' });
  }
});

module.exports = router;
