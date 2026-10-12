const crypto = require('crypto');
const { AuditLogRecord } = require('../models/index');

/**
 * Clean metadata to ensure no sensitive credentials are ever stored.
 * Enforces JSON size cap of 2 KB (2048 bytes).
 */
function sanitizeMetadata(meta) {
  if (!meta || typeof meta !== 'object') return null;

  const sensitiveKeys = new Set([
    'token', 'access_token', 'id_token', 'refresh_token', 'token_hash',
    'code', 'code_verifier', 'verifier', 'client_secret', 'secret',
    'cookie', 'cookies', 'session_id', 'sessionid', 'password', 'password_hash'
  ]);

  const sanitized = {};
  for (const [key, val] of Object.entries(meta)) {
    if (sensitiveKeys.has(key.toLowerCase())) continue;
    sanitized[key] = val;
  }

  const jsonStr = JSON.stringify(sanitized);
  if (Buffer.byteLength(jsonStr, 'utf8') > 2048) {
    // Truncate or cap if exceeds 2 KB
    return { truncated: true, summary: jsonStr.substring(0, 1000) };
  }

  return sanitized;
}

async function recordAudit({
  actor = 'system',
  user_id = null,
  event,
  result = 'success',
  reason_code = null,
  request_id = null,
  metadata = null,
  transaction = null,
  strict = false
}) {
  try {
    const id = 'aud_' + crypto.randomUUID();
    const cleanMeta = sanitizeMetadata(metadata);

    await AuditLogRecord.create({
      id,
      occurred_at: new Date(),
      actor: String(actor),
      user_id: user_id ? String(user_id) : null,
      event: String(event),
      result: String(result),
      reason_code: reason_code ? String(reason_code) : null,
      request_id: request_id ? String(request_id) : null,
      metadata: cleanMeta
    }, { transaction });
  } catch (err) {
    console.error('[Audit] Failed to record audit log:', err.message);
    if (strict) throw err;
  }
}

module.exports = {
  recordAudit,
  sanitizeMetadata
};
