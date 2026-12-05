const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { buildMime } = require('./outlookMime');

const STORE_PATH = process.env.NODE_ENV === 'test'
  ? process.env.OUTLOOK_PERSONAL_TEST_STORE_PATH : path.join(__dirname, '..', '.private', 'outlook-personal.json');
const AUTH_ORIGIN = 'https://login.microsoftonline.com/consumers/oauth2/v2.0';
const GRAPH_ORIGIN = 'https://graph.microsoft.com';
const SCOPES = 'openid profile email offline_access User.Read Mail.Send';
let accessCache = null;
let refreshPromise = null;

function config() {
  const fullDelivery = process.env.OUTLOOK_PERSONAL_FULL_DELIVERY === 'true' && process.env.OUTLOOK_APPROVAL_ONLY === 'false';
  const enabled = process.env.OUTLOOK_PERSONAL_ENABLED === 'true' && (process.env.NODE_ENV !== 'test' || Boolean(STORE_PATH))
    && (process.env.OUTLOOK_APPROVAL_ONLY === 'true' || fullDelivery);
  const key = process.env.OUTLOOK_PERSONAL_TOKEN_KEY || '';
  const keyValid = /^[a-f0-9]{64}$/i.test(key);
  let connected = false;
  if (enabled && keyValid && STORE_PATH && fs.existsSync(STORE_PATH)) {
    try { connected = Boolean(loadConnection().email); } catch { /* An unreadable token needs reconnection. */ }
  }
  return { enabled, fullDelivery: enabled && fullDelivery, keyValid, connected };
}

function encryptionKey() {
  const key = process.env.OUTLOOK_PERSONAL_TOKEN_KEY || '';
  if (!/^[a-f0-9]{64}$/i.test(key)) throw Object.assign(new Error('Personal Outlook token storage is not configured.'), { beforeSend: true });
  return Buffer.from(key, 'hex');
}

