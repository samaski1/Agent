const path = require('path');
require('dotenv').config();
require('dotenv').config({ path: path.join(__dirname, '..', '.env.local') });

const { config } = require('../services/outlookGraph');
const personalSender = require('../services/outlookPersonal');

const settings = config();
const personal = personalSender.config();
if (personal.enabled) {
  const missing = [
    ['OUTLOOK_PERSONAL_TOKEN_KEY', personal.keyValid],
    ['Outlook account connection', personal.connected],
    ['OUTLOOK_WORKER_ENABLED', process.env.OUTLOOK_WORKER_ENABLED !== 'false'
      && (process.env.PMO_AUTOMATION_ENABLED !== 'false' || process.env.OUTLOOK_WORKER_ENABLED === 'true')],
    ['PUBLIC_APP_URL (a shared PMO address)', personal.fullDelivery || sharedAppOrigin()]
  ].filter(([, ready]) => !ready).map(([name]) => name);
  console.log(missing.length ? `Personal Outlook setup incomplete. Missing: ${missing.join(', ')}`
    : `Personal Outlook sender is connected in ${personal.fullDelivery ? 'alerts and report PDFs' : 'restricted'} mode. Verify a test send in Sent Items and the recipient inbox.`);
  if (personal.connected && !personal.fullDelivery && !sharedAppOrigin() && process.env.OUTLOOK_TASK_ASSIGNMENT_EMAILS === 'true') {
    console.log('Task assignment emails can send without a direct link; approval confirmations will wait for PUBLIC_APP_URL.');
  }
  if (missing.length) process.exitCode = 1;
  process.exit();
}
function sharedAppOrigin() {
  try {
    const url = new URL(process.env.PUBLIC_APP_URL || '');
    return ['https:', 'http:'].includes(url.protocol) && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  } catch { return false; }
}
const missing = [
  ['OUTLOOK_APPROVAL_ONLY', settings.approvalOnly],
  ['OUTLOOK_ENABLED', settings.enabled],
  ['OUTLOOK_TENANT_ID', Boolean(settings.tenantId)],
  ['OUTLOOK_CLIENT_ID', Boolean(settings.clientId)],
  ['OUTLOOK_CLIENT_SECRET', Boolean(settings.clientSecret)],
  ['OUTLOOK_PMO_MAILBOX', Boolean(settings.mailbox)],
  ['PUBLIC_APP_URL', Boolean(process.env.PUBLIC_APP_URL)]
].filter(([, ready]) => !ready).map(([name]) => name);

const warnings = [];
if (process.env.OUTLOOK_INTAKE_ENABLED === 'true') {
  warnings.push('Set OUTLOOK_INTAKE_ENABLED=false for the approval-only rollout.');
}

if (process.env.PUBLIC_APP_URL) {
  try {
    const origin = new URL(process.env.PUBLIC_APP_URL);
    if (!['https:', 'http:'].includes(origin.protocol)) {
      warnings.push('PUBLIC_APP_URL must be an HTTP or HTTPS application origin.');
    }
    if (['localhost', '127.0.0.1', '::1'].includes(origin.hostname)) {
      warnings.push('PUBLIC_APP_URL points to this computer; other recipients cannot open its sign-in link.');
    }
  } catch {
    warnings.push('PUBLIC_APP_URL is not a valid URL.');
  }
}

console.log(missing.length ? `Approval email setup incomplete. Missing: ${missing.join(', ')}`
  : 'Approval email settings are present. Exchange mailbox scope and inbox delivery still need external verification.');
for (const warning of warnings) console.log(`Warning: ${warning}`);
if (missing.length) process.exitCode = 1;
