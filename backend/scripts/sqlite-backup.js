const fs = require('fs');
const os = require('os');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const {
  config, loadKey, openDatabase, closeDatabase, createSnapshot, readArchive,
  restoreArchive, copyOffsite
} = require('../services/sqliteBackup');

async function main() {
  const command = process.argv[2];
  const settings = config();
  if (command === 'once') {
    if (process.env.USE_LOCAL_DB !== 'true') throw new Error('One-time SQLite backup requires USE_LOCAL_DB=true.');
    const source = await openDatabase(settings.sourcePath);
    try {
      const result = await createSnapshot(source, settings, await loadKey(settings.keyPath, true, settings.backupDir));
      if (settings.offsiteDir) await copyOffsite(result, settings);
      console.log(`Backup verified: ${result.latest} (${Object.keys(result.metadata.counts).length} tables).`);
      if (!settings.offsiteDir) console.log('Off-PC copy is not configured. Set PMO_BACKUP_OFFSITE_DIR to an absolute network or synced folder.');
    } finally { await closeDatabase(source); }
    return;
  }
  if (command === 'restore') {
    const archive = process.argv[3];
    const output = process.argv[4];
    if (!archive || !output) throw new Error('Usage: node scripts/sqlite-backup.js restore <archive.pmo-backup> <unused-output.sqlite>');
    if (path.resolve(output) === path.resolve(settings.sourcePath)) throw new Error('Restore output cannot be the live SQLite database.');
    const metadata = await restoreArchive(path.resolve(archive), path.resolve(output), settings.keyPath);
    console.log(`Restored and integrity-checked ${Object.keys(metadata.counts).length} tables to ${path.resolve(output)}.`);
    return;
  }
  if (command === 'verify') {
    const archive = path.resolve(process.argv[3] || path.join(settings.backupDir, 'latest.pmo-backup'));
    const tempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'pmo-restore-check-'));
    try {
      const metadata = await restoreArchive(archive, path.join(tempDir, 'verified.sqlite'), settings.keyPath);
      console.log(`Backup restore test passed: ${metadata.createdAt}, ${Object.keys(metadata.counts).length} tables, schema ${metadata.schemaHash}.`);
    } finally { await fs.promises.rm(tempDir, { recursive: true, force: true }); }
    return;
  }
  if (command === 'status') {
    const archive = path.resolve(process.argv[3] || path.join(settings.backupDir, 'latest.pmo-backup'));
    const { metadata } = await readArchive(archive, await loadKey(settings.keyPath, false));
    console.log(JSON.stringify({ archive, createdAt: metadata.createdAt, tables: Object.keys(metadata.counts).length, schemaHash: metadata.schemaHash, offsiteConfigured: Boolean(settings.offsiteDir) }, null, 2));
    return;
  }
  throw new Error('Usage: node scripts/sqlite-backup.js <once|verify|status|restore> [archive] [unused-output.sqlite]');
}

main().catch(error => { console.error('[PMO Backup] ' + error.message); process.exitCode = 1; });
