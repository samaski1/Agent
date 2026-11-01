const assert = require('node:assert/strict');

const databaseUrl = process.env.DATABASE_URL || '';
let databaseName = '';
try { databaseName = decodeURIComponent(new URL(databaseUrl).pathname.slice(1)); } catch { /* checked below */ }
if (!/test/i.test(databaseName)) throw new Error('Use an isolated PostgreSQL database with "test" in its name.');
process.env.NODE_ENV = 'test';
process.env.USE_POSTGRES = 'true';
process.env.USE_LOCAL_DB = 'false';

const db = require('../config/database');
const migration = require('../migrations/20261106_employee_identity');

async function main() {
  if (db.getDialect() !== 'postgres') throw new Error('PostgreSQL test did not connect to PostgreSQL.');
  try {
    await db.query('CREATE TABLE IF NOT EXISTS public.users (id text PRIMARY KEY)');
    await db.query("INSERT INTO public.users (id) VALUES ('one'), ('two'), ('three') ON CONFLICT DO NOTHING");
    await db.transaction(transaction => migration.up(db, transaction));
    await db.transaction(transaction => migration.up(db, transaction));

    await db.query("UPDATE public.users SET employee_id = '00001' WHERE id = 'one'");
    const [[first]] = await db.query("SELECT employee_id FROM public.users WHERE id = 'one'");
    assert.equal(first.employee_id, '00001', 'leading zeroes are preserved');
    await assert.rejects(db.query("UPDATE public.users SET employee_id = '00002' WHERE id = 'one'"), /immutable/);
    await assert.rejects(db.query("UPDATE public.users SET employee_id = '00001' WHERE id = 'two'"), /unique|duplicate/i);
    await assert.rejects(db.query("UPDATE public.users SET employee_id = 'bad' WHERE id = 'two'"), /check constraint/i);

    const [a, b] = await Promise.allSettled([
      db.query("UPDATE public.users SET employee_id = '00003' WHERE id = 'two'"),
      db.query("UPDATE public.users SET employee_id = '00003' WHERE id = 'three'")
    ]);
    assert.equal([a, b].filter(result => result.status === 'fulfilled').length, 1,
      'concurrent assignment has one winner');
    assert.match(String([a, b].find(result => result.status === 'rejected').reason), /unique|duplicate/i);

    await db.query(`INSERT INTO public.employee_id_claims
      (id, user_id, employee_id, status, "createdAt", "updatedAt") VALUES
      ('claim-one', 'one', '00001', 'submitted', now(), now()),
      ('claim-two', 'two', '00001', 'submitted', now(), now())`);
    await assert.rejects(db.query(`INSERT INTO public.employee_id_claims
      (id, user_id, employee_id, status, "createdAt", "updatedAt") VALUES
      ('claim-again', 'two', '00004', 'submitted', now(), now())`), /unique|duplicate/i);
    await assert.rejects(db.query("UPDATE public.employee_id_claims SET employee_id = '00005' WHERE id = 'claim-two'"), /immutable/);
    await db.query("UPDATE public.employee_id_claims SET status = 'rejected' WHERE id = 'claim-two'");
    await db.query(`INSERT INTO public.employee_id_claims
      (id, user_id, employee_id, status, "createdAt", "updatedAt") VALUES
      ('claim-restart', 'two', '00004', 'submitted', now(), now())`);
    const [[security]] = await db.query(`SELECT c.relrowsecurity AS rls,
      has_table_privilege('anon', 'public.employee_id_claims', 'SELECT') AS anon_select,
      has_table_privilege('authenticated', 'public.employee_id_claims', 'SELECT') AS authenticated_select
      FROM pg_class c WHERE c.oid = 'public.employee_id_claims'::regclass`);
    assert.deepEqual(security, { rls: true, anon_select: false, authenticated_select: false });
    console.log('PostgreSQL employee identity migration checks passed.');
  } finally {
    await db.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
