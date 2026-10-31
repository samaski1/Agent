const assert = require('assert');
const sqlite3 = require('sqlite3');
const { openDatabase, closeDatabase } = require('../services/sqliteBackup');
const { importOrder, preflight, importIntoEmptyPostgres } = require('../services/sqliteToPostgres');

function run(db, sql) {
  return new Promise((resolve, reject) => db.run(sql, error => error ? reject(error) : resolve()));
}

async function main() {
  assert.deepStrictEqual(importOrder(
    [{ name: 'child' }, { name: 'parent' }], [{ child: 'child', parent: 'parent' }]
  ), ['parent', 'child']);
  assert.throws(() => importOrder(
    [{ name: 'a' }, { name: 'b' }], [{ child: 'a', parent: 'b' }, { child: 'b', parent: 'a' }]
  ), /cycle/);

  const source = await openDatabase(':memory:', sqlite3.OPEN_READWRITE | sqlite3.OPEN_CREATE);
  try {
    await run(source, 'CREATE TABLE projects (id TEXT PRIMARY KEY, name TEXT)');
    await run(source, "INSERT INTO projects VALUES ('not-a-uuid', 'Sample')");
    let writes = 0;
    let lateTargetRows = 0;
    let rolledBack = false;
    const target = {
      async query(sql) {
        if (sql.includes('information_schema.columns')) return [
          { table: 'projects', name: 'id', type: 'uuid', nullable: 'NO', default_value: null, identity: 'NO' },
          { table: 'projects', name: 'name', type: 'text', nullable: 'YES', default_value: null, identity: 'NO' },
          { table: 'target_only', name: 'id', type: 'int4', nullable: 'NO', default_value: null, identity: 'NO' }
        ];
        if (sql.includes('pg_constraint')) return [];
        if (sql.startsWith('SELECT COUNT(*)')) {
          if (sql.includes('target_only')) return [{ count: 1 }];
          return [{ count: lateTargetRows }];
        }
        if (sql.startsWith('INSERT')) writes++;
        return [];
      },
      async transaction() { return { commit: async () => {}, rollback: async () => { rolledBack = true; } }; }
    };
    const blocked = await preflight(source, target);
    assert(blocked.issues.some(issue => issue.includes('target-only table contains 1 rows')));
    assert(blocked.issues.some(issue => issue.includes('not PostgreSQL UUIDs')));
    assert.strictEqual(writes, 0);
    await assert.rejects(importIntoEmptyPostgres(source, target, blocked), /preflight failed/);
    assert.strictEqual(writes, 0);

    await run(source, "UPDATE projects SET id = '550e8400-e29b-41d4-a716-446655440000'");
    const emptyTarget = { ...target, async query(sql) {
      if (sql.includes('target_only') && sql.startsWith('SELECT COUNT(*)')) return [{ count: 0 }];
      return target.query(sql);
    } };
    const ready = await preflight(source, emptyTarget);
    assert.deepStrictEqual(ready.issues, []);
    lateTargetRows = 1;
    await assert.rejects(importIntoEmptyPostgres(source, emptyTarget, ready), /received data after preflight/);
    assert.strictEqual(writes, 0);
    assert(rolledBack);
  } finally { await closeDatabase(source); }
  console.log('SQLite to PostgreSQL import safeguards passed.');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
