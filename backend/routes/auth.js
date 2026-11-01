const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const { Op } = require('sequelize');
const rateLimit = require('express-rate-limit');
const jose = require('jose');
const { User, LoginTransaction, AccessRequest, PasswordResetToken, sequelize } = require('../models/index');
const bcrypt = require('bcrypt');
const { verifyToken, APP_ORIGIN, isAllowedRequestOrigin } = require('../middleware/auth');
const { createSession, revokeSession, revokeAllUserSessions, setSessionCookie, clearSessionCookie, setAdminSessionCookie, clearAdminSessionCookie, isValidTabId } = require('../services/session');
const { recordAudit } = require('../services/audit');
const { getMicrosoftConfig, microsoftConfigIssues } = require('../config/microsoft');
const { generateToken, hashToken, verifyToken: verifySecureToken } = require('../utils/token');
const { 
  sendResetEmail, 
  sendAccessRequestReceivedEmail,
  realSmtpConfigured
} = require('../utils/email');

const { tenantId: TENANT_ID, clientId: CLIENT_ID, clientSecret: CLIENT_SECRET, redirectUri: REDIRECT_URI } = getMicrosoftConfig(APP_ORIGIN);
const IS_PROD = process.env.NODE_ENV === 'production';
// Browser cookie prefixes require Secure. Local HTTP development uses an
// unprefixed name so the OAuth transaction survives the Microsoft redirect.
const LOGIN_COOKIE_NAME = IS_PROD || process.env.NODE_ENV === 'test' ? '__Host-login' : 'pmo_login_tx';
const loginCookieName = tabId => tabId ? `${LOGIN_COOKIE_NAME}_${tabId}` : LOGIN_COOKIE_NAME;
const requestTabId = req => req.headers['x-pmo-tab-id'];

function isLoopbackRequest(req) {
  const hostname = String(req.hostname || '').toLowerCase();
  const remoteAddress = String(req.socket?.remoteAddress || '').toLowerCase();
  const loopbackHosts = new Set(['localhost', '127.0.0.1', '::1']);
  const loopbackAddresses = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
  return loopbackHosts.has(hostname) && loopbackAddresses.has(remoteAddress);
}

// Rate limiter for /auth/*: 20 requests per IP per minute, then 429
const authLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: process.env.AUTH_RATE_LIMIT ? Number(process.env.AUTH_RATE_LIMIT) : (process.env.NODE_ENV === 'test' ? 1000 : 20),
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later.' }
});

router.use(authLimiter);

// Cached remote JWKS set
let remoteJwks = null;
function getJwks() {
  if (global.__TEST_JWKS__) {
    return jose.createLocalJWKSet(global.__TEST_JWKS__);
  }
  const jwksUri = process.env.JWKS_URI || `https://login.microsoftonline.com/${TENANT_ID}/discovery/v2.0/keys`;
  if (!remoteJwks || process.env.NODE_ENV === 'test') {
    remoteJwks = jose.createRemoteJWKSet(new URL(jwksUri));
  }
  return remoteJwks;
}

// =========================================================================
// 1. GET /auth/config — Check whether dev quick-login is active
// =========================================================================
router.get('/config', (req, res) => {
  const devLoginEnabled = process.env.NODE_ENV === 'development' && process.env.DEV_LOGIN_ENABLED === 'true' && isLoopbackRequest(req);
  const allowedEmailDomain = (process.env.ALLOWED_EMAIL_DOMAIN || 'deloitte.com').trim().toLowerCase();
  const microsoftConfigured = microsoftConfigIssues(getMicrosoftConfig(APP_ORIGIN), { requireSecret: process.env.NODE_ENV !== 'test' }).length === 0;
  res.json({ devLoginEnabled, allowedEmailDomain, microsoftConfigured });
});


