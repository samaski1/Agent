const { DataTypes } = require('sequelize');

const VERSION = '20261030_notification_workflows';
const columns = {
  category: { type: DataTypes.STRING, allowNull: false, defaultValue: 'update' },
  actionRequired: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
  resolvedAt: { type: DataTypes.DATE, allowNull: true },
  entityType: { type: DataTypes.STRING, allowNull: true },
  entityId: { type: DataTypes.STRING, allowNull: true }
};

async function up(db, transaction = null) {
  const query = db.getQueryInterface();
  const present = await query.describeTable('notifications', { transaction });
  for (const [name, definition] of Object.entries(columns)) {
    if (!present[name]) await query.addColumn('notifications', name, definition, { transaction });
  }
  await query.addIndex('notifications', ['recipientId', 'createdAt'], {
    name: 'notifications_recipient_created_idx', transaction
  }).catch(error => { if (!/already exists|duplicate/i.test(error.message)) throw error; });
  await query.addIndex('notifications', ['entityType', 'entityId'], {
    name: 'notifications_entity_idx', transaction
  }).catch(error => { if (!/already exists|duplicate/i.test(error.message)) throw error; });
}

async function down(db, transaction = null) {
  const query = db.getQueryInterface();
  for (const index of ['notifications_entity_idx', 'notifications_recipient_created_idx']) {
    await query.removeIndex('notifications', index, { transaction }).catch(error => { if (!/does not exist|unknown/i.test(error.message)) throw error; });
  }
  const present = await query.describeTable('notifications', { transaction });
  for (const name of Object.keys(columns).reverse()) {
    if (present[name]) await query.removeColumn('notifications', name, { transaction });
  }
}

module.exports = { VERSION, up, down };
