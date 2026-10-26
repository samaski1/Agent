const { LeaveRequest, LeaveEvent, LeaveMonthPlan } = require('../models/index');

const VERSION = '20261027_leave_planning';
const tables = ['leave_month_plans', 'leave_events', 'leave_requests'];

async function up(db, transaction = null) {
  for (const model of [LeaveRequest, LeaveEvent, LeaveMonthPlan]) await model.sync({ transaction });
  if (db.getDialect() === 'postgres') {
    for (const table of tables) await db.query(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY; REVOKE ALL PRIVILEGES ON TABLE public.${table} FROM PUBLIC, anon, authenticated;`, { transaction });
  }
}

async function down(db, transaction = null) {
  for (const table of tables) await db.getQueryInterface().dropTable(table, { transaction });
}

module.exports = { VERSION, up, down };
