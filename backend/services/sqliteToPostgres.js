const { QueryTypes } = require('sequelize');
const { all, get } = require('./sqliteBackup');

const quote = value => '"' + String(value).replaceAll('"', '""') + '"';
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const preferred = ['users', 'workspaces', 'workspace_members', 'projects', 'expense_delegations', 'expense_claims'];
const orderKey = name => [preferred.indexOf(name) < 0 ? preferred.length : preferred.indexOf(name), name];
const compareNames = (a, b) => orderKey(a)[0] - orderKey(b)[0] || a.localeCompare(b);

async function sourceTables(source) {
  const rows = await all(source, "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> 'pmo_schema_migrations' ORDER BY name");
  const result = [];
  for (const { name } of rows) {
    const columns = await all(source, `PRAGMA table_info(${quote(name)})`);
    const count = (await get(source, `SELECT COUNT(*) AS count FROM ${quote(name)}`)).count;
    result.push({ name, count, columns: columns.map(column => column.name) });
  }
  return result;
}

function importOrder(tables, foreignKeys) {
  const names = new Set(tables.map(table => table.name));
  const parents = new Map([...names].map(name => [name, new Set()]));
  for (const { child, parent } of foreignKeys) if (names.has(child) && names.has(parent) && child !== parent) parents.get(child).add(parent);
  const result = [];
  while (parents.size) {
    const ready = [...parents].filter(([, dependencies]) => [...dependencies].every(name => !parents.has(name))).map(([name]) => name).sort(compareNames);
    if (!ready.length) throw new Error('The PostgreSQL schema has a cross-table foreign-key cycle; data import needs a reviewed migration for this schema.');
    for (const name of ready) { result.push(name); parents.delete(name); }
  }
  return result;
}

async function targetMetadata(target) {
  const [columns, foreignKeys] = await Promise.all([
    target.query("SELECT table_name AS table, column_name AS name, udt_name AS type, is_nullable AS nullable, column_default AS default_value, is_identity AS identity FROM information_schema.columns WHERE table_schema = 'public'", { type: QueryTypes.SELECT }),
    target.query("SELECT child.relname AS child, parent.relname AS parent FROM pg_constraint constraint_row JOIN pg_class child ON child.oid = constraint_row.conrelid JOIN pg_class parent ON parent.oid = constraint_row.confrelid JOIN pg_namespace namespace_row ON namespace_row.oid = child.relnamespace WHERE constraint_row.contype = 'f' AND namespace_row.nspname = 'public'", { type: QueryTypes.SELECT })
  ]);
  const byTable = new Map();
  for (const column of columns) {
    if (!byTable.has(column.table)) byTable.set(column.table, new Map());
    byTable.get(column.table).set(column.name, column);
  }
  return { byTable, foreignKeys };
}

async function preflight(source, target) {
  const tables = await sourceTables(source);
  const metadata = await targetMetadata(target);
  const issues = [];
  const sourceNames = new Set(tables.map(table => table.name));
  for (const name of metadata.byTable.keys()) {
    if (name === 'pmo_schema_migrations' || sourceNames.has(name)) continue;
    const [targetCount] = await target.query(`SELECT COUNT(*)::bigint AS count FROM public.${quote(name)}`, { type: QueryTypes.SELECT });
    if (Number(targetCount.count) !== 0) issues.push(`${name}: target-only table contains ${targetCount.count} rows; import requires an empty target`);
  }
  for (const table of tables) {
    const columns = metadata.byTable.get(table.name);
    if (!columns) { issues.push(`${table.name}: target table is missing`); continue; }
    for (const column of table.columns) if (!columns.has(column)) issues.push(`${table.name}.${column}: target column is missing`);
    if (table.count) for (const column of columns.values()) {
      if (!table.columns.includes(column.name) && column.nullable === 'NO' && column.default_value == null && column.identity !== 'YES') issues.push(`${table.name}.${column.name}: required target column has no source value or default`);
    }
    const [targetCount] = await target.query(`SELECT COUNT(*)::bigint AS count FROM public.${quote(table.name)}`, { type: QueryTypes.SELECT });
    if (Number(targetCount.count) !== 0) issues.push(`${table.name}: target contains ${targetCount.count} rows; import requires an empty target`);
    for (const name of table.columns) {
      const targetColumn = columns.get(name);
      if (!targetColumn || !table.count) continue;
      if (targetColumn.type === 'uuid') {
        const values = await all(source, `SELECT DISTINCT ${quote(name)} AS value FROM ${quote(table.name)} WHERE ${quote(name)} IS NOT NULL`);
        const invalid = values.filter(row => !uuidPattern.test(String(row.value))).length;
        if (invalid) issues.push(`${table.name}.${name}: ${invalid} distinct SQLite values are not PostgreSQL UUIDs`);
      }
      if (['json', 'jsonb'].includes(targetColumn.type)) {
        const values = await all(source, `SELECT DISTINCT ${quote(name)} AS value FROM ${quote(table.name)} WHERE ${quote(name)} IS NOT NULL`);
        let invalid = 0;
        for (const row of values) { try { JSON.parse(String(row.value)); } catch { invalid++; } }
        if (invalid) issues.push(`${table.name}.${name}: ${invalid} distinct SQLite values are invalid JSON`);
      }
    }
  }
  let order = [];
  try { order = importOrder(tables, metadata.foreignKeys); }
  catch (error) { issues.push(error.message); }
  return { tables, metadata, order, issues };
}

