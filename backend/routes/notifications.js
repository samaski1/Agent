const express = require('express');
const router = express.Router();
const { Notification, sequelize } = require('../models/index');
const { verifyToken } = require('../middleware/auth');
const { Op } = require('sequelize');

// GET all notifications (filtered by user role and serialized with user-specific read status)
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

    const currentUserId = req.user ? req.user.id : null;
    const serialized = notifications.map(notif => {
      const data = notif.toJSON ? notif.toJSON() : { ...notif };
      const readBy = Array.isArray(data.readBy) ? data.readBy : [];
      const isRead = data.read || (currentUserId && readBy.includes(currentUserId));
      return {
        ...data,
        read: !!isRead
      };
    });

    res.json(serialized);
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
      readBy: read && req.user ? [req.user.id] : [],
      recipientId: recipientId || null,
      navigateTo: navigateTo || null
    });

    const data = notif.toJSON ? notif.toJSON() : { ...notif };
    res.status(201).json({
      ...data,
      read: !!data.read
    });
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

    const currentUserId = req.user ? req.user.id : null;
    const currentReadBy = Array.isArray(notif.readBy) ? [...notif.readBy] : [];
    if (currentUserId && !currentReadBy.includes(currentUserId)) {
      currentReadBy.push(currentUserId);
    }

    const isDirectRecipient = currentUserId && notif.recipientId === currentUserId;
    await notif.update({
      read: isDirectRecipient ? true : notif.read,
      readBy: currentReadBy
    });

    const data = notif.toJSON ? notif.toJSON() : { ...notif };
    res.json({
      ...data,
      read: true
    });
  } catch (err) {
    console.error('[Supabase DB] Error updating notification:', err.message);
    res.status(500).json({ error: 'Failed to update notification.' });
  }
});

// PUT mark all as read
router.put('/read-all', verifyToken, async (req, res) => {
  try {
    const currentUserId = req.user ? req.user.id : null;
    let whereClause = {};
    if (req.user && req.user.role === 'Team Member') {
      whereClause = {
        [Op.or]: [
          { recipientId: null },
          { recipientId: req.user.id }
        ]
      };
    }
    
    const visibleNotifs = await Notification.findAll({ where: whereClause });
    for (const notif of visibleNotifs) {
      const currentReadBy = Array.isArray(notif.readBy) ? [...notif.readBy] : [];
      if (currentUserId && !currentReadBy.includes(currentUserId)) {
        currentReadBy.push(currentUserId);
      }
      const isDirectRecipient = currentUserId && notif.recipientId === currentUserId;
      await notif.update({
        read: isDirectRecipient ? true : notif.read,
        readBy: currentReadBy
      });
    }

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
