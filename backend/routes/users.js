const express = require('express');
const router = express.Router();
const { User } = require('../models/index');
const { verifyToken, requireRole } = require('../middleware/auth');

const defaultProfiles = [
  { id: 'u1', name: 'Thrishin Anchan', role: 'PMO', avatar: 'TA', email: 'thrishin.anchan@gmail.com', department: 'PMO' },
  { id: 'u2', name: 'Pratik Deshmukh', role: 'Manager', avatar: 'PD', email: 'pratik.deshmukh@gmail.com', department: 'Engineering' },
  { id: 'u3', name: 'Sachin Maski', role: 'Team Member', avatar: 'SM', email: 'sachin.maski@gmail.com', department: 'Engineering' },
  { id: 'u5', name: 'Pritish Naik', role: 'Leadership', avatar: 'PN', email: 'pritish.naik@gmail.com', department: 'C-Suite' }
];

// GET login profiles (unauthenticated, for login card)
router.get('/login-profiles', async (req, res) => {
  try {
    const users = await User.findAll({
      attributes: ['id', 'name', 'role', 'avatar', 'email']
    });
    if (users && users.length > 0) {
      return res.json(users);
    }
    return res.json(defaultProfiles);
  } catch (err) {
    console.warn('[Users API] DB query fallback for login-profiles:', err.message);
    return res.json(defaultProfiles);
  }
});

// GET all users
router.get('/', verifyToken, async (req, res) => {
  try {
    const users = await User.findAll({
      attributes: { exclude: ['password_hash'] }
    });
    if (users && users.length > 0) {
      return res.json(users);
    }
    return res.json(defaultProfiles);
  } catch (err) {
    console.warn('[Users API] DB query fallback for all users:', err.message);
    return res.json(defaultProfiles);
  }
});

// GET user by ID
router.get('/:id', verifyToken, async (req, res) => {
  try {
    const user = await User.findByPk(req.params.id, {
      attributes: { exclude: ['password_hash'] }
    });
    if (!user) return res.status(404).json({ error: 'User not found.' });
    res.json(user);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch user.' });
  }
});

// PUT update user (only PMO, Managers, or self)
router.put('/:id', verifyToken, async (req, res) => {
  if (req.user.id !== req.params.id && !['PMO', 'Manager'].includes(req.user.role)) {
    return res.status(403).json({ error: 'Forbidden: Cannot update other users profiles.' });
  }

  try {
    const user = await User.findByPk(req.params.id);
    if (!user) return res.status(404).json({ error: 'User not found.' });

    await user.update(req.body);
    res.json(user);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update user.' });
  }
});

module.exports = router;
