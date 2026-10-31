const { createHash } = require('crypto');

function hashInviteToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

module.exports = { hashInviteToken };
