const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const sqlite3 = require('sqlite3');

const MAGIC = Buffer.from('PMOBKUP1');
const DEFAULT_INTERVAL_MS = 2000;
const DEFAULT_RETENTION_DAYS = 14;

function config(overrides = {}) {
  const backendDir = path.resolve(__dirname, '..');
  return {
    sourcePath: overrides.sourcePath || path.resolve(backendDir, process.env.LOCAL_DB_PATH || 'database.sqlite'),
    backupDir: overrides.backupDir || process.env.PMO_BACKUP_DIR || path.join(backendDir, 'backups'),
    offsiteDir: overrides.offsiteDir ?? process.env.PMO_BACKUP_OFFSITE_DIR ?? '',
    keyPath: overrides.keyPath || process.env.PMO_BACKUP_KEY_FILE || path.join(backendDir, '.backup.key'),
    schemaManifestPath: overrides.schemaManifestPath || process.env.PMO_BACKUP_SCHEMA_MANIFEST_PATH || path.join(backendDir, 'schema', 'sqlite-schema.json'),
    intervalMs: overrides.intervalMs || Number(process.env.PMO_BACKUP_INTERVAL_MS) || DEFAULT_INTERVAL_MS,
    retentionDays: overrides.retentionDays || Number(process.env.PMO_BACKUP_RETENTION_DAYS) || DEFAULT_RETENTION_DAYS
  };
}

async function loadKey(keyPath, createIfMissing = true, backupDir = null) {
  if (!createIfMissing && !fs.existsSync(keyPath)) throw new Error('PMO backup key is missing: ' + keyPath);
  if (createIfMissing && backupDir && !fs.existsSync(keyPath) && fs.existsSync(path.join(backupDir, 'latest.pmo-backup'))) {
    throw new Error('PMO backup key is missing, but an existing archive is present. Restore the original key before creating another backup.');
  }
  await fs.promises.mkdir(path.dirname(keyPath), { recursive: true });
  if (createIfMissing) {
    try {
      await fs.promises.writeFile(keyPath, crypto.randomBytes(32).toString('base64') + '\n', { flag: 'wx', mode: 0o600 });
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
  const key = Buffer.from((await fs.promises.readFile(keyPath, 'utf8')).trim(), 'base64');
  if (key.length !== 32) throw new Error('The PMO backup key must contain 32 base64-encoded bytes.');
  return key;
}

function openDatabase(filename, mode = sqlite3.OPEN_READONLY) {
  return new Promise((resolve, reject) => {
    const db = new sqlite3.Database(filename, mode, error => error ? reject(error) : resolve(db));
  });
}
function closeDatabase(db) {
  return new Promise((resolve, reject) => db.close(error => error ? reject(error) : resolve()));
}
function get(db, sql) {
  return new Promise((resolve, reject) => db.get(sql, (error, row) => error ? reject(error) : resolve(row)));
}
function all(db, sql) {
  return new Promise((resolve, reject) => db.all(sql, (error, rows) => error ? reject(error) : resolve(rows)));
}
function backupDatabase(db, filename) {
  return new Promise((resolve, reject) => {
    const backup = db.backup(filename);
    backup.step(-1, error => backup.finish(finishError => error || finishError ? reject(error || finishError) : resolve()));
  });
}

async function inspectDatabase(db) {
  const integrity = await get(db, 'PRAGMA integrity_check');
  if (integrity?.integrity_check !== 'ok') throw new Error('SQLite integrity check failed: ' + integrity?.integrity_check);
  const objects = await all(db, "SELECT type, name, tbl_name AS tableName, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type, name");
  const tables = objects.filter(item => item.type === 'table').map(item => item.name);
  const counts = {};
  for (const name of tables) counts[name] = (await get(db, `SELECT COUNT(*) AS count FROM "${name.replaceAll('"', '""')}"`)).count;
  return { schemaHash: crypto.createHash('sha256').update(JSON.stringify(objects)).digest('hex'), objects, counts };
}

function encrypt(data, key) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([MAGIC, iv, cipher.getAuthTag(), encrypted]);
}
function decrypt(data, key) {
  if (data.length < 36 || !data.subarray(0, 8).equals(MAGIC)) throw new Error('Invalid PMO backup format.');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, data.subarray(8, 20));
  decipher.setAuthTag(data.subarray(20, 36));
  return Buffer.concat([decipher.update(data.subarray(36)), decipher.final()]);
}
async function atomicWrite(filename, data) {
  await fs.promises.mkdir(path.dirname(filename), { recursive: true });
  const temporary = `${filename}.${process.pid}.${crypto.randomUUID()}.tmp`;
  try {
    await fs.promises.writeFile(temporary, data, { flag: 'wx', mode: 0o600 });
    await fs.promises.rename(temporary, filename);
  } finally {
    await fs.promises.rm(temporary, { force: true }).catch(() => {});
  }
}

