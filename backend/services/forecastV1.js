const crypto = require('node:crypto');

const DAY = 86400000;
const OPEN = new Set(['to do', 'in progress', 'review', 'blocked']);
const ACTIVE_PROJECT = new Set(['planning', 'in progress']);
const DELIVERY_ROLES = new Set(['user', 'manager', 'pmo']);
const dateOk = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
const epoch = value => Date.parse(`${value}T00:00:00Z`);
const dateKey = value => new Date(value).toISOString().slice(0, 10);
const monday = value => {
  const day = new Date(epoch(value)).getUTCDay();
  return dateKey(epoch(value) - ((day + 6) % 7) * DAY);
};
const addDays = (value, days) => dateKey(epoch(value) + days * DAY);
const weekday = value => { const day = new Date(epoch(value)).getUTCDay(); return day !== 0 && day !== 6; };
const round1 = value => Math.round((value + Number.EPSILON) * 10) / 10;
const finiteHours = value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : null;

function localToday(asOf, timezone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(asOf).filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function canonical(value) {
  if (value === undefined) return 'null';
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
}
const hash = value => crypto.createHash('sha256').update(canonical(value)).digest('hex');
const mean = values => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
function percentile7(values, probability) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const position = (sorted.length - 1) * probability;
  const lower = Math.floor(position), upper = Math.ceil(position);
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower);
}
function naive4(series, horizon = 1) {
  if (series.length < 4) return null;
  return Math.max(0, mean(series.slice(-4)));
}

function holtFit(series, alpha, beta) {
  let level = series[0], trend = series[1] - series[0], error = 0;
  for (let index = 1; index < series.length; index++) {
    const predicted = level + 0.9 * trend;
    error += (series[index] - predicted) ** 2;
    const nextLevel = alpha * series[index] + (1 - alpha) * predicted;
    trend = beta * (nextLevel - level) + (1 - beta) * 0.9 * trend;
    level = nextLevel;
  }
  return { level, trend, error, alpha, beta };
}
function holtDamped(series, horizon = 1) {
  if (series.length < 12) return null;
  let best = null;
  for (let ai = 1; ai <= 9; ai++) for (let bi = 1; bi <= 9; bi++) {
    const fit = holtFit(series, ai / 10, bi / 10);
    if (!best || fit.error < best.error) best = fit;
  }
  let dampingSum = 0;
  for (let step = 1; step <= horizon; step++) dampingSum += 0.9 ** step;
  return Math.max(0, best.level + dampingSum * best.trend);
}
function wmape(actuals, forecasts) {
  const denominator = actuals.reduce((sum, actual) => sum + actual, 0);
  return denominator > 0 ? actuals.reduce((sum, actual, index) => sum + Math.abs(actual - forecasts[index]), 0) / denominator : null;
}

function chooseMethod(series) {
  const horizons = [1, 2, 4];
  const origins = [];
  for (let origin = 8; origin < series.length; origin++) if (horizons.some(h => origin + h <= series.length)) origins.push(origin);
  const selectedOrigins = origins.slice(-12);
  const evaluate = (method, evaluationOrigins) => {
    const byHorizon = new Map(horizons.map(h => [h, []]));
    const scaled = new Map(horizons.map(h => [h, []]));
    for (const origin of evaluationOrigins) {
      const training = series.slice(0, origin);
      const scale = mean(training.slice(1).map((value, index) => Math.abs(value - training[index])));
      if (!scale) continue;
      for (const horizon of horizons) {
        if (origin + horizon > series.length) continue;
        const prediction = method === 'holt_damped' ? holtDamped(training, horizon) : naive4(training, horizon);
        if (prediction === null) continue;
        const actual = series[origin + horizon - 1];
        byHorizon.get(horizon).push({ actual, prediction, error: actual - prediction });
        scaled.get(horizon).push(Math.abs(actual - prediction) / scale);
      }
    }
    const perHorizon = horizons.map(h => mean(scaled.get(h))).filter(value => value !== null);
    return { mase: mean(perHorizon), byHorizon };
  };
  const comparisonOrigins = selectedOrigins.filter(origin => origin >= 12);
  const naive = evaluate('naive4', comparisonOrigins.length ? comparisonOrigins : selectedOrigins);
  const holt = evaluate('holt_damped', comparisonOrigins);
  const holtWins = holt.mase !== null && naive.mase !== null && holt.mase <= 0.9 * naive.mase;
  const method = holtWins ? 'holt_damped' : 'naive4';
  const errors = new Map(Array.from({ length: 12 }, (_, index) => [index + 1, []]));
  for (const origin of origins.slice(-12)) {
    const training = series.slice(0, origin);
    for (let horizon = 1; horizon <= 12 && origin + horizon <= series.length; horizon++) {
      const prediction = method === 'holt_damped' ? holtDamped(training, horizon) : naive4(training, horizon);
      if (prediction !== null) errors.get(horizon).push({ actual: series[origin + horizon - 1], prediction, error: series[origin + horizon - 1] - prediction });
    }
  }
  return { method, scores: { naive4: naive.mase, holt_damped: holt.mase }, validationErrors: (holtWins ? holt : naive).byHorizon, errors };
}

