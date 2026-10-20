const router = require('express').Router();
const { Op } = require('sequelize');
const { User, AuditLog } = require('../models/index');
const { verifyToken } = require('../middleware/auth');
const { visibleUserIds } = require('../services/userScope');
const { transaction } = require('../services/transactions');
const { randomUUID } = require('crypto');
const DIRECTORY_FIELDS = ['id', 'name', 'email', 'role', 'status', 'avatar', 'avatar_url', 'workload', 'weeklyCapacityHours', 'unavailableDates', 'department', 'skills', 'available', 'job_title'];
const publicProfile = user => Object.fromEntries(DIRECTORY_FIELDS.map(field => [field, user[field]]));
// Real account directories are available only after sign-in.
router.get('/login-profiles', (req, res) => res.json([]));
router.use(verifyToken);
router.get('/', async (req, res) => {
  try {
    const ids = await visibleUserIds(req.user);
    res.json(await User.findAll({ where: ids ? { id: { [Op.in]: ids } } : {}, attributes: DIRECTORY_FIELDS }));
  } catch { res.status(503).json({ error: 'Unable to load the team directory.' }); }
});
router.get('/:id', async (req, res) => {
  try {
    const ids = await visibleUserIds(req.user);
    if (ids && !ids.includes(req.params.id)) return res.status(404).json({ error: 'User not found.' });
    const user = await User.findByPk(req.params.id, { attributes: DIRECTORY_FIELDS });
    if (!user) return res.status(404).json({ error: 'User not found.' });
    res.json(user);
  } catch { res.status(503).json({ error: 'Unable to load the profile.' }); }
});
router.put('/:id', async (req, res) => {
  try {
    const ids = await visibleUserIds(req.user);
    if ((ids && !ids.includes(req.params.id)) || (req.user.id !== req.params.id && !['pmo','manager'].includes(req.user.role))) return res.status(403).json({ error: 'You cannot update this profile.' });
    const allowed = ['name','avatar','avatar_url','department','skills','available','job_title','notificationPreferences'];
    if (Object.keys(req.body).some(key => !allowed.includes(key))) return res.status(400).json({ error: 'Profile updates cannot change identity, credentials, roles or capacity. Use the appropriate workflow.' });
    if (req.body.name !== undefined && (typeof req.body.name !== 'string' || !req.body.name.trim() || req.body.name.length > 200)) return res.status(400).json({ error: 'Enter a valid name.' });
    if (req.body.skills !== undefined && (!Array.isArray(req.body.skills) || req.body.skills.length > 30 || req.body.skills.some(skill => typeof skill !== 'string' || skill.length > 100))) return res.status(400).json({ error: 'Enter valid skills.' });
    if (req.body.notificationPreferences !== undefined) {
      const prefs = req.body.notificationPreferences;
      if (req.user.id !== req.params.id || !prefs || typeof prefs !== 'object' || Array.isArray(prefs) || Object.entries(prefs).some(([key, value]) => !['escalations','dailyPlan','overdue','ccb'].includes(key) || typeof value !== 'boolean')) return res.status(400).json({ error: 'Enter valid personal notification preferences.' });
    }
    const user = await transaction(async tx => {
      const user = await User.findByPk(req.params.id, { transaction: tx, lock: tx.LOCK.UPDATE });
      if (!user) return null;
      const updates = { ...req.body };
      if (updates.notificationPreferences) updates.notificationPreferences = { ...user.notificationPreferences, ...updates.notificationPreferences };
      await user.update(updates, { transaction: tx });
      await AuditLog.create({ id: 'audit_' + randomUUID(), userId: req.user.id, timestamp: new Date().toISOString(), actionType: 'UPDATE_PROFILE', entity: 'User (' + user.id + ')', detail: 'Updated fields: ' + Object.keys(req.body).join(', ') }, { transaction: tx });
      return user;
    });
    if (!user) return res.status(404).json({ error: 'User not found.' });
    res.json(req.user.id === user.id ? { ...publicProfile(user), notificationPreferences: user.notificationPreferences } : publicProfile(user));
  } catch { res.status(500).json({ error: 'Unable to save the profile.' }); }
});
module.exports = router;
