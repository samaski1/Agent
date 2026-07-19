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
  const { projectId, title, description, impactAnalysis, approvalChain, costImpact } = req.body;
  const crId = `cr_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
  const ipAddress = req.ip || req.connection.remoteAddress;

  // Determine authority level required based on cost (₹5L and ₹25L limits)
  const costVal = parseInt(costImpact || 0, 10);
  let authorityLevel = 'Manager';
  if (costVal > 2500000) {
    authorityLevel = 'Leadership';
  } else if (costVal > 500000) {
    authorityLevel = 'PMO';
  }

  try {
    const cr = await ChangeRequest.create({
      id: crId,
      projectId,
      title,
      description,
      impactAnalysis,
      costImpact: costVal,
      status: 'Pending Review',
      raisedDate: new Date().toISOString().substring(0, 10),
      authorityLevelRequired: authorityLevel,
      approvalChain: approvalChain || [{ role: authorityLevel, approved: false, note: '' }]
    });

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'ADD_CHANGE_REQUEST',
      entity: `ChangeRequest (${crId})`,
      detail: `Raised change request: "${title}" (Cost: ₹${costVal.toLocaleString()}, Requires CCB Level: ${authorityLevel}).`,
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
  const { role, note, approved, rationale } = req.body;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const cr = await ChangeRequest.findByPk(crId);
    if (!cr) return res.status(404).json({ error: 'Change request not found.' });

    // Enforce CCB Authority Level Roles check
    const userRole = req.user.role;
    const requiredLevel = cr.authorityLevelRequired || 'Manager';
    const roleWeights = { 'Team Member': 0, 'Manager': 1, 'PMO': 2, 'Leadership': 3 };
    const userWeight = roleWeights[userRole] || 0;
    const requiredWeight = roleWeights[requiredLevel] || 1;

    if (userWeight < requiredWeight) {
      return res.status(403).json({ 
        error: `Forbidden: Your role (${userRole}) has insufficient CCB authority. This change requires ${requiredLevel} approval (due to value threshold).` 
      });
    }

    const decision = approved !== false; // Default to true if not specified
    const updatedChain = cr.approvalChain.map(ch => {
      if (ch.role === requiredLevel || ch.role === role) {
        return { ...ch, approved: decision, note: note || rationale || (decision ? 'Approved' : 'Rejected') };
      }
      return ch;
    });

    const newStatus = decision ? 'Approved' : 'Rejected';

    await cr.update({
      approvalChain: updatedChain,
      status: newStatus,
      decisionDate: new Date().toISOString().substring(0, 10),
      rationale: rationale || note || (decision ? 'Approved' : 'Rejected'),
      finalApproverId: req.user.id
    });

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: decision ? 'APPROVE_CHANGE_REQUEST' : 'REJECT_CHANGE_REQUEST',
      entity: `ChangeRequest (${crId})`,
      detail: `${decision ? 'Approved' : 'Rejected'} change request. CCB Level: ${requiredLevel}, Approver: ${req.user.name}.`,
      ipAddress
    });

    res.json(cr);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to process change request decision.' });
  }
});

module.exports = router;
