const { Notification } = require('../models/index');
const { publishCreatedAfterCommit } = require('./notificationEvents');

// Sequelize findOrCreate does not run afterCreate hooks in the SQLite path used
// by PMO automation. Signal the newly inserted row after its transaction commits.
async function findOrCreateNotification(options) {
  const [record, created] = await Notification.findOrCreate(options);
  if (created) publishCreatedAfterCommit(record, options.transaction);
  return [record, created];
}

module.exports = { findOrCreateNotification };
