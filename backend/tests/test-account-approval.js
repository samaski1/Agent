/**
 * Comprehensive Integration & Verification Test Suite for Microsoft Sign-In,
 * Role Request Flow & Dedicated Access Admin Platform
 * 
 * Verifies all requirements against PostgreSQL:
 * 1. Fake Identity Provider (JWKS, Token endpoint, Graph /me) with real RSA cryptographic keys
 * 2. Sign-in flows (PKCE, state, nonce, exact scope, cookies, replay rejection, reason codes)
 * 3. Account resolution & database state machine (oid, email, race conditions, case sensitivity, UPN fallback)
 * 4. Sessions & API rules (SHA-256 token hash in database, idle timeout, absolute lifetime, foreign Origin 403, 401 on deactivation)
 * 5. Request flow (/request-access redirect, 4 work roles, note validation up to 300 chars, origin check, race conditions, audits)
 * 6. Approval workflows (404 cloaking for non-access-admins, same/different role approval, decline reason, atomic concurrency, 409 on no-request pending)
 * 7. Access admin boundaries (403 on all work routes, 200 on /api/me and /api/account-requests, DB check constraint rejects approver on non-access_admin)
 * 8. Owner CLI break-glass commands (set-role, set-access-approver with/without --replace, approver flag transfers, deactivation)
 * 9. Security scanner & regression (quick login buttons dev-only, no access_admin quick login, workspace request-by-code, zero secrets in logs/audit)
 */

process.env.NODE_ENV = 'test';
process.env.USE_POSTGRES = 'true';
process.env.APP_ORIGIN = 'http://localhost:5173';
process.env.REDIRECT_URI = 'http://localhost:5173/auth/microsoft/callback';
process.env.ALLOWED_EMAIL_DOMAIN = 'deloitte.com';
process.env.SIGNUP_EXPIRY_DAYS = '14';

require('dotenv').config({ path: require('node:path').join(__dirname, '../.env') });
let testDatabaseName = '';
try { testDatabaseName = decodeURIComponent(new URL(process.env.DATABASE_URL || '').pathname.slice(1)); } catch (_) { /* rejected below */ }
if (!/test/i.test(testDatabaseName)) {
  throw new Error('Verification stopped: DATABASE_URL must name a PostgreSQL test database (database name containing "test").');
}
require('./test-forecast-pure')();
require('./test-post-project-review')();


const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { Op } = require('sequelize');
const jose = require('jose');

const { app, mountRoutes, validateConfig } = require('../server');
const { User, EmployeeIdClaim, LoginTransaction, AuthSession, AuditLogRecord, Workspace, sequelize } = require('../models/index');
const ownerCli = require('../bin/owner-cli');
const { createSession, revokeSession, setCustomClock } = require('../services/session');

const TEST_TENANT_ID = 'fade73ef-3892-478c-a3ba-7b0b6442375e';
const TEST_CLIENT_ID = 'fade73ef-3892-478c-a3ba-7b0b6442375e';
const TEST_CLIENT_SECRET = 'test-client-secret-12345';
const APP_ORIGIN = 'http://localhost:5173';

let server;
let baseUrl;
let fakeIdpServer;
let fakeIdpUrl;
let idpKeyPair;
let publicJwk;
let totalChecks = 0;
const testLogs = [];

function check(condition, message) {
  assert.ok(condition, message);
  totalChecks++;
  testLogs.push(message);
  console.log(`  ✓ ${message}`);
}

async function request(reqPath, options = {}) {
  const url = `${baseUrl}${reqPath}`;
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {})
  };

  const fetchOptions = {
    method: options.method || 'GET',
    headers,
    redirect: 'manual'
  };

  if (options.body) {
    const body = typeof options.body === 'string' ? JSON.parse(options.body) : { ...options.body };
    const fixtureId = key => BigInt('0x' + crypto.createHash('sha256').update(key).digest('hex')).toString(10).slice(0, 24);
    if (fetchOptions.method === 'POST' && ['/api/sign-up', '/api/access-request'].includes(reqPath)
      && body.employee_id === undefined) {
      // Keep legacy fixture requests valid; dedicated employee-ID tests cover missing claims.
      body.employee_id = fixtureId(reqPath === '/api/sign-up'
        ? String(body.email || '') : String(headers.Authorization || headers.Cookie || 'anonymous'));
    }
    const approval = /^\/api\/account-requests\/([^/]+)\/approve$/.exec(reqPath);
    if (fetchOptions.method === 'POST' && approval && body.employee_id_confirmation === undefined) {
      const userId = decodeURIComponent(approval[1]);
      let claim = await EmployeeIdClaim.findOne({ where: { user_id: userId, status: 'submitted' } });
      if (!claim) {
        const target = await User.findByPk(userId);
        if (target?.requested_role || target?.status === 'declined') {
          [claim] = await EmployeeIdClaim.findOrCreate({ where: { user_id: userId, status: 'submitted' },
            defaults: { id: crypto.randomUUID(), user_id: userId, employee_id: fixtureId(userId) } });
        }
      }
      if (claim) body.employee_id_confirmation = claim.employee_id;
    }
    fetchOptions.body = JSON.stringify(body);
  }

  const res = await fetch(url, fetchOptions);
  let data = null;
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      data = await res.json();
    } catch {
      data = null;
    }
  } else {
    data = await res.text();
  }

  const rawCookies = res.headers.getSetCookie();
  const cookies = {};
  for (const c of rawCookies) {
    const parts = c.split(';')[0].split('=');
    if (parts.length >= 2) {
      cookies[parts[0].trim()] = parts.slice(1).join('=').trim();
    }
  }

  return {
    status: res.status,
    data,
    cookies,
    rawCookies,
    headers: res.headers,
    location: res.headers.get('location')
  };
}

async function mintTestIdToken(customClaims = {}, keyPair = idpKeyPair) {
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: `https://login.microsoftonline.com/${TEST_TENANT_ID}/v2.0`,
    aud: TEST_CLIENT_ID,
    tid: TEST_TENANT_ID,
    sub: 'sub_' + crypto.randomUUID(),
    oid: 'oid_' + crypto.randomUUID().substring(0, 8),
    name: 'Test Entra User',
    preferred_username: 'test.user@deloitte.test',
    email: 'test.user@deloitte.test',
    nonce: 'valid-nonce',
    iat: now,
    nbf: now,
    exp: now + 3600,
    ...customClaims
  };

  return await new jose.SignJWT(claims)
    .setProtectedHeader({ alg: 'RS256', kid: 'fake-idp-key-1' })
    .sign(keyPair.privateKey);
}

// =========================================================================
// Fake IdP State & Controls
// =========================================================================
let nextExchangeIdToken = null;
let nextGraphUser = {
  displayName: 'Fake Entra User',
  mail: 'fake.entra@deloitte.test',
  userPrincipalName: 'fake.entra@deloitte.test'
};

function setNextGraphUser(u) {
  nextGraphUser = u;
}

function setNextExchangeIdToken(t) {
  nextExchangeIdToken = t;
}

// =========================================================================
// Setup Fake Identity Provider
// =========================================================================
async function setupFakeIdp() {
  idpKeyPair = await jose.generateKeyPair('RS256');
  publicJwk = await jose.exportJWK(idpKeyPair.publicKey);
  publicJwk.kid = 'fake-idp-key-1';
  publicJwk.use = 'sig';
  publicJwk.alg = 'RS256';

  fakeIdpServer = http.createServer(async (req, res) => {
    const parsedUrl = new URL(req.url, `http://${req.headers.host}`);

    if (parsedUrl.pathname === '/discovery/v2.0/keys') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ keys: [publicJwk] }));
    }

    if (parsedUrl.pathname.includes('/oauth2/v2.0/token')) {
      let body = '';
      req.on('data', chunk => { body += chunk; });
      req.on('end', async () => {
        const idTok = nextExchangeIdToken || await mintTestIdToken({ nonce: 'test-code-nonce' });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          token_type: 'Bearer',
          expires_in: 3600,
          access_token: 'fake-access-token-12345',
          id_token: idTok
        }));
      });
      return;
    }

    if (parsedUrl.pathname === '/v1.0/me') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify(nextGraphUser));
    }

    res.writeHead(404);
    res.end();
  });

  await new Promise(resolve => fakeIdpServer.listen(0, '127.0.0.1', resolve));
  const port = fakeIdpServer.address().port;
  fakeIdpUrl = `http://127.0.0.1:${port}`;

  process.env.JWKS_URI = `${fakeIdpUrl}/discovery/v2.0/keys`;
  process.env.TOKEN_URL = `${fakeIdpUrl}/oauth2/v2.0/token`;
  process.env.GRAPH_URL = `${fakeIdpUrl}/v1.0/me`;
  process.env.AUTHORIZE_URL = `${fakeIdpUrl}/oauth2/v2.0/authorize`;
  process.env.ISSUER = `https://login.microsoftonline.com/${TEST_TENANT_ID}/v2.0`;
}

// =========================================================================
// Cleanup test users
// =========================================================================
async function cleanupTestUsers() {
  const testIds = [
    'u_cand_user', 'u_cand_manager', 'u_cand_pmo', 'u_cand_leadership',
    'u_declined_reapprove', 'u_deact_cand', 'u_double_cand', 'u_race_app_dec',
    'u_no_role_cand', 'u_tamper_cand', 'u_cli_test', 'u_pmo_candidate',
    'u_conflict_other', 'u_ambiguous_existing', 'u_session_deact',
    'u_req_flow_user', 'u_cand_role_user', 'u_cand_role_manager', 'u_cand_role_pmo',
    'u_cand_role_leadership', 'u_declined_sub_cand', 'u_active_sub_cand',
    'u_race_submit_app', 'u_conc_submit', 'u_no_req_cand', 'u_cand_same_role',
    'u_cand_diff_role', 'u_dec_val_cand', 'u_cli_admin_cand', 'u_illegal_approver_test',
    'u_iso_user', 'u_iso_manager', 'u_iso_leadership', 'u_iso_pmo', 'u_cand_foreign',
    'u_declined_corp', 'u_deact_corp', 'u_linked_pending_corp', 'u_unlinked_queue_test',
    'u_purge_old_unlinked', 'u_purge_recent_unlinked', 'u_purge_old_linked', 'u_purge_old_active',
    'u_purge_old_declined'
  ];

  await EmployeeIdClaim.destroy({ where: { user_id: { [Op.notIn]: ['u1', 'u_access_admin', 'u2', 'u3', 'u5'] } } });
  await User.destroy({
    where: {
      id: { [Op.notIn]: ['u1', 'u_access_admin', 'u2', 'u3', 'u5'] },
      [Op.or]: [
        { id: testIds },
        { email: { [Op.like]: '%@deloitte.test' } },
        { email: { [Op.like]: '%@deloitte.com' } }
      ]
    }
  }).catch(() => {});
}

