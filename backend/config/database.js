const { Sequelize } = require('sequelize');
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const isTest = process.env.NODE_ENV === 'test';
const useLocalDb = process.env.USE_LOCAL_DB === 'true';
const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl && !isTest && !useLocalDb) {
  console.warn('[Database] DATABASE_URL is not set in your .env file! Using local SQLite database.');
}

const isPlaceholder = !databaseUrl || 
  databaseUrl.includes('[YOUR-PROJECT-REF]') || 
  databaseUrl.includes('[YOUR-PASSWORD]') || 
  databaseUrl.includes('<project_ref>') || 
  databaseUrl.includes('<db_password>') || 
  useLocalDb;

const sqlitePath = isTest ? ':memory:' : path.join(__dirname, '../database.sqlite');

if (isPlaceholder && !isTest) {
  const dbDir = path.dirname(sqlitePath);
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }
  console.log('\x1b[33m%s\x1b[0m', `[Database] Using local SQLite storage file: ${path.relative(process.cwd(), sqlitePath)}.`);
}

const sequelize = (isTest || isPlaceholder)
  ? new Sequelize({
      dialect: 'sqlite',
      storage: sqlitePath,
      logging: false
    })
  : new Sequelize(databaseUrl, {
      dialect: 'postgres',
      logging: false,
      dialectOptions: {
        connectionTimeoutMillis: 5000,
        ssl: databaseUrl && (databaseUrl.includes('supabase.co') || databaseUrl.includes('render.com') || databaseUrl.includes('aws') || databaseUrl.includes('elephantsql')) ? {
          require: true,
          rejectUnauthorized: false
        } : false
      },
      pool: {
        max: 10,
        min: 2,
        acquire: 10000,
        idle: 10000
      }
    });

module.exports = sequelize;
