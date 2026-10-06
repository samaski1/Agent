const express = require('express');
const router = express.Router();
const { ActivityFeed } = require('../models/index');
const { verifyToken } = require('../middleware/auth');
const { domainScope } = require('../services/workspaceScope');
router.use(verifyToken, domainScope('ActivityFeed'));

router.get('/', verifyToken, async (req, res) => {
  try {
    const feed = await ActivityFeed.findAll({ where: req.scopeWhere, order: [['createdAt', 'DESC']] });
    res.json(feed);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch activity feed.' });
  }
});

router.post('/', verifyToken, async (req, res) => {
  const { action, target, detail, projectId } = req.body;
  const actId = `act_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;

  try {
    const act = await ActivityFeed.create({
      id: actId,
      userId: req.user.id,
      userName: req.user.name,
      action,
      target,
      detail,
      projectId,
      timestamp: new Date().toISOString()
    });
    res.status(201).json(act);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to create activity feed entry.' });
  }
});

module.exports = router;
