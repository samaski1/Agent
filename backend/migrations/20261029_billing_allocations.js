const { BillingAllocation } = require('../models/index');
const VERSION = '20261029_billing_allocations';

async function up(db, transaction = null) {
  await BillingAllocation.sync({ transaction });
  if (db.getDialect() === 'postgres') {
    await db.query('ALTER TABLE public.billing_allocations ENABLE ROW LEVEL SECURITY; REVOKE ALL PRIVILEGES ON TABLE public.billing_allocations FROM PUBLIC, anon, authenticated;', { transaction });
  }
}

async function down(db, transaction = null) {
  await db.getQueryInterface().dropTable('billing_allocations', { transaction });
}

module.exports = { VERSION, up, down };
