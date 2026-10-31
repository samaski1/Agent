// Runs against an isolated in-memory SQLite database, never the live PMO database.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = '';
const assert = require('node:assert/strict');
const express = require('express');
const XLSX = require('xlsx');
const jwt = require('jsonwebtoken');
const { randomUUID } = require('crypto');
const m = require('../models/index');
const { parseWorkbook, dateValue, timeValue, sameTask } = require('../services/kanbanImport');
const { dateKey } = require('../services/pmoDates');

function workbook(rows) {
  const file = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(file, XLSX.utils.aoa_to_sheet(rows), 'Activities');
  return XLSX.write(file, { type: 'buffer', bookType: 'xlsx' });
}
function sheetsWorkbook(sheets, date1904 = false) {
  const file = XLSX.utils.book_new();
  for (const [name, rows] of Object.entries(sheets)) XLSX.utils.book_append_sheet(file, XLSX.utils.aoa_to_sheet(rows), name);
  if (date1904) file.Workbook = { WBProps: { date1904: true } };
  return XLSX.write(file, { type: 'buffer', bookType: 'xlsx' });
}
async function main() {
  await m.sequelize.sync({ force: true });
  await m.User.bulkCreate([
    { id: 'manager', name: 'Manager', email: 'manager@test.invalid', role: 'manager', password_hash: 'test' },
    { id: 'pmo', name: 'PMO', email: 'pmo@test.invalid', role: 'pmo', password_hash: 'test' },
    { id: 'leader', name: 'Leader', email: 'leader@test.invalid', role: 'leadership', password_hash: 'test' },
    { id: 'member', name: 'Alice Rao', email: 'alice@test.invalid', role: 'user', password_hash: 'test' },
    { id: 'outsider', name: 'Outsider', email: 'outsider@test.invalid', role: 'manager', password_hash: 'test' }
  ]);
  const workspaceId = randomUUID();
  await m.Workspace.create({ id: workspaceId, name: 'Test workspace', workspace_code: 'KANBAN-TEST', status: 'active', created_by: 'manager' });
  await m.WorkspaceMember.bulkCreate(['manager', 'pmo', 'leader', 'member'].map(user_id => ({ workspace_id: workspaceId, user_id, status: 'active' })));
  await m.Project.create({ id: 'project-one', name: 'Test project', code: 'KBT', status: 'Active', workspace_id: workspaceId, managerId: 'manager', pmoId: 'pmo' });
  const file = workbook([
    ['WBS', 'Task Title', 'Owner', 'Start Date', 'Start Time (IST)', 'Due Date', 'End Time', 'Estimated Hours', 'Status', 'Depends On', 'Remarks'],
    ['A', 'Build API', 'Alice Rao', '2026-11-02', 10 / 24, '2026-11-04', 11 / 24, 8, 'In Progress', '', ''],
    ['B', 'Test API', 'Unknown vendor', '2026-11-05', '9:30 AM', '2026-11-07', '4:15 PM', 4, 'Not Started', 'A', 'Vendor review']
  ]);
  const parsed = parseWorkbook(file, 'plan.xlsx', [{ id: 'member', name: 'Alice Rao', status: 'active' }]);
  assert.equal(parsed.rows.length, 2);
  assert.equal(parsed.rows[0].assigneeId, 'member');
  assert.equal(parsed.rows[0].deadline, '2026-11-04');
  assert.equal(parsed.rows[0].plannedStartTime, '10:00');
  assert.equal(parsed.rows[0].plannedEndTime, '11:00');
  assert.equal(parsed.rows[0].plannedTimeZone, 'Asia/Kolkata');
  assert.equal(parsed.rows[1].plannedStartTime, '09:30');
  assert.equal(parsed.rows[1].plannedEndTime, '16:15');
  assert.equal(parsed.rows[1].assigneeId, null);
  assert.equal(parsed.rows[1].predecessorText, 'A');
  assert.equal(parseWorkbook(file, 'plan.xlsx', [], [{ title: 'Build API', description: 'Activity ID: A', deadline: '2026-11-04', tags: [] }]).rows[0].duplicate, true);
  const sameTitle = workbook([['WBS', 'Task Title'], ['ONE', 'Validate'], ['TWO', 'Validate']]);
  const separate = parseWorkbook(sameTitle, 'same-title.xlsx');
  assert.equal(separate.rows.length, 2);
  assert.equal(separate.rows[1].duplicate, false, 'Different WBS rows with the same title stay separate');
  const serialDate = workbook([['Task Title', 'Due Date'], ['Serial date', 46331]]);
  assert.match(parseWorkbook(serialDate, 'dates.xlsx').rows[0].deadline, /^2026-\d{2}-\d{2}$/);
  assert.equal(dateValue('02/03/2026'), null, 'Ambiguous slash dates need a chosen format');
  assert.equal(dateValue('02/03/2026', { dateOrder: 'DMY' }), '2026-03-02');
  assert.equal(dateValue('02/03/2026', { dateOrder: 'MDY' }), '2026-02-03');
  assert.equal(timeValue(0), '00:00');
  assert.equal(timeValue('12:00 AM'), '00:00');
  assert.equal(timeValue('12:00 PM'), '12:00');
  assert.equal(timeValue('24:00'), null);
  const reversedTime = workbook([['Task Title', 'Start Date', 'Start Time', 'End Date', 'End Time'], ['Bad time order', '2026-11-02', '16:00', '2026-11-02', '10:00']]);
  assert.equal(parseWorkbook(reversedTime, 'times.xlsx').rows[0].invalid, true);
  const overnight = workbook([['Task Title', 'Start Date', 'Start Time', 'End Date', 'End Time'], ['Overnight', '2026-11-02', '23:00', '2026-11-03', '01:00']]);
  assert.equal(parseWorkbook(overnight, 'times.xlsx').rows[0].invalid, false);
  const ambiguous = workbook([['Task Title', 'Due Date'], ['Check locale', '02/03/2026']]);
  assert.match(parseWorkbook(ambiguous, 'dates.xlsx').rows[0].issues.join(' '), /Ambiguous deadline/);
  assert.equal(parseWorkbook(ambiguous, 'dates.xlsx', [], [], { dateOrder: 'MDY' }).rows[0].deadline, '2026-02-03');
  const dated1904 = sheetsWorkbook({ Dates: [['Task Title', 'Due Date'], ['1904 task', 46258]] }, true);
  assert.equal(parseWorkbook(dated1904, '1904.xlsx').rows[0].deadline, '2030-08-25');
  const sparse = workbook([['Task Title'], ['First task'], [], ['Fourth row task']]);
  assert.equal(parseWorkbook(sparse, 'sparse.xlsx').rows[1].rowNumber, 4);
  assert.match(parseWorkbook(sparse, 'sparse.xlsx').rows[1].sourceKey, /:3$/, 'Physical row display does not change existing import keys');
  const unrecognized = workbook([['Task Title', 'Status', 'Priority'], ['Unknown values', 'Cancelled', 'P1']]);
  assert.equal(parseWorkbook(unrecognized, 'unknown.xlsx').rows[0].invalid, true);
  assert.match(parseWorkbook(unrecognized, 'unknown.xlsx').rows[0].issues.join(' '), /Unknown status.*Unknown priority/);
  const delayed = parseWorkbook(workbook([['Task Title', 'Status'], ['Late work', 'Delayed']]), 'delayed.xlsx').rows[0];
  assert.equal(delayed.invalid, false);
  assert.equal(delayed.status, 'To Do');
  assert.match(delayed.issues.join(' '), /Delayed source status mapped/);
  const missingPrerequisite = workbook([['WBS', 'Task Title', 'Depends On'], ['X', 'Dependent work', 'MISSING']]);
  assert.match(parseWorkbook(missingPrerequisite, 'missing.xlsx').rows[0].issues.join(' '), /Predecessor MISSING was not found/);
  const repeatedCodes = sheetsWorkbook({
    Design: [['WBS', 'Task Title', 'Depends On'], ['1.1', 'Configure', ''], ['1.2', 'Verify', '1.1']],
    Build: [['WBS', 'Task Title', 'Depends On'], ['1.1', 'Configure', ''], ['1.2', 'Verify', '1.1']]
  });
  const repeatedParsed = parseWorkbook(repeatedCodes, 'sheets.xlsx');
  assert.equal(sameTask(repeatedParsed.rows[2], { title: repeatedParsed.rows[0].title, description: repeatedParsed.rows[0].description, tags: [repeatedParsed.rows[0].sourceKey] }), false);
  assert.equal(sameTask(repeatedParsed.rows[2], { title: repeatedParsed.rows[0].title, description: 'Activity ID: 1.1', tags: [repeatedParsed.rows[0].sourceKey] }), false, 'Earlier imports still respect sheet position');
  const app = express();
  app.use(express.json());
  app.use('/api/tasks', require('../routes/tasks'));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/tasks/import`;
  const auth = id => ({ Authorization: `Bearer ${jwt.sign({ id }, require('../middleware/auth').JWT_SECRET)}` });
  async function preview(user = 'manager', projectId = 'project-one', bytes = file, dateOrder = '') {
    const data = new FormData();
    data.set('projectId', projectId);
    data.set('dateOrder', dateOrder);
    data.set('file', new Blob([bytes]), 'plan.xlsx');
    const response = await fetch(base + '/preview', { method: 'POST', headers: auth(user), body: data });
    return { status: response.status, body: await response.json() };
  }
  async function commit(token, selectedKeys, user = 'manager', completionDates = {}, ownerAssignments = {}) {
    const response = await fetch(base + '/commit', { method: 'POST', headers: { ...auth(user), 'Content-Type': 'application/json' }, body: JSON.stringify({ token, selectedKeys, completionDates, ownerAssignments }) });
    return { status: response.status, body: await response.json() };
  }
  try {
    const templateResponse = await fetch(base + '/template', { headers: auth('leader') });
    assert.equal(templateResponse.status, 200, 'Leadership can download the blank workbook');
    assert.match(templateResponse.headers.get('content-disposition') || '', /PMO_Kanban_Plan_Template_v3\.xlsx/);
    const templateBytes = Buffer.from(await templateResponse.arrayBuffer());
    const templateBook = XLSX.read(templateBytes, { type: 'buffer' });
    const templateSheet = templateBook.Sheets.Sheet1;
    const templateRows = XLSX.utils.sheet_to_json(templateSheet, { header: 1, defval: '' });
    assert.equal(templateRows[0][8], 'Activity Description');
    assert.equal(templateRows.slice(1).filter(row => String(row[8] || '').trim()).length, 0, 'template contains no client task data');
    const exampleRows = XLSX.utils.sheet_to_json(templateBook.Sheets.Examples, { header: 1, defval: '' });
    assert.equal(exampleRows.length, 11, 'separate examples sheet contains ten real uploaded tasks');
    assert.equal(exampleRows[1][7], 'Master / FICO / Cost Centre / Extraction');
    assert.equal(exampleRows[1][8], 'Extraction');
    assert.equal(exampleRows[1][10], 'Vinayak B');
    assert.throws(() => parseWorkbook(templateBytes, 'template.xlsx'), /No task rows found/, 'example rows are never imported');
    const exampleCopiedToPlan = sheetsWorkbook({ Sheet1: [templateRows[0], exampleRows[1]], Examples: exampleRows });
    assert.equal(parseWorkbook(exampleCopiedToPlan, 'copied.xlsx').rows.length, 1, 'a sample copied into Sheet1 can be imported');
    assert.equal((await fetch(base + '/template', { headers: auth('member') })).status, 403);
    assert.equal((await preview('member')).status, 403, 'Team member cannot import tasks');
    assert.equal((await preview('outsider')).status, 403, 'Other workspace cannot preview project');
    assert.equal((await preview('manager', 'missing')).status, 404, 'Missing project is rejected');
    const first = await preview();
    assert.equal(first.status, 200);
    assert.equal(first.body.rows.length, 2);
    assert.equal((await commit(first.body.token, ['untrusted-row'])).status, 400, 'Forged selection rejected');
    assert.equal(await m.Task.count(), 0, 'Invalid selection writes nothing');
    assert.equal((await commit(first.body.token, first.body.rows.map(row => row.sourceKey), 'member')).status, 403, 'Team member cannot commit manager preview');
    const saved = await commit(first.body.token, first.body.rows.map(row => row.sourceKey));
    assert.equal(saved.status, 201, JSON.stringify(saved.body));
    assert.equal(saved.body.created.length, 2);
    assert.equal(saved.body.links.length, 1);
    assert.equal(await m.Task.count(), 2);
    assert.equal(await m.Dependency.count(), 1);
    assert.equal((await m.Task.findOne({ where: { title: 'Build API' } })).assigneeId, 'member');
    const timedTask = await m.Task.findOne({ where: { title: 'Build API' } });
    assert.equal(timedTask.plannedStartTime, '10:00');
    assert.equal(timedTask.plannedEndTime, '11:00');
    assert.equal(timedTask.plannedTimeZone, 'Asia/Kolkata');
    assert.equal((await commit(first.body.token, first.body.rows.map(row => row.sourceKey))).status, 409, 'Preview cannot be replayed');
    const second = await preview();
    assert.equal(second.body.rows.filter(row => row.duplicate).length, 2, 'Re-upload flags existing tasks');
    const repeated = await commit(second.body.token, second.body.rows.map(row => row.sourceKey));
    assert.equal(repeated.body.created.length, 0, 'Re-import cannot duplicate tasks');
    assert.equal(await m.Task.count(), 2);
    const invalidFile = workbook([['Task Title', 'Start Date', 'Due Date'], ['Bad timing', '2026-11-08', '2026-11-07']]);
    const invalid = await preview('manager', 'project-one', invalidFile);
    assert.equal(invalid.body.rows[0].invalid, true);
    assert.equal((await commit(invalid.body.token, [invalid.body.rows[0].sourceKey])).status, 400, 'Bad date ordering cannot be imported');
    assert.equal(await m.Task.count(), 2);
    const cycleFile = workbook([['WBS', 'Task Title', 'Depends On'], ['C', 'Cycle first', 'D'], ['D', 'Cycle second', 'C']]);
    const cycle = await preview('manager', 'project-one', cycleFile);
    const cycleCommit = await commit(cycle.body.token, cycle.body.rows.map(row => row.sourceKey));
    assert.equal(cycleCommit.status, 400, 'Cycle cannot be imported');
    assert.equal(await m.Task.count(), 2, 'Cycle rolls back every task');
    assert.equal(await m.Dependency.count(), 1, 'Cycle rolls back new links');
    const repeatedTitles = await preview('manager', 'project-one', sameTitle);
    const separateCommit = await commit(repeatedTitles.body.token, repeatedTitles.body.rows.map(row => row.sourceKey));
    assert.equal(separateCommit.body.created.length, 2, 'Distinct WBS codes may share a title and blank deadline');
    assert.equal(await m.Task.count(), 4);
    const extension = workbook([['WBS', 'Task Title', 'Depends On'], ['A', 'Build API', ''], ['C', 'Deploy API', 'A']]);
    const extensionPreview = await preview('manager', 'project-one', extension);
    assert.equal(extensionPreview.body.rows[0].duplicate, true);
    const extensionCommit = await commit(extensionPreview.body.token, [extensionPreview.body.rows[1].sourceKey]);
    assert.equal(extensionCommit.body.created.length, 1);
    assert.equal(extensionCommit.body.links.length, 1, 'New work can depend on a task already in the project');
    assert.equal(await m.Task.count(), 5);
    assert.equal(await m.Dependency.count(), 2);
    const repeatedWithoutCodes = workbook([['Task Title', 'Due Date'], ['Review documents', '2026-11-01'], ['Review documents', '2026-11-01']]);
    const noCodePreview = await preview('manager', 'project-one', repeatedWithoutCodes);
    assert.equal(noCodePreview.body.rows.length, 2);
    const noCodeSaved = await commit(noCodePreview.body.token, noCodePreview.body.rows.map(row => row.sourceKey));
    assert.equal(noCodeSaved.body.created.length, 2, 'Identical rows without activity IDs are distinct tasks');
    const noCodeReimport = await preview('manager', 'project-one', repeatedWithoutCodes);
    assert.equal(noCodeReimport.body.rows.filter(row => row.duplicate).length, 2, 'Re-import still recognizes each saved row');
    const editedNoCodeFile = workbook([['Task Title', 'Due Date'], ['Review documents', '2026-11-01'], ['Review documents', '2026-11-01'], ['New work', '2026-11-02']]);
    const editedNoCodePreview = await preview('manager', 'project-one', editedNoCodeFile);
    assert.equal(editedNoCodePreview.body.rows.filter(row => row.duplicate).length, 2, 'Edited workbook retains row identity for existing tasks');
    const repeatedPreview = await preview('manager', 'project-one', repeatedCodes);
    const repeatedSaved = await commit(repeatedPreview.body.token, repeatedPreview.body.rows.map(row => row.sourceKey));
    assert.equal(repeatedSaved.body.created.length, 4, 'Reused activity IDs on different sheets create distinct tasks');
    assert.equal(repeatedSaved.body.links.length, 2, 'Dependencies resolve within their own sheet');
    const missingPreview = await preview('manager', 'project-one', missingPrerequisite);
    assert.match(missingPreview.body.rows[0].issues.join(' '), /Predecessor MISSING was not found/);
    const missingSaved = await commit(missingPreview.body.token, [missingPreview.body.rows[0].sourceKey]);
    assert.equal(missingSaved.body.created.length, 1);
    assert.match(missingSaved.body.warnings.join(' '), /MISSING/);
    const invalidValues = await preview('manager', 'project-one', unrecognized);
    assert.equal(invalidValues.body.rows[0].invalid, true);
    assert.equal((await commit(invalidValues.body.token, [invalidValues.body.rows[0].sourceKey])).status, 400);
    const blockedFile = workbook([['WBS', 'Task Title', 'Status', 'Remarks', 'Owner'], ['BLK', 'Blocked import', 'Blocked', 'Waiting for vendor test environment.', 'Alice Rao']]);
    const blockedPreview = await preview('manager', 'project-one', blockedFile);
    assert.equal(blockedPreview.body.rows[0].invalid, false);
    const blockedSaved = await commit(blockedPreview.body.token, [blockedPreview.body.rows[0].sourceKey]);
    assert.equal(blockedSaved.status, 201);
    const blockedTask = await m.Task.findByPk(blockedSaved.body.created[0].id);
    assert.equal(blockedTask.blocked_cause, 'unknown');
    assert.equal(await m.TaskReviewEvent.count({ where: { task_id: blockedTask.id, to_status: 'Blocked' } }), 1);
    assert.equal(await m.Notification.count({ where: { recipientId: 'pmo', taskId: blockedTask.id, title: 'Task Blocked' } }), 1);
    const edit = await fetch(`http://127.0.0.1:${server.address().port}/api/tasks/${blockedTask.id}`, {
      method: 'PUT', headers: { ...auth('manager'), 'Content-Type': 'application/json' },
      body: JSON.stringify({ progress: 25, blocked_cause: blockedTask.blocked_cause })
    });
    assert.equal(edit.status, 200, 'Imported blocked tasks remain editable');
    await blockedTask.update({ blocked_cause: 'external' });
    const legacyEdit = await fetch(`http://127.0.0.1:${server.address().port}/api/tasks/${blockedTask.id}`, {
      method: 'PUT', headers: { ...auth('manager'), 'Content-Type': 'application/json' },
      body: JSON.stringify({ progress: 30, blocked_cause: 'external' })
    });
    assert.equal(legacyEdit.status, 200, 'Previously imported blocked tasks remain editable');
    assert.equal((await m.Task.findByPk(blockedTask.id)).blocked_cause, 'unknown');
    const shortReason = workbook([['Task Title', 'Status', 'Remarks'], ['Short reason', 'Paused', 'stuck']]);
    assert.equal((await preview('manager', 'project-one', shortReason)).body.rows[0].invalid, true);
    await m.Workspace.update({ timezone: 'America/Los_Angeles' }, { where: { id: workspaceId } });
    const noEndFile = workbook([['WBS', 'Task Title', 'Status', 'Owner'], ['DONE-NO-DATE', 'Undated historical task', 'Completed', 'Alice Rao']]);
    const noEndPreview = await preview('manager', 'project-one', noEndFile);
    const noEndRow = noEndPreview.body.rows[0];
    assert.match(noEndRow.issues.join(' '), /actual completion date/i, 'Preview explains missing actual end date');
    assert.equal((await commit(noEndPreview.body.token, [noEndRow.sourceKey])).status, 400, 'Missing actual completion date cannot create an uncounted completed task');
    assert.equal((await commit(noEndPreview.body.token, [noEndRow.sourceKey], 'manager', { [noEndRow.sourceKey]: '2026-02-30' })).status, 400, 'Invalid completion date is rejected');
    assert.equal((await commit(noEndPreview.body.token, [noEndRow.sourceKey], 'manager', { [noEndRow.sourceKey]: '2099-01-01' })).status, 400, 'Future completion date is rejected');
    const historicalDate = '2025-10-17';
    const noEndSaved = await commit(noEndPreview.body.token, [noEndRow.sourceKey], 'manager', { [noEndRow.sourceKey]: historicalDate });
    assert.equal(noEndSaved.status, 201);
    assert.equal(dateKey((await m.Task.findByPk(noEndSaved.body.created[0].id)).completedAt, 'America/Los_Angeles'), historicalDate);
    await m.Task.update({ completedAt: null }, { where: { id: noEndSaved.body.created[0].id } });
    const repairPreview = await preview('manager', 'project-one', noEndFile);
    assert.equal(repairPreview.body.rows[0].needsCompletionDate, true, 'Existing completed task with no date can be repaired');
    const repaired = await commit(repairPreview.body.token, [repairPreview.body.rows[0].sourceKey], 'manager', { [repairPreview.body.rows[0].sourceKey]: historicalDate });
    assert.equal(repaired.status, 201);
    assert.equal(repaired.body.created.length, 0);
    assert.equal(repaired.body.updated.length, 1);
    assert.equal(dateKey((await m.Task.findByPk(noEndSaved.body.created[0].id)).completedAt, 'America/Los_Angeles'), historicalDate);
    const completedFile = workbook([['WBS', 'Task Title', 'Status', 'Actual End Date', 'Owner'], ['DONE', 'Historical task', 'Completed', '2026-10-17', 'Alice Rao']]);
    const completedPreview = await preview('manager', 'project-one', completedFile);
    const notificationsBefore = await m.Notification.count({ where: { recipientId: 'member', title: 'Task Assigned' } });
    const completedSaved = await commit(completedPreview.body.token, [completedPreview.body.rows[0].sourceKey]);
    assert.equal(completedSaved.status, 201);
    const completedTask = await m.Task.findByPk(completedSaved.body.created[0].id);
    assert.equal(dateKey(completedTask.completedAt, 'America/Los_Angeles'), '2026-10-17');
    assert.equal(await m.Notification.count({ where: { recipientId: 'member', title: 'Task Assigned' } }), notificationsBefore, 'Completed history does not trigger new assignment alerts');
    await completedTask.update({ completedAt: null });
    const datedRepairPreview = await preview('manager', 'project-one', completedFile);
    assert.equal(datedRepairPreview.body.rows[0].needsCompletionDate, true);
    const datedRepair = await commit(datedRepairPreview.body.token, [datedRepairPreview.body.rows[0].sourceKey]);
    assert.equal(datedRepair.body.updated.length, 1, 'Workbook actual end date can repair an existing completed task');
    assert.equal(dateKey((await m.Task.findByPk(completedTask.id)).completedAt, 'America/Los_Angeles'), '2026-10-17');
    const empty = await preview('manager', 'project-one', Buffer.from('not an xlsx'));
    assert.equal(empty.status, 400, 'Corrupt workbook is rejected');
    const formatRow = Array(28).fill('');
    formatRow[7] = 'MASTER-001'; formatRow[8] = 'Review migration plan'; formatRow[10] = 'External Team';
    formatRow[11] = 0; formatRow[13] = '2026-11-02'; formatRow[14] = 10 / 24;
    formatRow[16] = '2026-11-02'; formatRow[17] = 11 / 24;
    formatRow[25] = 'Not Started'; formatRow[26] = 'KRC / plan review';
    const suppliedFormat = workbook([templateRows[0], formatRow]);
    const leaderPreview = await preview('leader', 'project-one', suppliedFormat);
    assert.equal(leaderPreview.status, 200, JSON.stringify(leaderPreview.body));
    assert.equal(leaderPreview.body.rows[0].assigneeId, null);
    assert.ok(leaderPreview.body.rows[0].issues.includes('Owner is not a workspace member'));
    assert.ok(leaderPreview.body.members.some(member => member.id === 'member'));
    assert.equal(leaderPreview.body.rows[0].plannedStartTime, '10:00');
    assert.equal(leaderPreview.body.rows[0].plannedEndTime, '11:00');
    assert.match(leaderPreview.body.rows[0].description, /Last volume reference: 0/);
    assert.match(leaderPreview.body.rows[0].description, /Source reference: KRC \/ plan review/);
    const invalidOwner = await commit(leaderPreview.body.token, [leaderPreview.body.rows[0].sourceKey], 'leader', {}, { 'External Team': 'outsider' });
    assert.equal(invalidOwner.status, 400, 'Owner mapping rejects users outside the active workspace');
    const leaderSaved = await commit(leaderPreview.body.token, [leaderPreview.body.rows[0].sourceKey], 'leader', {}, { 'External Team': 'member' });
    assert.equal(leaderSaved.status, 201, JSON.stringify(leaderSaved.body));
    assert.equal(leaderSaved.body.created.length, 1);
    assert.equal((await m.Task.findByPk(leaderSaved.body.created[0].id)).assigneeId, 'member');
    const leadershipEdit = await fetch(`http://127.0.0.1:${server.address().port}/api/tasks/${leaderSaved.body.created[0].id}`, {
      method: 'PUT', headers: { ...auth('leader'), 'Content-Type': 'application/json' }, body: JSON.stringify({ progress: 50 })
    });
    assert.equal(leadershipEdit.status, 403, 'Leadership import access does not grant general task editing');
    console.log('Excel-to-Kanban preview, authorization, import, dependencies, duplicates and invalid rows passed.');
  } finally {
    await new Promise(resolve => server.close(resolve));
    await m.sequelize.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
