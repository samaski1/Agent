const crypto = require('crypto');
const { AuthSession } = require('../models/index');

const ABSOLUTE_LIFETIME_MS = parseInt(process.env.SESSION_ABSOLUTE_LIFETIME_MS || String(8 * 60 * 60 * 1000), 10); // 8 hours
const IDLE_TIMEOUT_MS = parseInt(process.env.SESSION_IDLE_TIMEOUT_MS || String(30 * 60 * 1000), 10); // 30 minutes

let customClock = null;

function setCustomClock(fn) {
  customClock = fn;
}

function getNow() {
  return customClock ? customClock() : new Date();
}

function hashToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

async function createSession(userId, transaction = null) {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(rawToken);
  const now = getNow();
  const expiresAt = new Date(now.getTime() + ABSOLUTE_LIFETIME_MS);

  const session = await AuthSession.create({
    id: crypto.randomUUID(),
    token_hash: tokenHash,
    user_id: userId,
    created_at: now,
    last_seen_at: now,
    expires_at: expiresAt,
    revoked_at: null
  }, { transaction });

  return {
    rawToken,
    session
  };
}

async function validateSession(rawToken) {
  if (!rawToken || typeof rawToken !== 'string') return null;

  const tokenHash = hashToken(rawToken);
  const session = await AuthSession.findOne({
    where: { token_hash: tokenHash }
  });

  if (!session) return null;
  if (session.revoked_at) return null;

  const now = getNow();
  // Check absolute lifetime
  if (now.getTime() > new Date(session.expires_at).getTime()) {
    return null;
  }

  // Check idle timeout
  const lastSeen = new Date(session.last_seen_at).getTime();
  if (now.getTime() - lastSeen > IDLE_TIMEOUT_MS) {
    return null;
  }

  // Touch last_seen_at
  if (now.getTime() - lastSeen > 1000) {
    session.last_seen_at = now;
    await session.save().catch(() => {});
  }

  return session;
}

async function revokeSession(sessionId, transaction = null) {
  const now = getNow();
  await AuthSession.update(
    { revoked_at: now },
    { where: { id: sessionId, revoked_at: null }, transaction }
  );
}

async function revokeAllUserSessions(userId, transaction = null) {
  const now = getNow();
  await AuthSession.update(
    { revoked_at: now },
    { where: { user_id: userId, revoked_at: null }, transaction }
  );
}

const isValidTabId = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

function sessionCookieName(tabId) {
  const prefix = process.env.NODE_ENV === 'production' || process.env.NODE_ENV === 'test' ? '__Host-' : 'pmo_';
  return isValidTabId(tabId) ? `${prefix}session_${tabId}` : `${prefix}session`;
}

function setSessionCookie(res, rawToken, tabId) {
  const isProd = process.env.NODE_ENV === 'production';
  const cookieOptions = {
    httpOnly: true,
    secure: isProd || process.env.NODE_ENV === 'test',
    sameSite: 'lax',
    path: '/',
    maxAge: ABSOLUTE_LIFETIME_MS
  };
  res.cookie(sessionCookieName(tabId), rawToken, cookieOptions);
}

function clearSessionCookie(res, tabId) {
  const isProd = process.env.NODE_ENV === 'production';
  res.clearCookie(sessionCookieName(tabId), {
    path: '/',
    httpOnly: true,
    secure: isProd || process.env.NODE_ENV === 'test',
    sameSite: 'lax'
  });
  if (!tabId) {
    for (const legacyName of ['pmo_token', 'token']) {
      res.clearCookie(legacyName, { path: '/', httpOnly: true, sameSite: 'lax' });
    }
  }
}

// The access console has its own browser session so a Microsoft sign-in in
// another tab cannot replace the administrator reviewing that request.
function setAdminSessionCookie(res, rawToken) {
  res.cookie('pmo_admin_session', rawToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production' || process.env.NODE_ENV === 'test',
    sameSite: 'lax',
    path: '/api',
    maxAge: ABSOLUTE_LIFETIME_MS
  });
}

function clearAdminSessionCookie(res) {
  res.clearCookie('pmo_admin_session', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production' || process.env.NODE_ENV === 'test',
    sameSite: 'lax',
    path: '/api'
  });
}

module.exports = {
  createSession,
  validateSession,
  revokeSession,
  revokeAllUserSessions,
  setSessionCookie,
  clearSessionCookie,
  setAdminSessionCookie,
  clearAdminSessionCookie,
  hashToken,
  setCustomClock,
  getNow,
  isValidTabId,
  sessionCookieName
};
