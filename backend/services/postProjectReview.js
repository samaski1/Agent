const { createHash } = require('crypto');
const C = require('./postProjectReviewConfig');

const DAY = 86400000;
const TYPE_LABELS = Object.freeze({
  backend_api: 'Backend API', frontend_ui: 'Frontend UI', qa_testing: 'QA Testing',
  integration: 'Integration', data_migration: 'Data Migration', documentation: 'Documentation',
  other: 'Other', 'Backend API': 'Backend API', 'Frontend UI': 'Frontend UI',
  'QA Testing': 'QA Testing', Integration: 'Integration', 'Data Migration': 'Data Migration',
  Documentation: 'Documentation', Other: 'Other'
});
const PRIORITY = { High: 0, Medium: 1, Low: 2 };
const median = values => {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};
const date = value => value ? new Date(value).getTime() : NaN;
const days = (end, start) => Math.round((date(end) - date(start)) / DAY);
const ratio = (numerator, denominator) => denominator > 0 ? numerator / denominator : null;
const severity = (value, high, medium) => value >= high ? 'High' : value >= medium ? 'Medium' : null;
const labelFor = n => n >= C.PATTERN_MIN ? 'pattern' : 'indicative';
const stable = value => Array.isArray(value) ? value.map(stable) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])])) : value;
const pct = value => Math.round(value * 100);
const cleanType = value => TYPE_LABELS[value] || 'Other';

