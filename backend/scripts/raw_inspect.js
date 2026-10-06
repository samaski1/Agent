const { Sequelize } = require('sequelize');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const seq = new Sequelize(process.env.DATABASE_URL, {
  dialect: 'postgres',
  dialectOptions: { ssl: { require: true, rejectUnauthorized: true } },
  logging: false
});

async function inspect() {
  try {
    await seq.authenticate();
    console.log('✔ Connected to Supabase Postgres!');
    const [results] = await seq.query("SELECT table_name FROM information_schema.tables WHERE table_schema='public';");
    console.log('Raw results:', JSON.stringify(results));
  } catch (err) {
    console.error(err);
  } finally {
    await seq.close();
  }
}
inspect();
