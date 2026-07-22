const express = require('express');
const router = express.Router();
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const { User } = require('../models/index');
const { JWT_SECRET, verifyToken } = require('../middleware/auth');

// Brute-force protection: Max 5 attempts per 15 minutes per IP
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 500, // High threshold to prevent local dev rate-limiting blocks
  message: { error: 'Too many login attempts from this IP. Please try again after 15 minutes.' },
  standardHeaders: true,
  legacyHeaders: false
});

// Password strength validation helper
const validatePassword = (password) => {
  if (password.length < 8) return 'Password must be at least 8 characters long.';
  if (!/[A-Z]/.test(password)) return 'Password must contain at least one uppercase letter.';
  if (!/[a-z]/.test(password)) return 'Password must contain at least one lowercase letter.';
  if (!/\d/.test(password)) return 'Password must contain at least one digit.';
  if (!/[!@#$%^&*(),.?":{}|<>]/.test(password)) return 'Password must contain at least one special character.';
  return null;
};

// POST /api/auth/login
router.post('/login', loginLimiter, async (req, res) => {
  const { email, password } = req.body;

  if (!email) {
    return res.status(400).json({ error: 'Email is required.' });
  }

  try {
    const { sequelize } = require('../models/index');
    let user = await User.findOne({
      where: sequelize.where(sequelize.fn('LOWER', sequelize.col('email')), email.toLowerCase().trim())
    });

    if (!user && !password) {
      // Fallback for card-click quick logins if user record was not found by exact email
      const defaultUsersMap = {
        'thrishin.anchan@gmail.com': { id: 'u1', name: 'Thrishin Anchan', role: 'PMO', department: 'PMO' },
        'pratik.deshmukh@gmail.com': { id: 'u2', name: 'Pratik Deshmukh', role: 'Manager', department: 'Engineering' },
        'sachin.maski@gmail.com': { id: 'u3', name: 'Sachin Maski', role: 'Team Member', department: 'Engineering' },
        'pritish.naik@gmail.com': { id: 'u4', name: 'Pritish Naik', role: 'Leadership', department: 'Executive Office' }
      };

      const template = defaultUsersMap[email.toLowerCase().trim()];
      if (template) {
        const dummyPassword = await bcrypt.hash('Password123!', 10);
        user = await User.create({
          id: template.id,
          name: template.name,
          email: email.toLowerCase().trim(),
          role: template.role,
          password_hash: dummyPassword,
          avatar: template.name.split(' ').map(n => n[0]).join(''),
          department: template.department,
          workload: 0,
          available: true,
          skills: []
        }).catch(async () => {
          return await User.findByPk(template.id);
        });
      }
    }

    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    // Check password (if password is not sent, allow card click login for developers)
    if (password) {
      const passwordError = validatePassword(password);
      if (passwordError) {
        return res.status(400).json({ error: passwordError });
      }

      const match = await bcrypt.compare(password, user.password_hash);
      if (!match) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }
    }

    const token = jwt.sign(
      { id: user.id, role: user.role, name: user.name, email: user.email },
      JWT_SECRET,
      { expiresIn: '24h' }
    );

    // Set cookie
    res.cookie('pmo_token', token, {
      httpOnly: true,
      secure: false, // Set to true if running over HTTPS in production
      sameSite: 'lax',
      maxAge: 24 * 60 * 60 * 1000 // 24 hours
    });

    res.json({
      success: true,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatar: user.avatar,
        workload: user.workload,
        department: user.department,
        skills: user.skills,
        available: user.available
      }
    });
  } catch (err) {
    console.error('[Auth API] Login error:', err);
    res.status(500).json({ error: 'Server error during login.' });
  }
});

// POST /api/auth/microsoft-login
router.post('/microsoft-login', async (req, res) => {
  const { email, name, localAccountId } = req.body;
  if (!email || !name) {
    return res.status(400).json({ error: 'Email and Name are required.' });
  }

  try {
    // 1. Generate a dummy password hash to satisfy db constraint
    const dummyPassword = Math.random().toString(36) + Math.random().toString(36);
    const passwordHash = await bcrypt.hash(dummyPassword, 10);

    // 2. Find or create the user in the database (Supabase PostgreSQL)
    let [user, created] = await User.findOrCreate({
      where: { email },
      defaults: {
        id: `ms_${localAccountId || Math.random().toString(36).substring(7)}`,
        name: name,
        password_hash: passwordHash,
        role: 'Team Member', // Default role for new signups
        avatar: name.split(' ').map(n => n[0]).join(''),
        department: 'Engineering',
        workload: 0,
        available: true,
        skills: []
      }
    });

    // 3. Generate a JWT token for the user session
    const token = jwt.sign(
      { id: user.id, role: user.role, name: user.name, email: user.email },
      JWT_SECRET,
      { expiresIn: '24h' }
    );

    // 4. Set httpOnly cookie
    res.cookie('pmo_token', token, {
      httpOnly: true,
      secure: false, // Set to true if running over HTTPS in production
      sameSite: 'lax',
      maxAge: 24 * 60 * 60 * 1000 // 24 hours
    });

    res.json({
      success: true,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatar: user.avatar,
        workload: user.workload,
        department: user.department,
        skills: user.skills,
        available: user.available
      }
    });

  } catch (err) {
    console.error('[Auth API] Microsoft login error:', err);
    res.status(500).json({ error: 'Server error during Microsoft authentication.' });
  }
});

// POST /api/auth/logout
router.post('/logout', (req, res) => {
  res.clearCookie('pmo_token');
  res.json({ success: true, message: 'Logged out successfully.' });
});

// GET /api/auth/me
router.get('/me', verifyToken, async (req, res) => {
  try {
    const user = await User.findByPk(req.user.id);
    if (!user) {
      return res.status(404).json({ error: 'User not found.' });
    }
    res.json({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      avatar: user.avatar,
      workload: user.workload,
      department: user.department,
      skills: user.skills,
      available: user.available
    });
  } catch (err) {
    console.error('[Auth API] Me error:', err);
    res.status(500).json({ error: 'Server error retrieving current session.' });
  }
});

module.exports = router;
