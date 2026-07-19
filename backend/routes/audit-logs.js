const express = require('express');
const router = express.Router();
const { AuditLog } = require('../models/index');
const { verifyToken, requireRole } = require('../middleware/auth');

// GET all audit logs (PMO, Manager, Leadership)
router.get('/', verifyToken, requireRole(['PMO', 'Manager', 'Leadership']), async (req, res) => {
  try {
    const logs = await AuditLog.findAll({ order: [['createdAt', 'DESC']] });
    res.json(logs);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch audit logs.' });
  }
});

module.exports = router;
