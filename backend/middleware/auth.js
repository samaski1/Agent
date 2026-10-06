const jwt = require('jsonwebtoken');
const { randomBytes } = require('crypto');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const JWT_SECRET = process.env.JWT_SECRET || (process.env.NODE_ENV === 'test' ? randomBytes(48).toString('hex') : null);
if (!JWT_SECRET || JWT_SECRET.length < 32 || /GENERATE_|YOUR_|CHANGE_ME|nexus_pmo/i.test(JWT_SECRET)) throw new Error('Set a private JWT_SECRET of at least 32 characters.');

async function verifyToken(req, res, next) {
  const token = /^Bearer (.+)$/.exec(req.headers.authorization || '')?.[1] || req.headers['x-auth-token'] || req.cookies?.pmo_token || req.cookies?.token;
  if (!token) return res.status(401).json({ error: 'Not logged in' });
  let claims;
  try { claims = jwt.verify(token, JWT_SECRET, { algorithms: ['HS256'] }); }
  catch { return res.status(401).json({ error: 'Session expired' }); }
  try {
    const { User } = require('../models/index');
    const user = await User.findByPk(claims.id);
    if (!user || !user.is_verified || (claims.passwordVersion && claims.passwordVersion !== user.password_hash.slice(-16))) return res.status(401).json({ error: 'Session is no longer valid.' });
    req.user = { id: user.id, role: user.role, name: user.name, email: user.email, is_verified: user.is_verified, notificationPreferences: user.notificationPreferences || {} };
    next();
  } catch { res.status(503).json({ error: 'Unable to verify your session. Please retry.' }); }
}
function requireRole(...roles) {
  const allowed = Array.isArray(roles[0]) ? roles[0] : roles;
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Not logged in' });
    if (!allowed.includes(req.user.role)) return res.status(403).json({ error: 'You do not have permission for this action.' });
    next();
  };
}
module.exports = { verifyToken, authMiddleware: verifyToken, requireRole, JWT_SECRET };
