// Older SQLite snapshots retained NOT NULL constraints from password-only users.
// Microsoft sign-in must be able to create a pending user without either field.
const sqlite3 = require('sqlite3');

const VERSION = '20261102_microsoft_pending_sqlite';

function open(path) {
  return new Promise((resolve, reject) => {
    const connection = new sqlite3.Database(path, error => error ? reject(error) : resolve(connection));
  });
}

function run(connection, method, sql, values = []) {
  return new Promise((resolve, reject) => {
    const complete = (error, result) => error ? reject(error) : resolve(result);
    if (method === 'exec') connection.exec(sql, complete);
    else connection[method](sql, values, complete);
  });
}

function quoteIdentifier(name) {
  return `"${String(name).replaceAll('"', '""')}"`;
}

function relaxColumn(sql, column) {
  const pattern = new RegExp(`([\x60"\\[]?${column}[\x60"\\]]?\\s+[A-Za-z]+(?:\\([^)]*\\))?)\\s+NOT NULL`, 'i');
  return sql.replace(pattern, '$1');
}

async function up(db) {
  if (db.getDialect() !== 'sqlite' || !db.options.storage || db.options.storage === ':memory:') return;

  const connection = await open(db.options.storage);
  let inTransaction = false;
  try {
    await run(connection, 'exec', 'PRAGMA busy_timeout = 10000');
    const columns = await run(connection, 'all', 'PRAGMA table_info(users)');
    const needsRole = columns.find(column => column.name === 'role')?.notnull === 1;
    const needsPassword = columns.find(column => column.name === 'password_hash')?.notnull === 1;
    if (!needsRole && !needsPassword) return;

    const table = await run(connection, 'get', "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'");
    const indices = await run(connection, 'all', "SELECT sql FROM sqlite_master WHERE type = 'index' AND tbl_name = 'users' AND sql IS NOT NULL");
    const dependencies = await run(connection, 'all', "SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL AND type IN ('trigger', 'view') AND sql LIKE '%users%'");
    if (!table?.sql) throw new Error('Cannot find the users table definition');

    let create = table.sql.replace(/^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:`users`|"users"|\[users\]|users)/i, 'CREATE TABLE "users_auth_rebuild"');
    if (needsRole) create = relaxColumn(create, 'role');
    if (needsPassword) create = relaxColumn(create, 'password_hash');
    if (!create.startsWith('CREATE TABLE "users_auth_rebuild"') || /(?:[`"\[]?role[`"\]]?|[`"\[]?password_hash[`"\]]?)\s+VARCHAR\(255\)\s+NOT NULL/i.test(create)) {
      throw new Error('Could not safely relax the legacy users table constraints');
    }

    await run(connection, 'exec', 'PRAGMA foreign_keys = OFF');
    await run(connection, 'exec', 'BEGIN IMMEDIATE');
    inTransaction = true;
    const before = await run(connection, 'get', 'SELECT count(*) AS count FROM users');
    for (const item of dependencies) await run(connection, 'exec', `DROP ${item.type.toUpperCase()} ${quoteIdentifier(item.name)}`);
    await run(connection, 'exec', create);
    await run(connection, 'exec', 'INSERT INTO users_auth_rebuild SELECT * FROM users');
    const copied = await run(connection, 'get', 'SELECT count(*) AS count FROM users_auth_rebuild');
    if (copied.count !== before.count) throw new Error('User row count changed during schema repair');
    await run(connection, 'exec', 'DROP TABLE users');
    await run(connection, 'exec', 'ALTER TABLE users_auth_rebuild RENAME TO users');
    for (const item of indices) await run(connection, 'exec', item.sql);
    for (const item of dependencies) await run(connection, 'exec', item.sql);
    const foreignKeyErrors = await run(connection, 'all', 'PRAGMA foreign_key_check');
    if (foreignKeyErrors.length) throw new Error('Foreign key validation failed after users table repair');
    await run(connection, 'exec', 'COMMIT');
    inTransaction = false;
  } catch (error) {
    if (inTransaction) await run(connection, 'exec', 'ROLLBACK');
    throw error;
  } finally {
    await run(connection, 'exec', 'PRAGMA foreign_keys = ON');
    await new Promise((resolve, reject) => connection.close(error => error ? reject(error) : resolve()));
  }
}

// Tightening these fields again would invalidate pending Microsoft accounts.
async function down() {}

module.exports = { VERSION, up, down };
