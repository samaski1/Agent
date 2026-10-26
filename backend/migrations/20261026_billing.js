const { BillingTerms, BillingTimeCharge, BillingDocument, BilledSource, BillingEvent } = require('../models/index');

const VERSION = '20261026_billing';
const tables = ['billing_events', 'billed_sources', 'billing_documents', 'billing_time_charges', 'billing_terms'];

async function up(db, transaction = null) {
  for (const model of [BillingTerms, BillingTimeCharge, BillingDocument, BilledSource, BillingEvent]) await model.sync({ transaction });
  if (db.getDialect() === 'postgres') {
    for (const table of tables) await db.query(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY; REVOKE ALL PRIVILEGES ON TABLE public.${table} FROM PUBLIC, anon, authenticated;`, { transaction });
  }
}

async function down(db, transaction = null) {
  for (const table of tables) await db.getQueryInterface().dropTable(table, { transaction });
}

module.exports = { VERSION, up, down };
