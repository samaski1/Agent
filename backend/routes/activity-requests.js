const express = require('express');
const router = express.Router();
const { ActivityRequest, AuditLog } = require('../models/index');
const { verifyToken } = require('../middleware/auth');

router.get('/', verifyToken, async (req, res) => {
  try {
    const list = await ActivityRequest.findAll({ order: [['createdAt', 'DESC']] });
    res.json(list);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch activity requests.' });
  }
});

router.post('/', verifyToken, async (req, res) => {
  const { id, title, description, category, relatedTaskId, relatedTaskTitle, projectId, estimatedHours, convertedTaskId } = req.body;
  const arId = id || `ar_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const reqObj = await ActivityRequest.create({
      id: arId,
      title,
      description,
      category: category || 'Small Enhancement',
      relatedTaskId,
      relatedTaskTitle,
      projectId,
      estimatedHours: estimatedHours || 0,
      requestedBy: req.user.id,
      requestedByName: req.user.name,
      requestedAt: new Date().toISOString(),
      status: 'Pending',
      convertedTaskId
    });

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'ADD_ACTIVITY_REQUEST',
      entity: `ActivityRequest (${arId})`,
      detail: `Submitted activity request: "${title}" for project ${projectId}.`,
      ipAddress
    });

    res.status(201).json(reqObj);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to create activity request.' });
  }
});

router.put('/:id', verifyToken, async (req, res) => {
  const arId = req.params.id;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const reqObj = await ActivityRequest.findByPk(arId);
    if (!reqObj) return res.status(404).json({ error: 'Activity request not found.' });

    // Mark reviewedBy details if status transitions from Pending to Approved/Rejected
    const updates = { ...req.body };
    if (req.body.status && req.body.status !== reqObj.status && reqObj.status === 'Pending') {
      updates.reviewedBy = req.user.id;
      updates.reviewedByName = req.user.name;
      updates.reviewedAt = new Date().toISOString();
    }

    await reqObj.update(updates);

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'UPDATE_ACTIVITY_REQUEST',
      entity: `ActivityRequest (${arId})`,
      detail: `Updated activity request status to "${reqObj.status}".`,
      ipAddress
    });

    res.json(reqObj);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update activity request.' });
  }
});

module.exports = router;
