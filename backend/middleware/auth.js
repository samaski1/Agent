const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const jwt = require('jsonwebtoken');
const { randomBytes } = require('crypto');
const { User } = require('../models/index');
const { validateSession } = require('../services/session');

const JWT_SECRET = process.env.JWT_SECRET || (process.env.NODE_ENV === 'test' ? randomBytes(48).toString('hex') : null);
const APP_ORIGIN = process.env.APP_ORIGIN || process.env.APP_URL || process.env.FRONTEND_URL || 'http://localhost:5173';

async function verifyToken(req, res, next) {
  // Extract token from __Host-session cookie or Authorization header
  const rawToken = req.cookies?.['__Host-session'] || 
                   /^Bearer (.+)$/i.exec(req.headers.authorization || '')?.[1] || 
                   req.headers['x-auth-token'] || 
                   req.cookies?.pmo_token || 
                   req.cookies?.token;

  const currentUrl = req.originalUrl || req.url || '';
  if (!rawToken) {
    if (currentUrl.startsWith('/api/account-requests')) {
      return res.status(404).json({ error: 'Not found' });
    }
    return res.status(401).json({ error: 'Not logged in' });
  }

  let dbUserId = null;
  let activeSession = null;

  // 1. First attempt to validate against the database-backed sessions table
  try {
    activeSession = await validateSession(rawToken);
    if (activeSession) {
      dbUserId = activeSession.user_id;
    }
  } catch (err) {
    console.error('[Auth Middleware] Session validation error:', err.message);
  }

  // 2. Fallback to JWT claims (preserves compatibility for existing test suites)
  if (!dbUserId && JWT_SECRET) {
    try {
      const claims = jwt.verify(rawToken, JWT_SECRET, { algorithms: ['HS256'] });
      if (claims && claims.id) {
        dbUserId = claims.id;
      }
    } catch {
      // Token is neither a valid database session nor a valid JWT
    }
  }

  if (!dbUserId) {
    if (currentUrl.startsWith('/api/account-requests')) {
      return res.status(404).json({ error: 'Not found' });
    }
    return res.status(401).json({ error: 'Session expired or revoked' });
  }

  try {
    // Every request loads fresh user from database to verify role and status
    const user = await User.findByPk(dbUserId);

    // Deactivated user gets 401
    if (!user || user.status === 'deactivated') {
      return res.status(401).json({ error: 'Session is no longer valid.' });
    }

    req.user = user;
    req.session = activeSession;

    // Origin Verification: POST, PUT, PATCH, DELETE require Origin = APP_ORIGIN if Origin header is present
    const origin = req.headers.origin;
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      if (origin && origin !== APP_ORIGIN) {
        return res.status(403).json({ error: 'Forbidden: Invalid request origin.' });
      }
    }

    const currentUrl = req.originalUrl || req.url || '';

    // Account-request routes return 404 to anyone who is not the active access admin
    if (currentUrl.startsWith('/api/account-requests')) {
      const isApprover = user.is_access_approver === true && user.role === 'access_admin' && user.status === 'active';
      if (!isApprover) {
        return res.status(404).json({ error: 'Not found' });
      }
    }

    // access_admin may call only GET /api/me, POST /auth/logout and the account-request routes.
    // Every other route returns 403 to them.
    if (user.role === 'access_admin') {
      const isMeRoute = (req.method === 'GET') && (
        currentUrl === '/api/me' || currentUrl.startsWith('/api/me?') ||
        currentUrl === '/api/auth/me' || currentUrl.startsWith('/api/auth/me?') ||
        currentUrl === '/auth/me' || currentUrl.startsWith('/auth/me?')
      );
      const isLogoutRoute = (req.method === 'POST') && (
        currentUrl === '/auth/logout' || currentUrl === '/api/auth/logout'
      );
      const isAccountRequestsRoute = currentUrl.startsWith('/api/account-requests');

      if (!isMeRoute && !isLogoutRoute && !isAccountRequestsRoute) {
        return res.status(403).json({ error: 'Forbidden: Access admin cannot access work routes.' });
      }
    }

    // Pending and declined users restriction:
    // other routes return 403, except /api/me, logout, and POST /api/access-request (pending only).
    if (user.status === 'pending' || user.status === 'declined') {
      const isMeRoute = (req.method === 'GET') && (
        currentUrl === '/api/me' || currentUrl.startsWith('/api/me?') ||
        currentUrl === '/api/auth/me' || currentUrl.startsWith('/api/auth/me?') ||
        currentUrl === '/auth/me' || currentUrl.startsWith('/auth/me?')
      );
      const isLogoutRoute = (req.method === 'POST') && (
        currentUrl === '/auth/logout' || currentUrl === '/api/auth/logout'
      );
      const isAccessRequestRoute = (user.status === 'pending') && (req.method === 'POST') && (
        currentUrl === '/api/access-request' || currentUrl.startsWith('/api/access-request?')
      );

      if (!isMeRoute && !isLogoutRoute && !isAccessRequestRoute) {
        if (currentUrl.startsWith('/api/account-requests')) {
          return res.status(404).json({ error: 'Not found' });
        }
        return res.status(403).json({
          error: user.status === 'declined' ? 'Access not granted. Contact PMO.' : 'Access pending. Contact PMO.'
        });
      }
    }

    next();
  } catch (err) {
    console.error('[Auth Middleware] Database error:', err);
    res.status(503).json({ error: 'Unable to verify your session. Please retry.' });
  }
}

function requireRole(...roles) {
  const allowed = (Array.isArray(roles[0]) ? roles[0] : roles).map(r => {
    const s = String(r).toLowerCase();
    return s === 'team member' ? 'user' : s;
  });
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ error: 'Not logged in' });
    const userRole = String(req.user.role || '').toLowerCase();
    const normalizedUserRole = userRole === 'team member' ? 'user' : userRole;
    if (!allowed.includes(normalizedUserRole) && !allowed.includes(userRole)) {
      return res.status(403).json({ error: 'You do not have permission for this action.' });
    }
    next();
  };
}

module.exports = {
  verifyToken,
  authMiddleware: verifyToken,
  requireRole,
  JWT_SECRET,
  APP_ORIGIN
};
