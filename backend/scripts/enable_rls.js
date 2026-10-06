// Kept for compatibility with old setup commands. Uses the reviewed migration.
const { migrate } = require('./migrate');
const db = require('../config/database');
migrate().then(() => console.log('RLS enabled and browser table grants revoked.')).catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => db.close());
