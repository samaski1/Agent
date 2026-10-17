const expenseMigration = require('./20261020_expenses');

const VERSION = '20261021_expense_manager_routing';

// Refresh the approval guard for databases that already applied the original
// expense migration. The migration is idempotent on both supported dialects.
async function up(db, transaction = null) {
  if (db.getDialect() === 'postgres') await expenseMigration.up(db, transaction);
}

module.exports = { VERSION, up };