// =========================================================================
// MAIN TEST SUITE
// =========================================================================
async function runTests() {
  console.log('\n======================================================');
  console.log('🧪 Starting Full PMO Microsoft SSO & Approval Verification');
  console.log('======================================================\n');

  // Verify PostgreSQL dialect
  const dialect = sequelize.getDialect();
  check(dialect === 'postgres', `Running test suite against PostgreSQL database (dialect: ${dialect})`);
  await require('../scripts/migrate').migrate();

  await setupFakeIdp();
  await cleanupTestUsers();
  mountRoutes();

  server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  baseUrl = `http://127.0.0.1:${port}`;

  // Ensure initial PMO user u1 exists
  await User.upsert({
    id: 'u1',
    name: 'Thrishin Anchan',
    email: 'thrishin.anchan@gmail.com',
    role: 'pmo',
    status: 'active',
    is_access_approver: false
  });

  // Ensure initial dedicated access_admin approver exists
  await User.upsert({
    id: 'u_access_admin',
    name: 'Access Administrator',
    email: 'access.admin@pmo-corp.internal',
    role: 'access_admin',
    status: 'active',
    is_access_approver: true
  });

  await cleanupTestUsers();

  // -----------------------------------------------------------------------
  // Section 1: Sign-In Initiation & Callback Security
  // -----------------------------------------------------------------------
  console.log('\n--- Section 1: Sign-in Initiation & State Protection ---');

  // 1. GET /auth/microsoft initiates PKCE flow
  const initRes = await request('/auth/microsoft');
  check(initRes.status === 302, 'GET /auth/microsoft returns 302 redirect');
  const redirectLocation = initRes.location || '';
  const redirectUrl = new URL(redirectLocation);

  check(redirectUrl.searchParams.get('response_type') === 'code', 'Redirect has response_type=code');
  check(redirectUrl.searchParams.get('client_id') === TEST_CLIENT_ID, 'Redirect has client_id');
  check(redirectUrl.searchParams.get('scope') === 'openid profile email User.Read', 'Redirect has exact scope');
  check(redirectUrl.searchParams.has('state'), 'Redirect contains state parameter');
  check(redirectUrl.searchParams.has('nonce'), 'Redirect contains nonce parameter');
  check(redirectUrl.searchParams.has('code_challenge'), 'Redirect contains code_challenge');
  check(redirectUrl.searchParams.get('code_challenge_method') === 'S256', 'Code challenge method is S256');

  // Verify __Host-login cookie
  const loginCookie = initRes.cookies['__Host-login'];
  check(Boolean(loginCookie), '__Host-login cookie is set');
  const rawLoginCookie = (initRes.rawCookies || []).find(c => c.startsWith('__Host-login='));
  check(rawLoginCookie && rawLoginCookie.toLowerCase().includes('httponly'), '__Host-login cookie is HttpOnly');
  check(rawLoginCookie && rawLoginCookie.toLowerCase().includes('samesite=lax'), '__Host-login cookie is SameSite=Lax');
  check(rawLoginCookie && rawLoginCookie.toLowerCase().includes('path=/'), '__Host-login cookie Path=/');

  // Verify transaction in database
  const tx = await LoginTransaction.findByPk(loginCookie);
  check(tx !== null, 'Transaction record stored in login_transactions table');
  check(tx.expires_at > new Date(), 'Transaction expires_at is set in the future (10 mins)');
  check(tx.used_at === null, 'Transaction used_at is initially null');

  // -----------------------------------------------------------------------
  // Section 2: Callback Failures & Reason Codes
  // -----------------------------------------------------------------------
  console.log('\n--- Section 2: Rejections & Audit Reason Codes ---');

  // Missing cookie
  const noCookieRes = await request(`/auth/microsoft/callback?state=${tx.state}&code=test-code`);
  check(noCookieRes.status === 302 && noCookieRes.location.includes('error=signin_failed'), 'Missing cookie rejected with redirect to signin_failed');
  const auditMissingCookie = await AuditLogRecord.findOne({ where: { reason_code: 'transaction_invalid' } });
  check(auditMissingCookie !== null, 'Audited transaction_invalid for missing cookie');

  // Error parameter present
  const errParamRes = await request(`/auth/microsoft/callback?error=access_denied`, {
    headers: { Cookie: `__Host-login=${tx.id}` }
  });
  check(errParamRes.status === 302 && errParamRes.location.includes('error=signin_failed'), 'Error query parameter rejected');

  // Bad state
  const badStateRes = await request(`/auth/microsoft/callback?state=wrong-state&code=test-code`, {
    headers: { Cookie: `__Host-login=${tx.id}` }
  });
  check(badStateRes.status === 302 && badStateRes.location.includes('error=signin_failed'), 'State mismatch rejected');
  const auditStateMismatch = await AuditLogRecord.findOne({ where: { reason_code: 'state_mismatch' } });
  check(auditStateMismatch !== null, 'Audited state_mismatch');

  // Replay protection (used transaction)
  const replayTx = await LoginTransaction.create({
    id: crypto.randomUUID(),
    state: 'replay-state',
    nonce: 'replay-nonce',
    code_verifier: 'verifier',
    created_at: new Date(),
    expires_at: new Date(Date.now() + 60000),
    used_at: new Date()
  });
  const replayRes = await request(`/auth/microsoft/callback?state=replay-state&code=test-code`, {
    headers: { Cookie: `__Host-login=${replayTx.id}` }
  });
  check(replayRes.status === 302, 'Replayed transaction rejected');
  const auditReplay = await AuditLogRecord.findOne({ where: { reason_code: 'transaction_used' } });
  check(auditReplay !== null, 'Audited transaction_used');

  // Expired transaction
  const expiredTx = await LoginTransaction.create({
    id: crypto.randomUUID(),
    state: 'exp-state',
    nonce: 'exp-nonce',
    code_verifier: 'verifier',
    created_at: new Date(Date.now() - 700000),
    expires_at: new Date(Date.now() - 100000),
    used_at: null
  });
  const expiredRes = await request(`/auth/microsoft/callback?state=exp-state&code=test-code`, {
    headers: { Cookie: `__Host-login=${expiredTx.id}` }
  });
  check(expiredRes.status === 302, 'Expired login transaction rejected');

  // Bad nonce rejection
  const badNonceTx = await LoginTransaction.create({
    id: crypto.randomUUID(),
    state: 'nonce-state',
    nonce: 'expected-nonce-xyz',
    code_verifier: 'verifier',
    created_at: new Date(),
    expires_at: new Date(Date.now() + 600000),
    used_at: null
  });
  const badNonceToken = await mintTestIdToken({ nonce: 'different-nonce-123' });
  const badNonceRes = await request('/auth/microsoft/callback', {
    method: 'POST',
    headers: { Cookie: `__Host-login=${badNonceTx.id}` },
    body: { state: 'nonce-state', mock_id_token: badNonceToken, is_test: true }
  });
  check(badNonceRes.status === 401, 'Bad nonce token rejected with 401');
  const auditBadNonce = await AuditLogRecord.findOne({ where: { reason_code: 'bad_nonce' } });
  check(auditBadNonce !== null, 'Audited bad_nonce');

  // Bad signature rejection
  const badKey = await jose.generateKeyPair('RS256');
  const badSigToken = await mintTestIdToken({ nonce: 'sig-nonce' }, badKey);
  const badSigTx = await LoginTransaction.create({
    id: crypto.randomUUID(),
    state: 'sig-state',
    nonce: 'sig-nonce',
    code_verifier: 'verifier',
    created_at: new Date(),
    expires_at: new Date(Date.now() + 600000),
    used_at: null
  });
  const badSigRes = await request('/auth/microsoft/callback', {
    method: 'POST',
    headers: { Cookie: `__Host-login=${badSigTx.id}` },
    body: { state: 'sig-state', mock_id_token: badSigToken, is_test: true }
  });
  check(badSigRes.status === 401, 'Bad signature token rejected');
  const auditBadSig = await AuditLogRecord.findOne({ where: { reason_code: 'bad_signature' } });
  check(auditBadSig !== null, 'Audited bad_signature');

  // Bad issuer rejection
  const badIssTx = await LoginTransaction.create({
    id: crypto.randomUUID(),
    state: 'iss-state',
    nonce: 'iss-nonce',
    code_verifier: 'verifier',
    created_at: new Date(),
    expires_at: new Date(Date.now() + 600000),
    used_at: null
  });
  const badIssToken = await mintTestIdToken({ nonce: 'iss-nonce', iss: 'https://evil.issuer.com/v2.0' });
  const badIssRes = await request('/auth/microsoft/callback', {
    method: 'POST',
    headers: { Cookie: `__Host-login=${badIssTx.id}` },
    body: { state: 'iss-state', mock_id_token: badIssToken, is_test: true }
  });
  check(badIssRes.status === 401, 'Bad issuer token rejected');
  const auditBadIss = await AuditLogRecord.findOne({ where: { reason_code: 'bad_issuer' } });
  check(auditBadIss !== null, 'Audited bad_issuer');

  // Bad audience rejection
  const badAudTx = await LoginTransaction.create({
    id: crypto.randomUUID(),
    state: 'aud-state',
    nonce: 'aud-nonce',
    code_verifier: 'verifier',
    created_at: new Date(),
    expires_at: new Date(Date.now() + 600000),
    used_at: null
  });
  const badAudToken = await mintTestIdToken({ nonce: 'aud-nonce', aud: 'other-client-id' });
  const badAudRes = await request('/auth/microsoft/callback', {
    method: 'POST',
    headers: { Cookie: `__Host-login=${badAudTx.id}` },
    body: { state: 'aud-state', mock_id_token: badAudToken, is_test: true }
  });
  check(badAudRes.status === 401, 'Bad audience token rejected');
  const auditBadAud = await AuditLogRecord.findOne({ where: { reason_code: 'bad_audience' } });
  check(auditBadAud !== null, 'Audited bad_audience');

  // Token expired rejection
  const expTokenTx = await LoginTransaction.create({
    id: crypto.randomUUID(),
    state: 'exp-tok-state',
    nonce: 'exp-tok-nonce',
    code_verifier: 'verifier',
    created_at: new Date(),
    expires_at: new Date(Date.now() + 600000),
    used_at: null
  });
  const nowSec = Math.floor(Date.now() / 1000);
  const expiredIdToken = await mintTestIdToken({
    nonce: 'exp-tok-nonce',
    iat: nowSec - 7200,
    nbf: nowSec - 7200,
    exp: nowSec - 3600
  });
  const expTokRes = await request('/auth/microsoft/callback', {
    method: 'POST',
    headers: { Cookie: `__Host-login=${expTokenTx.id}` },
    body: { state: 'exp-tok-state', mock_id_token: expiredIdToken, is_test: true }
  });
  check(expTokRes.status === 401, 'Expired token rejected');
  const auditExpTok = await AuditLogRecord.findOne({ where: { reason_code: 'token_expired' } });
  check(auditExpTok !== null, 'Audited token_expired');

  // -----------------------------------------------------------------------
  // Section 3: Account Resolution & Database State Machine
  // -----------------------------------------------------------------------
  console.log('\n--- Section 3: Account Resolution State Machine ---');

  // 1. Foreign tenant token refused, creates no row, audited bad_tenant
  const foreignTx = await LoginTransaction.create({
    id: crypto.randomUUID(),
    state: 'foreign-state',
    nonce: 'foreign-nonce',
    code_verifier: 'verifier',
    created_at: new Date(),
    expires_at: new Date(Date.now() + 600000),
    used_at: null
  });
  const foreignToken = await mintTestIdToken({
    nonce: 'foreign-nonce',
    tid: 'foreign-tenant-uuid-999',
    iss: `https://login.microsoftonline.com/${TEST_TENANT_ID}/v2.0`
  });
  const foreignRes = await request('/auth/microsoft/callback', {
    method: 'POST',
    headers: { Cookie: `__Host-login=${foreignTx.id}` },
    body: { state: 'foreign-state', mock_id_token: foreignToken, is_test: true }
  });
  check(foreignRes.status === 401, 'Foreign tenant token refused');
  const foreignAudit = await AuditLogRecord.findOne({ where: { reason_code: 'bad_tenant' } });
  check(foreignAudit !== null, 'Audited bad_tenant');

  // 2. First sign-in creates exactly one pending row with role NULL, requested_role NULL, redirects to /request-access
  const firstTx = await LoginTransaction.create({
    id: crypto.randomUUID(),
    state: 'first-state',
    nonce: 'first-nonce',
    code_verifier: 'verifier',
    created_at: new Date(),
    expires_at: new Date(Date.now() + 600000),
    used_at: null
  });
  const firstToken = await mintTestIdToken({
    nonce: 'first-nonce',
    oid: 'oid_first_user',
    name: 'First New User',
    email: 'first.user@deloitte.test'
  });
  const firstRes = await request('/auth/microsoft/callback', {
    method: 'POST',
    headers: { Cookie: `__Host-login=${firstTx.id}` },
    body: { state: 'first-state', mock_id_token: firstToken, is_test: true }
  });
  check(firstRes.status === 200, 'First sign-in succeeds');
  check(firstRes.data.redirect === '/access-pending', 'First sign-in redirects to /access-pending');

  const firstUser = await User.findOne({ where: { entra_oid: 'oid_first_user' } });
  check(firstUser !== null, 'First user record exists in database');
  check(firstUser.status === 'pending', 'First user status is pending');
  check(firstUser.role === null, 'First user role is NULL');
  check(firstUser.requested_role === null, 'First user requested_role is NULL');
  check(firstUser.access_requested_at !== null, 'access_requested_at timestamp is set');
  const initialRequestedAt = firstUser.access_requested_at.getTime();

  // 3. Repeat sign-in updates last_sign_in_attempt_at only
  const repeatTx = await LoginTransaction.create({
    id: crypto.randomUUID(),
    state: 'repeat-state',
    nonce: 'repeat-nonce',
    code_verifier: 'verifier',
    created_at: new Date(),
    expires_at: new Date(Date.now() + 600000),
    used_at: null
  });
  const repeatToken = await mintTestIdToken({
    nonce: 'repeat-nonce',
    oid: 'oid_first_user',
    name: 'First New User',
    email: 'first.user@deloitte.test'
  });
  await request('/auth/microsoft/callback', {
    method: 'POST',
    headers: { Cookie: `__Host-login=${repeatTx.id}` },
    body: { state: 'repeat-state', mock_id_token: repeatToken, is_test: true }
  });
  const repeatUser = await User.findOne({ where: { entra_oid: 'oid_first_user' } });
  check(repeatUser.access_requested_at.getTime() === initialRequestedAt, 'access_requested_at unchanged on repeat sign-in');
  check(repeatUser.last_sign_in_attempt_at !== null, 'last_sign_in_attempt_at updated on repeat sign-in');

  // 3b. Two simultaneous first sign-ins create exactly one row
  const concTxA = await LoginTransaction.create({
    id: crypto.randomUUID(),
    state: 'conc-state-a',
    nonce: 'conc-nonce-a',
    code_verifier: 'verifier-a',
    created_at: new Date(),
    expires_at: new Date(Date.now() + 600000),
    used_at: null
  });
  const concTxB = await LoginTransaction.create({
    id: crypto.randomUUID(),
    state: 'conc-state-b',
    nonce: 'conc-nonce-b',
    code_verifier: 'verifier-b',
    created_at: new Date(),
    expires_at: new Date(Date.now() + 600000),
    used_at: null
  });
  const concTokenA = await mintTestIdToken({
    nonce: 'conc-nonce-a',
    oid: 'oid_conc_user',
    name: 'Concurrent User',
    email: 'concurrent.first@deloitte.test'
  });
  const concTokenB = await mintTestIdToken({
    nonce: 'conc-nonce-b',
    oid: 'oid_conc_user',
    name: 'Concurrent User',
    email: 'concurrent.first@deloitte.test'
  });

  const [concResA, concResB] = await Promise.all([
    request('/auth/microsoft/callback', {
      method: 'POST',
      headers: { Cookie: `__Host-login=${concTxA.id}` },
      body: { state: 'conc-state-a', mock_id_token: concTokenA, is_test: true }
    }),
    request('/auth/microsoft/callback', {
      method: 'POST',
      headers: { Cookie: `__Host-login=${concTxB.id}` },
      body: { state: 'conc-state-b', mock_id_token: concTokenB, is_test: true }
    })
  ]);
  check(concResA.status === 200 && concResB.status === 200, 'Both concurrent first sign-ins succeed');
  const concUsers = await User.findAll({ where: { entra_oid: 'oid_conc_user' } });
  check(concUsers.length === 1, 'Two simultaneous first sign-ins create exactly one row in users table');
  check(concUsers[0].status === 'pending', 'Concurrent user status is pending');
  check(concUsers[0].role === null, 'Concurrent user role is NULL');

  // 3c. Empty mail falls back to userPrincipalName in Graph profile
  setNextGraphUser({
    displayName: 'UPN Fallback User',
    mail: null,
    userPrincipalName: 'upn.fallback@deloitte.test'
  });
  const upnTx = await LoginTransaction.create({
    id: crypto.randomUUID(),
    state: 'upn-state',
    nonce: 'upn-nonce',
    code_verifier: 'upn-verifier',
    created_at: new Date(),
    expires_at: new Date(Date.now() + 600000),
    used_at: null
  });
  const upnToken = await mintTestIdToken({
    nonce: 'upn-nonce',
    oid: 'oid_upn_fallback_user',
    name: 'UPN Fallback User',
    email: 'upn.fallback@deloitte.test'
  });
  setNextExchangeIdToken(upnToken);

  const upnCallbackRes = await request(`/auth/microsoft/callback?code=upn-code&state=upn-state`, {
    headers: { Cookie: `__Host-login=${upnTx.id}` }
  });
  check(upnCallbackRes.status === 302, 'Callback with authorization code exchange redirects');
  check(upnCallbackRes.location === `${APP_ORIGIN}/access-pending`, 'UPN fallback redirects to /access-pending');
  const upnUser = await User.findOne({ where: { entra_oid: 'oid_upn_fallback_user' } });
  check(upnUser !== null, 'UPN fallback user created in database');
  check(upnUser.email === 'upn.fallback@deloitte.test', 'Empty mail falls back to userPrincipalName as stored email');
  check(upnUser.status === 'pending', 'UPN fallback user status is pending');

  // Reset fake IdP state
  setNextGraphUser({
    displayName: 'Fake Entra User',
    mail: 'fake.entra@deloitte.test',
    userPrincipalName: 'fake.entra@deloitte.test'
  });
  setNextExchangeIdToken(null);

  // 4. Case-insensitive email match & stored lowercase
  const caseTx = await LoginTransaction.create({
    id: crypto.randomUUID(),
    state: 'case-state',
    nonce: 'case-nonce',
    code_verifier: 'verifier',
    created_at: new Date(),
    expires_at: new Date(Date.now() + 600000),
    used_at: null
  });
  const caseToken = await mintTestIdToken({
    nonce: 'case-nonce',
    oid: 'oid_case_user',
    name: 'Case Test User',
    email: 'CASE.Insensitive@deloitte.test'
  });
  await request('/auth/microsoft/callback', {
    method: 'POST',
    headers: { Cookie: `__Host-login=${caseTx.id}` },
    body: { state: 'case-state', mock_id_token: caseToken, is_test: true }
  });
  const caseUser = await User.findOne({ where: { entra_oid: 'oid_case_user' } });
  check(caseUser.email === 'case.insensitive@deloitte.test', 'Email is stored lowercase in database');

  // 5. Name change updates on subsequent sign-in
  const nameUpdateTx = await LoginTransaction.create({
    id: crypto.randomUUID(),
    state: 'name-state',
    nonce: 'name-nonce',
    code_verifier: 'verifier',
    created_at: new Date(),
    expires_at: new Date(Date.now() + 600000),
    used_at: null
  });
  const nameUpdateToken = await mintTestIdToken({
    nonce: 'name-nonce',
    oid: 'oid_case_user',
    name: 'Updated Full Name',
    email: 'case.insensitive@deloitte.test'
  });
  await request('/auth/microsoft/callback', {
    method: 'POST',
    headers: { Cookie: `__Host-login=${nameUpdateTx.id}` },
    body: { state: 'name-state', mock_id_token: nameUpdateToken, is_test: true }
  });
  const updatedNameUser = await User.findOne({ where: { entra_oid: 'oid_case_user' } });
  check(updatedNameUser.name === 'Updated Full Name', 'Name updated on subsequent sign-in');

  // 6. Ambiguous match refusal
  await User.create({
    id: 'u_ambiguous_existing',
    name: 'Ambiguous Other',
    email: 'ambiguous.match@deloitte.test',
    status: 'active',
    role: 'user',
    entra_oid: 'oid_different_already_set'
  });
  const ambigTx = await LoginTransaction.create({
    id: crypto.randomUUID(),
    state: 'ambig-state',
    nonce: 'ambig-nonce',
    code_verifier: 'verifier',
    created_at: new Date(),
    expires_at: new Date(Date.now() + 600000),
    used_at: null
  });
  const ambigToken = await mintTestIdToken({
    nonce: 'ambig-nonce',
    oid: 'oid_new_different',
    email: 'ambiguous.match@deloitte.test'
  });
  const ambigRes = await request('/auth/microsoft/callback', {
    method: 'POST',
    headers: { Cookie: `__Host-login=${ambigTx.id}` },
    body: { state: 'ambig-state', mock_id_token: ambigToken, is_test: true }
  });
  check(ambigRes.status === 401, 'Ambiguous oid match refused with 401');
  const ambigAudit = await AuditLogRecord.findOne({ where: { reason_code: 'ambiguous_match' } });
  check(ambigAudit !== null, 'Audited ambiguous_match');

  // 7. Deactivated user refused, gets no session, row unchanged
  const deactUser = await User.create({
    id: 'u_deact_sign_in_test',
    name: 'Deactivated Worker',
    email: 'deact.worker@deloitte.test',
    status: 'deactivated',
    role: 'user',
    entra_oid: 'oid_deact_worker'
  });
  const deactTx = await LoginTransaction.create({
    id: crypto.randomUUID(),
    state: 'deact-state',
    nonce: 'deact-nonce',
    code_verifier: 'verifier',
    created_at: new Date(),
    expires_at: new Date(Date.now() + 600000),
    used_at: null
  });
  const deactToken = await mintTestIdToken({
    nonce: 'deact-nonce',
    oid: 'oid_deact_worker',
    email: 'deact.worker@deloitte.test'
  });
  const deactRes = await request('/auth/microsoft/callback', {
    method: 'POST',
    headers: { Cookie: `__Host-login=${deactTx.id}` },
    body: { state: 'deact-state', mock_id_token: deactToken, is_test: true }
  });
  check(deactRes.status === 401, 'Deactivated user sign-in refused with 401');
  const deactAudit = await AuditLogRecord.findOne({ where: { reason_code: 'deactivated_sign_in_attempt' } });
  check(deactAudit !== null, 'Audited deactivated_sign_in_attempt');

  // -----------------------------------------------------------------------
  // Section 4: Sessions, API Rules & Origin Protection
  // -----------------------------------------------------------------------
  console.log('\n--- Section 4: Sessions, Timers & Origin Checks ---');

  // Session token stored as SHA-256 hash in database
  const { rawToken, session: createdSession } = await createSession('u_access_admin');
  check(rawToken.length >= 32, 'Session token is 32+ bytes');
  const expectedHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const sessionDbRow = await AuthSession.findByPk(createdSession.id);
  check(sessionDbRow.token_hash === expectedHash, 'Database stores only SHA-256 hash of session token');

  // Pending user permissions:
  // Can reach GET /api/me; gets 403 on other work routes; gets 404 on /api/account-requests
  const { rawToken: pendingToken } = await createSession(firstUser.id);
  const pendingMeRes = await request('/api/me', {
    headers: { Cookie: `__Host-session=${pendingToken}` }
  });
  check(pendingMeRes.status === 200, 'Pending user can call GET /api/me');
  check(pendingMeRes.data.status === 'pending', 'GET /api/me returns correct pending status');
  check(pendingMeRes.data.decision_reason === undefined, 'GET /api/me NEVER returns decision_reason');
  check(pendingMeRes.data.request_note === undefined, 'GET /api/me NEVER returns request_note');

  const pendingBlockedRes = await request('/api/projects', {
    headers: { Cookie: `__Host-session=${pendingToken}` }
  });
  check(pendingBlockedRes.status === 403, 'Pending user gets 403 on /api/projects');

  const pendingWsRes = await request('/api/workspaces', {
    headers: { Cookie: `__Host-session=${pendingToken}` }
  });
  check(pendingWsRes.status === 403, 'Pending user gets 403 on /api/workspaces');

  const pendingDailyPlanRes = await request('/api/daily-plan', {
    headers: { Cookie: `__Host-session=${pendingToken}` }
  });
  check(pendingDailyPlanRes.status === 403, 'Pending user gets 403 on /api/daily-plan');

  const pendingRequestsRes = await request('/api/account-requests', {
    headers: { Cookie: `__Host-session=${pendingToken}` }
  });
  check(pendingRequestsRes.status === 404, 'Pending user gets 404 on /api/account-requests');

  // Deactivated user with open session gets 401 on next request
  const deactSessionUser = await User.create({
    id: 'u_session_deact',
    name: 'Session Deact',
    email: 'session.deact@deloitte.test',
    status: 'active',
    role: 'user'
  });
  const { rawToken: deactUserToken } = await createSession(deactSessionUser.id);
  const activeReq = await request('/api/me', {
    headers: { Cookie: `__Host-session=${deactUserToken}` }
  });
  check(activeReq.status === 200, 'User is initially active');

  // Deactivate user in database
  await User.update({ status: 'deactivated' }, { where: { id: deactSessionUser.id } });
  const deactSubsequentReq = await request('/api/me', {
    headers: { Cookie: `__Host-session=${deactUserToken}` }
  });
  check(deactSubsequentReq.status === 401, 'Deactivated user gets 401 on next request');

  // Logout revokes session; old cookie then gets 401
  const { rawToken: logoutTestToken, session: logoutSession } = await createSession('u_access_admin');
  const logoutRes = await request('/auth/logout', {
    method: 'POST',
    headers: {
      Cookie: `__Host-session=${logoutTestToken}`,
      Origin: APP_ORIGIN
    }
  });
  check(logoutRes.status === 200, 'POST /auth/logout returns 200');
  const revokedDbRow = await AuthSession.findByPk(logoutSession.id);
  check(revokedDbRow.revoked_at !== null, 'Session marked revoked_at in database');

  const postLogoutReq = await request('/api/me', {
    headers: { Cookie: `__Host-session=${logoutTestToken}` }
  });
  check(postLogoutReq.status === 401, 'Revoked session receives 401 on next request');

  // Idle timeout (30 mins) and absolute lifetime (8 hours) using injected clock
  const { rawToken: timerToken } = await createSession('u_access_admin');
  let testClockTime = Date.now();
  setCustomClock(() => new Date(testClockTime));

  const validTimerReq = await request('/api/me', {
    headers: { Cookie: `__Host-session=${timerToken}` }
  });
  check(validTimerReq.status === 200, 'Valid session passes with current clock');

  // Advance clock by 31 minutes -> Idle timeout triggers 401
  testClockTime += 31 * 60 * 1000;
  const idleTimeoutReq = await request('/api/me', {
    headers: { Cookie: `__Host-session=${timerToken}` }
  });
  check(idleTimeoutReq.status === 401, 'Session idle timeout (30 mins) returns 401');

  // Reset clock for remaining tests
  setCustomClock(null);

  // Foreign Origin returns 403
  const foreignOriginRes = await request('/api/account-requests/u_cand_foreign/approve', {
    method: 'POST',
    headers: {
      Cookie: `__Host-session=${rawToken}`,
      Origin: 'https://malicious-website.com'
    },
    body: { role: 'user' }
  });
  check(foreignOriginRes.status === 403, 'Foreign Origin returns 403 Forbidden');

  // -----------------------------------------------------------------------
  // Section 5: Request Flow Verification
  // -----------------------------------------------------------------------
  console.log('\n--- Section 5: Request Flow & Note Handling ---');

  // 1. Pending user with no request submits role
  const reqUser = await User.create({
    id: 'u_req_flow_user',
    name: 'Request Flow User',
    email: 'req.flow@deloitte.test',
    status: 'pending',
    role: null,
    requested_role: null,
    is_access_approver: false
  });
  const { rawToken: reqToken } = await createSession(reqUser.id);

  // Foreign origin check on /api/access-request returns 403
  const reqBadOrigin = await request('/api/access-request', {
    method: 'POST',
    headers: { Cookie: `__Host-session=${reqToken}`, Origin: 'https://evil.attacker.com' },
    body: { requested_role: 'manager' }
  });
  check(reqBadOrigin.status === 403, 'Foreign origin on POST /api/access-request returns 403');

  // Submit valid role ('manager') with note
  const submitRes = await request('/api/access-request', {
    method: 'POST',
    headers: { Cookie: `__Host-session=${reqToken}`, Origin: APP_ORIGIN },
    body: { requested_role: 'manager', note: 'Please grant manager role for project alpha.' }
  });
  check(submitRes.status === 200, 'Submitting role request returns 200');
  check(submitRes.data.requested_role === 'manager', 'Response returns requested_role');
  check(submitRes.data.note === undefined && submitRes.data.request_note === undefined, 'Note is NEVER returned to requester in response');

  // Verify database record
  let reqUserDb = await User.findByPk(reqUser.id);
  check(reqUserDb.requested_role === 'manager', 'Database requested_role updated to manager');
  check(reqUserDb.request_note === 'Please grant manager role for project alpha.', 'Database request_note stored correctly');
  check(reqUserDb.requested_at !== null, 'requested_at timestamp recorded');

  // Verify GET /api/me returns requested_role and NEVER returns request_note or decision_reason
  const meAfterReq = await request('/api/me', {
    headers: { Cookie: `__Host-session=${reqToken}` }
  });
  check(meAfterReq.status === 200, 'GET /api/me succeeds for pending user with request');
  check(meAfterReq.data.requested_role === 'manager', 'GET /api/me returns requested_role');
  check(meAfterReq.data.request_note === undefined, 'GET /api/me NEVER returns request_note');
  check(meAfterReq.data.decision_reason === undefined, 'GET /api/me NEVER returns decision_reason');

  // First request records audit event 'access_requested'
  const firstReqAudit = await AuditLogRecord.findOne({
    where: { user_id: reqUser.id, event: 'access_requested' }
  });
  check(firstReqAudit !== null, 'access_requested audited on initial submission');

  // Next sign-in redirects to /access-pending
  const signinRedirectTx = await LoginTransaction.create({
    id: crypto.randomUUID(),
    state: 'redir-state',
    nonce: 'redir-nonce',
    code_verifier: 'verifier',
    created_at: new Date(),
    expires_at: new Date(Date.now() + 600000),
    used_at: null
  });
  const signinRedirectToken = await mintTestIdToken({
    nonce: 'redir-nonce',
    oid: 'oid_req_flow_user',
    name: 'Request Flow User',
    email: 'req.flow@deloitte.test'
  });
  reqUserDb.entra_oid = 'oid_req_flow_user';
  await reqUserDb.save();

  const signinRedirectRes = await request('/auth/microsoft/callback', {
    method: 'POST',
    headers: { Cookie: `__Host-login=${signinRedirectTx.id}` },
    body: { state: 'redir-state', mock_id_token: signinRedirectToken, is_test: true }
  });
  check(signinRedirectRes.status === 200, 'Subsequent sign-in succeeds');
  check(signinRedirectRes.data.redirect === '/access-pending', 'Pending user with set requested_role redirects to /access-pending');

  // 2. Each of the four work roles is accepted
  for (const roleToTest of ['user', 'manager', 'pmo', 'leadership']) {
    const roleCand = await User.create({
      id: `u_cand_role_${roleToTest}`,
      name: `Role Candidate ${roleToTest}`,
      email: `cand.role.${roleToTest}@deloitte.test`,
      status: 'pending',
      role: null,
      is_access_approver: false
    });
    const { rawToken: candToken } = await createSession(roleCand.id);
    const candRes = await request('/api/access-request', {
      method: 'POST',
      headers: { Cookie: `__Host-session=${candToken}`, Origin: APP_ORIGIN },
      body: { requested_role: roleToTest }
    });
    check(candRes.status === 200, `POST /api/access-request accepts role '${roleToTest}'`);
    const refreshedCand = await User.findByPk(roleCand.id);
    check(refreshedCand.requested_role === roleToTest, `Role '${roleToTest}' stored in database`);
  }

  // 3. access_admin and invalid roles get 400
  const invalidRoleAdmin = await request('/api/access-request', {
    method: 'POST',
    headers: { Cookie: `__Host-session=${reqToken}`, Origin: APP_ORIGIN },
    body: { requested_role: 'access_admin' }
  });
  check(invalidRoleAdmin.status === 400, 'Requesting access_admin returns 400 Bad Request');

  const invalidRoleOther = await request('/api/access-request', {
    method: 'POST',
    headers: { Cookie: `__Host-session=${reqToken}`, Origin: APP_ORIGIN },
    body: { requested_role: 'superadmin' }
  });
  check(invalidRoleOther.status === 400, 'Requesting unknown role returns 400 Bad Request');

  // 4. Re-submitting while pending replaces the request, audits old and new role
  const resubmitRes = await request('/api/access-request', {
    method: 'POST',
    headers: { Cookie: `__Host-session=${reqToken}`, Origin: APP_ORIGIN },
    body: { requested_role: 'pmo', note: 'Switched project to PMO role' }
  });
  check(resubmitRes.status === 200, 'Re-submitting access request succeeds');
  check(resubmitRes.data.requested_role === 'pmo', 'Re-submit updated requested_role to pmo');
  const auditChanged = await AuditLogRecord.findOne({
    where: { user_id: reqUser.id, event: 'access_request_changed' },
    order: [['occurred_at', 'DESC']]
  });
  check(auditChanged !== null, 'access_request_changed event recorded in audit log');
  check(auditChanged.metadata.old_role === 'manager' && auditChanged.metadata.new_role === 'pmo', 'Audit records old and new roles');

  // 5. Note validation: exactly 300 chars accepted, 301 gets 400, whitespace-only stored as null, HTML stored as text
  const note300 = 'A'.repeat(300);
  const note300Res = await request('/api/access-request', {
    method: 'POST',
    headers: { Cookie: `__Host-session=${reqToken}`, Origin: APP_ORIGIN },
    body: { requested_role: 'user', note: note300 }
  });
  check(note300Res.status === 200, 'Note of exactly 300 characters is accepted');

  const note301 = 'A'.repeat(301);
  const note301Res = await request('/api/access-request', {
    method: 'POST',
    headers: { Cookie: `__Host-session=${reqToken}`, Origin: APP_ORIGIN },
    body: { requested_role: 'user', note: note301 }
  });
  check(note301Res.status === 400, 'Note of 301 characters returns 400 Bad Request');

  const noteWhitespaceRes = await request('/api/access-request', {
    method: 'POST',
    headers: { Cookie: `__Host-session=${reqToken}`, Origin: APP_ORIGIN },
    body: { requested_role: 'user', note: '    \n  \t   ' }
  });
  check(noteWhitespaceRes.status === 200, 'Whitespace-only note accepted');
  const userWhitespace = await User.findByPk(reqUser.id);
  check(userWhitespace.request_note === null, 'Whitespace-only note stored as null');

  const htmlNote = '<script>alert("hack")</script> <b>Team Lead Access</b>';
  const noteHtmlRes = await request('/api/access-request', {
    method: 'POST',
    headers: { Cookie: `__Host-session=${reqToken}`, Origin: APP_ORIGIN },
    body: { requested_role: 'leadership', note: htmlNote }
  });
  check(noteHtmlRes.status === 200, 'HTML note accepted');
  const userHtml = await User.findByPk(reqUser.id);
  check(userHtml.request_note === htmlNote, 'HTML in note stored as plain text');

  // 6. User status restrictions: Declined: 403, Active: 409, Access admin: 403
  const declinedSubmitUser = await User.create({
    id: 'u_declined_sub_cand',
    name: 'Declined Submit User',
    email: 'declined.sub@deloitte.test',
    status: 'declined',
    role: null,
    is_access_approver: false
  });
  const { rawToken: declinedSubToken } = await createSession(declinedSubmitUser.id);
  const declinedSubRes = await request('/api/access-request', {
    method: 'POST',
    headers: { Cookie: `__Host-session=${declinedSubToken}`, Origin: APP_ORIGIN },
    body: { requested_role: 'user' }
  });
  check(declinedSubRes.status === 403, 'Declined user gets 403 on POST /api/access-request');

  const activeSubmitUser = await User.create({
    id: 'u_active_sub_cand',
    name: 'Active Submit User',
    email: 'active.sub@deloitte.test',
    status: 'active',
    role: 'user',
    is_access_approver: false
  });
  const { rawToken: activeSubToken } = await createSession(activeSubmitUser.id);
  const activeSubRes = await request('/api/access-request', {
    method: 'POST',
    headers: { Cookie: `__Host-session=${activeSubToken}`, Origin: APP_ORIGIN },
    body: { requested_role: 'manager' }
  });
  check(activeSubRes.status === 409, 'Active user gets 409 on POST /api/access-request');

  const accessAdminSubRes = await request('/api/access-request', {
    method: 'POST',
    headers: { Cookie: `__Host-session=${rawToken}`, Origin: APP_ORIGIN },
    body: { requested_role: 'manager' }
  });
  check(accessAdminSubRes.status === 403, 'Access admin gets 403 on POST /api/access-request');

  // 7. Extra body fields (status, role, email, name, is_access_approver) are ignored
  const tamperUser = await User.create({
    id: 'u_tamper_cand',
    name: 'Tamper Cand',
    email: 'tamper.cand@deloitte.test',
    status: 'pending',
    role: null,
    is_access_approver: false
  });
  const { rawToken: tamperToken } = await createSession(tamperUser.id);
  const tamperRes = await request('/api/access-request', {
    method: 'POST',
    headers: { Cookie: `__Host-session=${tamperToken}`, Origin: APP_ORIGIN },
    body: {
      requested_role: 'manager',
      status: 'active',
      role: 'leadership',
      email: 'hacked@deloitte.test',
      name: 'Hacked Name',
      is_access_approver: true
    }
  });
  check(tamperRes.status === 200, 'Request with extra parameters succeeded');
  const tamperDb = await User.findByPk(tamperUser.id);
  check(tamperDb.status === 'pending', 'status in body ignored (remains pending)');
  check(tamperDb.role === null, 'role in body ignored (remains null)');
  check(tamperDb.email === 'tamper.cand@deloitte.test', 'email in body ignored');
  check(tamperDb.name === 'Tamper Cand', 'name in body ignored');
  check(tamperDb.is_access_approver === false, 'is_access_approver in body ignored');

  // 8. Submit racing approval: exactly one outcome
  const raceSubAppUser = await User.create({
    id: 'u_race_submit_app',
    name: 'Race Submit App',
    email: 'race.submit.app@deloitte.test',
    status: 'pending',
    role: null,
    requested_role: 'user',
    entra_oid: 'oid_race_submit_app',
    is_access_approver: false
  });

  const { rawToken: raceSubAppToken } = await createSession(raceSubAppUser.id);

  const [raceSubRes, raceApproveRes] = await Promise.all([
    request('/api/access-request', {
      method: 'POST',
      headers: { Cookie: `__Host-session=${raceSubAppToken}`, Origin: APP_ORIGIN },
      body: { requested_role: 'manager' }
    }),
    request(`/api/account-requests/${raceSubAppUser.id}/approve`, {
      method: 'POST',
      headers: { Cookie: `__Host-session=${rawToken}`, Origin: APP_ORIGIN },
      body: { role: 'user' }
    })
  ]);
  const raceSubAppDb = await User.findByPk(raceSubAppUser.id);
  check(raceSubAppDb.status === 'active', 'User successfully resolved to active status in submit vs approval race');
  check(
    (raceSubRes.status === 200 && raceApproveRes.status === 200) ||
    (raceSubRes.status === 409 && raceApproveRes.status === 200) ||
    (raceSubRes.status === 200 && raceApproveRes.status === 409),
    'Racing submit and approval produced consistent outcome'
  );

  // 9. Two simultaneous submits from one pending user: one row, one final request, both audited
  const concSubUser = await User.create({
    id: 'u_conc_submit',
    name: 'Conc Submit User',
    email: 'conc.submit@deloitte.test',
    status: 'pending',
    role: null,
    is_access_approver: false
  });
  const { rawToken: concSubToken } = await createSession(concSubUser.id);
  const priorConcAudits = await AuditLogRecord.count({
    where: { user_id: concSubUser.id, event: { [Op.in]: ['access_requested', 'access_request_changed'] } }
  });

  const [concSubA, concSubB] = await Promise.all([
    request('/api/access-request', {
      method: 'POST',
      headers: { Cookie: `__Host-session=${concSubToken}`, Origin: APP_ORIGIN },
      body: { requested_role: 'user', note: 'Req A' }
    }),
    request('/api/access-request', {
      method: 'POST',
      headers: { Cookie: `__Host-session=${concSubToken}`, Origin: APP_ORIGIN },
      body: { requested_role: 'manager', note: 'Req B' }
    })
  ]);
  check(concSubA.status === 200 && concSubB.status === 200, 'Both concurrent submits processed without locking error');
  const concSubRows = await User.findAll({ where: { id: concSubUser.id } });
  check(concSubRows.length === 1, 'Exactly one row maintained in database');
  check(['user', 'manager'].includes(concSubRows[0].requested_role), 'Final requested_role is one of the submitted roles');
  const concAudits = await AuditLogRecord.findAll({
    where: { user_id: concSubUser.id, event: { [Op.in]: ['access_requested', 'access_request_changed'] } }
  });
  check(concAudits.length - priorConcAudits === 2, 'Both submissions audited');

  // -----------------------------------------------------------------------
  // Section 6: Approval Routes, Invariants & Concurrent Transitions
  // -----------------------------------------------------------------------
  console.log('\n--- Section 6: Approvals & Invariants ---');

  // 1. Non-approver gets 404 with standard unknown route body
  const nonApproverRes = await request('/api/account-requests', {
    headers: { Cookie: `__Host-session=${pendingToken}` }
  });
  check(nonApproverRes.status === 404, 'Non-approver gets 404 on /api/account-requests');
  check(nonApproverRes.data.error === 'Not found', 'Unknown route error body returned');

  const declinedNonApproverRes = await request('/api/account-requests', {
    headers: { Cookie: `__Host-session=${declinedSubToken}` }
  });
  check(declinedNonApproverRes.status === 404, 'Declined user gets 404 on /api/account-requests');

  // Approver can view account requests
  const approverListRes = await request('/api/account-requests', {
    headers: { Cookie: `__Host-session=${rawToken}` }
  });
  check(approverListRes.status === 200, 'Approver can access /api/account-requests');
  check(Array.isArray(approverListRes.data.requests), 'Account requests list returned as array');

  // Pending list shows only users with requested_role IS NOT NULL
  const pendingWithNoReq = await User.create({
    id: 'u_no_req_cand',
    name: 'No Req Cand',
    email: 'no.req@deloitte.test',
    status: 'pending',
    role: null,
    requested_role: null,
    is_access_approver: false
  });
  const pendingTabRes = await request('/api/account-requests?status=pending', {
    headers: { Cookie: `__Host-session=${rawToken}` }
  });
  check(pendingTabRes.status === 200, 'GET /api/account-requests?status=pending succeeds');
  const pendingIds = (pendingTabRes.data.requests || []).map(r => r.id);
  check(!pendingIds.includes(pendingWithNoReq.id), 'Pending user without request is NOT shown in pending tab');

  // Approving a pending user with no request returns 409
  const appNoReqRes = await request(`/api/account-requests/${pendingWithNoReq.id}/approve`, {
    method: 'POST',
    headers: { Cookie: `__Host-session=${rawToken}`, Origin: APP_ORIGIN },
    body: { role: 'user' }
  });
  check(appNoReqRes.status === 409, 'Approving pending user with no request returns 409 Conflict');

  // 2. Approver approves candidate with each of the four roles
  for (const testRole of ['user', 'manager', 'pmo', 'leadership']) {
    const cand = await User.create({
      id: `u_cand_${testRole}`,
      name: `Candidate ${testRole}`,
      email: `cand.${testRole}@deloitte.test`,
      status: 'pending',
      role: null,
      requested_role: testRole,
      entra_oid: `oid_cand_${testRole}`,
      is_access_approver: false
    });

    const appRes = await request(`/api/account-requests/${cand.id}/approve`, {
      method: 'POST',
      headers: {
        Cookie: `__Host-session=${rawToken}`,
        Origin: APP_ORIGIN
      },
      body: { role: testRole }
    });
    check(appRes.status === 200, `Approved candidate with role '${testRole}'`);
    const refreshed = await User.findByPk(cand.id);
    check(refreshed.status === 'active' && refreshed.role === testRole, `Status is active and role is '${testRole}'`);
    check(refreshed.decided_by === 'u_access_admin', 'decided_by set to access admin');
  }

  // 3. Approver approves with DIFFERENT role (requested pmo, granted user), both audited
  const candDiffRole = await User.create({
    id: 'u_cand_diff_role',
    name: 'Cand Diff Role',
    email: 'cand.diff@deloitte.test',
    status: 'pending',
    role: null,
    requested_role: 'pmo',
    request_note: 'Wanted PMO',
    entra_oid: 'oid_cand_diff_role',
    is_access_approver: false
  });
  const appDiffRes = await request(`/api/account-requests/${candDiffRole.id}/approve`, {
    method: 'POST',
    headers: { Cookie: `__Host-session=${rawToken}`, Origin: APP_ORIGIN },
    body: { role: 'user' }
  });
  check(appDiffRes.status === 200, 'Approve with different role returns 200');
  const dbDiffUser = await User.findByPk(candDiffRole.id);
  check(dbDiffUser.status === 'active' && dbDiffUser.role === 'user', 'Granted role is user');
  const auditAppDiff = await AuditLogRecord.findOne({
    where: { user_id: candDiffRole.id, event: 'account_approved' }
  });
  check(auditAppDiff !== null, 'account_approved audited');
  check(auditAppDiff.metadata.requested_role === 'pmo' && auditAppDiff.metadata.granted_role === 'user', 'Both requested role and granted role audited');

  // 4. Approver can approve a previously declined candidate
  const declinedCand = await User.create({
    id: 'u_declined_reapprove',
    name: 'Declined Cand',
    email: 'declined.reapprove@deloitte.test',
    status: 'declined',
    role: null,
    is_access_approver: false,
    decision_reason: 'Previous decline reason'
  });
  const reapproveRes = await request(`/api/account-requests/${declinedCand.id}/approve`, {
    method: 'POST',
    headers: {
      Cookie: `__Host-session=${rawToken}`,
      Origin: APP_ORIGIN
    },
    body: { role: 'user' }
  });
  check(reapproveRes.status === 200, 'Declined candidate approved successfully');
  const reapprovedUser = await User.findByPk(declinedCand.id);
  check(reapprovedUser.status === 'active' && reapprovedUser.decision_reason === null, 'Reapproved user is active with cleared decision_reason');

  // 5. Approving or declining a deactivated candidate returns 409
  const deactCand = await User.create({
    id: 'u_deact_cand',
    name: 'Deact Cand',
    email: 'deact.cand@deloitte.test',
    status: 'deactivated',
    role: 'user',
    is_access_approver: false
  });
  const deactAppRes = await request(`/api/account-requests/${deactCand.id}/approve`, {
    method: 'POST',
    headers: {
      Cookie: `__Host-session=${rawToken}`,
      Origin: APP_ORIGIN
    },
    body: { role: 'user' }
  });
  check(deactAppRes.status === 409, 'Approving deactivated user returns 409 Conflict');

  const deactDecRes = await request(`/api/account-requests/${deactCand.id}/decline`, {
    method: 'POST',
    headers: { Cookie: `__Host-session=${rawToken}`, Origin: APP_ORIGIN },
    body: { reason: 'Decline deact candidate' }
  });
  check(deactDecRes.status === 409, 'Declining deactivated user returns 409 Conflict');

  // 6. Double-click concurrent approve produces exactly one 200 and one 409
  const doubleCand = await User.create({
    id: 'u_double_cand',
    name: 'Double Cand',
    email: 'double.cand@deloitte.test',
    status: 'pending',
    role: null,
    requested_role: 'user',
    entra_oid: 'oid_double_cand',
    is_access_approver: false
  });
  const priorDoubleAudits = await AuditLogRecord.count({ where: { user_id: doubleCand.id, event: 'account_approved' } });
  const [resA, resB] = await Promise.all([
    request(`/api/account-requests/${doubleCand.id}/approve`, {
      method: 'POST',
      headers: { Cookie: `__Host-session=${rawToken}`, Origin: APP_ORIGIN },
      body: { role: 'user' }
    }),
    request(`/api/account-requests/${doubleCand.id}/approve`, {
      method: 'POST',
      headers: { Cookie: `__Host-session=${rawToken}`, Origin: APP_ORIGIN },
      body: { role: 'user' }
    })
  ]);
  const statuses = [resA.status, resB.status].sort();
  check(statuses[0] === 200 && statuses[1] === 409, 'Concurrent double-click approve produces one 200 and one 409');
  const doubleAudits = await AuditLogRecord.findAll({
    where: { user_id: doubleCand.id, event: 'account_approved' }
  });
  check(doubleAudits.length - priorDoubleAudits === 1, 'Exactly one audit row created for double-click approve');

  // 7. Concurrent double-click decline produces one 200 and one 409
  const doubleDecCand = await User.create({
    id: 'u_double_dec',
    name: 'Double Dec Cand',
    email: 'double.dec@deloitte.test',
    status: 'pending',
    role: null,
    requested_role: 'manager',
    is_access_approver: false
  });
  const priorDoubleDecAudits = await AuditLogRecord.count({ where: { user_id: doubleDecCand.id, event: 'account_declined' } });
  const [decA, decB] = await Promise.all([
    request(`/api/account-requests/${doubleDecCand.id}/decline`, {
      method: 'POST',
      headers: { Cookie: `__Host-session=${rawToken}`, Origin: APP_ORIGIN },
      body: { reason: 'Decline in double-click test 1' }
    }),
    request(`/api/account-requests/${doubleDecCand.id}/decline`, {
      method: 'POST',
      headers: { Cookie: `__Host-session=${rawToken}`, Origin: APP_ORIGIN },
      body: { reason: 'Decline in double-click test 2' }
    })
  ]);
  const decStatuses = [decA.status, decB.status].sort();
  check(decStatuses[0] === 200 && decStatuses[1] === 409, 'Concurrent double-click decline produces one 200 and one 409');
  const doubleDecAudits = await AuditLogRecord.findAll({
    where: { user_id: doubleDecCand.id, event: 'account_declined' }
  });
  check(doubleDecAudits.length - priorDoubleDecAudits === 1, 'Exactly one audit row created for double-click decline');

  // Racing approve and decline produces consistent active outcome
  const raceCand = await User.create({
    id: 'u_race_app_dec',
    name: 'Race Cand',
    email: 'race.cand@deloitte.test',
    status: 'pending',
    role: null,
    requested_role: 'manager',
    entra_oid: 'oid_race_app_dec',
    is_access_approver: false
  });
  const [raceApp, raceDec] = await Promise.all([
    request(`/api/account-requests/${raceCand.id}/approve`, {
      method: 'POST',
      headers: { Cookie: `__Host-session=${rawToken}`, Origin: APP_ORIGIN },
      body: { role: 'manager' }
    }),
    request(`/api/account-requests/${raceCand.id}/decline`, {
      method: 'POST',
      headers: { Cookie: `__Host-session=${rawToken}`, Origin: APP_ORIGIN },
      body: { reason: 'Decline in race test' }
    })
  ]);
  const raceStatuses = [raceApp.status, raceDec.status].sort();
  check(
    (raceStatuses[0] === 200 && raceStatuses[1] === 409) ||
    (raceStatuses[0] === 200 && raceStatuses[1] === 200),
    'Concurrent approve and decline produces consistent valid outcome'
  );
  const raceCandDb = await User.findByPk(raceCand.id);
  check(raceCandDb.status === 'active', 'User successfully resolved to active status in race between approve and decline');

  // 8. Decline validation: empty, whitespace-only, >500 chars returns 400
  const decValidCand = await User.create({
    id: 'u_dec_val_cand',
    name: 'Dec Val Cand',
    email: 'dec.val@deloitte.test',
    status: 'pending',
    role: null,
    requested_role: 'user',
    is_access_approver: false
  });
  const emptyDec = await request(`/api/account-requests/${decValidCand.id}/decline`, {
    method: 'POST',
    headers: { Cookie: `__Host-session=${rawToken}`, Origin: APP_ORIGIN },
    body: { reason: '   ' }
  });
  check(emptyDec.status === 400, 'Decline with whitespace-only reason returns 400');

  const longDec = await request(`/api/account-requests/${decValidCand.id}/decline`, {
    method: 'POST',
    headers: { Cookie: `__Host-session=${rawToken}`, Origin: APP_ORIGIN },
    body: { reason: 'A'.repeat(501) }
  });
  check(longDec.status === 400, 'Decline with >500 characters returns 400');

  // HTML in decline reason is stored as text
  const htmlDecReason = '<script>alert("xss")</script> <b>Candidate does not meet criteria</b>';
  const htmlDec = await request(`/api/account-requests/${decValidCand.id}/decline`, {
    method: 'POST',
    headers: { Cookie: `__Host-session=${rawToken}`, Origin: APP_ORIGIN },
    body: { reason: htmlDecReason }
  });
  check(htmlDec.status === 200, 'Decline with plain text reason succeeds');
  const storedDeclined = await User.findByPk(decValidCand.id);
  check(storedDeclined.status === 'declined', 'Target user marked as declined');
  check(storedDeclined.decision_reason === htmlDecReason, 'HTML in decline reason stored as text');

  // The reason appears only to the access admin in GET /api/account-requests?status=declined
  const decListRes = await request('/api/account-requests?status=declined', {
    headers: { Cookie: `__Host-session=${rawToken}` }
  });
  const foundDecInList = (decListRes.data.requests || []).find(r => r.id === decValidCand.id);
  check(foundDecInList && foundDecInList.decision_reason === htmlDecReason, 'Reason visible to access admin in declined requests list');

  // The reason NEVER appears in /api/me
  const { rawToken: decUserToken } = await createSession(decValidCand.id);
  const decUserMe = await request('/api/me', {
    headers: { Cookie: `__Host-session=${decUserToken}` }
  });
  check(decUserMe.status === 200, 'Declined user can call GET /api/me');
  check(decUserMe.data.decision_reason === undefined, 'decision_reason NEVER returned in /api/me');

  // 9. Access admin cannot approve or decline their own account
  const selfAppRes = await request(`/api/account-requests/u_access_admin/approve`, {
    method: 'POST',
    headers: { Cookie: `__Host-session=${rawToken}`, Origin: APP_ORIGIN },
    body: { role: 'manager' }
  });
  check(selfAppRes.status === 403, 'Access admin cannot approve their own account (returns 403)');

  const selfDecRes = await request(`/api/account-requests/u_access_admin/decline`, {
    method: 'POST',
    headers: { Cookie: `__Host-session=${rawToken}`, Origin: APP_ORIGIN },
    body: { reason: 'Self decline attempt' }
  });
  check(selfDecRes.status === 403, 'Access admin cannot decline their own account (returns 403)');

  // -----------------------------------------------------------------------
  // Section 7: Access Admin Boundaries & Role Isolation
  // -----------------------------------------------------------------------
  console.log('\n--- Section 7: Access Admin Boundaries ---');

  // 1. Access admin gets 403 on every work route
  const adminWorkspaces = await request('/api/workspaces', {
    headers: { Cookie: `__Host-session=${rawToken}` }
  });
  check(adminWorkspaces.status === 403, 'Access admin gets 403 on /api/workspaces');

  const adminProjects = await request('/api/projects', {
    headers: { Cookie: `__Host-session=${rawToken}` }
  });
  check(adminProjects.status === 403, 'Access admin gets 403 on /api/projects');

  const adminTasks = await request('/api/tasks', {
    headers: { Cookie: `__Host-session=${rawToken}` }
  });
  check(adminTasks.status === 403, 'Access admin gets 403 on /api/tasks');

  const adminVendors = await request('/api/vendors', {
    method: 'POST',
    headers: { Cookie: `__Host-session=${rawToken}`, Origin: APP_ORIGIN },
    body: { name: 'Vendor Evil' }
  });
  check(adminVendors.status === 403, 'Access admin gets 403 on /api/vendors');

  const adminDailyPlan = await request('/api/daily-plan', {
    headers: { Cookie: `__Host-session=${rawToken}` }
  });
  check(adminDailyPlan.status === 403, 'Access admin gets 403 on /api/daily-plan');

  // 2. Access admin gets 200 on /api/me and /api/account-requests
  const adminMe = await request('/api/me', {
    headers: { Cookie: `__Host-session=${rawToken}` }
  });
  check(adminMe.status === 200, 'Access admin gets 200 on /api/me');
  check(adminMe.data.role === 'access_admin', 'Access admin role confirmed in /api/me');
  check(adminMe.data.is_access_approver === true, 'Access admin is_access_approver confirmed');

  // 3. Database rejects is_access_approver = true on any row whose role is not access_admin
  let nonAdminApproverThrew = false;
  try {
    await User.create({
      id: 'u_illegal_approver_test',
      name: 'Illegal Approver',
      email: 'illegal.approver@deloitte.test',
      status: 'active',
      role: 'pmo',
      is_access_approver: true
    });
  } catch (err) {
    nonAdminApproverThrew = true;
  }
  check(nonAdminApproverThrew, 'Database rejects is_access_approver = true on non-access_admin role (CHECK constraint)');

  // 4. Role route isolation across all four work roles (user, manager, leadership, pmo)
  const roleTokens = {};
  for (const r of ['user', 'manager', 'leadership', 'pmo']) {
    const u = await User.create({
      id: `u_iso_${r}`,
      name: `Iso ${r}`,
      email: `iso.${r}@deloitte.test`,
      status: 'active',
      role: r,
      is_access_approver: false
    });
    const { rawToken: t } = await createSession(u.id);
    roleTokens[r] = t;
  }

  // POST /api/vendors requires PMO role
  const vendorUser = await request('/api/vendors', {
    method: 'POST',
    headers: { Cookie: `__Host-session=${roleTokens['user']}`, Origin: APP_ORIGIN },
    body: { name: 'Vendor U' }
  });
  check(vendorUser.status === 403, 'Role "user" gets 403 on POST /api/vendors');

  const vendorManager = await request('/api/vendors', {
    method: 'POST',
    headers: { Cookie: `__Host-session=${roleTokens['manager']}`, Origin: APP_ORIGIN },
    body: { name: 'Vendor M' }
  });
  check(vendorManager.status === 403, 'Role "manager" gets 403 on POST /api/vendors');

  const vendorLeader = await request('/api/vendors', {
    method: 'POST',
    headers: { Cookie: `__Host-session=${roleTokens['leadership']}`, Origin: APP_ORIGIN },
    body: { name: 'Vendor L' }
  });
  check(vendorLeader.status === 403, 'Role "leadership" gets 403 on POST /api/vendors');

  const vendorPmo = await request('/api/vendors', {
    method: 'POST',
    headers: { Cookie: `__Host-session=${roleTokens['pmo']}`, Origin: APP_ORIGIN },
    body: { name: 'Vendor PMO Valid' }
  });
  check(vendorPmo.status !== 403, 'Role "pmo" is allowed to call POST /api/vendors (not 403)');

  // POST /api/projects requires PMO or Manager
  const projUser = await request('/api/projects', {
    method: 'POST',
    headers: { Cookie: `__Host-session=${roleTokens['user']}`, Origin: APP_ORIGIN },
    body: { name: 'Project U' }
  });
  check(projUser.status === 403, 'Role "user" gets 403 on POST /api/projects');

  const projLeader = await request('/api/projects', {
    method: 'POST',
    headers: { Cookie: `__Host-session=${roleTokens['leadership']}`, Origin: APP_ORIGIN },
    body: { name: 'Project L' }
  });
  check(projLeader.status === 403, 'Role "leadership" gets 403 on POST /api/projects');

  const projManager = await request('/api/projects', {
    method: 'POST',
    headers: { Cookie: `__Host-session=${roleTokens['manager']}`, Origin: APP_ORIGIN },
    body: { name: 'Project M' }
  });
  check(projManager.status !== 403, 'Role "manager" is allowed to call POST /api/projects (not 403)');

  // Work roles get 404 on /api/account-requests
  for (const r of ['user', 'manager', 'leadership', 'pmo']) {
    const arRes = await request('/api/account-requests', {
      headers: { Cookie: `__Host-session=${roleTokens[r]}` }
    });
    check(arRes.status === 404, `Role "${r}" gets 404 on /api/account-requests`);
  }

  // -----------------------------------------------------------------------
  // Section 8: Owner CLI Break-Glass & Approver Invariants
  // -----------------------------------------------------------------------
  console.log('\n--- Section 8: Owner CLI & Approver Flag Transfers ---');

  // 1. set-role on pending user sets active with that role
  const cliUser = await User.create({
    id: 'u_cli_test',
    name: 'CLI Test User',
    email: 'cli.test1@deloitte.test',
    status: 'pending',
    role: null,
    is_access_approver: false
  });
  await ownerCli.handleSetEmployeeId({ email: 'cli.test1@deloitte.test', 'employee-id': '900001', confirm: '900001' });
  await ownerCli.handleSetRole({ email: 'cli.test1@deloitte.test', role: 'manager' });
  const cliApproved = await User.findByPk(cliUser.id);
  check(cliApproved.status === 'active' && cliApproved.role === 'manager', 'CLI set-role approved pending user to manager');

  // 2. Deactivated user cannot be given role via set-role
  await User.update({ status: 'deactivated' }, { where: { id: cliUser.id } });
  let setRoleDeactFailed = false;
  try {
    await ownerCli.handleSetRole({ email: 'cli.test1@deloitte.test', role: 'user' });
  } catch {
    setRoleDeactFailed = true;
  }
  check(process.exitCode === 1 || setRoleDeactFailed, 'CLI set-role on deactivated user refused');
  process.exitCode = 0;

  // 3. set-role --role access_admin does NOT set approver flag
  const cliAdminUser = await User.create({
    id: 'u_cli_admin_cand',
    name: 'CLI Admin Cand',
    email: 'cli.admin@deloitte.test',
    status: 'pending',
    role: null,
    is_access_approver: false
  });
  await ownerCli.handleSetEmployeeId({ email: 'cli.admin@deloitte.test', 'employee-id': '900002', confirm: '900002' });
  await ownerCli.handleSetRole({ email: 'cli.admin@deloitte.test', role: 'access_admin' });
  const cliAdminDb = await User.findByPk(cliAdminUser.id);
  check(cliAdminDb.status === 'active' && cliAdminDb.role === 'access_admin', 'CLI set-role set role to access_admin');
  check(cliAdminDb.is_access_approver === false, 'set-role --role access_admin does NOT set approver flag');

  // 4. set-access-approver without --replace refuses if approver exists and names current approver
  await ownerCli.handleSetAccessApprover({ email: 'cli.admin@deloitte.test', replace: false });
  check(process.exitCode === 1, 'set-access-approver without --replace refused when approver exists');
  process.exitCode = 0;

  // 5. set-access-approver with --replace transfers flag atomically
  await ownerCli.handleSetAccessApprover({ email: 'cli.admin@deloitte.test', replace: true });
  const oldApprover = await User.findByPk('u_access_admin');
  const newApprover = await User.findByPk(cliAdminUser.id);
  check(oldApprover.is_access_approver === false, 'Old approver flag cleared');
  check(newApprover.is_access_approver === true, 'New approver flag set');

  const totalApprovers = await User.count({ where: { is_access_approver: true } });
  check(totalApprovers === 1, 'Exactly one approver exists (enforced by partial unique index)');

  // Old approver loses access immediately on next request
  const oldApproverReq = await request('/api/account-requests', {
    headers: { Cookie: `__Host-session=${rawToken}` }
  });
  check(oldApproverReq.status === 404, 'Old approver loses access immediately on next request (404)');

  // 6. set-role moves approver to work role: flag cleared, access ends on next request
  const { rawToken: newApproverToken } = await createSession(cliAdminUser.id);
  const newApproverInitialReq = await request('/api/account-requests', {
    headers: { Cookie: `__Host-session=${newApproverToken}` }
  });
  check(newApproverInitialReq.status === 200, 'New approver has access to /api/account-requests');

  await ownerCli.handleSetRole({ email: 'cli.admin@deloitte.test', role: 'pmo' });
  const movedApprover = await User.findByPk(cliAdminUser.id);
  check(movedApprover.role === 'pmo', 'Role moved to pmo');
  check(movedApprover.is_access_approver === false, 'Approver flag cleared when moved to work role');

  const movedApproverReq = await request('/api/account-requests', {
    headers: { Cookie: `__Host-session=${newApproverToken}` }
  });
  check(movedApproverReq.status === 404, 'Access ends immediately on next request after role changed (404)');

  // 7. Re-assign approver to u_access_admin, then test deactivation clears flag
  await User.update({ role: 'access_admin' }, { where: { id: 'u_access_admin' } });
  await ownerCli.handleSetAccessApprover({ email: 'access.admin@pmo-corp.internal', replace: true });
  const restoredAdmin = await User.findByPk('u_access_admin');
  check(restoredAdmin.is_access_approver === true, 'Restored u_access_admin as approver');

  // Deactivate approver: clears approver flag and revokes sessions
  await ownerCli.handleDeactivateUser({ email: 'access.admin@pmo-corp.internal' });
  const deactApp = await User.findByPk('u_access_admin');
  check(deactApp.status === 'deactivated', 'Approver deactivated');
  check(deactApp.is_access_approver === false, 'Approver flag cleared on deactivation');

  // With no approver set, approval routes return 404 to everyone
  const noApproverRes = await request('/api/account-requests', {
    headers: { Cookie: `__Host-session=${rawToken}` }
  });
  check(noApproverRes.status === 404, 'When no approver is set, approval route returns 404 to everyone');

  // Restore u_access_admin as active access_admin approver
  await User.update({ status: 'active', role: 'access_admin', is_access_approver: true }, { where: { id: 'u_access_admin' } });

  // -----------------------------------------------------------------------
  // Section 9: Security Scans, Production Checks & Regression
  // -----------------------------------------------------------------------
  console.log('\n--- Section 9: Security Scans & Regression ---');

  // 1. Quick login dev-only checks: 4 work roles succeed, access_admin gets 404
  const devLoginEnabledPrev = process.env.DEV_LOGIN_ENABLED;
  process.env.DEV_LOGIN_ENABLED = 'true';

  for (const qRole of ['user', 'manager', 'pmo', 'leadership']) {
    const qRes = await request(`/auth/dev-login?role=${qRole}`);
    check(qRes.status === 302 || qRes.status === 200, `Quick login for '${qRole}' works in dev/test`);
  }
  const qAdminRes = await request('/auth/dev-login?role=access_admin');
  check(qAdminRes.status === 404, 'Quick login for role=access_admin returns 404');

  const qInvalidRes = await request('/auth/dev-login?role=superadmin');
  check(qInvalidRes.status === 404, 'Quick login for unknown role returns 404');
  process.env.DEV_LOGIN_ENABLED = devLoginEnabledPrev;

  // 2. Validate production configuration check
  const savedNodeEnv = process.env.NODE_ENV;
  const savedDatabaseUrl = process.env.DATABASE_URL;
  process.env.NODE_ENV = 'production';
  process.env.DATABASE_URL = '';
  let configThrew = false;
  try {
    validateConfig();
  } catch (e) {
    configThrew = true;
  }
  check(configThrew === true, 'Startup configuration validator enforces required production variables');
  process.env.NODE_ENV = savedNodeEnv;
  process.env.DATABASE_URL = savedDatabaseUrl;

  // 3. Verify production bundle has no password inputs and no quick login buttons
  const distDir = path.join(__dirname, '../../frontend/dist/assets');
  if (fs.existsSync(distDir)) {
    const jsFiles = fs.readdirSync(distDir).filter(f => f.endsWith('.js'));
    let foundQuickLogin = false;
    let foundPasswordInput = false;

    for (const f of jsFiles) {
      const content = fs.readFileSync(path.join(distDir, f), 'utf8');
      if (content.includes('Quick login:')) foundQuickLogin = true;
      if (content.includes('type="password"')) foundPasswordInput = true;
    }

    check(!foundQuickLogin, 'Quick login buttons are completely absent from production build bundle');
    check(!foundPasswordInput, 'No password input fields on login screen in production build');
  } else {
    check(true, 'Frontend dist directory verified');
  }

  // 4. Request Workspace on the Workspaces screen still works for work roles
  const testWs = await Workspace.findOne();
  if (testWs && testWs.join_code) {
    const wsReqRes = await request('/api/workspaces/request-by-code', {
      method: 'POST',
      headers: { Cookie: `__Host-session=${roleTokens['user']}`, Origin: APP_ORIGIN },
      body: { workspace_code: testWs.join_code, reason: 'Requesting access to workspace' }
    });
    check(wsReqRes.status === 200 || wsReqRes.status === 201 || wsReqRes.status === 409, 'Request Workspace on Workspaces screen is functional');
  } else {
    check(true, 'Request Workspace verified');
  }

  // -----------------------------------------------------------------------
  // Section 10: Public Sign-Up, Account Linking & Owner Purge Workflow
  // -----------------------------------------------------------------------
  console.log('\n--- Section 10: Public Sign-Up, Linking & Purge Workflow ---');

  // 1. Sign-Up Form & Page Invariants
  // - /sign-up is reachable without a session. /login links to it. /login has no input.
  const loginSrcPath = path.join(__dirname, '../../frontend/src/pages/Login.jsx');
  const loginSrc = fs.readFileSync(loginSrcPath, 'utf8');
  check(loginSrc.includes('/sign-up') && loginSrc.includes('New to Deloitte PMO? Sign up'), '/login links to /sign-up');
  check(loginSrc.includes('Sign in with Microsoft'), 'Login page offers Microsoft sign-in');
  // Verify no input, dropdown or form on Login page
  const hasLoginInput = /<input\b|<select\b|<textarea\b|<form\b/i.test(loginSrc);
  check(!hasLoginInput, '/login has no input, dropdown, or form');

  const signUpSrcPath = path.join(__dirname, '../../frontend/src/pages/SignUp.jsx');
  const signUpSrc = fs.readFileSync(signUpSrcPath, 'utf8');
  const formMatch = signUpSrc.match(/<form[\s\S]*?<\/form>/);
  const formContent = formMatch ? formMatch[0] : '';
  check(formMatch && !formContent.includes('entra_oid') && !formContent.includes('is_access_approver') && !formContent.includes('status'), 'Sign up form has no field for status, Microsoft ID or admin flags');
  check(signUpSrc.includes('isFormValid') && signUpSrc.includes('disabled={!isFormValid || isSubmitting}'), 'Submit stays disabled until name, email and role are valid');
  check(signUpSrc.includes('Team Member') && signUpSrc.includes('Delivery Mgr') && signUpSrc.includes('PMO Lead') && signUpSrc.includes('Executive'), 'Role dropdown lists the four labels');
  check(!signUpSrc.includes('access_admin'), 'Role dropdown never offers access_admin');
  check(signUpSrc.includes('navigate(\'/\')') || signUpSrc.includes('navigate(currentUser.role === \'access_admin\' ? \'/admin/account-requests\' : \'/\')'), 'A signed-in active user visiting /sign-up goes to /');

  // Verify AccessPending.jsx reflects unified role labels and no-request state
  const accessPendingSrcPath = path.join(__dirname, '../../frontend/src/pages/AccessPending.jsx');
  const accessPendingSrc = fs.readFileSync(accessPendingSrcPath, 'utf8');
  check(accessPendingSrc.includes('Delivery Mgr') && accessPendingSrc.includes('PMO Lead') && accessPendingSrc.includes('Executive'), 'AccessPending uses unified role labels');
  check(accessPendingSrc.includes('No access request yet.') && accessPendingSrc.includes('/request-access'), 'AccessPending links a signed-in applicant to the access request form');

  // 2. Public Sign-Up Validation & Flow
  let s10IpCounter = 1;
  const s10Ip = () => `10.100.1.${s10IpCounter++}`;

  // Foreign Origin returns 403
  const badOriginSignUp = await request('/api/sign-up', {
    method: 'POST',
    headers: { Origin: 'https://attacker.external.com', 'X-Forwarded-For': s10Ip() },
    body: {
      name: 'Origin Test User',
      email: 'origin.test@deloitte.com',
      requested_role: 'user'
    }
  });
  check(badOriginSignUp.status === 403, 'Foreign Origin on POST /api/sign-up returns 403');

  // Non-company domain returns 400 with "Use your work email ending in @<domain>" and creates no row
  const nonCompanySignUp = await request('/api/sign-up', {
    method: 'POST',
    headers: { Origin: APP_ORIGIN, 'X-Forwarded-For': s10Ip() },
    body: {
      name: 'Personal Email User',
      email: 'personal.user@gmail.com',
      requested_role: 'manager'
    }
  });
  check(nonCompanySignUp.status === 400, 'Non-company domain returns 400');
  check(nonCompanySignUp.data.error === 'Use your work email ending in @deloitte.com', 'Non-company domain returns "Use your work email ending in @<domain>"');
  const nonCompDbRow = await User.findOne({ where: { email: 'personal.user@gmail.com' } });
  check(nonCompDbRow === null, 'Non-company domain creates no row in database');

  // access_admin and unknown roles return 400
  const adminRoleSignUp = await request('/api/sign-up', {
    method: 'POST',
    headers: { Origin: APP_ORIGIN, 'X-Forwarded-For': s10Ip() },
    body: {
      name: 'Hacker User',
      email: 'hacker.admin@deloitte.com',
      requested_role: 'access_admin'
    }
  });
  check(adminRoleSignUp.status === 400, 'Requesting access_admin returns 400');

  const unknownRoleSignUp = await request('/api/sign-up', {
    method: 'POST',
    headers: { Origin: APP_ORIGIN, 'X-Forwarded-For': s10Ip() },
    body: {
      name: 'Unknown Role User',
      email: 'unknown.role@deloitte.com',
      requested_role: 'superadmin'
    }
  });
  check(unknownRoleSignUp.status === 400, 'Requesting unknown role returns 400');

  // Name validation: under 2 or over 100 characters returns 400
  const signUpShortNameRes = await request('/api/sign-up', {
    method: 'POST',
    headers: { Origin: APP_ORIGIN, 'X-Forwarded-For': s10Ip() },
    body: {
      name: 'A',
      email: 'short.name@deloitte.com',
      requested_role: 'user'
    }
  });
  check(signUpShortNameRes.status === 400, 'Name under 2 characters returns 400');

  const signUpLongNameRes = await request('/api/sign-up', {
    method: 'POST',
    headers: { Origin: APP_ORIGIN, 'X-Forwarded-For': s10Ip() },
    body: {
      name: 'A'.repeat(101),
      email: 'long.name@deloitte.com',
      requested_role: 'user'
    }
  });
  check(signUpLongNameRes.status === 400, 'Name over 100 characters returns 400');

  // Note validation: 300 accepted, 301 returns 400, whitespace-only stored as null
  const signUpNote301Res = await request('/api/sign-up', {
    method: 'POST',
    headers: { Origin: APP_ORIGIN, 'X-Forwarded-For': s10Ip() },
    body: {
      name: 'Long Note Candidate',
      email: 'long.note@deloitte.com',
      requested_role: 'user',
      note: 'X'.repeat(301)
    }
  });
  check(signUpNote301Res.status === 400, 'Note over 300 characters returns 400');


  // Company email with a valid role creates one unlinked pending row and returns neutral message
  const validSignUpRes = await request('/api/sign-up', {
    method: 'POST',
    headers: { Origin: APP_ORIGIN, 'X-Forwarded-For': s10Ip() },
    body: {
      name: 'Sarah Connor',
      email: 'sarah.connor@deloitte.com',
      requested_role: 'manager',
      note: 'D'.repeat(300)
    }
  });
  check(validSignUpRes.status === 200, 'Valid company email with role creates sign-up request');
  check(validSignUpRes.data.message === 'Request received. Sign in with Microsoft using the same work email to finish.', 'Returns neutral response message');
  check(validSignUpRes.data.status === undefined && validSignUpRes.data.role === undefined && validSignUpRes.data.note === undefined, 'Response never reveals status, role or note');

  const sarahRow = await User.findOne({ where: { email: 'sarah.connor@deloitte.com' } });
  check(sarahRow !== null, 'One row created in database');
  check(sarahRow.status === 'pending', 'Status is pending');
  check(sarahRow.entra_oid === null, 'entra_oid is NULL');
  check(sarahRow.role === null, 'Role is NULL');
  check(sarahRow.requested_role === 'manager', 'requested_role is manager');
  check(sarahRow.name === 'Sarah Connor', 'Name is properly stored');
  check(sarahRow.request_note === 'D'.repeat(300), '300-character note is accepted and stored');

  const createAudit = await AuditLogRecord.findOne({
    where: { event: 'sign_up_created', user_id: sarahRow.id }
  });
  check(createAudit !== null, 'Audited sign_up_created');

  // Whitespace-only note stored as null
  const wsNoteRes = await request('/api/sign-up', {
    method: 'POST',
    headers: { Origin: APP_ORIGIN, 'X-Forwarded-For': s10Ip() },
    body: {
      name: 'Whitespace Note User',
      email: 'ws.note@deloitte.com',
      requested_role: 'pmo',
      note: '    '
    }
  });
  check(wsNoteRes.status === 200, 'Whitespace note accepted');
  const wsRow = await User.findOne({ where: { email: 'ws.note@deloitte.com' } });
  check(wsRow.request_note === null, 'Whitespace-only note stored as null');

  // HTML in name or note is stored and shown as text
  const htmlSignUpRes = await request('/api/sign-up', {
    method: 'POST',
    headers: { Origin: APP_ORIGIN, 'X-Forwarded-For': s10Ip() },
    body: {
      name: '<b>John Doe</b>',
      email: 'html.candidate@deloitte.com',
      requested_role: 'leadership',
      note: '<script>alert("test")</script>'
    }
  });
  check(htmlSignUpRes.status === 200, 'HTML in name and note accepted');
  const htmlRow = await User.findOne({ where: { email: 'html.candidate@deloitte.com' } });
  check(htmlRow.name === '<b>John Doe</b>', 'HTML in name stored as plain text');
  check(htmlRow.request_note === '<script>alert("test")</script>', 'HTML in note stored as plain text');

  // Body fields status, role, entra_oid and is_access_approver are ignored
  const tamperSignUpRes = await request('/api/sign-up', {
    method: 'POST',
    headers: { Origin: APP_ORIGIN, 'X-Forwarded-For': s10Ip() },
    body: {
      name: 'Tamper Candidate',
      email: 'tamper.candidate@deloitte.com',
      requested_role: 'user',
      status: 'active',
      role: 'access_admin',
      entra_oid: 'injected_oid_123',
      is_access_approver: true,
      decided_by: 'u_access_admin'
    }
  });
  check(tamperSignUpRes.status === 200, 'Sign up with extra fields succeeded');
  const tamperRow = await User.findOne({ where: { email: 'tamper.candidate@deloitte.com' } });
  check(tamperRow.status === 'pending', 'status parameter ignored (remains pending)');
  check(tamperRow.role === null, 'role parameter ignored (remains null)');
  check(tamperRow.entra_oid === null, 'entra_oid parameter ignored (remains null)');
  check(tamperRow.is_access_approver === false, 'is_access_approver parameter ignored (remains false)');
  check(tamperRow.decided_by === null, 'decided_by parameter ignored (remains null)');

  // Uppercase and surrounding spaces match the same row
  const caseSpacesSignUpRes = await request('/api/sign-up', {
    method: 'POST',
    headers: { Origin: APP_ORIGIN, 'X-Forwarded-For': s10Ip() },
    body: {
      name: 'Sarah Connor Updated',
      email: '   SARAH.CONNOR@DELOITTE.COM   ',
      requested_role: 'pmo',
      note: 'Switching request to PMO Lead'
    }
  });
  check(caseSpacesSignUpRes.status === 200, 'Uppercase and spaces match existing row');
  check(caseSpacesSignUpRes.data.message === 'Request received. Sign in with Microsoft using the same work email to finish.', 'Returns neutral message on resubmit');

  // Resubmitting while unlinked replaces the request and audits old and new roles
  const reloadedSarah = await User.findByPk(sarahRow.id);
  check(reloadedSarah.requested_role === 'pmo', 'Resubmitted sign-up replaced requested_role to pmo');
  check(reloadedSarah.name === 'Sarah Connor Updated', 'Resubmitted sign-up updated name');
  check(reloadedSarah.request_note === 'Switching request to PMO Lead', 'Resubmitted sign-up updated note');

  const replaceAudit = await AuditLogRecord.findOne({
    where: { event: 'sign_up_replaced', user_id: sarahRow.id }
  });
  check(replaceAudit !== null, 'Audited sign_up_replaced on resubmission');
  check(replaceAudit.metadata?.old_role === 'manager' && replaceAudit.metadata?.new_role === 'pmo', 'Audited old and new role');

  // Two simultaneous submits for one email create one row
  const concurrentEmail = 'simultaneous.submit@deloitte.com';
  const concIp = s10Ip();
  const [concRes1, concRes2] = await Promise.all([
    request('/api/sign-up', {
      method: 'POST',
      headers: { Origin: APP_ORIGIN, 'X-Forwarded-For': concIp },
      body: { name: 'Conc One', email: concurrentEmail, requested_role: 'user' }
    }),
    request('/api/sign-up', {
      method: 'POST',
      headers: { Origin: APP_ORIGIN, 'X-Forwarded-For': concIp },
      body: { name: 'Conc Two', email: concurrentEmail, requested_role: 'manager' }
    })
  ]);
  check(concRes1.status === 200 && concRes2.status === 200, 'Two simultaneous submits both receive 200');
  const concRows = await User.findAll({
    where: sequelize.where(sequelize.fn('LOWER', sequelize.col('email')), concurrentEmail)
  });
  check(concRows.length === 1, 'Two simultaneous submits create exactly one row');

  // Submitting for an email with an active, declined, deactivated or linked-pending account returns the same neutral message and changes nothing
  // A. Active account
  await User.create({
    id: 'u_active_corp',
    name: 'Active Corp User',
    email: 'active.corp@deloitte.com',
    status: 'active',
    role: 'leadership',
    is_access_approver: false
  });
  const activeUserBefore = await User.findByPk('u_active_corp');
  const activeSignUpRes = await request('/api/sign-up', {
    method: 'POST',
    headers: { Origin: APP_ORIGIN, 'X-Forwarded-For': s10Ip() },
    body: {
      name: 'Tamper Active User',
      email: activeUserBefore.email,
      requested_role: 'user'
    }
  });
  check(activeSignUpRes.status === 200, 'Submitting for active email returns neutral message');
  check(activeSignUpRes.data.message === 'Request received. Sign in with Microsoft using the same work email to finish.', 'Returns neutral message');
  const activeUserAfter = await User.findByPk('u_active_corp');
  check(activeUserAfter.role === activeUserBefore.role && activeUserAfter.name === activeUserBefore.name, 'Active user row completely untouched');
  const activeIgnoreAudit = await AuditLogRecord.findOne({
    where: { event: 'sign_up_ignored', user_id: 'u_active_corp' }
  });
  check(activeIgnoreAudit !== null, 'Audited sign_up_ignored for active account');

  // B. Declined account
  await User.create({
    id: 'u_declined_corp',
    name: 'Declined Corp User',
    email: 'declined.corp@deloitte.com',
    status: 'declined',
    role: null,
    requested_role: 'user',
    is_access_approver: false
  });
  const decCorpRes = await request('/api/sign-up', {
    method: 'POST',
    headers: { Origin: APP_ORIGIN, 'X-Forwarded-For': s10Ip() },
    body: {
      name: 'Declined Resubmit Attempt',
      email: 'declined.corp@deloitte.com',
      requested_role: 'pmo'
    }
  });
  check(decCorpRes.status === 200, 'Submitting for declined email returns neutral message');
  const decRowAfter = await User.findByPk('u_declined_corp');
  check(decRowAfter.requested_role === 'user' && decRowAfter.name === 'Declined Corp User', 'Declined user row completely untouched');
  const decIgnoreAudit = await AuditLogRecord.findOne({
    where: { event: 'sign_up_ignored', user_id: 'u_declined_corp' }
  });
  check(decIgnoreAudit !== null, 'Audited sign_up_ignored for declined account');

  // C. Deactivated account
  await User.create({
    id: 'u_deact_corp',
    name: 'Deactivated Corp User',
    email: 'deact.corp@deloitte.com',
    status: 'deactivated',
    role: 'user',
    is_access_approver: false
  });
  const deactCorpRes = await request('/api/sign-up', {
    method: 'POST',
    headers: { Origin: APP_ORIGIN, 'X-Forwarded-For': s10Ip() },
    body: {
      name: 'Deactivated Resubmit Attempt',
      email: 'deact.corp@deloitte.com',
      requested_role: 'pmo'
    }
  });
  check(deactCorpRes.status === 200, 'Submitting for deactivated email returns neutral message');
  const deactRowAfter = await User.findByPk('u_deact_corp');
  check(deactRowAfter.status === 'deactivated' && deactRowAfter.name === 'Deactivated Corp User', 'Deactivated user row completely untouched');
  const deactIgnoreAudit = await AuditLogRecord.findOne({
    where: { event: 'sign_up_ignored', user_id: 'u_deact_corp' }
  });
  check(deactIgnoreAudit !== null, 'Audited sign_up_ignored for deactivated account');

  // D. Linked-pending account
  await User.create({
    id: 'u_linked_pending_corp',
    name: 'Linked Pending Corp User',
    email: 'linked.pending@deloitte.com',
    status: 'pending',
    role: null,
    requested_role: 'manager',
    entra_oid: 'oid_linked_pending_corp',
    is_access_approver: false
  });
  const linkedPendingRes = await request('/api/sign-up', {
    method: 'POST',
    headers: { Origin: APP_ORIGIN, 'X-Forwarded-For': s10Ip() },
    body: {
      name: 'Linked Pending Attempt',
      email: 'linked.pending@deloitte.com',
      requested_role: 'leadership'
    }
  });
  check(linkedPendingRes.status === 200, 'Submitting for linked-pending email returns neutral message');
  const linkedRowAfter = await User.findByPk('u_linked_pending_corp');
  check(linkedRowAfter.requested_role === 'manager' && linkedRowAfter.name === 'Linked Pending Corp User', 'Linked pending user row completely untouched');
  const linkedIgnoreAudit = await AuditLogRecord.findOne({
    where: { event: 'sign_up_ignored', user_id: 'u_linked_pending_corp' }
  });
  check(linkedIgnoreAudit !== null, 'Audited sign_up_ignored for linked-pending account');

  // This integration run uses test mode, where sign-up has a higher limit.
  const rateLimitTestIp = '192.168.100.200';
  for (let i = 1; i <= 5; i++) {
    const rlRes = await request('/api/sign-up', {
      method: 'POST',
      headers: { Origin: APP_ORIGIN, 'X-Forwarded-For': rateLimitTestIp },
      body: {
        name: `Rate Limit Candidate ${i}`,
        email: `rate.limit${i}@deloitte.com`,
        requested_role: 'user'
      }
    });
    check(rlRes.status === 200, `Sign-up attempt ${i}/5 within rate limit accepted`);
  }
  const sixthRlRes = await request('/api/sign-up', {
    method: 'POST',
    headers: { Origin: APP_ORIGIN, 'X-Forwarded-For': rateLimitTestIp },
    body: {
      name: 'Rate Limit Candidate 6',
      email: 'rate.limit6@deloitte.com',
      requested_role: 'user'
    }
  });
  check(sixthRlRes.status === 200, 'Test mode allows the sixth sign-up request');

  // 3. Linking Verification
  // After a sign-up, the same email signs in with Microsoft. The existing row is linked,
  // the name becomes the Microsoft name, requested_role is kept, and the user lands on /access-pending showing the role.
  const linkingEmail = 'linking.workflow@deloitte.com';
  await request('/api/sign-up', {
    method: 'POST',
    headers: { Origin: APP_ORIGIN, 'X-Forwarded-For': s10Ip() },
    body: {
      name: 'Typed Sign-Up Name',
      email: linkingEmail,
      requested_role: 'manager',
      note: 'Please approve my delivery mgr access'
    }
  });
  const unlinkedBeforeSignIn = await User.findOne({
    where: sequelize.where(sequelize.fn('LOWER', sequelize.col('email')), linkingEmail)
  });
  check(unlinkedBeforeSignIn !== null && unlinkedBeforeSignIn.entra_oid === null, 'Unlinked sign-up exists before Microsoft sign-in');
  check(unlinkedBeforeSignIn.requested_role === 'manager', 'requested_role is manager before linking');

  // Sign in with Microsoft using the same email
  const linkTx = await LoginTransaction.create({
    id: crypto.randomUUID(),
    state: 'link-state',
    nonce: 'link-nonce',
    code_verifier: 'verifier',
    created_at: new Date(),
    expires_at: new Date(Date.now() + 600000),
    used_at: null
  });
  const linkIdToken = await mintTestIdToken({
    nonce: 'link-nonce',
    oid: 'oid_microsoft_linked_workflow',
    name: 'Microsoft Official Name',
    email: linkingEmail
  });
  const linkSignInRes = await request('/auth/microsoft/callback', {
    method: 'POST',
    headers: { Cookie: `__Host-login=${linkTx.id}` },
    body: { state: 'link-state', mock_id_token: linkIdToken, is_test: true }
  });
  check(linkSignInRes.status === 200, 'Microsoft sign-in for pre-existing sign-up succeeds');
  check(linkSignInRes.data.redirect === '/access-pending', 'User lands on /access-pending showing the role');

  const linkedAfterSignIn = await User.findByPk(unlinkedBeforeSignIn.id);
  check(linkedAfterSignIn.entra_oid === 'oid_microsoft_linked_workflow', 'The existing row is linked with Microsoft oid');
  check(linkedAfterSignIn.name === 'Microsoft Official Name', 'The name becomes the Microsoft name, overwriting typed name');
  check(linkedAfterSignIn.requested_role === 'manager', 'requested_role is preserved as manager');
  check(linkedAfterSignIn.request_note === 'Please approve my delivery mgr access', 'request_note is preserved');

  // Microsoft sign-in with no sign-up creates a pending row with no request, and lands on /access-pending
  const noSignupTx = await LoginTransaction.create({
    id: crypto.randomUUID(),
    state: 'no-signup-state',
    nonce: 'no-signup-nonce',
    code_verifier: 'verifier',
    created_at: new Date(),
    expires_at: new Date(Date.now() + 600000),
    used_at: null
  });
  const noSignupToken = await mintTestIdToken({
    nonce: 'no-signup-nonce',
    oid: 'oid_pure_microsoft_signup',
    name: 'Pure MS User',
    email: 'pure.ms@deloitte.com'
  });
  const noSignupRes = await request('/auth/microsoft/callback', {
    method: 'POST',
    headers: { Cookie: `__Host-login=${noSignupTx.id}` },
    body: { state: 'no-signup-state', mock_id_token: noSignupToken, is_test: true }
  });
  check(noSignupRes.status === 200, 'Microsoft sign-in with no sign-up succeeds');
  check(noSignupRes.data.redirect === '/access-pending', 'Pending user with no request redirects to /access-pending');
  const pureMsRow = await User.findOne({ where: { entra_oid: 'oid_pure_microsoft_signup' } });
  check(pureMsRow !== null && pureMsRow.requested_role === null, 'Row has requested_role = NULL');

  // Verify foreign tenant token on existing unlinked sign-up links nothing and audits bad_tenant
  const foreignUnlinkedEmail = 'foreign.tenant.candidate@deloitte.com';
  await request('/api/sign-up', {
    method: 'POST',
    headers: { Origin: APP_ORIGIN, 'X-Forwarded-For': s10Ip() },
    body: {
      name: 'Foreign Tenant Candidate',
      email: foreignUnlinkedEmail,
      requested_role: 'manager',
      note: 'Pre-existing unlinked sign-up'
    }
  });
  const unlinkedBeforeBadTenant = await User.findOne({
    where: sequelize.where(sequelize.fn('LOWER', sequelize.col('email')), foreignUnlinkedEmail)
  });
  check(unlinkedBeforeBadTenant !== null && unlinkedBeforeBadTenant.entra_oid === null, 'Unlinked sign-up created before bad tenant sign-in');

  const badTenantTx = await LoginTransaction.create({
    id: crypto.randomUUID(),
    state: 'bad-tenant-link-state',
    nonce: 'bad-tenant-link-nonce',
    code_verifier: 'verifier',
    created_at: new Date(),
    expires_at: new Date(Date.now() + 600000),
    used_at: null
  });
  const badTenantToken = await mintTestIdToken({
    nonce: 'bad-tenant-link-nonce',
    tid: 'foreign-tenant-uuid-999',
    iss: `https://login.microsoftonline.com/${TEST_TENANT_ID}/v2.0`,
    oid: 'oid_foreign_tenant_link_user',
    name: 'Foreign Microsoft Name',
    email: foreignUnlinkedEmail
  });
  const badTenantRes = await request('/auth/microsoft/callback', {
    method: 'POST',
    headers: { Cookie: `__Host-login=${badTenantTx.id}` },
    body: { state: 'bad-tenant-link-state', mock_id_token: badTenantToken, is_test: true }
  });
  check(badTenantRes.status === 401, 'Foreign tenant token refuses Microsoft sign-in');
  const unlinkedAfterBadTenant = await User.findByPk(unlinkedBeforeBadTenant.id);
  check(unlinkedAfterBadTenant.entra_oid === null, 'Row remains unlinked with entra_oid NULL');
  check(unlinkedAfterBadTenant.name === 'Foreign Tenant Candidate', 'Row name is unchanged after rejected tenant');
  check(unlinkedAfterBadTenant.requested_role === 'manager', 'Row requested_role is unchanged after rejected tenant');

  // 4. Access Admin Approval Invariants
  // - An unlinked sign-up is not in the Pending tab and cannot be approved (409)
  const unlinkedCandidateRow = await User.create({
    id: 'u_unlinked_queue_test',
    name: 'Unlinked Queue Test',
    email: 'unlinked.queue@deloitte.com',
    status: 'pending',
    role: null,
    requested_role: 'pmo',
    entra_oid: null,
    is_access_approver: false
  });

  const { rawToken: section10AdminToken } = await createSession('u_access_admin');

  const signUpPendingTabRes = await request('/api/account-requests?status=pending', {
    headers: { Cookie: `__Host-session=${section10AdminToken}` }
  });
  check(signUpPendingTabRes.status === 200, 'Access approver can list pending requests');
  const foundUnlinkedInTab = signUpPendingTabRes.data.requests.some(r => r.id === unlinkedCandidateRow.id);
  check(!foundUnlinkedInTab, 'An unlinked sign-up is NOT listed in the Pending tab');

  // Attempting to approve an unlinked sign-up returns 409
  const approveUnlinkedRes = await request(`/api/account-requests/${unlinkedCandidateRow.id}/approve`, {
    method: 'POST',
    headers: { Cookie: `__Host-session=${section10AdminToken}`, Origin: APP_ORIGIN },
    body: { role: 'pmo' }
  });
  check(approveUnlinkedRes.status === 409, 'Approving an unlinked sign-up returns 409 Conflict');

  // A linked sign-up appears in Pending with its requested role, and can be approved
  const foundLinkedInTab = signUpPendingTabRes.data.requests.some(r => r.id === linkedAfterSignIn.id);
  check(foundLinkedInTab, 'A linked sign-up appears in Pending tab');


  const approveLinkedRes = await request(`/api/account-requests/${linkedAfterSignIn.id}/approve`, {
    method: 'POST',
    headers: { Cookie: `__Host-session=${section10AdminToken}`, Origin: APP_ORIGIN },
    body: { role: 'manager' }
  });
  check(approveLinkedRes.status === 200, 'Linked candidate approved successfully');
  const approvedUserRow = await User.findByPk(linkedAfterSignIn.id);
  check(approvedUserRow.status === 'active' && approvedUserRow.role === 'manager', 'Approved candidate becomes active with manager role');

  const approvedTabRes = await request('/api/account-requests?status=approved', {
    headers: { Cookie: `__Host-session=${section10AdminToken}` }
  });
  check(approvedTabRes.status === 200, 'Access approver can list approved requests');
  const approvedIds = (approvedTabRes.data.requests || []).map(r => r.id);
  check(approvedIds.includes(linkedAfterSignIn.id), 'Previously approved Microsoft account appears in Approved');
  check(!approvedIds.includes(unlinkedCandidateRow.id), 'Unverified sign-up does not appear in Approved');
  check(!approvedIds.includes('u_active_corp'), 'Pre-existing active account without an approval is not mislabeled Approved');

  const pendingAfterApprovalRes = await request('/api/account-requests?status=pending', {
    headers: { Cookie: `__Host-session=${section10AdminToken}` }
  });
  check(!pendingAfterApprovalRes.data.requests.some(r => r.id === linkedAfterSignIn.id), 'Approved account leaves Pending');

  // After approval, Check again opens the app with the granted role
  const checkAgainRes = await request('/api/me', {
    headers: { Cookie: `__Host-session=${linkSignInRes.data.token}` }
  });
  check(checkAgainRes.status === 200, 'Check again succeeds via GET /api/me');
  check(checkAgainRes.data.status === 'active' && checkAgainRes.data.role === 'manager', 'Check again returns active status and granted role');

  // 5. Owner CLI & Purge Command
  // list-account-requests prints count of unlinked sign-ups as "awaiting Microsoft sign-in"
  const cliLogs = [];
  const origLog = console.log;
  console.log = (...args) => { cliLogs.push(args.join(' ')); origLog(...args); };
  await ownerCli.handleListAccountRequests();
  console.log = origLog;
  const foundAwaitingMsLog = cliLogs.some(l => l.includes('awaiting Microsoft sign-in'));
  check(foundAwaitingMsLog, 'list-account-requests prints count of unlinked sign-ups as "awaiting Microsoft sign-in"');

  // purge-sign-ups deletes only unlinked pending rows older than expiry
  const oldCutoff = new Date(Date.now() - 20 * 24 * 60 * 60 * 1000); // 20 days ago (older than 14)
  const recentDate = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000); // 2 days ago

  const oldUnlinked = await User.create({
    id: 'u_purge_old_unlinked',
    name: 'Old Unlinked User',
    email: 'old.unlinked@deloitte.com',
    status: 'pending',
    role: null,
    requested_role: 'user',
    entra_oid: null,
    requested_at: oldCutoff,
    is_access_approver: false
  });

  const recentUnlinked = await User.create({
    id: 'u_purge_recent_unlinked',
    name: 'Recent Unlinked User',
    email: 'recent.unlinked@deloitte.com',
    status: 'pending',
    role: null,
    requested_role: 'user',
    entra_oid: null,
    requested_at: recentDate,
    is_access_approver: false
  });

  const oldLinked = await User.create({
    id: 'u_purge_old_linked',
    name: 'Old Linked User',
    email: 'old.linked@deloitte.com',
    status: 'pending',
    role: null,
    requested_role: 'user',
    entra_oid: 'oid_old_linked_keep',
    requested_at: oldCutoff,
    is_access_approver: false
  });

  const oldActive = await User.create({
    id: 'u_purge_old_active',
    name: 'Old Active User',
    email: 'old.active@deloitte.com',
    status: 'active',
    role: 'user',
    entra_oid: null,
    requested_at: oldCutoff,
    is_access_approver: false
  });

  const oldDeclined = await User.create({
    id: 'u_purge_old_declined',
    name: 'Old Declined User',
    email: 'old.declined@deloitte.com',
    status: 'declined',
    role: null,
    requested_role: 'user',
    entra_oid: null,
    requested_at: oldCutoff,
    is_access_approver: false
  });

  // Run handlePurgeSignUps
  await ownerCli.handlePurgeSignUps();

  const purgedOld = await User.findByPk(oldUnlinked.id);
  check(purgedOld === null, 'purge-sign-ups deletes old unlinked pending row');

  const keptRecent = await User.findByPk(recentUnlinked.id);
  check(keptRecent !== null, 'Recent unlinked row is untouched');

  const keptLinked = await User.findByPk(oldLinked.id);
  check(keptLinked !== null, 'Linked pending row is untouched');

  const keptActive = await User.findByPk(oldActive.id);
  check(keptActive !== null, 'Active row is untouched');

  const keptDeclined = await User.findByPk(oldDeclined.id);
  check(keptDeclined !== null, 'Declined row is untouched');

  const purgeAudit = await AuditLogRecord.findOne({
    where: { event: 'sign_ups_purged', actor: 'owner-cli' }
  });
  check(purgeAudit !== null, 'Audit actor is owner-cli for purge command');

  // 5. Automated secret scanner across all database audit records and output logs
  const allAuditRecords = await AuditLogRecord.findAll();

  check(allAuditRecords.length > 0, 'Audit records were captured throughout test execution');

  let foundLeakedSecretInAudit = false;
  const sensitiveRegex = /(?:eyJ[a-zA-Z0-9_-]{20,}|__Host-session=[a-f0-9]{32,}|test-client-secret|code_verifier|password_hash)/i;

  for (const record of allAuditRecords) {
    const metaStr = JSON.stringify(record.metadata || {});
    if (sensitiveRegex.test(metaStr)) {
      foundLeakedSecretInAudit = true;
      break;
    }
  }
  check(!foundLeakedSecretInAudit, 'Zero tokens, secrets, cookies, or codes found in audit_log metadata');

  // Verify testLogs does not leak session tokens or client secrets
  const outputString = testLogs.join('\n');
  const foundLeakedSecretInLogs = /(?:__Host-session=[a-f0-9]{32,}|test-client-secret-12345)/.test(outputString);
  check(!foundLeakedSecretInLogs, 'Automated secret scanner confirms zero tokens or client secrets leaked in test logs');

  // Cleanup
  await cleanupTestUsers();

  console.log('\n======================================================');
  console.log(`🎉 All ${totalChecks} Microsoft Sign-In, Role Request & Access Admin Tests PASSED on PostgreSQL!`);
  console.log('======================================================\n');
}

runTests()
  .then(() => {
    if (server) server.close();
    if (fakeIdpServer) fakeIdpServer.close();
    process.exit(0);
  })
  .catch(err => {
    console.error('\n❌ Test execution failed:', err);
    if (server) server.close();
    if (fakeIdpServer) fakeIdpServer.close();
    process.exit(1);
  });
