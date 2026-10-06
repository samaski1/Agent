const express = require('express');
const router = express.Router();
const { Vendor, AuditLog } = require('../models/index');
const { verifyToken, requireRole } = require('../middleware/auth');

const { workspaceEntityScope } = require('../services/workspaceScope');
router.use(verifyToken, workspaceEntityScope('Vendor'));
router.get('/', verifyToken, async (req, res) => {
  try {
    const vendors = await Vendor.findAll({ where: req.workspaceWhere });
    res.json(vendors);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch vendors.' });
  }
});

router.post('/', verifyToken, requireRole(['PMO']), async (req, res) => {
  const { id, name, service, activeResources, slaScore, deliveryHistory, riskScore, criticalDependency } = req.body;
  const vendorId = id || `v_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const vendor = await Vendor.create({
      workspace_id: req.body.workspace_id,
      id: vendorId,
      name,
      service,
      activeResources: activeResources || 0,
      slaScore: slaScore || 100,
      deliveryHistory,
      riskScore: riskScore || 'Low',
      criticalDependency
    });

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'ADD_VENDOR',
      entity: `Vendor (${vendorId})`,
      detail: `Registered vendor partner: "${name}".`,
      ipAddress
    });

    res.status(201).json(vendor);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to register vendor.' });
  }
});

router.put('/:id', verifyToken, requireRole(['PMO']), async (req, res) => {
  const vendorId = req.params.id;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const vendor = await Vendor.findByPk(vendorId);
    if (!vendor) return res.status(404).json({ error: 'Vendor not found.' });

    await vendor.update(req.body);

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'UPDATE_VENDOR',
      entity: `Vendor (${vendorId})`,
      detail: `Updated vendor properties for: "${vendor.name}".`,
      ipAddress
    });

    res.json(vendor);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update vendor.' });
  }
});

module.exports = router;
