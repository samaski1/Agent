const router = require('express').Router();
const { Op } = require('sequelize');
const { randomUUID } = require('crypto');
const { Notification, WorkspaceMember, Task } = require('../models/index');
const { verifyToken, requireRole } = require('../middleware/auth');
const { accessibleProjects, accessibleWorkspaceIds, requireProject, requireWorkspace } = require('../services/workspaceScope');
const { transaction } = require('../services/transactions');
const { publishNotificationChange } = require('../services/notificationEvents');
const serialize = (record, userId) => ({ ...record.toJSON(), read: record.read || record.senderId === userId || (record.readBy || []).includes(userId) });
router.use(verifyToken, async (req, res, next) => {
  try {
    const selectedWorkspaceId = req.query.workspaceId || null;
    if (selectedWorkspaceId) await requireWorkspace(req.user, selectedWorkspaceId);
    const projectIds = (await accessibleProjects(req.user))
      .filter(project => !selectedWorkspaceId || project.workspace_id === selectedWorkspaceId)
      .map(project => project.id);
    const workspaceIds = selectedWorkspaceId ? [selectedWorkspaceId] : await accessibleWorkspaceIds(req.user);
    req.notificationWhere = { [Op.and]: [
      { [Op.or]: [{ projectId: { [Op.in]: projectIds } }, { workspace_id: { [Op.in]: workspaceIds } }, { projectId: null, workspace_id: null, recipientId: req.user.id }] },
      { [Op.or]: [{ recipientId: null }, { recipientId: req.user.id }, { senderId: req.user.id }] }
    ] };
    next();
  } catch { res.status(503).json({ error: 'Unable to verify notification access.' }); }
});
router.get('/', async (req, res) => {
  try {
    const records = await Notification.findAll({ where: req.notificationWhere, order: [['createdAt','DESC']] });
    res.json(records.filter(record => !(record.dismissedBy || []).includes(req.user.id)).map(record => serialize(record, req.user.id)));
  } catch { res.status(500).json({ error: 'Unable to load notifications.' }); }
});
router.post('/', requireRole('Manager','PMO'), async (req, res) => {
  try {
    const { title, message = '', recipientId, taskId, projectId } = req.body;
    if (typeof title !== 'string' || !title.trim() || title.length > 200 || typeof message !== 'string' || message.length > 4000) return res.status(400).json({ error: 'Enter a title and message of at most 4000 characters.' });
    let workspaceId = req.body.workspace_id || null;
    if (projectId) workspaceId = (await requireProject(req.user, projectId)).workspace_id;
    else if (workspaceId) await requireWorkspace(req.user, workspaceId);
    else if (recipientId && recipientId !== req.user.id) return res.status(400).json({ error: 'Choose a workspace for this reminder.' });
    if (recipientId && workspaceId && !await WorkspaceMember.findOne({ where: { workspace_id: workspaceId, user_id: recipientId, status: 'active' } })) return res.status(400).json({ error: 'The recipient must be an active workspace member.' });
    if (taskId && !await Task.findOne({ where: { id: taskId, projectId } })) return res.status(400).json({ error: 'The task must belong to the selected project.' });
    const priority = req.body.priority || 'Medium';
    if (!['Low','Normal','Medium','High','Critical'].includes(priority)) return res.status(400).json({ error: 'Invalid priority.' });
    const record = await Notification.create({ id: 'notif_' + randomUUID(), type: req.body.type || 'system', title: title.trim(), message, workspace_id: workspaceId, projectId: projectId || null, taskId: taskId || null, timestamp: new Date().toISOString(), priority, recipientId: recipientId || (workspaceId ? null : req.user.id), senderId: req.user.id, senderName: req.user.name, navigateTo: typeof req.body.navigateTo === 'string' && req.body.navigateTo.startsWith('/') && !req.body.navigateTo.startsWith('//') ? req.body.navigateTo : '/notifications' });
    res.status(201).json(serialize(record, req.user.id));
  } catch (error) { res.status(error.status || 500).json({ error: error.status ? error.message : 'Unable to create notification.' }); }
});
router.put('/read-all', async (req, res) => {
  try {
    await transaction(async tx => {
      for (const record of await Notification.findAll({ where: req.notificationWhere, transaction: tx, lock: tx.LOCK.UPDATE })) await record.update({ readBy: [...new Set([...(record.readBy || []),req.user.id])] }, { transaction: tx });
    });
    publishNotificationChange({ kind: 'changed', recipientId: req.user.id });
    res.json({ success: true });
  } catch { res.status(500).json({ error: 'Unable to mark notifications read.' }); }
});
for (const operation of ['read','dismiss']) {
  const method = operation === 'read' ? 'put' : 'delete';
  router[method]('/:id' + (operation === 'read' ? '/read' : ''), async (req, res) => {
    try {
      const record = await transaction(async tx => {
        const record = await Notification.findOne({ where: { [Op.and]: [req.notificationWhere,{ id: req.params.id }] }, transaction: tx, lock: tx.LOCK.UPDATE });
        if (!record) return null;
        const key = operation === 'read' ? 'readBy' : 'dismissedBy';
        return record.update({ [key]: [...new Set([...(record[key] || []),req.user.id])] }, { transaction: tx });
      });
      if (!record) return res.status(404).json({ error: 'Notification not found.' });
      publishNotificationChange({ kind: 'changed', recipientId: req.user.id });
      res.json(operation === 'read' ? serialize(record, req.user.id) : { success: true });
    } catch { res.status(500).json({ error: 'Unable to update notification.' }); }
  });
}
module.exports = router;
