const { Sequelize } = require('sequelize');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const isTest = process.env.NODE_ENV === 'test';
const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl && !isTest) {
  console.warn('[Database] DATABASE_URL is not set in your .env file! PostgreSQL features will fail until this is configured.');
}

const sequelize = isTest
  ? new Sequelize('sqlite::memory:', { logging: false })
  : new Sequelize(databaseUrl || 'postgres://localhost:5432/postgres', {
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
