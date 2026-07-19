const express = require('express');
const router = Router = express.Router();
const { DailyPlanItem, AuditLog } = require('../models/index');
const { verifyToken } = require('../middleware/auth');

// GET items for current user
router.get('/', verifyToken, async (req, res) => {
  try {
    const items = await DailyPlanItem.findAll({
      where: { userId: req.user.id },
      order: [['createdAt', 'ASC']]
    });
    res.json(items);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch checklist items.' });
  }
});

// POST create custom item
router.post('/', verifyToken, async (req, res) => {
  const { title, priority, completed } = req.body;
  const itemId = `dp_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const item = await DailyPlanItem.create({
      id: itemId,
      userId: req.user.id,
      title,
      priority: priority || 'Medium',
      completed: completed || false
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

    res.status(201).json(item);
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

    await item.update(req.body);

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'UPDATE_PLAN_ITEM',
      entity: `DailyPlanItem (${itemId})`,
      detail: `Updated daily plan checklist item: "${item.title}".`,
      ipAddress
    });

    res.json(item);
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