function distribute(hours, start, due, fromDate, untilDate) {
  if (!dateOk(start) || !dateOk(due) || due < start || hours === null) return null;
  const days = Math.round((epoch(due) - epoch(start)) / DAY) + 1;
  const result = new Map();
  for (let cursor = Math.max(epoch(start), epoch(fromDate)); cursor <= Math.min(epoch(due), epoch(untilDate)); cursor += DAY) {
    const week = monday(dateKey(cursor));
    result.set(week, (result.get(week) || 0) + hours / days);
  }
  return result;
}

function forecastV1(input) {
  const asOf = new Date(input.as_of || new Date());
  if (Number.isNaN(asOf.valueOf())) throw new Error('Invalid as_of.');
  const timezone = input.timezone || 'Asia/Kolkata';
  const today = localToday(asOf, timezone);
  const start = input.start_date, due = input.due_date;
  if (!dateOk(start) || !dateOk(due) || due < start) return { version: 'forecast-v1', as_of: asOf.toISOString(), weeks: [], excluded_invalid_dates: 1, inputs_hash: hash({ invalid: [start, due], as_of: asOf.toISOString() }) };
  const first = monday(start > today ? start : today);
  const last = monday(due);
  const weeks = [];
  for (let cursor = first; cursor <= last && weeks.length < 12; cursor = addDays(cursor, 7)) weeks.push(cursor);
  const horizonEnd = weeks.length ? addDays(weeks[weeks.length - 1], 6) : due;
  const known = row => !row.created_at && !row.createdAt || new Date(row.created_at || row.createdAt) <= asOf;
  const projects = (input.projects || []).filter(known);
  const projectIds = new Set(projects.filter(project => ACTIVE_PROJECT.has(String(project.status || '').toLowerCase())).map(project => project.id));
  const tasks = (input.tasks || []).filter(known);
  const taskById = new Map(tasks.map(task => [task.id, task]));
  const primaryByTask = new Map((input.task_skills || []).filter(row => row.is_primary && taskById.has(row.task_id) && known(row)).map(row => [row.task_id, row.skill_id]));
  const members = (input.members || []).filter(member => member.status === 'active' && known(member));
  const memberIds = new Set(members.map(member => member.user_id));
  const users = (input.users || []).filter(user => memberIds.has(user.id) && user.status === 'active' && DELIVERY_ROLES.has(String(user.role || '').toLowerCase()) && known(user));
  const skillById = new Map((input.skills || []).map(skill => [skill.id, String(skill.name || '').trim().toLowerCase()]));
  const selectedSkill = input.primary_skill_id;
  const entries = (input.time_entries || []).filter(entry => memberIds.has(entry.user_id) && known(entry) && dateOk(entry.entry_date) && entry.entry_date <= today);
  const observed = [...new Set(entries.map(entry => monday(entry.entry_date)))].sort();
  const series = observed.map(week => entries.filter(entry => monday(entry.entry_date) === week && primaryByTask.get(entry.task_id) === selectedSkill).reduce((sum, entry) => sum + Number(entry.hours || 0), 0));
  const notShown = observed.length < 8 || series.slice(-8).every(value => value === 0);
  const choice = chooseMethod(series);
  const chosenErrors = [...choice.validationErrors.values()].flat();
  const accuracy = wmape(chosenErrors.map(item => item.actual), chosenErrors.map(item => item.prediction));
  const confidence = notShown ? 'Not shown' : accuracy !== null && accuracy <= 0.20 && observed.length >= 26 ? 'High' : accuracy !== null && accuracy <= 0.35 && observed.length >= 12 ? 'Medium' : 'Low';
  const currentCommitted = new Map(), draftCommitted = new Map();
  let excludedUnknown = 0, excludedInvalid = 0;
  for (const task of tasks) {
    if (!OPEN.has(String(task.status || '').toLowerCase()) || !projectIds.has(task.projectId) || primaryByTask.get(task.id) !== selectedSkill) continue;
    const taskStart = task.start_date || task.plannedStart, taskDue = task.due_date || task.deadline;
    if (!dateOk(taskStart) || !dateOk(taskDue) || taskDue < taskStart) { excludedInvalid++; continue; }
    const amount = finiteHours(task.estimatedHours ?? task.estimated_hours) ?? finiteHours(task.ai_estimate_hours);
    if (amount === null) { excludedUnknown++; continue; }
    const spread = distribute(amount, taskStart, taskDue, today, horizonEnd);
    for (const [week, hours] of spread) currentCommitted.set(week, (currentCommitted.get(week) || 0) + hours);
  }
  const draft = input.draft;
  if (draft && draft.primary_skill_id === selectedSkill) {
    const spread = distribute(finiteHours(draft.estimated_hours), draft.start_date, draft.due_date, today, horizonEnd);
    if (spread) for (const [week, hours] of spread) draftCommitted.set(week, hours);
  }
  const latestImport = (input.org_leave_imports || []).filter(row => new Date(row.imported_at) <= asOf).sort((a, b) => new Date(b.imported_at) - new Date(a.imported_at))[0];
  const leaveStatus = !latestImport ? 'unknown' : asOf - new Date(latestImport.imported_at) > DAY ? 'stale' : 'current';
  const leave = (input.org_leave || []).filter(row => new Date(row.imported_at) <= asOf && dateOk(row.start_date) && dateOk(row.end_date));
  const appLeave = new Map();
  for (const row of input.leave_fraction || []) {
    if (!row.user_id || !dateOk(row.date) || !Number.isFinite(Number(row.fraction))) continue;
    const key = `${row.user_id}:${row.date}`;
    appLeave.set(key, Math.max(appLeave.get(key) || 0, Math.min(1, Math.max(0, Number(row.fraction)))));
  }
  const weekRows = weeks.map((week, index) => {
    if (notShown) return { week_start: week, status: 'Not shown' };
    const horizon = Math.max(1, Math.round((epoch(week) - epoch(monday(today))) / (7 * DAY)) + 1);
    const forecast = choice.method === 'holt_damped' ? holtDamped(series, horizon) : naive4(series, horizon);
    const point = forecast ?? 0;
    const errorSet = choice.errors.get(horizon) || [];
    const range = errorSet.length >= 8 ? [Math.max(0, point + percentile7(errorSet.map(item => item.error), 0.1)), Math.max(0, point + percentile7(errorSet.map(item => item.error), 0.9))] : null;
    const committed = currentCommitted.get(week) || 0;
    const demand = Math.max(committed, point);
    let supply = 0;
    for (const user of users) {
      const personSkills = [...new Set((Array.isArray(user.skills) ? user.skills : String(user.skills || '').split(',')).flatMap(value => String(value).split(',').map(name => name.trim().toLowerCase())).filter(name => [...skillById.values()].includes(name)))];
      if (!personSkills.length || !personSkills.includes(skillById.get(selectedSkill))) continue;
      let absentDays = 0;
      for (let day = week; day <= addDays(week, 6); day = addDays(day, 1)) {
        if (!weekday(day)) continue;
        const imported = leave.some(row => (row.user_id === user.id || row.email_lower === String(user.email || '').toLowerCase()) && row.start_date <= day && row.end_date >= day) ? 1 : 0;
        absentDays += Math.max(imported, appLeave.get(`${user.id}:${day}`) || 0);
      }
      supply += Math.max(0, 40 * 0.85 - absentDays * 8) / personSkills.length;
    }
    const ifAddedDemand = Math.max(committed + (draftCommitted.get(week) || 0), point);
    const currentGap = round1(demand - supply);
    const ifAddedGap = round1(ifAddedDemand - supply);
    return {
      week_start: week, status: 'Shown', demand_p50: round1(demand),
      demand_range: range ? range.map(value => round1(Math.max(committed, value))) : null,
      supply: round1(supply), supply_provisional: leaveStatus === 'unknown', gap: currentGap,
      if_added_gap: ifAddedGap, becomes_deficit: currentGap <= 0 && ifAddedGap > 0,
      confidence
    };
  });
  const material = { as_of: asOf.toISOString(), timezone, selectedSkill, observed, series, weeks, projects: projects.map(p => [p.id, p.status]).sort(), tasks: tasks.map(t => [t.id, t.status, t.start_date, t.due_date, t.estimatedHours, t.ai_estimate_hours]).sort(), task_skills: [...primaryByTask].sort(), skills: [...skillById].sort(), entries: entries.map(e => [e.task_id, e.user_id, e.entry_date, e.hours]).sort(), members: members.map(m => [m.user_id, m.status]).sort(), users: users.map(u => [u.id, [...new Set((Array.isArray(u.skills) ? u.skills : String(u.skills || '').split(',')).flatMap(value => String(value).split(',').map(name => name.trim().toLowerCase())))].sort(), u.email]).sort(), leave: leave.map(l => [l.user_id, l.email_lower, l.start_date, l.end_date]).sort(), appLeave: [...appLeave].sort(), latestImport: latestImport?.imported_at, draft: draft ? [draft.primary_skill_id, draft.start_date, draft.due_date, draft.estimated_hours] : null };
  return { version: 'forecast-v1', as_of: asOf.toISOString(), timezone, skill_id: selectedSkill, weeks: weekRows, confidence, method: choice.method, scores: choice.scores, observed_weeks: observed.length, excluded_unknown_hours: excludedUnknown, excluded_invalid_dates: excludedInvalid, leave_status: leaveStatus, leave_last_synced: latestImport?.imported_at || null, inputs_hash: hash(material) };
}

module.exports = { forecastV1, naive4, holtDamped, chooseMethod, wmape, percentile7, monday, distribute, canonical, hash };
