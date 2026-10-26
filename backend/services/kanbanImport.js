const crypto = require('crypto');
const XLSX = require('xlsx');

const clean = value => String(value ?? '').trim().replace(/\s+/g, ' ');
const key = value => clean(value).toLowerCase().replace(/[^a-z0-9]+/g, '');
const codeKey = value => clean(value).toLowerCase();
const aliases = {
  title: ['activity description', 'task title', 'task name', 'activity', 'title', 'task'],
  code: ['activity id', 'wbs', 'task id', 'external task code'],
  phase: ['phase', 'milestone', 'type'],
  module: ['module'],
  object: ['data object', 'workstream'],
  owner: ['activity owner', 'assignee', 'assigned to', 'owner', 'resource'],
  team: ['team responsible', 'team'],
  lastVolumeRef: ['last volume ref', 'last volume reference'],
  start: ['revise planned start date', 'revised planned start date', 'planned start date', 'start date'],
  startTime: ['start time ist', 'planned start time ist', 'start time', 'planned start time'],
  due: ['end date', 'due date', 'deadline', 'planned end date', 'target date'],
  endTime: ['end time ist', 'planned end time ist', 'end time', 'planned end time'],
  actualEnd: ['actual end date', 'actual completion date', 'completed date'],
  hours: ['duration (hrs) 12 hrs shift', 'duration (hrs)', 'estimated hours', 'estimate hours', 'hours'],
  status: ['status', 'task status'],
  priority: ['priority'],
  predecessor: ['dependency predecesser', 'dependency predecessor', 'predecessor', 'depends on'],
  remarks: ['remarks', 'notes', 'description'],
  functionalSpoc: ['functional spoc'],
  technicalSpoc: ['technical spoc'],
  tier: ['tier'],
  volume: ['data volume'],
  consideration: ['consideration'],
  actualStart: ['actual start date'],
  actualHours: ['actual hours'],
  primarySequence: ['primary loading seq'],
  secondarySequence: ['secondary loading seq']
};
function column(headers, name) {
  const choices = aliases[name].map(key);
  return headers.findIndex(header => choices.includes(key(header)));
}
function dateValue(value, { date1904 = false, dateOrder = null } = {}) {
  if (value == null || value === '') return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  if (typeof value === 'number') {
    const parts = XLSX.SSF.parse_date_code(value, { date1904 });
    return parts && parts.y > 1900 ? `${parts.y}-${String(parts.m).padStart(2, '0')}-${String(parts.d).padStart(2, '0')}` : null;
  }
  const s = clean(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return validDate(s) ? s : null;
  const match = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})$/.exec(s);
  if (!match) return null;
  const first = Number(match[1]);
  const second = Number(match[2]);
  if (first <= 12 && second <= 12 && !dateOrder) return null;
  const dayFirst = dateOrder === 'DMY' || (!dateOrder && first > 12);
  const day = dayFirst ? match[1] : match[2];
  const month = dayFirst ? match[2] : match[1];
  const year = match[3].length === 2 ? 2000 + Number(match[3]) : Number(match[3]);
  const iso = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  return validDate(iso) ? iso : null;
}
function validDate(value) {
  const date = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
function timeValue(value) {
  if (value == null || value === '') return null;
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0 || value >= 1) return null;
    const minutes = Math.round(value * 1440);
    if (minutes >= 1440) return null;
    return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  }
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i.exec(clean(value));
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  if (minute > 59 || (match[3] ? hour < 1 || hour > 12 : hour > 23)) return null;
  if (match[3]) hour = hour % 12 + (match[3].toUpperCase() === 'PM' ? 12 : 0);
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}
function mapStatus(value) {
  const s = key(value);
  if (!s || ['todo', 'notstarted', 'open', 'planned', 'delayed'].includes(s)) return 'To Do';
  if (['completed', 'complete', 'done', 'closed'].includes(s)) return 'Completed';
  if (['inprogress', 'ongoing', 'started'].includes(s)) return 'In Progress';
  if (['review', 'inreview', 'pendingreview'].includes(s)) return 'Review';
  if (s === 'blocked') return 'Blocked';
  if (s === 'paused') return 'Paused';
  if (s === 'onhold') return 'On Hold';
  if (s === 'backlog') return 'Backlog';
  return null;
}
function mapPriority(value) {
  const s = key(value);
  return ({ critical: 'Critical', urgent: 'Critical', high: 'High', medium: 'Medium', normal: 'Medium', low: 'Low' })[s] || (!s ? 'Medium' : null);
}
const detail = (task, label) => String(task.description || '').split('\n').find(line => line.startsWith(`${label}: `))?.slice(label.length + 2).trim() || '';
function sameTask(row, task) {
  const tags = Array.isArray(task.tags) ? task.tags : [];
  if (tags.includes(row.sourceKey)) return true;
  const recordedCode = detail(task, 'Activity ID');
  const originalPosition = tags.map(tag => /^excel:[^:]+:(\d+):(\d+)$/.exec(tag)).find(Boolean);
  const incomingPosition = /^excel:[^:]+:(\d+):(\d+)$/.exec(row.sourceKey || '');
  const originalSheetIndex = originalPosition?.[1];
  const incomingSheetIndex = incomingPosition?.[1];
  if (!detail(task, 'Source sheet') && originalSheetIndex != null && incomingSheetIndex != null && originalSheetIndex !== incomingSheetIndex) return false;
  if (row.externalCode && recordedCode) return codeKey(row.externalCode) === codeKey(recordedCode) &&
    (!detail(task, 'Source sheet') || key(row.sheet) === key(detail(task, 'Source sheet'))) && key(row.title) === key(task.title);
  // Without an activity ID, row position is the only reliable identity across
  // edited workbook versions. Matching by content alone drops legitimate repeats.
  return Boolean(!row.externalCode && !recordedCode && originalPosition && incomingPosition &&
    originalPosition[2] === incomingPosition[2] &&
    (detail(task, 'Source sheet') ? key(row.sheet) === key(detail(task, 'Source sheet')) : originalSheetIndex === incomingSheetIndex) &&
    Boolean(row.plannedStart || row.deadline) &&
    key(row.title) === key(task.title) && (row.plannedStart || null) === (task.plannedStart || null) &&
    (row.deadline || null) === (task.deadline || null) && (row.assigneeId || null) === (task.assigneeId || null));
}
function predecessor(row, code, rows, existing = []) {
  const matches = rows.filter(candidate => codeKey(candidate.externalCode) === codeKey(code));
  const local = matches.filter(candidate => candidate.sheet === row.sheet);
  const candidates = local.length ? local : matches;
  if (candidates.length > 1) return { issue: `Predecessor ${code} is ambiguous` };
  if (candidates.length === 1) return candidates[0].sourceKey === row.sourceKey
    ? { issue: `Predecessor ${code} refers to this task` } : { row: candidates[0] };
  const saved = existing.filter(task => codeKey(detail(task, 'Activity ID')) === codeKey(code));
  const sameSheet = saved.filter(task => key(detail(task, 'Source sheet')) === key(row.sheet));
  const existingCandidates = sameSheet.length ? sameSheet : saved;
  if (existingCandidates.length > 1) return { issue: `Predecessor ${code} is ambiguous` };
  if (existingCandidates.length === 1) return { task: existingCandidates[0] };
  return { issue: `Predecessor ${code} was not found in this workbook or project` };
}
function parseWorkbook(buffer, filename, users = [], existing = [], options = {}) {
  if (options.dateOrder && !['DMY', 'MDY'].includes(options.dateOrder)) throw Object.assign(new Error('Choose DMY or MDY date order.'), { status: 400 });
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: false });
  const dateOptions = { date1904: !!workbook.Workbook?.WBProps?.date1904, dateOrder: options.dateOrder || null };
  const digest = crypto.createHash('sha256').update(buffer).digest('hex').slice(0, 20);
  const rows = [];
  const warnings = [];
  for (const [sheetIndex, sheetName] of workbook.SheetNames.entries()) {
    if (/^(cover|instructions?|readme|metadata|examples?)$/i.test(clean(sheetName))) continue;
    const sheet = workbook.Sheets[sheetName];
    if (!sheet?.['!ref']) continue;
    const firstRow = XLSX.utils.decode_range(sheet['!ref']).s.r;
    const grid = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: true, blankrows: true });
    const headerIndex = grid.findIndex(cells => Array.isArray(cells) && column(cells, 'title') >= 0);
    if (headerIndex < 0) { warnings.push(`Skipped ${sheetName}: no task or activity column.`); continue; }
    const headers = grid[headerIndex];
    const cols = Object.fromEntries(Object.keys(aliases).map(name => [name, column(headers, name)]));
    const sourceReferenceColumn = key(headers[7]) === 'activityid' && key(headers[25]) === 'status' && !clean(headers[26]) && key(headers[27]) === 'remarks' ? 26 : -1;
    const plannedTimeZone = [cols.startTime, cols.endTime].some(index => index >= 0 && /\bIST\b/i.test(String(headers[index]))) ? 'Asia/Kolkata' : null;
    let context = {};
    let compactRowNumber = grid.slice(0, headerIndex + 1).filter(cells => cells.some(value => clean(value))).length;
    for (let index = headerIndex + 1; index < grid.length; index++) {
      const cells = grid[index] || [];
      if (!cells.some(value => clean(value))) continue;
      compactRowNumber += 1;
      const get = name => cols[name] < 0 ? '' : cells[cols[name]];
      const titleText = clean(get('title'));
      if (!titleText || key(titleText) === key(headers[cols.title])) continue;
      for (const name of ['phase', 'module', 'object']) if (clean(get(name))) context[name] = clean(get(name));
      const rowNumber = firstRow + index + 1;
      const sourceKey = `excel:${digest}:${sheetIndex}:${compactRowNumber}`;
      const ownerText = clean(get('owner'));
      const matched = users.filter(user => user.status === 'active' && key(user.name) === key(ownerText));
      const start = dateValue(get('start'), dateOptions);
      const startTime = timeValue(get('startTime'));
      const due = dateValue(get('due'), dateOptions);
      const endTime = timeValue(get('endTime'));
      const actualEnd = dateValue(get('actualEnd'), dateOptions);
      const actualStart = dateValue(get('actualStart'), dateOptions);
      const rawStatus = clean(get('status'));
      const status = mapStatus(rawStatus);
      const hoursRaw = clean(get('hours'));
      const hours = hoursRaw ? Number(hoursRaw) : null;
      const actualHoursRaw = clean(get('actualHours'));
      const actualHours = actualHoursRaw ? Number(actualHoursRaw) : null;
      const note = clean(get('remarks'));
      const activityId = clean(get('code'));
      const parts = [context.module, context.object, titleText].filter(Boolean);
      const title = parts.join(' · ').slice(0, 200);
      const matchingTask = existing.find(task => sameTask({ sourceKey, sheet: sheetName, externalCode: activityId, title, plannedStart: start, deadline: due, assigneeId: matched.length === 1 ? matched[0].id : null }, task));
      const duplicate = Boolean(matchingTask);
      const needsCompletionDate = duplicate && status === 'Completed' && matchingTask.status === 'Completed' && !matchingTask.completedAt;
      const issues = [];
      const dateIssue = (field, value, parsed) => {
        if (value === '' || parsed) return;
        const match = typeof value === 'string' && /^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})$/.exec(clean(value));
        const ambiguous = match && Number(match[1]) <= 12 && Number(match[2]) <= 12 && !dateOptions.dateOrder;
        issues.push(ambiguous ? `Ambiguous ${field} date: choose a date order` : `Invalid ${field} date`);
      };
      dateIssue('start', get('start'), start);
      dateIssue('deadline', get('due'), due);
      if (get('startTime') !== '' && !startTime) issues.push('Invalid start time');
      if (get('endTime') !== '' && !endTime) issues.push('Invalid end time');
      if (startTime && !start) issues.push('Start time requires a start date');
      if (endTime && !due) issues.push('End time requires an end date');
      if (start && due && start === due && startTime && endTime && endTime <= startTime) issues.push('End time must be after start time');
      dateIssue('actual end', get('actualEnd'), actualEnd);
      dateIssue('actual start', get('actualStart'), actualStart);
      if (start && due && due < start) issues.push('Deadline precedes start date');
      if (hoursRaw && (!Number.isFinite(hours) || hours < 0 || hours > 500)) issues.push('Hours must be between 0 and 500');
      if (actualHoursRaw && (!Number.isFinite(actualHours) || actualHours < 0)) issues.push('Actual hours must be nonnegative');
      if (ownerText && matched.length !== 1) issues.push(matched.length ? 'Ambiguous owner' : 'Owner is not a workspace member');
      if (rawStatus && !status) issues.push(`Unknown status "${rawStatus}"`);
      if (status === 'Completed' && !actualEnd && get('actualEnd') === '') issues.push(needsCompletionDate ? 'Existing completed task needs an actual completion date' : 'Completed task needs an actual completion date');
      if (key(rawStatus) === 'delayed') issues.push('Delayed source status mapped to To Do; review the deadline and blocker');
      if (clean(get('priority')) && !mapPriority(get('priority'))) issues.push(`Unknown priority "${clean(get('priority'))}"`);
      if (['Blocked', 'Paused', 'On Hold'].includes(status) && (note.length < 10 || note.length > 1000)) issues.push('Blocked, paused, or on hold requires a reason of 10 to 1000 characters');
      if (needsCompletionDate && actualEnd) issues.push('Existing completed task has no completion date; select to repair it');
      else if (duplicate && !needsCompletionDate) issues.push('Matching task already exists');
      const sourceDetails = [['Activity ID', activityId], ['Source sheet', sheetName], ['Phase', context.phase], ['Team', clean(get('team'))], ['Source owner', ownerText && matched.length !== 1 ? ownerText : ''], ['Functional SPOC', clean(get('functionalSpoc'))], ['Technical SPOC', clean(get('technicalSpoc'))], ['Tier', clean(get('tier'))], ['Last volume reference', clean(get('lastVolumeRef'))], ['Data volume', clean(get('volume'))], ['Consideration', clean(get('consideration'))], ['Primary loading sequence', clean(get('primarySequence'))], ['Secondary loading sequence', clean(get('secondarySequence'))], ['Source reference', sourceReferenceColumn >= 0 ? clean(cells[sourceReferenceColumn]) : ''], ['Source status', rawStatus], ['Remarks', note]];
      rows.push({ sourceKey, sheet: sheetName, rowNumber, externalCode: activityId,
        title, description: sourceDetails.filter(([, value]) => value).map(([label, value]) => `${label}: ${value}`).join('\n'),
        phase: context.phase || null, module: context.module || null, dataObject: context.object || null,
        ownerText, assigneeId: matched.length === 1 ? matched[0].id : null,
        status: status || rawStatus || 'To Do',
        priority: mapPriority(get('priority')), plannedStart: start, plannedStartTime: startTime, deadline: due, plannedEndTime: endTime, plannedTimeZone, actualStart, actualEnd,
        estimatedHours: hours, actualHours, predecessorText: clean(get('predecessor')), reason: note,
        duplicate, needsCompletionDate, invalid: issues.some(issue => /^(Invalid|Ambiguous .* date|Deadline precedes|End time must|Start time requires|End time requires|Hours must|Unknown |Blocked, paused)/.test(issue)), issues });
    }
  }
  if (rows.length > 1000) throw Object.assign(new Error('Workbook exceeds the 1,000-task import limit.'), { status: 400 });
  if (!rows.length) throw Object.assign(new Error('No task rows found. Include an Activity Description or Task Title column.'), { status: 400 });
  for (const row of rows) for (const code of row.predecessorText.split(/[,;\n]+/).map(value => value.trim()).filter(Boolean)) {
    const match = predecessor(row, code, rows, existing);
    if (match.issue) row.issues.push(match.issue);
  }
  return { filename, digest, rows, warnings };
}
module.exports = { parseWorkbook, dateValue, timeValue, mapStatus, sameTask, predecessor };
