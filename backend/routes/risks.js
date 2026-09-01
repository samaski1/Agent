const express = require('express');
const router = express.Router();
const { Risk, AuditLog } = require('../models/index');
const { verifyToken } = require('../middleware/auth');

router.get('/', verifyToken, async (req, res) => {
  try {
    const risks = await Risk.findAll({ order: [['createdAt', 'DESC']] });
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
    const prob = parseFloat(probability) || 0.5;
    const imp = parseFloat(impact) || 0.5;
    const score = prob * imp * 10;

    const risk = await Risk.create({
      id: riskId,
      projectId,
      title,
      category: category || 'Scope',
      probability: prob,
      impact: imp,
      score: Math.round(score * 10) / 10,
      status: 'Open',
      mitigation,
      ownerId
    });

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'ADD_RISK',
      entity: `Risk (${riskId})`,
      detail: `Created risk item: "${title}" under project ${projectId}.`,
      ipAddress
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

    const prob = req.body.probability !== undefined ? parseFloat(req.body.probability) : risk.probability;
    const imp = req.body.impact !== undefined ? parseFloat(req.body.impact) : risk.impact;
    const score = prob * imp * 10;

    await risk.update({
      ...req.body,
      score: Math.round(score * 10) / 10
    });

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'UPDATE_RISK',
      entity: `Risk (${riskId})`,
      detail: `Updated risk item: "${risk.title}".`,
      ipAddress
    });

    res.json(risk);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update risk.' });
  }
});

module.exports = router;