function saveConnection(connection) {
  if (!STORE_PATH) throw new Error('Personal Outlook test storage path is required.');
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(connection), 'utf8'), cipher.final()]);
  const content = JSON.stringify({ version: 1, iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), body: body.toString('base64') });
  fs.mkdirSync(path.dirname(STORE_PATH), { recursive: true, mode: 0o700 });
  const temp = `${STORE_PATH}.${crypto.randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temp, content, { mode: 0o600, flag: 'wx' });
    fs.renameSync(temp, STORE_PATH);
  } finally {
    if (fs.existsSync(temp)) fs.unlinkSync(temp);
  }
  accessCache = null;
}

function loadConnection() {
  try {
    const saved = JSON.parse(fs.readFileSync(STORE_PATH, 'utf8'));
    if (saved.version !== 1) throw new Error('Unsupported token file version.');
    const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey(), Buffer.from(saved.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(saved.tag, 'base64'));
    const connection = JSON.parse(Buffer.concat([decipher.update(Buffer.from(saved.body, 'base64')), decipher.final()]).toString('utf8'));
    if (!connection.clientId || !connection.email || !connection.refreshToken) throw new Error('Incomplete token file.');
    return connection;
  } catch {
    throw Object.assign(new Error('Personal Outlook account must be connected again.'), { beforeSend: true, status: 401 });
  }
}

async function formRequest(url, params) {
  let response;
  try {
    response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params), signal: AbortSignal.timeout(20000) });
  } catch {
    throw Object.assign(new Error('Microsoft sign-in service is unavailable.'), { beforeSend: true });
  }
  const data = await response.json().catch(() => ({}));
  return { response, data };
}

async function beginDeviceCode(clientId) {
  if (!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(clientId || '')) {
    throw Object.assign(new Error('A valid Microsoft application ID is required.'), { status: 400 });
  }
  const { response, data } = await formRequest(`${AUTH_ORIGIN}/devicecode`, { client_id: clientId, scope: SCOPES });
  if (!response.ok || !data.device_code || !data.user_code || !data.verification_uri) {
    if (data.error === 'invalid_client' && /AADSTS70002|marked as ['"]mobile['"]/i.test(data.error_description || '')) {
      throw Object.assign(new Error('This Microsoft app is not enabled for public-client device sign-in. Use a dedicated mail-sender app registration with Allow public client flows set to Yes.'), { status: 400 });
    }
    throw Object.assign(new Error('Microsoft could not start the Outlook connection. Check that the app allows personal accounts and public client sign-in.'), { status: response.status });
  }
  const verificationUrl = new URL(data.verification_uri);
  if (verificationUrl.protocol !== 'https:' || !['microsoft.com', 'www.microsoft.com', 'login.microsoftonline.com'].includes(verificationUrl.hostname)) {
    throw Object.assign(new Error('Microsoft returned an unexpected verification link.'), { status: 502 });
  }
  return data;
}

async function pollDeviceCode(clientId, deviceCode) {
  const { response, data } = await formRequest(`${AUTH_ORIGIN}/token`, { client_id: clientId, grant_type: 'urn:ietf:params:oauth:grant-type:device_code', device_code: deviceCode });
  if (response.ok && data.access_token && data.refresh_token) return { status: 'authorized', token: data };
  if (data.error === 'authorization_pending' || data.error === 'slow_down') return { status: data.error };
  throw Object.assign(new Error(data.error === 'access_denied' ? 'The Outlook account declined permission.' : 'The Outlook connection expired or failed. Start again.'), { status: response.status });
}

async function accountEmail(accessToken) {
  let response;
  try {
    response = await fetch(`${GRAPH_ORIGIN}/v1.0/me?$select=id,mail,userPrincipalName`, { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(20000) });
  } catch {
    throw Object.assign(new Error('Could not verify the Outlook account.'), { beforeSend: true });
  }
  if (!response.ok) throw Object.assign(new Error('Microsoft did not allow account verification.'), { status: response.status });
  const profile = await response.json();
  return { id: profile.id, email: String(profile.mail || profile.userPrincipalName || '').trim().toLowerCase() };
}

async function finishDeviceCode(clientId, expectedEmail, token) {
  const account = await accountEmail(token.access_token);
  if (!account.email || account.email !== String(expectedEmail || '').trim().toLowerCase()) {
    throw Object.assign(new Error('The signed-in Outlook address does not match the requested sender.'), { status: 403 });
  }
  saveConnection({ clientId, email: account.email, accountId: account.id, refreshToken: token.refresh_token, connectedAt: new Date().toISOString() });
  return { email: account.email };
}

async function accessToken() {
  if (accessCache && accessCache.expiresAt > Date.now() + 60000) return accessCache.token;
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    const connection = loadConnection();
    const { response, data } = await formRequest(`${AUTH_ORIGIN}/token`, {
      client_id: connection.clientId, grant_type: 'refresh_token', refresh_token: connection.refreshToken,
      scope: 'offline_access User.Read Mail.Send'
    });
    if (!response.ok || !data.access_token) {
      throw Object.assign(new Error('Personal Outlook authorization expired. Reconnect the sender.'), { status: response.status, beforeSend: true });
    }
    if (data.refresh_token && data.refresh_token !== connection.refreshToken) {
      saveConnection({ ...connection, refreshToken: data.refresh_token });
    }
    accessCache = { token: data.access_token, expiresAt: Date.now() + Math.max(60, Number(data.expires_in || 3600)) * 1000 };
    return accessCache.token;
  })();
  try { return await refreshPromise; } finally { refreshPromise = null; }
}

async function sendMail({ to, subject, html, text = null, pdf = null, filename = null }) {
  if (!config().connected) throw Object.assign(new Error('Personal Outlook sender is not connected.'), { beforeSend: true });
  const token = await accessToken();
  const message = { subject, body: { contentType: 'HTML', content: html }, toRecipients: [{ emailAddress: { address: to } }] };
  const mime = text == null && !pdf ? null : buildMime({ from: loadConnection().email, to, subject, text, html, pdf, filename });
  let response;
  try {
    response = await fetch(`${GRAPH_ORIGIN}/v1.0/me/sendMail`, { method: 'POST', headers: {
      Authorization: `Bearer ${token}`, 'Content-Type': mime ? 'text/plain' : 'application/json', Accept: 'application/json'
    }, body: mime || JSON.stringify({ message, saveToSentItems: true }), signal: AbortSignal.timeout(20000) });
  } catch {
    throw new Error('Microsoft Graph send outcome is unknown. Check Sent Items before retrying.');
  }
  if (!response.ok) {
    const error = new Error(`Microsoft Graph rejected the message (${response.status}).`);
    error.status = response.status;
    error.retryAfter = Number(response.headers.get('retry-after')) || null;
    throw error;
  }
}

module.exports = { config, beginDeviceCode, pollDeviceCode, finishDeviceCode, sendMail, loadConnection, saveConnection };
