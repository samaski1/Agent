const { randomUUID } = require('crypto');
const { Op } = require('sequelize');
const { Notification, User } = require('../models/index');
const { notifyRecipients } = require('./notifyRecipients');
const { publishNotificationChange } = require('./notificationEvents');

const categories = new Set(['action', 'decision', 'update', 'reminder']);

async function notifyWorkflow(options) {
  const category = categories.has(options.category) ? options.category : 'update';
  return notifyRecipients({ ...options, category, actionRequired: category === 'action' });
}

async function resolveWorkflowActions({ entityType, entityId, recipientIds = null, transaction = null }) {
  if (!entityType || !entityId) return 0;
  const where = { entityType, entityId, actionRequired: true, resolvedAt: null };
  if (recipientIds) where.recipientId = { [Op.in]: recipientIds };
  const records = await Notification.findAll({ where, attributes: ['id', 'recipientId'], transaction });
  if (!records.length) return 0;
  await Notification.update({ resolvedAt: new Date() }, { where: { id: { [Op.in]: records.map(item => item.id) } }, transaction });
  const send = () => { for (const recipientId of new Set(records.map(item => item.recipientId).filter(Boolean))) publishNotificationChange({ kind: 'changed', recipientId }); };
  if (transaction) transaction.afterCommit(send); else send();
  return records.length;
}

// Account requests exist before workspace membership, so they use a private admin inbox.
async function notifyAccessAdmins({ applicantId, applicantName, requestedRole, transaction = null }) {
  const admins = await User.findAll({ where: { role: 'access_admin', is_access_approver: true, status: 'active' }, attributes: ['id'], transaction });
  const created = [];
  for (const admin of admins) {
    if (admin.id === applicantId) continue;
    const record = await Notification.create({ id: 'notif_' + randomUUID(), type: 'account_request',
      title: 'Account request needs review', message: `${applicantName} requested ${requestedRole} access.`,
      recipientId: admin.id, priority: 'High', category: 'action', actionRequired: true,
      entityType: 'account_request', entityId: applicantId, navigateTo: '/admin/account-requests',
      timestamp: new Date().toISOString() }, { transaction });
    created.push(record);
  }
  return created;
}

async function notifyAccountDecision({ applicantId, decision, reason = '', approver, transaction = null }) {
  return Notification.create({ id: 'notif_' + randomUUID(), type: 'account_request',
    title: `Account request ${decision}`, message: reason || `Your account request was ${decision}.`,
    recipientId: applicantId, senderId: approver.id, senderName: approver.name,
    category: 'decision', priority: 'Normal', entityType: 'account_request', entityId: applicantId,
    navigateTo: '/', timestamp: new Date().toISOString() }, { transaction });
}

module.exports = { notifyWorkflow, resolveWorkflowActions, notifyAccessAdmins, notifyAccountDecision };
