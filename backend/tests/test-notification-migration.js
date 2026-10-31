process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = '';
const assert = require('node:assert/strict');
const models = require('../models/index');
const migration = require('../migrations/20261030_notification_workflows');
const { schemaDrift } = require('../services/schema');

async function main() {
  const db = models.sequelize;
  try {
    await db.sync({ force: true });
    const query = db.getQueryInterface();
    for (const field of ['category', 'actionRequired', 'resolvedAt', 'entityType', 'entityId']) {
      await query.removeColumn('notifications', field);
    }
    await migration.up(db);
    await migration.up(db);
    const columns = await query.describeTable('notifications');
    for (const field of ['category', 'actionRequired', 'resolvedAt', 'entityType', 'entityId']) assert.ok(columns[field], `${field} was migrated`);
    assert.deepEqual(await schemaDrift(), []);
    console.log('Notification columns migrate safely from the earlier schema.');
  } finally { await db.close(); }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
