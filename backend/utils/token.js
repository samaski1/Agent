const crypto = require('crypto');
const bcrypt = require('bcrypt');

const BCRYPT_ROUNDS = parseInt(process.env.BCRYPT_ROUNDS || '12', 10);

/**
 * Generate a cryptographically secure random raw token string.
 */
function generateToken() {
  return crypto.randomBytes(32).toString('hex');
}

/**
 * Hash raw token using bcrypt (12 rounds) for secure database storage.
 */
async function hashToken(token) {
  return await bcrypt.hash(token, BCRYPT_ROUNDS);
}

/**
 * Verify a raw token against its stored bcrypt hash.
 */
async function verifyToken(token, hash) {
  if (!token || !hash) return false;
  return await bcrypt.compare(token, hash);
}

module.exports = {
  generateToken,
  hashToken,
  verifyToken
};
