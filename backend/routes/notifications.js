const express = require('express');
const router = express.Router();
const { Notification, sequelize } = require('../models/index');
const { verifyToken } = require('../middleware/auth');
const { Op } = require('sequelize');

// GET all notifications (filtered by user role)
router.get('/', verifyToken, async (req, res) => {
  try {
    let notifications;
    if (req.user && req.user.role === 'Team Member') {
      // Team members see general notifications + notifications directed to them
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
      // PMO, Manager, Leadership see all notifications
      notifications = await Notification.findAll({
        order: [['createdAt', 'DESC']]
      });
    }
    res.json(notifications);
  } catch (err) {
    console.error('[Supabase DB] Error fetching notifications:', err.message);
    res.status(500).json({ error: 'Failed to fetch notifications.' });
  }
});

// POST create new notification (saves to Supabase PostgreSQL)
router.post('/', verifyToken, async (req, res) => {
  try {
    const { 
      id, 
      type, 
      title, 
      message, 
      projectId, 
      taskId, 
      timestamp, 
      priority, 
      read, 
      recipientId, 
      navigateTo 
    } = req.body;

    const notifId = id || `notif_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`;

    const notif = await Notification.create({
      id: notifId,
      type: type || 'system',
      title: title || 'System Update',
      message: message || '',
      projectId: projectId || null,
      taskId: taskId || null,
      timestamp: timestamp || new Date().toISOString(),
      priority: priority || 'Medium',
      read: read || false,
      recipientId: recipientId || null,
      navigateTo: navigateTo || null
    });

    res.status(201).json(notif);
  } catch (err) {
    console.error('[Supabase DB] Error creating notification:', err.message);
    res.status(500).json({ error: 'Failed to create notification.' });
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
    console.error('[Supabase DB] Error updating notification:', err.message);
    res.status(500).json({ error: 'Failed to update notification.' });
  }
});

// PUT mark all as read
router.put('/read-all', verifyToken, async (req, res) => {
  try {
    let whereClause = {};
    if (req.user && req.user.role === 'Team Member') {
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
    console.error('[Supabase DB] Error marking all notifications as read:', err.message);
    res.status(500).json({ error: 'Failed to mark notifications read.' });
  }
});

// DELETE single notification
router.delete('/:id', verifyToken, async (req, res) => {
  try {
    const deleted = await Notification.destroy({ where: { id: req.params.id } });
    if (!deleted) return res.status(404).json({ error: 'Notification not found.' });
    res.json({ success: true, message: 'Notification deleted.' });
  } catch (err) {
    console.error('[Supabase DB] Error deleting notification:', err.message);
    res.status(500).json({ error: 'Failed to delete notification.' });
  }
});

module.exports = router;
