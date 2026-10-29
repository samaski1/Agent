const { Notification } = require('../models/index');
const { publishCreatedAfterCommit } = require('./notificationEvents');

// Sequelize runs afterCreate for findOrCreate on some database paths but not
// others. Disable that hook here and emit exactly one signal after insertion.
async function findOrCreateNotification(options) {
  const [record, created] = await Notification.findOrCreate({ ...options, hooks: false });
  if (created) {
    await require('./externalDelivery').queueNotification(record, options.transaction);
    publishCreatedAfterCommit(record, options.transaction);
  }
  return [record, created];
}

module.exports = { findOrCreateNotification };
