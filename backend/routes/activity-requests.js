const express = require('express');
const router = express.Router();
const { randomUUID } = require('crypto');
const { ActivityRequest, AuditLog, Notification } = require('../models/index');
const { verifyToken } = require('../middleware/auth');

const { accessibleProjects, requireProject, memberUsers, httpError } = require('../services/workspaceScope');
const { transaction } = require('../services/transactions');
const { Op } = require('sequelize');
router.use(verifyToken, async (req, res, next) => {
  try {
    const ids = (await accessibleProjects(req.user)).map(project => project.id);
    req.activityWhere = { projectId: { [Op.in]: ids }, ...(req.user.role === 'user' ? { requestedBy: req.user.id } : {}) };
    const id = req.path.split('/').filter(Boolean)[0];
    if (id && !await ActivityRequest.findOne({ where: { ...req.activityWhere, id } })) throw httpError(404, 'Activity request not found.');
    if (req.method === 'POST') await requireProject(req.user, req.body.projectId);
    if (req.method === 'PUT' && !['manager','pmo'].includes(req.user.role)) throw httpError(403, 'Only a Manager or PMO can review requests.');
    next();
  } catch (error) { res.status(error.status || 500).json({ error: error.status ? error.message : 'Unable to verify request access.' }); }
});
router.get('/', verifyToken, async (req, res) => {
  try {
    const list = await ActivityRequest.findAll({ where: req.activityWhere, order: [['createdAt', 'DESC']] });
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
    const project = await requireProject(req.user, projectId);
    const approvers = (await memberUsers(project.workspace_id))
      .filter(user => ['manager', 'pmo'].includes(user.role) && user.id !== req.user.id);
    const reqObj = await transaction(async tx => {
      const created = await ActivityRequest.create({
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
      }, { transaction: tx });

      await AuditLog.create({
        id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
        timestamp: new Date().toISOString(),
        userId: req.user.id,
        actionType: 'ADD_ACTIVITY_REQUEST',
        entity: `ActivityRequest (${arId})`,
        detail: `Submitted activity request: "${title}" for project ${projectId}.`,
        ipAddress
      }, { transaction: tx });

      for (const approver of approvers) await Notification.create({
        id: 'notif_' + randomUUID(),
        type: 'task_update',
        title: 'New Activity Request',
        message: `${req.user.name} requested: "${title}"`,
        projectId,
        workspace_id: project.workspace_id,
        recipientId: approver.id,
        senderId: req.user.id,
        senderName: req.user.name,
        timestamp: new Date().toISOString(),
        priority: 'Normal',
        navigateTo: '/activity-requests'
      }, { transaction: tx });
      return created;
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
    const fields = ['title','description','category','estimatedHours','status','convertedTaskId','comment'];
    const updates = Object.fromEntries(Object.entries(req.body).filter(([key]) => fields.includes(key)));
    if (updates.status && !['Pending','Approved','Rejected','Converted','Idle'].includes(updates.status)) return res.status(400).json({ error: 'Invalid review status.' });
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
