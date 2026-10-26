const { DataTypes } = require('sequelize');
const { WorkspaceHoliday } = require('../models/index');

const VERSION = '20261028_billing_calendar';
const columns = [
  ['billing_terms', 'wbsCode', { type: DataTypes.STRING(40), allowNull: true }],
  ['billing_terms', 'costCenterCode', { type: DataTypes.STRING(40), allowNull: true }],
  ['billing_time_charges', 'wbsCode', { type: DataTypes.STRING(40), allowNull: true }],
  ['billing_documents', 'periodMonth', { type: DataTypes.STRING(7), allowNull: true }]
];

async function up(db, transaction = null) {
  const q = db.getQueryInterface();
  await WorkspaceHoliday.sync({ transaction });
  for (const [table, name, definition] of columns) {
    const existing = await q.describeTable(table, { transaction });
    if (!existing[name]) await q.addColumn(table, name, definition, { transaction });
  }
  if (db.getDialect() === 'postgres') {
    await db.query('ALTER TABLE public.workspace_holidays ENABLE ROW LEVEL SECURITY; REVOKE ALL PRIVILEGES ON TABLE public.workspace_holidays FROM PUBLIC, anon, authenticated;', { transaction });
  }
}

async function down(db, transaction = null) {
  const q = db.getQueryInterface();
  for (const [table, name] of [...columns].reverse()) {
    const existing = await q.describeTable(table, { transaction });
    if (existing[name]) await q.removeColumn(table, name, { transaction });
  }
  await q.dropTable('workspace_holidays', { transaction });
}

module.exports = { VERSION, up, down };
