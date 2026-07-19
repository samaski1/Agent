const express = require('express');
const router = express.Router();
const { Notification, sequelize } = require('../models/index');
const { verifyToken } = require('../middleware/auth');
const { Op } = require('sequelize');

// GET all notifications (filtered by user role)
router.get('/', verifyToken, async (req, res) => {
  try {
    let notifications;
    if (req.user.role === 'Team Member') {
      // Team members only see general notifications (no recipientId) or those explicitly sent to them
      notifications = await Notification.findAll({
        where: {
          [Op.or]: [
            { recipientId: null },
            { recipientId: req.user.id }
          ]
        },
        order: [['createdAt', 'DESC']]
      });
    } else {
      // Manager, PMO, Leadership see all
      notifications = await Notification.findAll({
        order: [['createdAt', 'DESC']]
      });
    }
    res.json(notifications);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch notifications.' });
  }
});

// PUT mark notification as read
router.put('/:id/read', verifyToken, async (req, res) => {
  try {
    const notif = await Notification.findByPk(req.params.id);
    if (!notif) return res.status(404).json({ error: 'Notification not found.' });

    await notif.update({ read: true });
    res.json(notif);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update notification.' });
  }
});

// PUT mark all as read
router.put('/read-all', verifyToken, async (req, res) => {
  try {
    let whereClause = {};
    if (req.user.role === 'Team Member') {
      whereClause = {
        [Op.or]: [
          { recipientId: null },
          { recipientId: req.user.id }
        ]
      };
    }
    
    await Notification.update({ read: true }, { where: whereClause });
    res.json({ success: true, message: 'All notifications marked as read.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to mark notifications read.' });
  }
});

module.exports = router;