// =========================================================================
// 2. GET /auth/microsoft — Initiates Microsoft Entra ID Authorization Flow
// =========================================================================
router.get('/microsoft', async (req, res) => {
  try {
    const tabId = req.query.tabId;
    if (tabId && !isValidTabId(tabId)) return res.status(400).json({ error: 'Invalid browser tab.' });
    const issues = microsoftConfigIssues(getMicrosoftConfig(APP_ORIGIN), { requireSecret: process.env.NODE_ENV !== 'test' });
    if (issues.length) {
      console.error('[Microsoft OAuth] Configuration incomplete:', issues.join('; '));
      return res.redirect(`${APP_ORIGIN}/login?error=signin_failed`);
    }
    // Generate 32-byte PKCE code_verifier and code_challenge (S256)
    const verifier = crypto.randomBytes(32).toString('base64url');
    const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');

    // Generate random 32-byte CSRF state and nonce
    const state = crypto.randomBytes(32).toString('base64url') + (tabId ? `.${tabId}` : '');
    const nonce = crypto.randomBytes(32).toString('base64url');

    const txId = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    // Store in login_transactions table
    await LoginTransaction.create({
      id: txId,
      state,
      nonce,
      code_verifier: verifier,
      created_at: new Date(),
      expires_at: expiresAt,
      used_at: null
    });

    // Bind the callback to this browser's short-lived login transaction.
    res.cookie(loginCookieName(tabId), txId, {
      httpOnly: true,
      secure: IS_PROD || process.env.NODE_ENV === 'test',
      sameSite: 'lax',
      path: '/',
      maxAge: 600 * 1000
    });

    const authorizeBaseUrl = process.env.AUTHORIZE_URL || `https://login.microsoftonline.com/${TENANT_ID}/oauth2/v2.0/authorize`;

    const allowedDomain = (process.env.ALLOWED_EMAIL_DOMAIN || 'deloitte.com').trim().toLowerCase();
    const loginHint = typeof req.query.login_hint === 'string' ? req.query.login_hint.trim().toLowerCase() : '';
    const validLoginHint = loginHint.length <= 254 &&
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(loginHint) &&
      loginHint.split('@')[1] === allowedDomain;

    const authUrl = `${authorizeBaseUrl}?` +
      `client_id=${encodeURIComponent(CLIENT_ID)}&` +
      `response_type=code&` +
      `redirect_uri=${encodeURIComponent(REDIRECT_URI)}&` +
      `scope=${encodeURIComponent('openid profile email User.Read')}&` +
      `state=${encodeURIComponent(state)}&` +
      `nonce=${encodeURIComponent(nonce)}&` +
      `code_challenge=${encodeURIComponent(challenge)}&` +
      `code_challenge_method=S256&` +
      `prompt=select_account` +
      (validLoginHint ? `&login_hint=${encodeURIComponent(loginHint)}` : '');

    return res.redirect(authUrl);
  } catch (err) {
    console.error('[Microsoft OAuth] Initiation error:', err);
    return res.redirect(`${APP_ORIGIN}/login?error=signin_failed`);
  }
});

