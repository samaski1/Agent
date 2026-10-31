process.env.NODE_ENV = 'test';
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const sqlite3 = require('sqlite3');
const { config, openDatabase, closeDatabase, loadKey, readArchive, restoreArchive, startSqliteBackup } = require('../services/sqliteBackup');

const run = (db, sql) => new Promise((resolve, reject) => db.run(sql, error => error ? reject(error) : resolve()));

async function main() {
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'pmo-backup-test-'));
  try {
    const sourcePath = path.join(dir, 'source.sqlite');
    const settings = config({ sourcePath, backupDir: path.join(dir, 'backups'), offsiteDir: path.join(dir, 'remote'), keyPath: path.join(dir, 'key'), schemaManifestPath: path.join(dir, 'schema.json'), intervalMs: 600000 });
    const writer = await openDatabase(sourcePath, sqlite3.OPEN_READWRITE | sqlite3.OPEN_CREATE);
    let backup;
    try {
      await run(writer, 'PRAGMA journal_mode = WAL');
      await run(writer, 'CREATE TABLE items (id INTEGER PRIMARY KEY, name TEXT NOT NULL)');
      await run(writer, "INSERT INTO items (name) VALUES ('first')");
      backup = await startSqliteBackup(settings);
      const first = await readArchive(path.join(settings.backupDir, 'latest.pmo-backup'), await loadKey(settings.keyPath, false));
      assert.equal(first.metadata.counts.items, 1);
      assert.ok(fs.existsSync(path.join(settings.offsiteDir, 'latest.pmo-backup')));
      await run(writer, "INSERT INTO items (name) VALUES ('second')");
      await backup.checkNow();
      const second = await readArchive(path.join(settings.backupDir, 'latest.pmo-backup'), await loadKey(settings.keyPath, false));
      assert.equal(second.metadata.counts.items, 2, 'another SQLite connection updates the stable backup file');
      assert.equal(second.metadata.schemaHash, first.metadata.schemaHash);
      const output = path.join(dir, 'restored.sqlite');
      await restoreArchive(path.join(settings.backupDir, 'latest.pmo-backup'), output, settings.keyPath);
      assert.ok(fs.existsSync(output));
      await assert.rejects(restoreArchive(path.join(settings.backupDir, 'latest.pmo-backup'), output, settings.keyPath), /already exists/);
      const corrupt = path.join(dir, 'corrupt.pmo-backup');
      const bytes = await fs.promises.readFile(path.join(settings.backupDir, 'latest.pmo-backup'));
      bytes[bytes.length - 1] ^= 1;
      await fs.promises.writeFile(corrupt, bytes);
      await assert.rejects(restoreArchive(corrupt, path.join(dir, 'corrupt.sqlite'), settings.keyPath));
      await run(writer, 'CREATE TABLE new_table (id INTEGER PRIMARY KEY)');
      await backup.checkNow();
      const schema = JSON.parse(await fs.promises.readFile(settings.schemaManifestPath, 'utf8'));
      assert.ok(schema.objects.some(item => item.name === 'new_table'), 'schema manifest updates after DDL');
    } finally {
      if (backup) await backup.stop();
      await closeDatabase(writer);
    }
    const missingKey = path.join(dir, 'missing-key');
    await assert.rejects(loadKey(missingKey, true, settings.backupDir), /original key/);
    assert.equal(fs.existsSync(missingKey), false);
    console.log('Encrypted SQLite backup, external copy, restore, tamper detection, and schema tracking passed.');
  } finally { await fs.promises.rm(dir, { recursive: true, force: true }); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
