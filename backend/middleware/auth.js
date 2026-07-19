const jwt = require('jsonwebtoken');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const JWT_SECRET = process.env.JWT_SECRET || 'nexus_pmo_secret_key_123';

const verifyToken = (req, res, next) => {
  const token = req.cookies.pmo_token;

  if (!token) {
    return res.status(401).json({ error: 'Access Denied: No session cookie provided.' });
  }

  try {
    const verified = jwt.verify(token, JWT_SECRET);
    req.user = verified; // { id, role, name, email }
    next();
  } catch (err) {
    res.status(401).json({ error: 'Access Denied: Invalid or expired session.' });
  }
};

const requireRole = (allowedRoles) => {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Access Denied: Unauthenticated.' });
    }

    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: `Forbidden: Access restricted. Required roles: [${allowedRoles.join(', ')}]` });
    }

    next();
  };
};

module.exports = {
  verifyToken,
  requireRole,
  JWT_SECRET
};
