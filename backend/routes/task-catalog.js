const express = require('express');
const router = express.Router();
const { Skill, TaskType } = require('../models/index');
const { verifyToken } = require('../middleware/auth');

router.get('/skills', verifyToken, async (req, res) => {
  try {
    res.json(await Skill.findAll({ order: [['name', 'ASC']] }));
  } catch (error) {
    res.status(500).json({ error: 'Skills could not be loaded.' });
  }
});

router.get('/task-types', verifyToken, async (req, res) => {
  try {
    res.json(await TaskType.findAll({ where: { active: true }, order: [['label', 'ASC']] }));
  } catch (error) {
    res.status(500).json({ error: 'Task types could not be loaded.' });
  }
});

router.post('/task-types', verifyToken, async (req, res) => {
  if (req.user.role !== 'pmo') return res.status(403).json({ error: 'PMO access required.' });
  const code = String(req.body.code || '').trim().toLowerCase();
  const label = String(req.body.label || '').trim();
  if (!/^[a-z][a-z0-9_]{1,79}$/.test(code) || !label || label.length > 160) return res.status(400).json({ error: 'Valid code and label are required.' });
  try {
    res.status(201).json(await TaskType.create({ code, label, active: true }));
  } catch (error) {
    res.status(error.name === 'SequelizeUniqueConstraintError' ? 409 : 500).json({ error: 'Task type could not be created.' });
  }
});

module.exports = router;
