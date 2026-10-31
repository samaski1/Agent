import assert from 'node:assert/strict';
import { isWorkbook, wantsKanbanImport } from '../src/services/workbookIntent.js';

assert.equal(isWorkbook({ name: 'KRC template AI to Kanban.xlsx' }), true);
assert.equal(isWorkbook({ name: 'tasks.XLS' }), true);
assert.equal(isWorkbook({ name: 'tasks.csv' }), true);
assert.equal(isWorkbook({ name: 'proposal.pdf' }), false);
assert.equal(wantsKanbanImport('Can u transform this to Kanban and Sprint section'), true);
assert.equal(wantsKanbanImport('Excel to Kanban'), true);
assert.equal(wantsKanbanImport('Import these tasks into the project'), true);
assert.equal(wantsKanbanImport('Explain the risks in this spreadsheet'), false);
assert.equal(wantsKanbanImport('How many sprints are in this workbook?'), false);
console.log('Workbook chat routing cases passed.');
