const { Sequelize } = require('sequelize');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const isTest = process.env.NODE_ENV === 'test';
const useLocalDb = process.env.USE_LOCAL_DB === 'true';
const databaseUrl = process.env.DATABASE_URL;
const databaseHost = databaseUrl ? new URL(databaseUrl).hostname : '';
const supabaseHost = databaseHost.endsWith('.supabase.com') || databaseHost.endsWith('.supabase.co');
const caFile = process.env.DB_SSL_CA_FILE || (supabaseHost ? path.join(__dirname, '../certs/prod-ca-2021.crt') : null);

if (!databaseUrl && !isTest && !useLocalDb) {
  throw new Error('DATABASE_URL is required. Set USE_LOCAL_DB=true only for an explicit local database.');
}

if (!isTest && !useLocalDb && /YOUR_|\[YOUR|<project_ref>|<db_password>/.test(databaseUrl)) throw new Error('Replace the DATABASE_URL placeholder with private database configuration.');
const isPlaceholder = useLocalDb;

const sqlitePath = isTest
  ? (process.env.PMO_TEST_DB_PATH || ':memory:')
  : (process.env.LOCAL_DB_PATH
      ? path.resolve(__dirname, '..', process.env.LOCAL_DB_PATH)
      : path.join(__dirname, '../database.sqlite'));

if (isPlaceholder && !isTest) {
  const dbDir = path.dirname(sqlitePath);
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }
  console.log('\x1b[33m%s\x1b[0m', `[Database] Using local SQLite storage file: ${path.relative(process.cwd(), sqlitePath)}.`);
}

const usePostgres = Boolean(databaseUrl && !useLocalDb && (!isTest || process.env.USE_POSTGRES === 'true'));

const sequelize = !usePostgres
  ? new Sequelize({
      dialect: 'sqlite',
      storage: sqlitePath,
      logging: false
    })
  : new Sequelize(databaseUrl, {
      dialect: 'postgres',
      logging: false,
      dialectOptions: {
        connectionTimeoutMillis: 15000,
        ssl: databaseUrl && (databaseUrl.includes('supabase.co') || databaseUrl.includes('render.com') || databaseUrl.includes('aws') || databaseUrl.includes('elephantsql')) ? {
          require: true,
          rejectUnauthorized: true,
          ...(caFile ? { ca: fs.readFileSync(caFile, 'utf8') } : {}),
          minVersion: 'TLSv1.2',
          servername: databaseHost
        } : false
      },
      pool: {
        max: 10,
        min: 0,
        acquire: 30000,
        idle: 10000,
        evict: 10000
      }
    });

if (!usePostgres) {
  // Sequelize opens a separate SQLite connection for each transaction. Apply
  // the wait period to every connection, including those opened after startup.
  const manager = sequelize.connectionManager;
  const getConnection = manager.getConnection.bind(manager);
  const configured = new WeakSet();
  manager.getConnection = async options => {
    const connection = await getConnection(options);
    if (!configured.has(connection)) {
      connection.configure('busyTimeout', 10000);
      configured.add(connection);
    }
    return connection;
  };
}

module.exports = sequelize;
