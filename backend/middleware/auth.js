const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const jwt = require('jsonwebtoken');
const { randomBytes } = require('crypto');
const { User } = require('../models/index');
const { validateSession, sessionCookieName, isValidTabId } = require('../services/session');

const JWT_SECRET = process.env.JWT_SECRET || (process.env.NODE_ENV === 'test' ? randomBytes(48).toString('hex') : null);
const APP_ORIGIN = process.env.APP_ORIGIN || process.env.APP_URL || process.env.FRONTEND_URL || 'http://localhost:5173';
const developmentOrigins = process.env.NODE_ENV === 'production' ? [] : [
  process.env.APP_URL,
  process.env.FRONTEND_URL,
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  `http://localhost:${process.env.PORT || '5000'}`,
  `http://127.0.0.1:${process.env.PORT || '5000'}`
];
const allowedRequestOrigins = new Set([APP_ORIGIN, ...developmentOrigins].filter(Boolean).map(value => value.replace(/\/+$/, '')));
const isAllowedRequestOrigin = origin => !origin || allowedRequestOrigins.has(origin);

async function verifyToken(req, res, next) {
  const currentUrl = req.originalUrl || req.url || '';
  const isAdminEndpoint = currentUrl.startsWith('/api/account-requests') || currentUrl.startsWith('/api/auth/admin/');
  const isPrivateAdminFeed = currentUrl === '/api/notifications' || currentUrl.startsWith('/api/notifications/')
    || currentUrl.startsWith('/api/data/events');
  const tabId = req.headers['x-pmo-tab-id'] || (currentUrl.startsWith('/api/data/events') ? req.query?.tabId : null);
  if (tabId && !isValidTabId(tabId)) return res.status(400).json({ error: 'Invalid browser tab.' });
  // Local HTTP uses an unprefixed cookie; production uses a Secure host cookie.
  const sessionCookie = tabId
    ? req.cookies?.[sessionCookieName(tabId)]
    : (process.env.NODE_ENV === 'production'
      ? req.cookies?.['__Host-session']
      : (req.cookies?.pmo_session || req.cookies?.['__Host-session']));
  const selectedCookie = isAdminEndpoint
    ? (req.cookies?.pmo_admin_session || (process.env.NODE_ENV === 'test' ? sessionCookie : null))
    : (sessionCookie || (isPrivateAdminFeed && !tabId ? req.cookies?.pmo_admin_session : null));
  const rawToken = selectedCookie ||
                   /^Bearer (.+)$/i.exec(req.headers.authorization || '')?.[1] ||
                   req.headers['x-auth-token'] ||
                   (!isAdminEndpoint && !tabId && (req.cookies?.pmo_token || req.cookies?.token));

  if (!rawToken) {
    if (isAdminEndpoint) {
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

  // Legacy signed tokens are accepted only by isolated tests. Deployed sessions
  // must exist in the revocable database session store.
  if (!dbUserId && process.env.NODE_ENV === 'test' && JWT_SECRET) {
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
    if (isAdminEndpoint) {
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

    // Production uses the configured origin; development also accepts the local frontend and backend hosts.
    const origin = req.headers.origin;
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      if (!isAllowedRequestOrigin(origin)) {
        return res.status(403).json({ error: 'Forbidden: Invalid request origin.' });
      }
    }

    // Account-request routes return 404 to anyone who is not the active access admin
    if (isAdminEndpoint) {
      const isApprover = user.is_access_approver === true && user.role === 'access_admin' && user.status === 'active';
      if (!isApprover) {
        return res.status(404).json({ error: 'Not found' });
      }
    }

    // Access Admin may also read its private notification feed and live signal.
    // Every other route returns 403 to them.
    if (user.role === 'access_admin') {
      const isMeRoute = (req.method === 'GET') && (
        currentUrl === '/api/me' || currentUrl.startsWith('/api/me?') ||
        currentUrl === '/api/auth/admin/me' || currentUrl.startsWith('/api/auth/admin/me?') ||
        currentUrl === '/api/auth/me' || currentUrl.startsWith('/api/auth/me?') ||
        currentUrl === '/auth/me' || currentUrl.startsWith('/auth/me?')
      );
      const isLogoutRoute = (req.method === 'POST') && (
        currentUrl === '/auth/logout' || currentUrl === '/api/auth/logout'
        || currentUrl === '/api/auth/admin/logout'
      );
      const isAccountRequestsRoute = currentUrl.startsWith('/api/account-requests');
      const isPrivateNotificationRoute = (req.method === 'GET' || req.method === 'PUT' || req.method === 'DELETE')
        && (currentUrl === '/api/notifications' || currentUrl.startsWith('/api/notifications/'));
      const isPrivateEventStream = req.method === 'GET' && currentUrl.startsWith('/api/data/events');

      if (!isMeRoute && !isLogoutRoute && !isAccountRequestsRoute && !isPrivateNotificationRoute && !isPrivateEventStream) {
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
  APP_ORIGIN,
  isAllowedRequestOrigin
};