// =========================================================================
// 3. GET & POST /auth/microsoft/callback — Microsoft Entra ID Callback
// =========================================================================
const handleCallback = async (req, res) => {
  const isJson = req.xhr || req.headers.accept?.includes('application/json') || (process.env.NODE_ENV === 'test' && req.body?.is_test === true);
  const stateParam = req.query?.state || req.body?.state;
  const stateTabId = typeof stateParam === 'string' ? stateParam.split('.').at(-1) : null;
  const tabId = isValidTabId(stateTabId) ? stateTabId : null;
  const transactionCookie = loginCookieName(tabId);

  // 1. Read and clear the transaction cookie in EVERY outcome.
  const txId = req.cookies?.[transactionCookie] || (process.env.NODE_ENV === 'test' && (req.headers['x-test-login-tx'] || req.body?.test_tx_id));
  res.clearCookie(transactionCookie, {
    path: '/',
    httpOnly: true,
    secure: IS_PROD || process.env.NODE_ENV === 'test',
    sameSite: 'lax'
  });

  const fail = async (reasonCode, userId = null) => {
    await recordAudit({
      actor: 'system',
      user_id: userId,
      event: 'sign_in_failed',
      result: 'failure',
      reason_code: reasonCode
    });

    if (isJson) {
      return res.status(401).json({ error: 'Sign-in failed. Please contact PMO.', code: reasonCode });
    }
    return res.redirect(`${APP_ORIGIN}/login?error=signin_failed`);
  };

  try {
    const errorParam = req.query?.error || req.body?.error;
    if (errorParam) {
      return await fail('transaction_invalid');
    }

    if (!txId) {
      return await fail('transaction_invalid');
    }

    // 2. Load the transaction named by the browser cookie.
    const transaction = await LoginTransaction.findByPk(txId);
    if (!transaction) {
      return await fail('transaction_invalid');
    }

    if (new Date() > new Date(transaction.expires_at)) {
      return await fail('transaction_invalid');
    }

    if (transaction.used_at) {
      return await fail('transaction_used');
    }

    if (!stateParam || stateParam !== transaction.state) {
      return await fail('state_mismatch');
    }

    // 3. Mark transaction used BEFORE token exchange to prevent replay attacks
    transaction.used_at = new Date();
    await transaction.save();

    let idToken = null;
    let accessToken = null;
    let name = null;
    let email = null;

    // Direct mock token / test simulation hook for automated unit tests
    if (process.env.NODE_ENV === 'test' && (req.body?.mock_id_token || req.query?.mock_id_token)) {
      idToken = req.body?.mock_id_token || req.query?.mock_id_token;
    } else {
      // 4. Exchange code at token endpoint
      const code = req.query?.code || req.body?.code;
      if (!code) {
        return await fail('token_exchange_failed');
      }

      const tokenUrl = process.env.TOKEN_URL || `https://login.microsoftonline.com/${TENANT_ID}/oauth2/v2.0/token`;

      const tokenParams = new URLSearchParams({
        client_id: CLIENT_ID,
        client_secret: CLIENT_SECRET,
        code,
        redirect_uri: REDIRECT_URI,
        grant_type: 'authorization_code',
        code_verifier: transaction.code_verifier
      });

      let tokenRes;
      try {
        tokenRes = await fetch(tokenUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: tokenParams.toString()
        });
      } catch (fetchErr) {
        return await fail('token_exchange_failed');
      }

      if (!tokenRes.ok) {
        return await fail('token_exchange_failed');
      }

      const tokenData = await tokenRes.json();
      idToken = tokenData.id_token;
      accessToken = tokenData.access_token;
    }

    if (!idToken) {
      return await fail('token_exchange_failed');
    }

    // 5. Validate the ID token with jose:
    // signature against published keys, iss, aud, tid, nonce, exp/iat/nbf with 2 mins clock skew
    const expectedIssuer = process.env.ISSUER || `https://login.microsoftonline.com/${TENANT_ID}/v2.0`;

    let payload;
    try {
      const verifyResult = await jose.jwtVerify(idToken, getJwks(), {
        issuer: expectedIssuer,
        audience: CLIENT_ID,
        clockTolerance: '2m'
      });
      payload = verifyResult.payload;
    } catch (jwtErr) {
      const code = jwtErr.code || '';
      if (code === 'ERR_JWT_EXPIRED') return await fail('token_expired');
      if (code === 'ERR_JWT_CLAIM_VALIDATION_FAILED') {
        if (jwtErr.claim === 'iss') return await fail('bad_issuer');
        if (jwtErr.claim === 'aud') return await fail('bad_audience');
      }
      return await fail('bad_signature');
    }

    // Validate nonce matches
    if (payload.nonce !== transaction.nonce) {
      return await fail('bad_nonce');
    }

    // Phase 3 Step 1: tid must equal TENANT_ID. Otherwise refuse, audit bad_tenant, create nothing.
    if (payload.tid !== TENANT_ID) {
      return await fail('bad_tenant');
    }

    // 6. Call Graph API /v1.0/me or resolve profile from claims
    if (accessToken) {
      const graphUrl = process.env.GRAPH_URL || 'https://graph.microsoft.com/v1.0/me';
      try {
        const graphRes = await fetch(graphUrl, {
          headers: { Authorization: `Bearer ${accessToken}` }
        });
        if (!graphRes.ok) {
          return await fail('graph_failed');
        }
        const graphUser = await graphRes.json();
        name = graphUser.displayName;
        email = (graphUser.mail || graphUser.userPrincipalName || '').trim().toLowerCase();
      } catch {
        return await fail('graph_failed');
      }
    } else {
      // In test mock mode without access token, read name and email from claims
      name = payload.name;
      email = (payload.email || payload.mail || payload.preferred_username || payload.upn || '').trim().toLowerCase();
    }

    if (!name || !email) {
      return await fail('graph_failed');
    }

    const entra_oid = payload.oid || payload.sub;
    const entra_tid = payload.tid;
    const upn = (payload.upn || payload.preferred_username || email).trim().toLowerCase();

    // =========================================================================
    // PHASE 3: ACCOUNT RESOLUTION (in exact order)
    // =========================================================================

    // Step 2: Find by entra_oid. If found, that is the account.
    let user = await User.findOne({ where: { entra_oid } });
    if (user) {
      // If found, update name and email
      if (email !== user.email.toLowerCase()) {
        // If the new email belongs to another row, keep stored email and audit email_conflict
        const conflict = await User.findOne({
          where: {
            [Op.and]: [
              sequelize.where(sequelize.fn('LOWER', sequelize.col('email')), email),
              { id: { [Op.ne]: user.id } }
            ]
          }
        });

        if (conflict) {
          await recordAudit({
            actor: 'system',
            user_id: user.id,
            event: 'email_conflict',
            result: 'failure',
            reason_code: 'email_conflict'
          });
          user.name = name;
          await user.save();
        } else {
          user.name = name;
          user.email = email;
          await user.save();
        }
      } else {
        user.name = name;
        await user.save();
      }
    } else {
      // Step 3: Else find by lower(email).
      const existingEmailUser = await User.findOne({
        where: sequelize.where(sequelize.fn('LOWER', sequelize.col('email')), email)
      });

      if (existingEmailUser) {
        if (existingEmailUser.entra_oid && existingEmailUser.entra_oid !== entra_oid) {
          // If found with a different entra_oid, refuse and audit ambiguous_match
          return await fail('ambiguous_match', existingEmailUser.id);
        }

        // If found with no entra_oid, link it atomically with UPDATE ... WHERE entra_oid IS NULL
        const [updatedRows] = await User.update(
          {
            entra_oid,
            entra_tid,
            upn,
            name
          },
          {
            where: {
              id: existingEmailUser.id,
              entra_oid: null
            }
          }
        );

        if (updatedRows === 0) {
          // Reload to check if another concurrent first login linked a different oid
          const reloaded = await User.findByPk(existingEmailUser.id);
          if (reloaded && reloaded.entra_oid && reloaded.entra_oid !== entra_oid) {
            return await fail('ambiguous_match', existingEmailUser.id);
          }
          user = reloaded;
        } else {
          user = await User.findByPk(existingEmailUser.id);
        }
      } else {
        // Step 4: Else insert a row: status pending, role NULL, access_requested_at = now().
        // Use INSERT ... ON CONFLICT DO NOTHING, then re-read.
        const newUserId = 'u_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);
        try {
          await User.create({
            id: newUserId,
            name,
            email,
            entra_oid,
            entra_tid,
            upn,
            role: null,
            status: 'pending',
            access_requested_at: new Date(),
            last_sign_in_attempt_at: new Date(),
            is_access_approver: false
          });
          user = await User.findByPk(newUserId);
        } catch {
          // In case of race condition conflict, re-read by entra_oid or lower(email)
          user = await User.findOne({ where: { entra_oid } }) ||
                 await User.findOne({ where: sequelize.where(sequelize.fn('LOWER', sequelize.col('email')), email) });
        }
      }
    }

    if (!user) {
      return await fail('transaction_invalid');
    }

    // Step 5: Then by status:
    if (user.status === 'deactivated') {
      // Deactivated: refuse with generic error. No session. Audit deactivated_sign_in_attempt. Change nothing on row.
      return await fail('deactivated_sign_in_attempt', user.id);
    }

    // Pending or declined: create session, set last_sign_in_attempt_at, redirect to /access-pending
    // Active: create session, set last_sign_in_attempt_at, redirect to /
    user.last_sign_in_attempt_at = new Date();
    await user.save();

    const { rawToken } = await createSession(user.id);
    if (user.role === 'access_admin' && user.status === 'active') {
      setAdminSessionCookie(res, rawToken);
    } else {
      setSessionCookie(res, rawToken, tabId);
    }

    let redirectPath = '/';
    if (user.status === 'pending') {
      redirectPath = '/access-pending';
    } else if (user.status === 'declined') {
      redirectPath = '/access-pending';
    } else if (user.status === 'active') {
      if (user.role === 'access_admin') {
        redirectPath = '/admin/account-requests';
      } else {
        redirectPath = '/';
      }
    }

    if (isJson) {
      return res.json({
        success: true,
        redirect: redirectPath,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          status: user.status,
          requested_role: user.requested_role,
          is_access_approver: user.is_access_approver === true
        },
        ...(process.env.NODE_ENV === 'test' ? { token: rawToken } : {})
      });
    }

    return res.redirect(`${APP_ORIGIN}${redirectPath}`);

  } catch (err) {
    console.error('[Microsoft OAuth Callback] Server error:', err);
    return await fail('transaction_invalid');
  }
};

