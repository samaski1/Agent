const fs = require('fs');
const os = require('os');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const { config, openDatabase, closeDatabase, restoreArchive } = require('../services/sqliteBackup');
const { sourceTables, preflight, importIntoEmptyPostgres } = require('../services/sqliteToPostgres');

async function main() {
  const command = process.argv[2];
  if (!['plan', 'target-check', 'apply'].includes(command)) throw new Error('Usage: node scripts/sqlite-to-postgres.js <plan|target-check|apply> [archive.pmo-backup] [--confirm-target=database_name]');
  const settings = config();
  const archive = path.resolve(process.argv[3]?.startsWith('--') || !process.argv[3] ? path.join(settings.backupDir, 'latest.pmo-backup') : process.argv[3]);
  const tempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'pmo-postgres-import-'));
  let source;
  let target;
  try {
    const metadata = await restoreArchive(archive, path.join(tempDir, 'source.sqlite'), settings.keyPath);
    source = await openDatabase(path.join(tempDir, 'source.sqlite'));
    const tables = await sourceTables(source);
    if (command === 'plan') {
      console.log(JSON.stringify({ archive, createdAt: metadata.createdAt, schemaHash: metadata.schemaHash,
        tableCount: tables.length, rowCount: tables.reduce((sum, table) => sum + table.count, 0),
        receiptRows: tables.find(table => table.name === 'expense_receipts')?.count || 0,
        note: 'Restore and SQLite integrity checks passed. Run target-check against a migrated empty PostgreSQL database before applying.' }, null, 2));
      return;
    }
    if (!process.env.DATABASE_URL) throw new Error('Set DATABASE_URL to the target PostgreSQL database.');
    process.env.USE_LOCAL_DB = 'false';
    target = require('../config/database');
    if (target.getDialect() !== 'postgres') throw new Error('The target must be PostgreSQL.');
    await target.authenticate();
    const drift = await require('../services/schema').schemaDrift();
    if (drift.length) throw new Error('Target schema needs migrations: ' + drift.join('; '));
    const readiness = await preflight(source, target);
    const [identity] = await target.query('SELECT current_database() AS name');
    const targetName = identity[0].name;
    console.log(JSON.stringify({ targetDatabase: targetName, sourceTables: readiness.tables.length,
      sourceRows: readiness.tables.reduce((sum, table) => sum + table.count, 0),
      issues: readiness.issues, importOrder: readiness.order }, null, 2));
    if (readiness.issues.length) throw new Error('Resolve the preflight issues before importing. No data was written.');
    if (command === 'target-check') return;
    const confirmation = process.argv.find(arg => arg.startsWith('--confirm-target='))?.slice('--confirm-target='.length);
    if (!confirmation || confirmation !== targetName) throw new Error('Apply stopped. Pass --confirm-target=' + targetName + ' to acknowledge the exact empty target database.');
    const result = await importIntoEmptyPostgres(source, target, readiness);
    console.log(`Imported and counted ${result.rows} rows across ${result.tables} tables. Verify PMO login and workflows before switching app configuration.`);
  } finally {
    if (source) await closeDatabase(source);
    if (target) await target.close();
    await fs.promises.rm(tempDir, { recursive: true, force: true });
  }
}
main().catch(error => { console.error('[PMO PostgreSQL import] ' + error.message); process.exitCode = 1; });