async function createSnapshot(sourceDb, settings, key) {
  const tempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'pmo-sqlite-backup-'));
  const tempDb = path.join(tempDir, 'snapshot.sqlite');
  try {
    await backupDatabase(sourceDb, tempDb);
    const snapshot = await openDatabase(tempDb);
    let details;
    try { details = await inspectDatabase(snapshot); }
    finally { await closeDatabase(snapshot); }
    const bytes = await fs.promises.readFile(tempDb);
    const metadata = {
      format: 1, createdAt: new Date().toISOString(), source: path.basename(settings.sourcePath),
      databaseSha256: crypto.createHash('sha256').update(bytes).digest('hex'),
      schemaHash: details.schemaHash, counts: details.counts
    };
    const schemaManifest = JSON.stringify({ format: 1, schemaHash: details.schemaHash, objects: details.objects }, null, 2) + '\n';
    const previousManifest = await fs.promises.readFile(settings.schemaManifestPath, 'utf8').catch(error => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    if (previousManifest !== schemaManifest) await atomicWrite(settings.schemaManifestPath, schemaManifest);
    const header = Buffer.from(JSON.stringify(metadata));
    const headerLength = Buffer.alloc(4);
    headerLength.writeUInt32BE(header.length);
    const archive = encrypt(Buffer.concat([headerLength, header, bytes]), key);
    const latest = path.join(settings.backupDir, 'latest.pmo-backup');
    await atomicWrite(latest, archive);
    const daily = path.join(settings.backupDir, 'daily-' + metadata.createdAt.slice(0, 10) + '.pmo-backup');
    try { await fs.promises.copyFile(latest, daily, fs.constants.COPYFILE_EXCL); }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
    await pruneDaily(settings.backupDir, settings.retentionDays);
    return { metadata, latest, daily };
  } finally {
    await fs.promises.rm(tempDir, { recursive: true, force: true });
  }
}

async function pruneDaily(directory, retentionDays) {
  const oldest = Date.now() - retentionDays * 86400000;
  for (const name of await fs.promises.readdir(directory)) {
    const date = /^daily-(\d{4}-\d{2}-\d{2})\.pmo-backup$/.exec(name)?.[1];
    if (date && Date.parse(date + 'T00:00:00Z') < oldest) await fs.promises.rm(path.join(directory, name));
  }
}

async function copyOffsite(snapshot, settings) {
  if (!settings.offsiteDir) return false;
  if (!path.isAbsolute(settings.offsiteDir)) throw new Error('Offsite backup directory must be an absolute path.');
  if (path.resolve(settings.offsiteDir) === path.resolve(settings.backupDir)) throw new Error('Offsite backup directory must differ from the local backup directory.');
  await atomicWrite(path.join(settings.offsiteDir, 'latest.pmo-backup'), await fs.promises.readFile(snapshot.latest));
  const daily = path.join(settings.offsiteDir, path.basename(snapshot.daily));
  await atomicWrite(daily, await fs.promises.readFile(snapshot.daily));
  return true;
}

async function readArchive(filename, key) {
  const plain = decrypt(await fs.promises.readFile(filename), key);
  const length = plain.readUInt32BE(0);
  if (length < 2 || length > plain.length - 4) throw new Error('Invalid PMO backup metadata.');
  const metadata = JSON.parse(plain.subarray(4, 4 + length).toString('utf8'));
  const database = plain.subarray(4 + length);
  if (metadata.databaseSha256 !== crypto.createHash('sha256').update(database).digest('hex')) throw new Error('PMO backup checksum mismatch.');
  return { metadata, database };
}

async function restoreArchive(filename, output, keyPath) {
  if (fs.existsSync(output)) throw new Error('Restore target already exists; choose an unused path.');
  const { metadata, database } = await readArchive(filename, await loadKey(keyPath, false));
  const temp = `${output}.${process.pid}.tmp`;
  try {
    await fs.promises.mkdir(path.dirname(output), { recursive: true });
    await fs.promises.writeFile(temp, database, { flag: 'wx', mode: 0o600 });
    const restored = await openDatabase(temp);
    try {
      const details = await inspectDatabase(restored);
      if (details.schemaHash !== metadata.schemaHash || JSON.stringify(details.counts) !== JSON.stringify(metadata.counts)) throw new Error('Restored schema or row counts do not match the backup.');
    } finally { await closeDatabase(restored); }
    await fs.promises.rename(temp, output);
    return metadata;
  } finally {
    await fs.promises.rm(temp, { force: true }).catch(() => {});
  }
}

async function startSqliteBackup(overrides = {}) {
  const settings = config(overrides);
  if (!fs.existsSync(settings.sourcePath)) throw new Error('SQLite source database does not exist: ' + settings.sourcePath);
  const key = await loadKey(settings.keyPath, true, settings.backupDir);
  const sourceDb = await openDatabase(settings.sourcePath);
  let lastVersion = null;
  let latest = null;
  let copiedVersion = null;
  let busy = false;
  let closed = false;
  let timer = null;
  async function checkNow(throwOnError = false) {
    if (closed || busy) return;
    busy = true;
    try {
      const version = (await get(sourceDb, 'PRAGMA data_version')).data_version;
      if (lastVersion !== version) {
        latest = await createSnapshot(sourceDb, settings, key);
        lastVersion = version;
        console.log(`[PMO Backup] Refreshed encrypted SQLite snapshot (${latest.metadata.createdAt}).`);
      }
      if (latest && settings.offsiteDir && copiedVersion !== lastVersion) {
        try {
          await copyOffsite(latest, settings);
          copiedVersion = lastVersion;
        } catch (error) {
          console.error('[PMO Backup] Off-PC copy failed; local encrypted backup remains available: ' + error.message);
        }
      }
    } catch (error) {
      if (throwOnError) throw error;
      console.error('[PMO Backup] ' + error.message);
    }
    finally { busy = false; }
  }
  try { await checkNow(true); }
  catch (error) { await closeDatabase(sourceDb); throw error; }
  timer = setInterval(checkNow, Math.max(500, settings.intervalMs));
  timer.unref?.();
  return {
    checkNow,
    notifyWrite() { setTimeout(checkNow, 100).unref?.(); },
    async stop() { closed = true; clearInterval(timer); while (busy) await new Promise(resolve => setTimeout(resolve, 20)); await closeDatabase(sourceDb); },
    settings
  };
}

module.exports = { config, loadKey, openDatabase, closeDatabase, get, all, inspectDatabase, createSnapshot, copyOffsite, readArchive, restoreArchive, startSqliteBackup };