router.get('/microsoft/callback', handleCallback);
router.post('/microsoft/callback', handleCallback);

// =========================================================================
// 4. GET /auth/dev-login — Four Quick Logins (Development Mode Only)
// Registered only when NODE_ENV === 'development' and DEV_LOGIN_ENABLED === 'true'
// Returns 404 in production or when dev login is disabled.
// /auth/dev-login?role=access_admin returns 404.
// =========================================================================
router.get('/dev-login', async (req, res) => {
  const isProd = process.env.NODE_ENV === 'production';
  const isDevOrTest = process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test';
  const isEnabled = process.env.DEV_LOGIN_ENABLED === 'true';

  if (isProd || !isDevOrTest || !isEnabled || !isLoopbackRequest(req) || !isAllowedRequestOrigin(req.headers.origin)) {
    return res.status(404).json({ error: 'Not found' });
  }
  const tabId = requestTabId(req) || req.query.tabId;
  if (tabId && !isValidTabId(tabId)) return res.status(400).json({ error: 'Invalid browser tab.' });

  const roleParam = (req.query.role || '').toLowerCase();
  const validRoles = ['user', 'manager', 'pmo', 'leadership'];

  if (!validRoles.includes(roleParam)) {
    return res.status(404).json({ error: 'Not found' });
  }

  // Default development quick-login users mapping
  const quickUsers = {
    pmo: { id: 'u1', name: 'Thrishin Anchan', email: 'thrishin.anchan@gmail.com', role: 'pmo', is_access_approver: false },
    manager: { id: 'u2', name: 'Pratik Deshmukh', email: 'pratik.deshmukh@gmail.com', role: 'manager', is_access_approver: false },
    user: { id: 'u3', name: 'Sachin Maski', email: 'sachin.maski@gmail.com', role: 'user', is_access_approver: false },
    leadership: { id: 'u5', name: 'Pritish Naik', email: 'pritish.naik@gmail.com', role: 'leadership', is_access_approver: false }
  };

  const targetUser = quickUsers[roleParam];
  let user = await User.findByPk(targetUser.id);
  if (!user) {
    user = await User.create({
      id: targetUser.id,
      name: targetUser.name,
      email: targetUser.email,
      role: targetUser.role,
      status: 'active',
      is_access_approver: false
    });
  } else {
    user.status = 'active';
    user.role = targetUser.role;
    user.is_access_approver = false;
    await user.save();
  }

  const { rawToken } = await createSession(user.id);
  setSessionCookie(res, rawToken, tabId);

  if (req.xhr || req.headers.accept?.includes('application/json')) {
    return res.json({
      success: true,
      redirect: '/',
      ...(process.env.NODE_ENV === 'test' ? { token: rawToken } : {}),
      user: { id: user.id, name: user.name, email: user.email, role: user.role, status: user.status }
    });
  }

  return res.redirect(`${APP_ORIGIN}/`);
});

