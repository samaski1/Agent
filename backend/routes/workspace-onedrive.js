const router = require('express').Router();
const { Workspace, WorkspaceMember, WorkspaceOneDriveLink } = require('../models/index');
const { verifyToken } = require('../middleware/auth');
const { httpError, normRole } = require('../services/workspaceScope');
const { transaction } = require('../services/transactions');

const path = '/:workspaceId/onedrive-links';
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const workHost = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.sharepoint\.com$/;
const show = ({ id, title, url }) => ({ id, title, url });

async function scope(req, tx = null) {
  const role = normRole(req.user.role);
  const workspaceId = req.params.workspaceId;
  if (req.user.status !== 'active' || !['pmo', 'manager', 'leadership', 'user'].includes(role)) {
    throw httpError(403, 'Workspace membership is required to view OneDrive links.');
  }
  if (!uuid.test(workspaceId)) throw httpError(404, 'Workspace not found.');
  const options = tx ? { transaction: tx, lock: tx.LOCK.UPDATE } : {};
  const workspace = await Workspace.findByPk(workspaceId, options);
  if (workspace?.status !== 'active') throw httpError(404, 'Workspace not found.');
  const member = await WorkspaceMember.findOne({ where: { workspace_id: workspace.id, user_id: req.user.id, status: 'active' }, ...options });
  if (!member) throw httpError(403, 'Workspace membership is required to view OneDrive links.');
  const canManage = ['pmo', 'manager'].includes(role);
  if (tx && !canManage) throw httpError(403, 'Only PMO and Managers can change OneDrive links.');
  return { workspace_id: workspace.id, canManage };
}

function linkFields(body) {
  const title = typeof body?.title === 'string' ? body.title.trim() : '';
  if (!title || title.length > 120 || title.includes('\0')) throw httpError(400, 'Enter a title of 1 to 120 characters.');
  const url = typeof body?.url === 'string' ? body.url.trim() : '';
  const invalidLink = () => httpError(400, 'Enter an HTTPS sharing link copied from OneDrive or SharePoint.');
  if (url.length > 4096 || !/^https:\/\//i.test(url) || [...url].some(char => /\s/.test(char) || char.charCodeAt(0) < 32 || char === '\\')) {
    throw invalidLink();
  }
  let parsed;
  try { parsed = new URL(url); } catch { throw invalidLink(); }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port
    || (!['1drv.ms', 'onedrive.live.com'].includes(parsed.hostname) && !workHost.test(parsed.hostname))) {
    throw invalidLink();
  }
  return { title, url };
}

const route = handler => [verifyToken, async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try { await handler(req, res); }
  catch (error) {
    if (!error.status) console.error('[Workspace OneDrive]', error.name);
    res.status(error.status || 500).json({ error: error.status ? error.message : 'Unable to update or load OneDrive links. Try again.' });
  }
}];

router.get(path, ...route(async (req, res) => {
  const { workspace_id, canManage } = await scope(req);
  const links = await WorkspaceOneDriveLink.findAll({ where: { workspace_id }, order: [['createdAt', 'DESC'], ['id', 'ASC']] });
  res.json({ canManage, links: links.map(show) });
}));

async function findLink(req, workspace_id, tx) {
  if (!uuid.test(req.params.linkId)) throw httpError(404, 'OneDrive link not found.');
  const link = await WorkspaceOneDriveLink.findOne({ where: { id: req.params.linkId, workspace_id }, transaction: tx, lock: tx.LOCK.UPDATE });
  if (!link) throw httpError(404, 'OneDrive link not found.');
  return link;
}

router.post(path, ...route(async (req, res) => {
  const link = await transaction(async tx => {
    const { workspace_id } = await scope(req, tx);
    return WorkspaceOneDriveLink.create({ workspace_id, ...linkFields(req.body) }, { transaction: tx });
  });
  res.status(201).json(show(link));
}));

router.patch(path + '/:linkId', ...route(async (req, res) => {
  const link = await transaction(async tx => {
    const { workspace_id } = await scope(req, tx);
    const record = await findLink(req, workspace_id, tx);
    return record.update(linkFields(req.body), { transaction: tx });
  });
  res.json(show(link));
}));

router.delete(path + '/:linkId', ...route(async (req, res) => {
  await transaction(async tx => {
    const { workspace_id } = await scope(req, tx);
    const link = await findLink(req, workspace_id, tx);
    await link.destroy({ transaction: tx });
  });
  res.status(204).end();
}));

module.exports = router;