function analyzePostProjectReview(input) {
  const at = date(input.at);
  if (!Number.isFinite(at)) throw new Error('A valid generation time is required.');
  const project = input.project || {};
  const taskRows = (input.tasks || []).filter(row => !row.deleted && (!Number.isFinite(date(row.createdAt)) || date(row.createdAt) <= at));
  const tasks = taskRows.map(row => ({
    id: String(row.id), status: row.status, taskType: cleanType(row.task_type || row.taskType),
    estimate: Number(row.estimatedHours) > 0 ? Number(row.estimatedHours) : null,
    logged: Number(row.loggedHours) > 0 ? Number(row.loggedHours) : null,
    createdAt: row.createdAt || null, startedAt: row.startedAt || row.start_date || null,
    completedAt: row.completedAt || null, deadline: row.deadline || row.due_date || null,
    plannedStart: row.plannedStart || row.start_date || null
  })).sort((a, b) => a.id.localeCompare(b.id));
  const taskIds = new Set(tasks.map(task => task.id));
  const known = (rows, key) => (rows || []).filter(row => !row[key] || date(row[key]) <= at);
  const events = known(input.statusHistory, 'occurred_at').filter(row => taskIds.has(String(row.task_id)))
    .map(row => ({ task_id: String(row.task_id), event_type: row.event_type, from_status: row.from_status || null,
      to_status: row.to_status || null, blocked_cause: ['dependency','approval','resource','client'].includes(row.blocked_cause) ? row.blocked_cause : 'unknown',
      occurred_at: row.occurred_at }))
    .sort((a, b) => date(a.occurred_at) - date(b.occurred_at) || a.task_id.localeCompare(b.task_id));
  const entries = known(input.timeEntries, 'created_at').filter(row => taskIds.has(String(row.task_id)) && date(row.entry_date) <= at)
    .map(row => ({ task_id: String(row.task_id), hours: Number(row.hours), entry_date: row.entry_date, created_at: row.created_at || null }))
    .sort((a, b) => a.task_id.localeCompare(b.task_id) || String(a.entry_date).localeCompare(String(b.entry_date)));
  const escalations = known(input.escalations, 'createdAt').map(row => ({ id: String(row.id), level: row.level || null, raisedDate: row.raisedDate || row.createdAt || null, resolvedAt: row.resolvedAt || null }))
    .sort((a, b) => a.id.localeCompare(b.id));
  const changes = known(input.changeRequests, 'createdAt').map(row => ({ id: String(row.id), raisedDate: row.raisedDate || row.createdAt || null,
    decisionDate: row.decisionDate || null, status: row.status || null, hours: Number(row.hours) > 0 ? Number(row.hours) : null }))
    .sort((a, b) => a.id.localeCompare(b.id));
  const dependencies = known(input.dependencies, 'createdAt').map(row => ({ fromTaskId: String(row.fromTaskId), toTaskId: String(row.toTaskId) }))
    .filter(row => taskIds.has(row.fromTaskId) && taskIds.has(row.toTaskId))
    .sort((a, b) => a.fromTaskId.localeCompare(b.fromTaskId) || a.toTaskId.localeCompare(b.toTaskId));
  const comparisons = (input.comparisons || []).map(row => ({ scheduleDays: Number.isFinite(row.scheduleDays) ? row.scheduleDays : null,
    blockedShare: Number.isFinite(row.blockedShare) ? row.blockedShare : null }))
    .sort((a, b) => (a.scheduleDays ?? Infinity) - (b.scheduleDays ?? Infinity) || (a.blockedShare ?? Infinity) - (b.blockedShare ?? Infinity));
  const snapshot = {
    project: { id: project.id, status: project.status, startDate: project.startDate || null,
      baseline_end_date: project.baseline_end_date || null, completed_at: project.completed_at || null,
      cancelled_at: project.cancelled_at || null },
    tasks, deletedCount: Math.max(Number(input.deletedCount) || 0, (input.tasks || []).filter(row => row.deleted).length),
    events, entries, escalations, changes, dependencies, comparisons
  };
  const inputs_hash = createHash('sha256').update(JSON.stringify(stable(snapshot))).digest('hex');
  const done = tasks.filter(task => ['Done', 'Completed'].includes(task.status));
  const entryHours = new Map();
  for (const entry of entries) if (Number.isFinite(entry.hours) && entry.hours > 0) entryHours.set(entry.task_id, (entryHours.get(entry.task_id) || 0) + entry.hours);
  const actual = task => entryHours.get(task.id) ?? task.logged;
  const covered = done.filter(task => task.estimate !== null && actual(task) !== null && Number.isFinite(date(task.completedAt)));
  const coverage_value = ratio(covered.length, done.length);
  const coverage_grade = coverage_value === null ? 'Not recorded' : coverage_value >= C.COVERAGE_COMPLETE ? 'Complete' : coverage_value >= C.COVERAGE_PARTIAL ? 'Partial' : 'Limited';
  const cancelled = String(project.status).toLowerCase() === 'cancelled';
  const eligible = ['completed', 'cancelled'].includes(String(project.status).toLowerCase());
  if (!eligible) throw new Error('Only completed or cancelled projects can be reviewed.');
  const completionKey = cancelled ? project.cancelled_at : project.completed_at;
  const summary_lines = [`${done.length} of ${tasks.length} tasks completed.`, coverage_value === null ? 'Data coverage: not recorded.' : `Data coverage: ${coverage_grade} (${pct(coverage_value)}%).`];
  const data_notes = [];
  const deletedCount = snapshot.deletedCount;
  if (deletedCount) data_notes.push(`${deletedCount} deleted tasks excluded.`);
  const noEstimate = done.filter(task => task.estimate === null).length;
  if (noEstimate) data_notes.push(`${noEstimate} completed tasks have no positive estimate.`);
  const noActual = done.filter(task => actual(task) === null).length;
  if (noActual) data_notes.push(`${noActual} completed tasks have no recorded actual hours.`);
  if (cancelled) summary_lines.push('Project cancelled; no delivery outcome is stated.');

  const findings = [];
  const recommendations = [];
  const went_well = [];
  const estimate_accuracy = [];
  const add = (code, n, rawSeverity, text, ids, recommendation) => {
    if (!rawSeverity || n < C.MIN_N) return;
    const label = labelFor(n);
    const effectiveSeverity = label === 'indicative' && rawSeverity === 'High' ? 'Medium' : rawSeverity;
    const evidence = [...new Set(ids || [])].sort().slice(0, 20);
    findings.push({ code, severity: effectiveSeverity, label, n, text, evidence_count: (ids || []).length, evidence_task_ids: evidence });
    if (recommendation) recommendations.push({ finding_code: code, severity: effectiveSeverity, label,
      evidence_count: (ids || []).length, evidence_task_ids: evidence, suggested_owner_role: recommendation.role || 'manager',
      category: recommendation.category, applies_to: recommendation.applies_to, text: recommendation.text });
  };

  const baseline = project.baseline_end_date;
  const completed = project.completed_at;
  const variance = !cancelled && Number.isFinite(date(baseline)) && Number.isFinite(date(completed)) ? days(completed, baseline) : null;
  const duration = Number.isFinite(date(project.startDate)) && Number.isFinite(date(baseline)) ? Math.max(1, days(baseline, project.startDate)) : null;
  if (!cancelled && variance !== null) {
    summary_lines.push(variance > 0 ? `Delivered ${variance} days late against the baseline end date.` : variance < 0
      ? `Delivered ${Math.abs(variance)} days early against the baseline end date.` : 'Delivered on the baseline end date.');
    if (variance <= 0) went_well.push('Delivered on or before the baseline end date.');
    if (duration !== null && variance > 0) add('F1', done.length,
      variance / duration > 0.20 ? 'High' : variance / duration > 0.10 ? 'Medium' : null,
      `Schedule exceeded the baseline by ${variance} days.`, done.map(task => task.id),
      { category: 'planning', applies_to: 'planning', text: `Review planning assumptions: the schedule ran ${variance} days over the baseline.` });
  } else if (!cancelled) data_notes.push('Schedule variance unknown (no baseline recorded).');

  if (done.length < C.MIN_DONE_TASKS) {
    data_notes.push(`Fewer than ${C.MIN_DONE_TASKS} completed tasks; findings are not available.`);
    return { status: 'note', method_version: 'review-v1', inputs_hash, completion_key: completionKey,
      coverage_grade, coverage_value, summary_lines: summary_lines.slice(0, 5), findings: [], recommendations: [], went_well: [],
      estimate_accuracy: [], data_notes };
  }

  const byType = new Map();
  for (const task of done) if (task.estimate !== null && actual(task) !== null) {
    if (!byType.has(task.taskType)) byType.set(task.taskType, []);
    byType.get(task.taskType).push({ id: task.id, ratio: actual(task) / task.estimate });
  }
  for (const [type, rows] of [...byType].sort(([a], [b]) => a.localeCompare(b))) {
    if (rows.length < C.MIN_N) continue;
    const value = median(rows.map(row => row.ratio));
    estimate_accuracy.push({ type, n: rows.length, median_ratio: Number(value.toFixed(2)), direction: value >= 1.1 ? 'under' : value <= 0.9 ? 'over' : 'within' });
    if (rows.length >= C.PATTERN_MIN && value >= 0.9 && value <= 1.1) went_well.push(`${type} estimates were within 10% of recorded hours.`);
    const high = value >= 1.5 || value <= 0.5;
    const medium = value >= C.ESTIMATE_UNDER || value <= C.ESTIMATE_OVER;
    if (medium) {
      const direction = value > 1 ? 'under' : 'over';
      const adjustment = Math.round(Math.abs(value - 1) * 100);
      add(`F2:${type}`, rows.length, high ? 'High' : 'Medium', `${type} estimates were ${direction} actual hours at a median ratio of ${value.toFixed(2)}.`,
        rows.map(row => row.id), { category: 'estimation', applies_to: 'estimation', text: `${direction === 'under' ? 'Raise' : 'Lower'} estimates for ${type} work by about ${adjustment}% on similar projects.` });
    }
  }
  if (!estimate_accuracy.length) data_notes.push('Estimate accuracy not recorded.');

  const byTask = new Map(tasks.map(task => [task.id, task]));
  const blocked = [];
  const activeBlocks = new Map();
  let reworkIds = [];
  const assignmentIds = [];
  for (const event of events) {
    if (event.event_type === 'assignment') {
      const task = byTask.get(event.task_id);
      if (task && Number.isFinite(date(task.startedAt)) && date(event.occurred_at) > date(task.startedAt)) assignmentIds.push(task.id);
      continue;
    }
    if (['Review', 'Done', 'Completed'].includes(event.from_status) && event.to_status === 'In Progress') reworkIds.push(event.task_id);
    if (event.to_status === 'Blocked') activeBlocks.set(event.task_id, { start: event.occurred_at, cause: event.blocked_cause });
    else if (activeBlocks.has(event.task_id)) {
      const start = activeBlocks.get(event.task_id);
      const elapsed = Math.max(0, (date(event.occurred_at) - date(start.start)) / DAY);
      blocked.push({ id: event.task_id, cause: start.cause, days: elapsed });
      activeBlocks.delete(event.task_id);
    }
  }
  for (const [id, start] of activeBlocks) {
    const task = byTask.get(id);
    const end = Number.isFinite(date(task?.completedAt)) ? Math.min(date(task.completedAt), at) : at;
    blocked.push({ id, cause: start.cause, days: Math.max(0, (end - date(start.start)) / DAY) });
  }
  const blockedDays = blocked.reduce((sum, row) => sum + row.days, 0);
  if (!blocked.length) data_notes.push('No blocked time recorded.');
  else if (blockedDays > 0) {
    const causes = new Map();
    for (const row of blocked) causes.set(row.cause, (causes.get(row.cause) || 0) + row.days);
    const [topCause, topDays] = [...causes].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
    const share = topDays / blockedDays;
    const causeText = { dependency: 'Model recurring dependencies explicitly during planning and agree dates with the owning teams.',
      approval: 'Pre-clear approvals before the work needs them, or add a second approver.', resource: 'Confirm skill availability before the start date.',
      client: 'Agree client input dates at kickoff and track them as dependencies.', unknown: 'Record a reason every time a task is blocked.' };
    add('F3', blocked.length, severity(share, 0.50, C.BLOCKED_TOP_SHARE), `${pct(share)}% of recorded blocked time was marked ${topCause}.`,
      blocked.filter(row => row.cause === topCause).map(row => row.id), { category: 'process', applies_to: 'process', text: causeText[topCause] });
    const unknownShare = (causes.get('unknown') || 0) / blockedDays;
    if (unknownShare > C.BLOCKED_UNKNOWN_SHARE) add('F3-data', blocked.length, 'Medium', `${pct(unknownShare)}% of blocked time has an unknown cause.`,
      blocked.filter(row => row.cause === 'unknown').map(row => row.id), { category: 'data', applies_to: 'data', text: causeText.unknown });
  }
  const taskDays = done.reduce((sum, task) => sum + (Number.isFinite(date(task.startedAt)) && Number.isFinite(date(task.completedAt)) ? Math.max(0, days(task.completedAt, task.startedAt)) : 0), 0);
  if (taskDays > 0 && blockedDays / taskDays < 0.05) went_well.push('Recorded blocked time was below 5% of task-days.');

  const delayedIds = done.filter(task => Number.isFinite(date(task.deadline)) && Number.isFinite(date(task.completedAt)) && days(task.completedAt, task.deadline) > 0 &&
    dependencies.some(link => link.fromTaskId === task.id && Number.isFinite(date(byTask.get(link.toTaskId)?.startedAt)) &&
      Number.isFinite(date(byTask.get(link.toTaskId)?.plannedStart)) && days(byTask.get(link.toTaskId).startedAt, byTask.get(link.toTaskId).plannedStart) > 0)).map(task => task.id);
  add('F4', delayedIds.length, severity(delayedIds.length, 5, 3), `${delayedIds.length} late tasks had downstream starts after plan.`, delayedIds,
    { category: 'planning', applies_to: 'planning', text: 'Add schedule buffer after tasks that many other tasks wait on.' });

  const resolvedDays = escalations.filter(row => Number.isFinite(date(row.raisedDate)) && Number.isFinite(date(row.resolvedAt)))
    .map(row => Math.max(0, (date(row.resolvedAt) - date(row.raisedDate)) / DAY));
  const escalationMedian = median(resolvedDays);
  const highest = escalations.filter(row => ['critical', 'executive', 'level 3'].includes(String(row.level || '').toLowerCase())).length;
  if (escalations.length && !highest) went_well.push('No escalations reached the highest level.');
  if (escalationMedian !== null) add('F5', resolvedDays.length,
    escalationMedian > 10 ? 'High' : escalationMedian > C.ESCALATION_DAYS ? 'Medium' : null,
    `Median escalation resolution time was ${Math.round(escalationMedian)} days; ${highest} reached the highest level.`, [],
    { category: 'process', applies_to: 'process', text: 'Review escalation response times and approver coverage at each level.' });
  else data_notes.push('Escalation resolution time not recorded.');

  const scopeIds = tasks.filter(task => Number.isFinite(date(project.startDate)) && Number.isFinite(date(task.createdAt)) && date(task.createdAt) > date(project.startDate)).map(task => task.id);
  const scopeShare = ratio(scopeIds.length, tasks.length);
  if (scopeShare !== null) add('F6', tasks.length, severity(scopeShare, 0.35, C.SCOPE_GROWTH),
    `${pct(scopeShare)}% of tasks were added after project start; ${changes.length} change requests were recorded.`, scopeIds,
    { category: 'process', applies_to: 'process', text: 'Hold a scope checkpoint at 25% and 50% of the schedule and route additions through change requests.' });
  else data_notes.push('Scope growth not recorded.');

  reworkIds = [...new Set(reworkIds)].filter(id => done.some(task => task.id === id));
  if (events.some(event => event.event_type === 'status')) add('F7', done.length, severity(reworkIds.length / done.length, 0.30, C.REWORK_SHARE),
    `${pct(reworkIds.length / done.length)}% of completed tasks returned to In Progress after review or completion.`, reworkIds,
    { category: 'process', applies_to: 'process', text: 'Agree acceptance criteria before work starts and add a review checklist.' });
  else data_notes.push('Rework history not recorded.');

  const handed = [...new Set(assignmentIds)].filter(id => done.some(task => task.id === id));
  if (done.length >= 5 && handed.length >= 5) {
    const cycle = task => Number.isFinite(date(task.startedAt)) && Number.isFinite(date(task.completedAt)) ? days(task.completedAt, task.startedAt) : null;
    const handedMedian = median(done.filter(task => handed.includes(task.id)).map(cycle));
    const otherMedian = median(done.filter(task => !handed.includes(task.id)).map(cycle));
    const extra = handedMedian !== null && otherMedian !== null ? ` Median cycle time was ${handedMedian} versus ${otherMedian} days.` : '';
    add('F8', done.length, severity(handed.length / done.length, 0.25, C.REASSIGNED_SHARE),
      `${pct(handed.length / done.length)}% of completed tasks changed assignment after starting.${extra}`, handed,
      { category: 'planning', applies_to: 'planning', text: 'Match skills at assignment time to avoid handing tasks over mid-way.' });
  } else data_notes.push('Mid-task handover history not recorded.');

  add('F9', done.length, coverage_value === null ? null : coverage_value < C.COVERAGE_PARTIAL ? 'High' : coverage_value < C.COVERAGE_COMPLETE ? 'Medium' : null,
    `Data coverage was ${pct(coverage_value)}%.`, done.filter(task => !covered.includes(task)).map(task => task.id),
    { category: 'data', applies_to: 'data', text: 'Log time and dates as work happens so future reviews and forecasts have data.' });
  if (coverage_grade === 'Complete') went_well.push('Completed-task data coverage was at least 80%.');
  if (variance !== null) {
    const sample = comparisons.map(row => row.scheduleDays).filter(Number.isFinite);
    if (sample.length >= C.MIN_N) summary_lines.push(`Schedule variance was ${variance} days versus a workspace median of ${Math.round(median(sample))} days.`);
  }
  if (taskDays > 0) {
    const sample = comparisons.map(row => row.blockedShare).filter(Number.isFinite);
    if (sample.length >= C.MIN_N) summary_lines.push(`Blocked share was ${pct(blockedDays / taskDays)}% versus a workspace median of ${pct(median(sample))}%.`);
  }
  findings.sort((a, b) => PRIORITY[a.severity] - PRIORITY[b.severity] || b.n - a.n || a.code.localeCompare(b.code));
  recommendations.sort((a, b) => PRIORITY[a.severity] - PRIORITY[b.severity] || b.evidence_count - a.evidence_count || a.finding_code.localeCompare(b.finding_code));
  return { status: 'draft', method_version: 'review-v1', inputs_hash, completion_key: completionKey,
    coverage_grade, coverage_value, summary_lines: summary_lines.slice(0, 5), findings, recommendations,
    went_well, estimate_accuracy, data_notes };
}

module.exports = { analyzePostProjectReview, median };
