const { createHash, randomUUID } = require('crypto');
const { Op } = require('sequelize');
const { Notification, Project, User, WorkspaceMember } = require('../models/index');
const { findOrCreateNotification } = require('./notificationDelivery');

// Create a separate, private inbox item for each active recipient. A stable
// eventKey makes retried workflow actions safe without suppressing later events.
async function notifyRecipients({ eventKey, type, title, message = '', recipientIds = [], projectId = null,
  workspaceId = null, taskId = null, sender = null, priority = 'Normal', navigateTo = '/notifications', transaction = null }) {
  const ids = [...new Set(recipientIds.filter(id => id && id !== sender?.id))];
  if (!ids.length) return [];
  const projectWorkspace = projectId
    ? (await Project.findByPk(projectId, { attributes: ['workspace_id'], transaction }))?.workspace_id
    : null;
  if (projectId && !projectWorkspace) throw new Error('The notification project no longer exists.');
  if (workspaceId && projectWorkspace && workspaceId !== projectWorkspace) throw new Error('Notification workspace does not match its project.');
  const workspace = workspaceId || projectWorkspace;
  if (!workspace) throw new Error('A notification requires a workspace.');
  const [targetPath, targetQuery = ''] = String(navigateTo || '/notifications').split('?');
  const targetParams = new URLSearchParams(targetQuery);
  if (targetPath !== '/notifications' && !targetParams.has('workspaceId')) targetParams.set('workspaceId', workspace);
  const target = targetPath + (targetParams.size ? '?' + targetParams.toString() : '');
  const [users, memberships] = await Promise.all([
    User.findAll({ where: { id: { [Op.in]: ids }, status: 'active' }, attributes: ['id'], transaction }),
    WorkspaceMember.findAll({ where: { workspace_id: workspace, user_id: { [Op.in]: ids }, status: 'active' }, attributes: ['user_id'], transaction })
  ]);
  const active = new Set(users.map(user => user.id));
  const members = new Set(memberships.map(member => member.user_id));
  const created = [];
  for (const recipientId of ids) {
    if (!active.has(recipientId) || !members.has(recipientId)) continue;
    const id = eventKey ? 'notif_' + createHash('sha256').update(`${eventKey}:${recipientId}`).digest('hex').slice(0, 32) : 'notif_' + randomUUID();
    const record = { id, type, title, message, recipientId, workspace_id: workspace, projectId, taskId,
      senderId: sender?.id || null, senderName: sender?.name || null, priority, navigateTo: target, timestamp: new Date().toISOString() };
    if (eventKey) {
      const [notification, inserted] = await findOrCreateNotification({ where: { id }, defaults: record, transaction });
      if (inserted) created.push(notification);
    } else created.push(await Notification.create(record, { transaction }));
  }
  return created;
}

module.exports = { notifyRecipients };
