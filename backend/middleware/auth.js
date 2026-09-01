const jwt = require('jsonwebtoken');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const JWT_SECRET = process.env.JWT_SECRET || 'nexus_pmo_secret_key_123';

const verifyToken = async (req, res, next) => {
  const headerUserId = req.headers['x-user-id'];
  const token = req.headers['x-auth-token'] || req.cookies?.pmo_token || req.cookies?.token;

  if (headerUserId) {
    try {
      const { User } = require('../models/index');
      const user = await User.findByPk(headerUserId);
      if (user) {
        req.user = { id: user.id, role: user.role, name: user.name, email: user.email, is_verified: user.is_verified };
        return next();
      } else {
        const headerRole = req.headers['x-user-role'] || 'Team Member';
        req.user = { id: headerUserId, role: headerRole, name: 'User', email: `${headerUserId}@gmail.com`, is_verified: true };
        return next();
      }
    } catch (e) {}
  }

  if (token) {
    try {
      const verified = jwt.verify(token, JWT_SECRET);
      try {
        const { User } = require('../models/index');
        const user = await User.findByPk(verified.id);
        if (user) {
          req.user = { id: user.id, role: user.role, name: user.name, email: user.email, is_verified: user.is_verified };
          return next();
        }
      } catch (dbErr) {}
      req.user = verified; // fallback to JWT payload
      return next();
    } catch (err) {
      return res.status(401).json({ error: 'Session expired' });
    }
  }

  return res.status(401).json({ error: 'Not logged in' });
};

const requireRole = (...roles) => {
  const allowedRoles = Array.isArray(roles[0]) ? roles[0] : roles;
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Access Denied: Unauthenticated.' });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: `Access denied. Required roles: [${allowedRoles.join(', ')}]` });
    }

    next();
  };
};

module.exports = {
  verifyToken,
  authMiddleware: verifyToken,
  requireRole,
  JWT_SECRET
};
