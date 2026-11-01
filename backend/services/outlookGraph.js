const GRAPH_ORIGIN = 'https://graph.microsoft.com';
const { buildMime } = require('./outlookMime');
let cachedToken = null;

function config() {
  const tenantId = process.env.OUTLOOK_TENANT_ID || '';
  const clientId = process.env.OUTLOOK_CLIENT_ID || '';
  const clientSecret = process.env.OUTLOOK_CLIENT_SECRET || '';
  const mailbox = (process.env.OUTLOOK_PMO_MAILBOX || '').trim().toLowerCase();
  const enabled = process.env.OUTLOOK_ENABLED === 'true';
  const approvalOnly = process.env.OUTLOOK_APPROVAL_ONLY === 'true';
  return { tenantId, clientId, clientSecret, mailbox, enabled, approvalOnly,
    configured: Boolean(enabled && tenantId && clientId && clientSecret && mailbox) };
}

async function token() {
  const settings = config();
  if (!settings.configured) throw Object.assign(new Error('Outlook connection is not configured.'), { status: 503 });
  if (cachedToken && Date.now() < cachedToken.expiresAt) return cachedToken.value;
  const result = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(settings.tenantId)}/oauth2/v2.0/token`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: settings.clientId, client_secret: settings.clientSecret,
      scope: `${GRAPH_ORIGIN}/.default`, grant_type: 'client_credentials' })
  });
  if (!result.ok) throw Object.assign(new Error('Microsoft token request failed.'), { status: result.status });
  const body = await result.json();
  if (!body.access_token) throw new Error('Microsoft returned no access token.');
  cachedToken = { value: body.access_token, expiresAt: Date.now() + Math.max(30, Number(body.expires_in || 3600) - 120) * 1000 };
  return cachedToken.value;
}

async function graphRequest(path, { method = 'GET', body = null, rawBody = null, headers = {} } = {}) {
  const url = new URL(path, GRAPH_ORIGIN);
  if (url.origin !== GRAPH_ORIGIN || !url.pathname.startsWith('/v1.0/')) throw new Error('Invalid Microsoft Graph URL.');
  let accessToken;
  try { accessToken = await token(); }
  catch (error) { error.beforeSend = true; throw error; }
  const response = await fetch(url, { method, headers: { Authorization: `Bearer ${accessToken}`,
    Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}),
    ...headers }, ...(rawBody != null ? { body: rawBody } : body ? { body: JSON.stringify(body) } : {}) });
  if (!response.ok) {
    const error = new Error(`Microsoft Graph request failed (${response.status}).`);
    error.status = response.status;
    error.retryAfter = Number(response.headers.get('retry-after')) || null;
    error.requestId = response.headers.get('request-id') || null;
    throw error;
  }
  return response.status === 204 || response.status === 202 ? null : response.json();
}

async function sendMail({ to, subject, html, text = null, pdf = null, filename = null }) {
  const mailbox = config().mailbox;
  if (text != null) {
    const mime = buildMime({ from: mailbox, to, subject, text, html, pdf, filename });
    await graphRequest(`/v1.0/users/${encodeURIComponent(mailbox)}/sendMail`, {
      method: 'POST', rawBody: mime, headers: { 'Content-Type': 'text/plain' }
    });
    return;
  }
  const message = { subject, body: { contentType: 'HTML', content: html },
    toRecipients: [{ emailAddress: { address: to } }] };
  if (pdf) message.attachments = [{ '@odata.type': '#microsoft.graph.fileAttachment',
    name: filename || 'PMO_Status.pdf', contentType: 'application/pdf', contentBytes: pdf.toString('base64') }];
  await graphRequest(`/v1.0/users/${encodeURIComponent(mailbox)}/sendMail`, { method: 'POST', body: { message, saveToSentItems: true } });
}

async function mailDelta(urlOrPath) {
  return graphRequest(urlOrPath, { headers: { Prefer: 'IdType="ImmutableId"' } });
}

module.exports = { config, graphRequest, sendMail, mailDelta };
