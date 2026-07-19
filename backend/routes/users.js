const express = require('express');
const router = express.Router();
const { User } = require('../models/index');
const { verifyToken, requireRole } = require('../middleware/auth');

// GET login profiles (unauthenticated, for login card)
router.get('/login-profiles', async (req, res) => {
  try {
    const users = await User.findAll({
      attributes: ['id', 'name', 'role', 'avatar', 'email']
    });
    res.json(users);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch profiles.' });
  }
});

// GET all users
router.get('/', verifyToken, async (req, res) => {
  try {
    const users = await User.findAll({
      attributes: { exclude: ['password_hash'] }
    });
    res.json(users);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch users.' });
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
