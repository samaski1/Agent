const { Sequelize } = require('sequelize');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const isTest = process.env.NODE_ENV === 'test';
const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl && !isTest) {
  console.warn('[Database] DATABASE_URL is not set in your .env file! PostgreSQL features will fail until this is configured.');
}

const isPlaceholder = !databaseUrl || databaseUrl.includes('[YOUR-PROJECT-REF]') || databaseUrl.includes('[YOUR-PASSWORD]');

if (isPlaceholder && !isTest) {
  console.log('\x1b[33m%s\x1b[0m', '[Database] No active cloud DATABASE_URL. Using local SQLite storage file: backend/database.sqlite for testing.');
}

const sequelize = (isTest || isPlaceholder)
  ? new Sequelize({
      dialect: 'sqlite',
      storage: isTest ? ':memory:' : path.join(__dirname, '../database.sqlite'),
      logging: false
    })
  : new Sequelize(databaseUrl, {
      dialect: 'postgres',
      logging: false,
      dialectOptions: {
        ssl: databaseUrl && (databaseUrl.includes('supabase.co') || databaseUrl.includes('render.com') || databaseUrl.includes('aws') || databaseUrl.includes('elephantsql')) ? {
          require: true,
          rejectUnauthorized: false
        } : false
      },
      pool: {
        max: 10,
        min: 2,
        acquire: 30000,
        idle: 10000
      }
    });

module.exports = sequelize;
