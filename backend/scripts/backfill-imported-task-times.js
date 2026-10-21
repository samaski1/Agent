// Recover planned workbook times for tasks imported before time fields existed.
// Usage: node scripts/backfill-imported-task-times.js <workbook.xlsx> [--apply]
const fs = require('fs');
const path = require('path');
const { parseWorkbook } = require('../services/kanbanImport');
const { Task, sequelize } = require('../models/index');

const position = tag => /^excel:[a-f0-9]{20}:(\d+):(\d+)$/.exec(String(tag || ''))?.slice(1).join(':') || null;
const detail = (description, label) => String(description || '').split('\n').find(line => line.startsWith(`${label}: `))?.slice(label.length + 2).trim() || '';

async function main() {
  const filename = process.argv[2];
  const apply = process.argv.includes('--apply');
  if (!filename || !fs.existsSync(filename)) throw new Error('Provide an existing workbook path.');
  const rows = parseWorkbook(fs.readFileSync(filename), path.basename(filename)).rows;
  const bySourceKey = new Map(rows.map(row => [row.sourceKey, row]));
  const byPosition = new Map(rows.map(row => [position(row.sourceKey), row]));
  const tasks = await Task.findAll({ attributes: ['id', 'title', 'description', 'tags', 'plannedStart', 'deadline', 'plannedStartTime', 'plannedEndTime', 'plannedTimeZone'] });
  const updates = [];
  let mismatchedDates = 0;
  let matchedByPosition = 0;
  for (const task of tasks) {
    const tags = Array.isArray(task.tags) ? task.tags : [];
    let row = tags.map(tag => bySourceKey.get(tag)).find(Boolean);
    if (!row) {
      row = tags.map(tag => byPosition.get(position(tag))).find(candidate => candidate &&
        task.title === candidate.title &&
        detail(task.description, 'Source sheet') === candidate.sheet &&
        detail(task.description, 'Activity ID') === candidate.externalCode);
      if (row) matchedByPosition++;
    }
    if (!row || (!row.plannedStartTime && !row.plannedEndTime)) continue;
    if ((task.plannedStart || null) !== (row.plannedStart || null) || (task.deadline || null) !== (row.deadline || null)) {
      mismatchedDates++;
      continue;
    }
    const changes = {};
    if (!task.plannedStartTime && row.plannedStartTime) changes.plannedStartTime = row.plannedStartTime;
    if (!task.plannedEndTime && row.plannedEndTime) changes.plannedEndTime = row.plannedEndTime;
    if (!task.plannedTimeZone && (row.plannedTimeZone || Object.keys(changes).length)) changes.plannedTimeZone = row.plannedTimeZone || 'Asia/Kolkata';
    if (Object.keys(changes).length) updates.push({ task, changes });
  }
  console.log(`Workbook rows: ${rows.length}; task time updates: ${updates.length}; older-fingerprint rows matched: ${matchedByPosition}; date-mismatched tasks skipped: ${mismatchedDates}; mode: ${apply ? 'apply' : 'preview'}.`);
  if (apply && updates.length) {
    await sequelize.transaction(async transaction => {
      for (const { task, changes } of updates) await task.update(changes, { transaction });
    });
    console.log(`Updated ${updates.length} existing tasks.`);
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => sequelize.close());
