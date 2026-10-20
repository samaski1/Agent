const { EventEmitter } = require('events');

// A notification event is only a signal. Browsers fetch the records through
// the authenticated, workspace-scoped notifications endpoint.
const notificationEvents = new EventEmitter();

function publishNotificationChange(change) {
  notificationEvents.emit('change', change);
}

function publishCreatedAfterCommit(record, transaction) {
  const change = {
    kind: 'created',
    recipientId: record.recipientId || null,
    senderId: record.senderId || null,
    workspaceId: record.workspace_id || null,
    projectId: record.projectId || null
  };
  if (transaction) transaction.afterCommit(() => publishNotificationChange(change));
  else publishNotificationChange(change);
}

module.exports = { notificationEvents, publishNotificationChange, publishCreatedAfterCommit };
