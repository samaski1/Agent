const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const sqlite3 = require('sqlite3');
const migration = require('../migrations/20261102_microsoft_pending_sqlite');

const file = path.join(os.tmpdir(), `pmo-auth-schema-${process.pid}.sqlite`);
const connection = new sqlite3.Database(file);
const exec = sql => new Promise((resolve, reject) => connection.exec(sql, error => error ? reject(error) : resolve()));
const all = sql => new Promise((resolve, reject) => connection.all(sql, (error, rows) => error ? reject(error) : resolve(rows)));

(async () => {
  try {
    await exec(`
      CREATE TABLE users (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL, role TEXT NOT NULL, status TEXT NOT NULL);
      CREATE TABLE assignments (id TEXT PRIMARY KEY, user_id TEXT REFERENCES users(id));
      CREATE UNIQUE INDEX users_active_approver_idx ON users(role) WHERE role = 'access_admin';
      CREATE TRIGGER assignments_user_guard BEFORE INSERT ON assignments
        BEGIN SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM users WHERE id = NEW.user_id)
          THEN RAISE(ABORT, 'Unknown user') END; END;
      INSERT INTO users VALUES ('existing', 'Existing', 'existing@example.invalid', 'hash', 'user', 'active');
      INSERT INTO assignments VALUES ('assignment', 'existing');
    `);
    const db = { getDialect: () => 'sqlite', options: { storage: file } };
    await migration.up(db);
    await migration.up(db);
    await exec("INSERT INTO users (id, name, email, password_hash, role, status) VALUES ('pending', 'Pending', 'pending@example.invalid', NULL, NULL, 'pending')");
    assert.equal((await all('SELECT count(*) AS count FROM users'))[0].count, 2);
    assert.equal((await all('SELECT count(*) AS count FROM assignments'))[0].count, 1);
    assert.equal((await all('PRAGMA foreign_key_check')).length, 0);
    assert.equal((await all("SELECT count(*) AS count FROM sqlite_master WHERE name = 'assignments_user_guard'"))[0].count, 1);
    assert.equal((await all("SELECT count(*) AS count FROM sqlite_master WHERE name = 'users_active_approver_idx'"))[0].count, 1);
    console.log('Legacy SQLite Microsoft account migration passed.');
  } finally {
    await new Promise(resolve => connection.close(resolve));
    fs.rmSync(file, { force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