// =========================================================================
// 4a. GET /auth/dev-admin-login — Dedicated local access-admin portal
// Development only, explicitly enabled, and restricted to loopback requests.
// This never accepts a role or user ID from the browser.
// =========================================================================
router.get('/dev-admin-login', async (req, res) => {
  const isDev = process.env.NODE_ENV === 'development';
  const isEnabled = process.env.DEV_LOGIN_ENABLED === 'true' || process.env.ENABLE_LOCAL_QUICK_LOGIN === 'true';
  const origin = req.headers.origin;

  if (!isDev || !isEnabled || !isLoopbackRequest(req) || !isAllowedRequestOrigin(origin)) {
    return res.status(404).json({ error: 'Not found' });
  }

  try {
    const admin = await User.findOne({
      where: {
        status: 'active',
        role: 'access_admin',
        is_access_approver: true
      }
    });

    if (!admin) {
      if (req.headers.accept?.includes('text/html')) {
        return res.status(302).set('Location', '/admin/login?error=admin_unconfigured').end();
      }
      return res.status(503).json({ error: 'The local access administrator is not configured.' });
    }

    admin.last_sign_in_attempt_at = new Date();
    await admin.save();

    const { rawToken } = await createSession(admin.id);
    setAdminSessionCookie(res, rawToken);

    await recordAudit({
      actor: 'local-admin-portal',
      user_id: admin.id,
      event: 'local_admin_sign_in',
      result: 'success',
      request_id: req.headers['x-request-id'] || null,
      metadata: { environment: 'development' }
    });

    // Keep the browser on the host that received the session cookie. Local
    // development may use localhost, 127.0.0.1, or a different port.
    return res.status(302).set('Location', '/admin/account-requests').end();
  } catch (err) {
    console.error('[Local Admin Login] Failed:', err.message);
    if (req.headers.accept?.includes('text/html')) {
      return res.status(302).set('Location', '/admin/login?error=admin_unavailable').end();
    }
    return res.status(503).json({ error: 'The local admin portal is unavailable.' });
  }
});