function transform(value, targetColumn) {
  if (value == null) return null;
  if (targetColumn.type === 'bool') return value === true || value === 1 || value === '1';
  if (targetColumn.type === 'bytea' && !Buffer.isBuffer(value)) return Buffer.from(value);
  return value;
}

function sourceBatch(source, table, limit, offset) {
  return new Promise((resolve, reject) => source.all(`SELECT * FROM ${quote(table)} LIMIT ? OFFSET ?`, [limit, offset], (error, rows) => error ? reject(error) : resolve(rows)));
}

async function importIntoEmptyPostgres(source, target, readiness) {
  if (readiness.issues.length) throw new Error('Import preflight failed: ' + readiness.issues.join('; '));
  const tables = new Map(readiness.tables.map(table => [table.name, table]));
  const transaction = await target.transaction();
  try {
    for (const name of readiness.metadata.byTable.keys()) {
      if (name === 'pmo_schema_migrations') continue;
      await target.query(`LOCK TABLE public.${quote(name)} IN SHARE ROW EXCLUSIVE MODE`, { transaction });
      const [check] = await target.query(`SELECT COUNT(*)::bigint AS count FROM public.${quote(name)}`, { type: QueryTypes.SELECT, transaction });
      if (Number(check.count) !== 0) throw new Error(`${name}: target received data after preflight; import stopped`);
    }
    await target.query('SET CONSTRAINTS ALL DEFERRED', { transaction });
    for (const name of readiness.order) {
      const table = tables.get(name);
      if (!table.count) continue;
      const columns = table.columns;
      const targetColumns = readiness.metadata.byTable.get(name);
      for (let offset = 0; offset < table.count; offset += 20) {
        const rows = await sourceBatch(source, name, 20, offset);
        const values = rows.flatMap(row => columns.map(column => transform(row[column], targetColumns.get(column))));
        const placeholders = rows.map((row, index) => '(' + columns.map((column, columnIndex) => '$' + (index * columns.length + columnIndex + 1)).join(', ') + ')').join(', ');
        const sql = `INSERT INTO public.${quote(name)} (${columns.map(quote).join(', ')}) VALUES ${placeholders}`;
        await target.query(sql, { bind: values, transaction });
      }
      const [check] = await target.query(`SELECT COUNT(*)::bigint AS count FROM public.${quote(name)}`, { type: QueryTypes.SELECT, transaction });
      if (Number(check.count) !== table.count) throw new Error(`${name}: row-count verification failed`);
    }
    const sequences = await target.query("SELECT table_name AS table, column_name AS name FROM information_schema.columns WHERE table_schema = 'public' AND column_default LIKE 'nextval(%'", { type: QueryTypes.SELECT, transaction });
    for (const sequence of sequences) if (tables.has(sequence.table) && tables.get(sequence.table).count) {
      await target.query(`SELECT setval(pg_get_serial_sequence('public.${quote(sequence.table)}', :column), (SELECT MAX(${quote(sequence.name)}) FROM public.${quote(sequence.table)}), true)`, { replacements: { column: sequence.name }, transaction });
    }
    await transaction.commit();
    return { tables: readiness.tables.length, rows: readiness.tables.reduce((sum, table) => sum + table.count, 0) };
  } catch (error) { await transaction.rollback(); throw error; }
}

module.exports = { sourceTables, importOrder, targetMetadata, preflight, importIntoEmptyPostgres };
