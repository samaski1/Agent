const { QueryTypes } = require('sequelize');
const { hashInviteToken } = require('../services/inviteTokens');

const VERSION = '20261105_workspace_invite_tokens';

async function up(db, transaction = null) {
  const rows = await db.query('SELECT id, token_hash FROM workspace_invites', { type: QueryTypes.SELECT, transaction });
  for (const row of rows) {
    if (/^[a-f0-9]{64}$/i.test(row.token_hash || '')) continue;
    await db.query('UPDATE workspace_invites SET token_hash = :digest WHERE id = :id', {
      replacements: { digest: hashInviteToken(row.token_hash), id: row.id }, transaction
    });
  }
}

// Hashing bearer tokens is intentionally irreversible.
async function down() {}

module.exports = { VERSION, up, down };
