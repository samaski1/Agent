const express = require('express');
const router = express.Router();
const { Risk, AuditLog, Project } = require('../models/index');
const { verifyToken } = require('../middleware/auth');
const { domainScope } = require('../services/workspaceScope');
const { transaction } = require('../services/transactions');
const { notifyRecipients } = require('../services/notifyRecipients');
const { resolveWorkflowActions } = require('../services/workflowNotifications');
router.use(verifyToken, domainScope('Risk'));
router.use((req, res, next) => {
  const { validDate } = require('../services/pmoDates');
  if (req.body.reviewDate && !validDate(req.body.reviewDate)) return res.status(400).json({ error: 'Risk review date must use YYYY-MM-DD.' });
  if (req.body.status !== undefined && !['Open', 'Mitigated', 'Closed'].includes(req.body.status)) return res.status(400).json({ error: 'Invalid risk status.' });
  if (req.body.title !== undefined && (typeof req.body.title !== 'string' || !req.body.title.trim())) return res.status(400).json({ error: 'Enter a risk title.' });
  if (req.body.resolutionNote !== undefined && (typeof req.body.resolutionNote !== 'string' || req.body.resolutionNote.length > 4000)) return res.status(400).json({ error: 'Resolution note must be at most 4000 characters.' });
  next();
});

router.get('/', verifyToken, async (req, res) => {
  try {
    const risks = await Risk.findAll({ where: req.scopeWhere, order: [['createdAt', 'DESC']] });
    res.json(risks);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch risks.' });
  }
});

router.post('/', verifyToken, async (req, res) => {
  const { id, projectId, title, category, probability, impact, mitigation, ownerId } = req.body;
  const riskId = id || `r_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const prob = probability == null ? 0.5 : Number(probability);
    const imp = impact == null ? 0.5 : Number(impact);
    if (![prob, imp].every(v => Number.isFinite(v) && v >= 0 && v <= 1)) return res.status(400).json({ error: 'Probability and impact must be between 0 and 1.' });
    const score = prob * imp * 10;

    const risk = await transaction(async tx => {
      const created = await Risk.create({
      id: riskId,
      projectId,
      title,
      category: category || 'Scope',
      probability: prob,
      impact: imp,
      score: Math.round(score * 10) / 10,
      status: 'Open',
      mitigation,
      ownerId,
      reviewDate: req.body.reviewDate
      }, { transaction: tx });

      await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'ADD_RISK',
      entity: `Risk (${riskId})`,
      detail: `Created risk item: "${title}" under project ${projectId}.`,
      ipAddress
      }, { transaction: tx });
      const project = await Project.findByPk(projectId, { transaction: tx });
      await notifyRecipients({ eventKey: `risk:${riskId}:created`, type: 'risk', title: 'Risk assigned',
        message: `“${title}” was added to the RAID register.`, recipientIds: [ownerId, ...(score >= 7 ? [project?.managerId, project?.pmoId] : [])],
        projectId, sender: req.user, priority: score >= 7 ? 'High' : 'Normal',
        navigateTo: `/raid?tab=risks&itemId=${encodeURIComponent(riskId)}`, transaction: tx });
      return created;
    });

    res.status(201).json(risk);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to create risk.' });
  }
});

router.put('/:id', verifyToken, async (req, res) => {
  const riskId = req.params.id;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const risk = await Risk.findByPk(riskId);
    if (!risk) return res.status(404).json({ error: 'Risk not found.' });
    const status = req.body.status || risk.status;
    if (['Mitigated', 'Closed'].includes(status) && !(req.body.mitigation ?? risk.mitigation)?.trim()) return res.status(400).json({ error: 'Record the mitigation action.' });
    if (status === 'Closed' && risk.status !== 'Closed' && !req.body.resolutionNote?.trim()) return res.status(400).json({ error: 'Record evidence explaining why the risk is closed.' });

    const prob = req.body.probability !== undefined ? parseFloat(req.body.probability) : risk.probability;
    const imp = req.body.impact !== undefined ? parseFloat(req.body.impact) : risk.impact;
    if (![prob, imp].every(v => Number.isFinite(v) && v >= 0 && v <= 1)) return res.status(400).json({ error: 'Probability and impact must be between 0 and 1.' });
    const score = prob * imp * 10;

    const fields = Object.fromEntries(['title', 'category', 'probability', 'impact', 'status', 'mitigation', 'ownerId', 'reviewDate', 'resolutionNote'].filter(key => req.body[key] !== undefined).map(key => [key, req.body[key]]));
    const previousStatus = risk.status;
    const previousOwnerId = risk.ownerId;
    await transaction(async tx => {
      await risk.update({ ...fields, probability: prob, impact: imp, score: Math.round(score * 10) / 10,
        resolvedAt: status === 'Closed' ? (previousStatus === 'Closed' ? risk.resolvedAt : new Date()) : null }, { transaction: tx });
      await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'UPDATE_RISK',
      entity: `Risk (${riskId})`,
      detail: `Updated risk item: "${risk.title}". ${previousStatus} to ${status}. ${status === 'Closed' ? 'Closure: ' + risk.resolutionNote : ''}`,
      ipAddress
      }, { transaction: tx });
      if (risk.ownerId !== previousOwnerId && previousOwnerId) await resolveWorkflowActions({ entityType: 'risk', entityId: riskId, recipientIds: [previousOwnerId], transaction: tx });
      if (risk.status === 'Closed') await resolveWorkflowActions({ entityType: 'risk', entityId: riskId, transaction: tx });
      if (risk.ownerId && risk.ownerId !== previousOwnerId) await notifyRecipients({
        eventKey: `risk:${riskId}:owner:${risk.ownerId}:${risk.updatedAt.getTime()}`, type: 'risk', title: 'Risk assigned to you',
        message: `You now own “${risk.title}”.`, recipientIds: [risk.ownerId], projectId: risk.projectId,
        sender: req.user, navigateTo: `/raid?tab=risks&itemId=${encodeURIComponent(riskId)}`, transaction: tx });
      if (risk.status !== previousStatus) {
        const project = await Project.findByPk(risk.projectId, { transaction: tx });
        await notifyRecipients({ eventKey: `risk:${riskId}:status:${risk.updatedAt.getTime()}`, type: 'risk',
          title: `Risk ${risk.status.toLowerCase()}`, message: `“${risk.title}” changed from ${previousStatus} to ${risk.status}.`,
          recipientIds: [risk.ownerId, project?.managerId, project?.pmoId], projectId: risk.projectId,
          sender: req.user, priority: risk.status === 'Closed' ? 'Normal' : 'High',
          navigateTo: `/raid?tab=risks&itemId=${encodeURIComponent(riskId)}`, transaction: tx });
      }
    });

    res.json(risk);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update risk.' });
  }
});

module.exports = router;