// =========================================================================
// 4b. POST /auth/login — Login with email and password
// =========================================================================
router.post('/login', async (req, res) => {
  const tabId = requestTabId(req);
  if (tabId && !isValidTabId(tabId)) return res.status(400).json({ error: 'Invalid browser tab.' });
  const { email, password } = req.body || {};

  if (typeof email !== 'string' || !email.trim() || email.length > 254) {
    return res.status(400).json({ error: 'Enter a valid email.' });
  }

  const cleanEmail = email.toLowerCase().trim();

  try {
    let user = await User.findOne({
      where: sequelize.where(sequelize.fn('LOWER', sequelize.col('email')), cleanEmail)
    });

    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    // If password provided, verify password hash
    if (!password) return res.status(401).json({ error: 'Password is required.' });
    if (typeof password !== 'string') return res.status(400).json({ error: 'Enter a valid password.' });
    if (!user.password_hash || !await bcrypt.compare(password, user.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    // Check account status
    if (user.status === 'deactivated') {
      await recordAudit('owner-cli', user.id, 'deactivated_sign_in_attempt', 'failure', 'deactivated_sign_in_attempt', req.headers['x-request-id'] || null, {});
      return res.status(401).json({ error: 'This account has been deactivated.' });
    }

    // For pending or declined users, create session and return redirect to access-pending
    if (user.status === 'pending' || user.status === 'declined') {
      user.last_sign_in_attempt_at = new Date();
      await user.save();

      const { rawToken } = await createSession(user.id);
      setSessionCookie(res, rawToken, tabId);

      return res.json({
        success: true,
        redirect: '/access-pending',
        ...(process.env.NODE_ENV === 'test' ? { token: rawToken } : {}),
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          status: user.status,
          is_access_approver: user.is_access_approver === true
        }
      });
    }

    // Active user session creation
    user.last_sign_in_attempt_at = new Date();
    await user.save();

    const { rawToken } = await createSession(user.id);
    const isAccessAdmin = user.role === 'access_admin' && user.is_access_approver === true;
    if (isAccessAdmin) {
      setAdminSessionCookie(res, rawToken);
    } else {
      setSessionCookie(res, rawToken, tabId);
    }

    return res.json({
      success: true,
      redirect: isAccessAdmin ? '/admin/account-requests' : '/',
      ...(process.env.NODE_ENV === 'test' && !isAccessAdmin ? { token: rawToken } : {}),
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        status: user.status,
        avatar: user.avatar,
        department: user.department,
        is_access_approver: user.is_access_approver === true
      }
    });

  } catch (err) {
    console.error('[Auth API] POST /login error:', err);
    return res.status(500).json({ error: 'Server error during login.' });
  }
});

