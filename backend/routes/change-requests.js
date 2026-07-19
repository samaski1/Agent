const express = require('express');
const router = express.Router();
const { ChangeRequest, AuditLog } = require('../models/index');
const { verifyToken } = require('../middleware/auth');

router.get('/', verifyToken, async (req, res) => {
  try {
    const crs = await ChangeRequest.findAll({ order: [['createdAt', 'DESC']] });
    res.json(crs);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch change requests.' });
  }
});

router.post('/', verifyToken, async (req, res) => {
  const { projectId, title, description, impactAnalysis, approvalChain } = req.body;
  const crId = `cr_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const cr = await ChangeRequest.create({
      id: crId,
      projectId,
      title,
      description,
      impactAnalysis,
      status: 'Pending Review',
      raisedDate: new Date().toISOString().substring(0, 10),
      approvalChain: approvalChain || [{ role: 'PMO', approved: false, note: '' }]
    });

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'ADD_CHANGE_REQUEST',
      entity: `ChangeRequest (${crId})`,
      detail: `Raised change request: "${title}" under project ${projectId}.`,
      ipAddress
    });

    res.status(201).json(cr);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to submit change request.' });
  }
});

router.put('/:id', verifyToken, async (req, res) => {
  const crId = req.params.id;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const cr = await ChangeRequest.findByPk(crId);
    if (!cr) return res.status(404).json({ error: 'Change request not found.' });

    await cr.update(req.body);

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'UPDATE_CHANGE_REQUEST',
      entity: `ChangeRequest (${crId})`,
      detail: `Updated change request details: "${cr.title}".`,
      ipAddress
    });

    res.json(cr);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update change request.' });
  }
});

// POST approve change request
router.post('/:id/approve', verifyToken, async (req, res) => {
  const crId = req.params.id;
  const { role, note } = req.body;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const cr = await ChangeRequest.findByPk(crId);
    if (!cr) return res.status(404).json({ error: 'Change request not found.' });

    const updatedChain = cr.approvalChain.map(ch => {
      if (ch.role === role) {
        return { ...ch, approved: true, note: note || 'Approved.' };
      }
      return ch;
    });

    const allApproved = updatedChain.every(ch => ch.approved === true);
    const newStatus = allApproved ? 'Approved' : cr.status;

    await cr.update({
      approvalChain: updatedChain,
      status: newStatus
    });

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'APPROVE_CHANGE_REQUEST',
      entity: `ChangeRequest (${crId})`,
      detail: `Approved change request by role ${role}. Status is now "${newStatus}".`,
      ipAddress
    });

    res.json(cr);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to approve change request.' });
  }
});

module.exports = router;
