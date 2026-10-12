#!/usr/bin/env node
const fs = require('fs');
const { randomUUID } = require('crypto');
const { sequelize, User, OrgLeave, OrgLeaveImport, AuditLogRecord } = require('../models/index');

function csvRows(input) {
  const rows = [];
  let cells = [], cell = '', quoted = false, line = 1, startLine = 1;
  const text = input.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') {
      if (quoted && text[i + 1] === '"') { cell += '"'; i++; }
      else if (quoted || !cell.length) quoted = !quoted;
      else cell += char;
    } else if (char === ',' && !quoted) { cells.push(cell); cell = ''; }
    else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[i + 1] === '\n') i++;
      cells.push(cell);
      if (cells.some(value => value.trim())) rows.push({ line: startLine, cells });
      cells = []; cell = ''; line++; startLine = line;
    } else { cell += char; if (char === '\n') line++; }
  }
  if (quoted) throw new Error(`Invalid CSV at line ${startLine}.`);
  cells.push(cell);
  if (cells.some(value => value.trim())) rows.push({ line: startLine, cells });
  return rows;
}

function dateOk(value) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
}

function readLeaveCsv(input) {
  const rows = csvRows(input);
  if (!rows.length) throw new Error('CSV is empty.');
  const headers = rows.shift().cells.map(value => value.trim().toLowerCase());
  const positions = ['email', 'start_date', 'end_date'].map(name => headers.indexOf(name));
  if (positions.includes(-1)) throw new Error('CSV requires email, start_date and end_date columns.');
  const invalid = [], entries = [];
  for (const row of rows) {
    const [email, start_date, end_date] = positions.map(index => String(row.cells[index] || '').trim());
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !dateOk(start_date) || !dateOk(end_date) || end_date < start_date) invalid.push(row.line);
    else entries.push({ email_lower: email.toLowerCase(), start_date, end_date });
  }
  if (invalid.length) throw new Error(`Invalid CSV rows at lines: ${invalid.join(', ')}.`);
  return entries;
}

async function main() {
  const index = process.argv.indexOf('--file');
  if (index === -1 || !process.argv[index + 1]) throw new Error('Use --file <CSV path>.');
  const entries = readLeaveCsv(fs.readFileSync(process.argv[index + 1], 'utf8'));
  const emails = [...new Set(entries.map(row => row.email_lower))];
  const users = await User.findAll({ attributes: ['id', 'email'] });
  const byEmail = new Map(users.filter(user => emails.includes(String(user.email).toLowerCase())).map(user => [String(user.email).toLowerCase(), user.id]));
  const importedAt = new Date();
  const unmatched = entries.filter(row => !byEmail.has(row.email_lower)).length;
  await sequelize.transaction(async transaction => {
    await OrgLeave.destroy({ where: {}, transaction });
    if (entries.length) await OrgLeave.bulkCreate(entries.map(row => ({ ...row, user_id: byEmail.get(row.email_lower) || null, imported_at: importedAt })), { transaction });
    await OrgLeaveImport.create({ imported_at: importedAt, row_count: entries.length, unmatched_count: unmatched }, { transaction });
    await AuditLogRecord.create({ id: 'aud_' + randomUUID(), occurred_at: importedAt, actor: 'owner-cli', user_id: null, event: 'IMPORT_ORG_LEAVE', result: 'success', metadata: { row_count: entries.length, unmatched_count: unmatched } }, { transaction });
  });
  console.log(`Imported: ${entries.length}; unmatched: ${unmatched}.`);
}

if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => sequelize.close());
module.exports = { csvRows, readLeaveCsv };