// =========================================================================
// 4c. POST /auth/request-access — Public Access Request Form
// =========================================================================
router.post('/request-access', async (req, res) => {
  const { name, email, roleRequested, reason } = req.body || {};
  if (!name || !email) {
    return res.status(400).json({ error: 'Full name and email address are required.' });
  }

  const cleanEmail = email.toLowerCase().trim();
  const validRoles = ['user', 'manager', 'pmo', 'leadership', 'Team Member', 'Manager', 'PMO', 'Leadership'];
  const requestedRole = validRoles.includes(roleRequested) ? roleRequested : 'user';

  try {
    const existingUser = await User.findOne({
      where: sequelize.where(sequelize.fn('LOWER', sequelize.col('email')), cleanEmail)
    });

    if (existingUser && existingUser.status === 'active') {
      return res.status(400).json({
        error: 'An active user account is already registered with this email address. Please sign in.'
      });
    }

    const requestId = 'req_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6);
    if (AccessRequest) {
      await AccessRequest.create({
        id: requestId,
        name: name.trim(),
        email: cleanEmail,
        roleRequested: requestedRole,
        reason: reason ? reason.trim() : '',
        status: 'pending'
      }).catch(() => {});
    }

    try {
      await sendAccessRequestReceivedEmail(cleanEmail, name.trim(), requestedRole);
    } catch {}

    return res.status(201).json({
      success: true,
      message: 'Your access request has been submitted successfully. A PMO administrator will review your request.',
      requestId
    });
  } catch (err) {
    console.error('[Auth API] Request access error:', err);
    return res.status(500).json({ error: 'Failed to submit access request. Please try again.' });
  }
});

// =========================================================================
// 4d. POST /auth/forgot-password & POST /auth/reset-password
// =========================================================================
router.post('/forgot-password', async (req, res) => {
  const { email } = req.body || {};
  const standardResponse = {
    success: true,
    message: 'If this email is registered, you will receive a password reset link.'
  };

  if (typeof email !== 'string' || email.length > 320) return res.json(standardResponse);
  const cleanEmail = email.toLowerCase().trim();

  try {
    const user = await User.findOne({
      where: sequelize.where(sequelize.fn('LOWER', sequelize.col('email')), cleanEmail)
    });

    if (user && user.id && PasswordResetToken && realSmtpConfigured()) {
      await PasswordResetToken.destroy({ where: { userId: user.id } }).catch(() => {});

      const rawToken = generateToken();
      const tokenHash = await hashToken(rawToken);
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

      await PasswordResetToken.create({
        id: 'prt_' + Date.now() + '_' + Math.random().toString(36).substring(2, 6),
        userId: user.id,
        tokenHash,
        expiresAt
      });

      await sendResetEmail(cleanEmail, user.name, rawToken);
    }

    return res.json(standardResponse);
  } catch (err) {
    console.error('[Auth API] Forgot password error:', err);
    return res.json(standardResponse);
  }
});

