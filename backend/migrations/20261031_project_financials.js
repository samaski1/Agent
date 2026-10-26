const { DataTypes } = require('sequelize');

const VERSION = '20261031_project_financials';
async function up(db, transaction = null) {
  const query = db.getQueryInterface();
  const columns = await query.describeTable('billing_documents', { transaction });
  if (!columns.externalInvoiceTotalPaise) {
    await query.addColumn('billing_documents', 'externalInvoiceTotalPaise', { type: DataTypes.BIGINT, allowNull: true }, { transaction });
  }
  const { ExtraExpenditure, BillingPayment } = require('../models/index');
  await ExtraExpenditure.sync({ transaction });
  await BillingPayment.sync({ transaction });
  if (db.getDialect() === 'postgres') {
    for (const table of ['extra_expenditures', 'billing_payments']) {
      await db.query(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY; REVOKE ALL PRIVILEGES ON TABLE public.${table} FROM PUBLIC, anon, authenticated;`, { transaction });
    }
  }
}
async function down(db, transaction = null) {
  const query = db.getQueryInterface();
  await query.dropTable('billing_payments', { transaction });
  await query.dropTable('extra_expenditures', { transaction });
  const columns = await query.describeTable('billing_documents', { transaction });
  if (columns.externalInvoiceTotalPaise) await query.removeColumn('billing_documents', 'externalInvoiceTotalPaise', { transaction });
}
module.exports = { VERSION, up, down };
