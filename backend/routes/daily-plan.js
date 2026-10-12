const express = require('express');
const router = express.Router();
const { DailyPlanItem, AuditLog } = require('../models/index');
const { verifyToken } = require('../middleware/auth');

// GET items for current user (or queried user for PMO/Managers)
router.get('/', verifyToken, async (req, res) => {
  try {
    const targetUserId = (['pmo', 'manager', 'leadership'].includes(req.user.role) && req.query.userId) ? req.query.userId : req.user.id;
    const items = await DailyPlanItem.findAll({
      where: { userId: targetUserId },
      order: [['createdAt', 'ASC']]
    });
    
    const formatted = items.map(item => {
      const data = item.toJSON();
      data.status = data.completed ? 'Completed' : 'Pending';
      return data;
    });

    res.json(formatted);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch checklist items.' });
  }
});

// POST create custom item
router.post('/', verifyToken, async (req, res) => {
  const { id, title, priority, completed, status } = req.body;
  const itemId = id || `dp_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
  const ipAddress = req.ip || req.connection.remoteAddress;

  const isCompleted = completed === true || status === 'Completed';

  try {
    const item = await DailyPlanItem.create({
      id: itemId,
      userId: req.user.id,
      title,
      priority: priority || 'Medium',
      completed: isCompleted,
      plannedDate: new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }),
      completedAt: isCompleted ? new Date() : null
    });

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'ADD_PLAN_ITEM',
      entity: `DailyPlanItem (${itemId})`,
      detail: `Created daily checklist item: "${title}".`,
      ipAddress
    });

    const data = item.toJSON();
    data.status = data.completed ? 'Completed' : 'Pending';
    res.status(201).json(data);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to create daily plan item.' });
  }
});

// PUT update custom item
router.put('/:id', verifyToken, async (req, res) => {
  const itemId = req.params.id;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const item = await DailyPlanItem.findOne({
      where: { id: itemId, userId: req.user.id }
    });
    if (!item) return res.status(404).json({ error: 'Checklist item not found.' });

    const updates = { ...req.body };
    if (req.body.status !== undefined) {
      updates.completed = req.body.status === 'Completed';
    }
    if (req.body.completed !== undefined) {
      updates.completed = req.body.completed === true;
    }

    delete updates.id;
    delete updates.userId;
    updates.completedAt = updates.completed === true ? item.completedAt || new Date() : updates.completed === false ? null : item.completedAt;
    await item.update(updates);

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'UPDATE_PLAN_ITEM',
      entity: `DailyPlanItem (${itemId})`,
      detail: `Updated daily plan checklist item: "${item.title}".`,
      ipAddress
    });

    const data = item.toJSON();
    data.status = data.completed ? 'Completed' : 'Pending';
    res.json(data);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update checklist item.' });
  }
});

// DELETE custom item
router.delete('/:id', verifyToken, async (req, res) => {
  const itemId = req.params.id;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const item = await DailyPlanItem.findOne({
      where: { id: itemId, userId: req.user.id }
    });
    if (!item) return res.status(404).json({ error: 'Checklist item not found.' });

    const title = item.title;
    await item.destroy();

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'DELETE_PLAN_ITEM',
      entity: `DailyPlanItem (${itemId})`,
      detail: `Deleted daily plan item: "${title}".`,
      ipAddress
    });

    res.json({ success: true, message: 'Checklist item deleted.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete checklist item.' });
  }
});

module.exports = router;