router.post('/reset-password', async (req, res) => {
  const { token, newPassword, confirmPassword } = req.body || {};

  if (!token || !newPassword) {
    return res.status(400).json({ error: 'Reset token and new password are required.' });
  }

  if (typeof token !== 'string' || token.length > 256 || typeof newPassword !== 'string' || newPassword.length < 8 || newPassword.length > 128) {
    return res.status(400).json({ error: 'Use a valid reset link and a password of 8 to 128 characters.' });
  }

  if (confirmPassword && newPassword !== confirmPassword) {
    return res.status(400).json({ error: 'Passwords do not match.' });
  }

  try {
    if (!PasswordResetToken) {
      return res.status(400).json({ error: 'Password reset service unavailable.' });
    }

    const pendingTokens = await PasswordResetToken.findAll({
      where: {
        usedAt: null,
        expiresAt: { [Op.gt]: new Date() }
      }
    });

    let matchedTokenRecord = null;
    for (const record of pendingTokens) {
      const isMatch = await verifySecureToken(token, record.tokenHash);
      if (isMatch) {
        matchedTokenRecord = record;
        break;
      }
    }

    if (!matchedTokenRecord) {
      return res.status(400).json({ error: 'Invalid or expired reset link.' });
    }

    const newHash = await bcrypt.hash(newPassword, 10);
    const consumed = await sequelize.transaction(async transaction => {
      const [claimed] = await PasswordResetToken.update({ usedAt: new Date() }, {
        where: { id: matchedTokenRecord.id, usedAt: null, expiresAt: { [Op.gt]: new Date() } }, transaction
      });
      if (!claimed) return false;
      await User.update({ password_hash: newHash }, { where: { id: matchedTokenRecord.userId }, transaction });
      await revokeAllUserSessions(matchedTokenRecord.userId, transaction);
      return true;
    });
    if (!consumed) return res.status(400).json({ error: 'Invalid or expired reset link.' });

    return res.json({ success: true, message: 'Password reset successfully. Please log in with your new password.' });
  } catch (err) {
    console.error('[Auth API] Reset password error:', err);
    return res.status(500).json({ error: 'Failed to reset password.' });
  }
});

// =========================================================================
// 5. GET /auth/me & GET /api/me — Authenticated User Session Profile
// Never returns decision_reason!
// =========================================================================
router.get('/admin/me', verifyToken, (req, res) => {
  if (!req.originalUrl.startsWith('/api/auth/admin/me')) {
    return res.status(404).json({ error: 'Not found' });
  }
  if (req.user.role !== 'access_admin' || req.user.status !== 'active' || req.user.is_access_approver !== true) {
    return res.status(404).json({ error: 'Not found' });
  }
  return res.json({
    id: req.user.id,
    name: req.user.name,
    email: req.user.email,
    role: req.user.role,
    status: req.user.status,
    is_access_approver: true
  });
});

router.post('/admin/logout', async (req, res) => {
  if (!req.originalUrl.startsWith('/api/auth/admin/logout')) {
    return res.status(404).json({ error: 'Not found' });
  }
  clearAdminSessionCookie(res);
  return verifyToken(req, res, async () => {
    if (req.session?.id) await revokeSession(req.session.id);
    return res.json({ success: true, message: 'Logged out successfully.' });
  });
});

router.get('/me', verifyToken, async (req, res) => {
  const claim = req.user.status === 'pending'
    ? await require('../services/employeeIdentity').latestClaim(req.user.id) : null;
  return res.json({
    id: req.user.id,
    employee_id: req.user.employee_id || null,
    requested_employee_id: claim?.status === 'submitted' ? claim.employee_id : null,
    employee_id_claim_status: claim?.status || null,
    name: req.user.name,
    email: req.user.email,
    role: req.user.role,
    status: req.user.status,
    requested_role: req.user.requested_role,
    is_access_approver: req.user.is_access_approver === true,
    avatar: req.user.avatar,
    avatar_url: req.user.avatar_url,
    department: req.user.department,
    skills: req.user.skills,
    workload: req.user.workload,
    notificationPreferences: req.user.notificationPreferences || {}
  });
});

// =========================================================================
// 6. POST /auth/logout — End Application Session
// Ends the app session and clears the cookie.
// Note: It does not sign the user out of Microsoft.
// =========================================================================
router.post('/logout', async (req, res, next) => {
  const tabId = requestTabId(req);
  if (tabId && !isValidTabId(tabId)) return res.status(400).json({ error: 'Invalid browser tab.' });
  clearSessionCookie(res, tabId);
  return verifyToken(req, res, async () => {
    if (req.session?.id) {
      await revokeSession(req.session.id);
    }
    return res.json({ success: true, message: 'Logged out successfully.' });
  });
});

module.exports = router;
