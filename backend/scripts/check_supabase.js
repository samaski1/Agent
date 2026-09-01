const { Sequelize } = require('sequelize');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

const url = process.env.DATABASE_URL;
console.log('Testing connection to DATABASE_URL:', url ? url.replace(/:[^:@]+@/, ':****@') : 'NONE');

const seq = new Sequelize(url, {
  dialect: 'postgres',
  dialectOptions: {
    ssl: {
      require: true,
      rejectUnauthorized: false
    }
  },
  logging: false
});

async function testSupabase() {
  try {
    await seq.authenticate();
    console.log('✔ Successfully connected to Supabase PostgreSQL database!');
    
    const tables = await seq.query(
      "SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename;",
      { type: Sequelize.QueryTypes.SELECT }
    );
    console.log(`Found ${tables.length} tables in Supabase public schema:`);
    for (const t of tables) {
      const tableName = t.tablename;
      try {
        const rows = await seq.query(
          `SELECT COUNT(*)::int as count FROM "${tableName}";`,
          { type: Sequelize.QueryTypes.SELECT }
        );
        console.log(`  • ${tableName}: ${rows[0].count} rows`);
      } catch (err) {
        console.log(`  • ${tableName}: (error reading rows: ${err.message})`);
      }
    }

    // Check tasks specifically
    const hasTasks = tables.some(t => t.tablename === 'tasks' || t.tablename === 'Tasks');
    if (hasTasks) {
      const taskTable = tables.find(t => t.tablename === 'tasks' || t.tablename === 'Tasks').tablename;
      const tasks = await seq.query(
        `SELECT * FROM "${taskTable}" LIMIT 20;`,
        { type: Sequelize.QueryTypes.SELECT }
      );
      console.log(`\nTasks in Supabase (${tasks.length} found):`);
      tasks.forEach(t => console.log(`  - [${t.id}] ${t.title || t.name} (${t.status}) Project: ${t.projectId || t.project_id}`));
    } else {
      console.log('\nNo "tasks" table found yet in Supabase.');
    }

    // Check users specifically
    const hasUsers = tables.some(t => t.tablename === 'users' || t.tablename === 'Users');
    if (hasUsers) {
      const userTable = tables.find(t => t.tablename === 'users' || t.tablename === 'Users').tablename;
      const users = await seq.query(
        `SELECT id, name, email, role FROM "${userTable}" LIMIT 10;`,
        { type: Sequelize.QueryTypes.SELECT }
      );
      console.log(`\nUsers in Supabase (${users.length} found):`);
      users.forEach(u => console.log(`  - [${u.id}] ${u.name} (${u.role}) - ${u.email}`));
    }
  } catch (err) {
    console.error('❌ Supabase connection error:', err.message);
  } finally {
    await seq.close();
  }
}

testSupabase();
