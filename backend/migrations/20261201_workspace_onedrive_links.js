const { WorkspaceOneDriveLink } = require('../models/index');

const VERSION = '20261201_workspace_onedrive_links';

async function up(db, transaction = null) {
  await WorkspaceOneDriveLink.sync({ transaction });
  if (db.getDialect() === 'postgres') {
    await db.query('ALTER TABLE public.workspace_onedrive_links ENABLE ROW LEVEL SECURITY; REVOKE ALL PRIVILEGES ON TABLE public.workspace_onedrive_links FROM PUBLIC, anon, authenticated;', { transaction });
  }
}

async function down(db, transaction = null) {
  await db.getQueryInterface().dropTable('workspace_onedrive_links', { transaction });
}

module.exports = { VERSION, up, down };
