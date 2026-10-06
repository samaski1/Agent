const express = require('express');
const router = express.Router();
const { TaskCompletionHistory } = require('../models/index');
const { verifyToken } = require('../middleware/auth');
const { domainScope } = require('../services/workspaceScope');
router.use(verifyToken, domainScope('TaskCompletionHistory'));

router.get('/', verifyToken, async (req, res) => {
  try {
    const list = await TaskCompletionHistory.findAll({ where: req.scopeWhere, order: [['completedAt', 'DESC']] });
    res.json(list);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch task completion history.' });
  }
});

module.exports = router;
