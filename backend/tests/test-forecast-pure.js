const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { forecastV1, naive4, wmape, holtDamped, chooseMethod, percentile7 } = require('../services/forecastV1');
const { forecastSampleInput } = require('../services/forecastSample');
const { parseSkillValues } = require('../migrations/20261012_task_forecast_data');
const { readLeaveCsv } = require('../scripts/import-leave');

function fixture(count = 8) {
  const dates = Array.from({ length: count }, (_, index) => new Date(Date.parse('2026-07-27T00:00:00Z') + index * 7 * 86400000).toISOString().slice(0, 10));
  return {
    as_of: '2026-10-10T12:00:00.000Z', start_date: '2026-10-12', due_date: '2026-10-18', primary_skill_id: 'skill-a',
    projects: [{ id: 'p', status: 'Planning' }],
    tasks: [{ id: 'observed-task', projectId: 'p', status: 'Completed' }],
    task_skills: [{ task_id: 'observed-task', skill_id: 'skill-a', is_primary: true }],
    time_entries: dates.map((entry_date, index) => ({ id: `e${index}`, task_id: 'observed-task', user_id: 'u', entry_date, hours: 10, created_at: `${entry_date}T12:00:00.000Z` })),
    members: [{ user_id: 'u', status: 'active' }],
    users: [{ id: 'u', status: 'active', role: 'user', skills: ['alpha', 'beta'], email: 'u@example.test' }],
    skills: [{ id: 'skill-a', name: 'alpha' }, { id: 'skill-b', name: 'beta' }],
    org_leave: [], org_leave_imports: [{ imported_at: '2026-10-10T11:00:00.000Z' }]
  };
}

function run() {
  const backendRoot = path.resolve(__dirname, '..');
  for (const file of [path.join(backendRoot, 'package.json'), path.join(backendRoot, '..', 'package.json'), path.join(backendRoot, '..', 'frontend', 'package.json')]) {
    const pkg = JSON.parse(fs.readFileSync(file, 'utf8'));
    const names = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
    assert.equal(names.filter(name => /(?:forecast|statistics|statistic|tensorflow|machine.learning|ml-regression|ranking|prophet)/i.test(name)).length, 0, 'No forecasting, statistics, ML or ranking package may be listed');
  }
  for (const file of [path.join(backendRoot, 'server.js'), path.join(backendRoot, '..', 'frontend', 'src', 'App.jsx'), path.join(backendRoot, '..', 'frontend', 'src', 'components', 'Sidebar.jsx')]) {
    const source = fs.readFileSync(file, 'utf8');
    assert.equal(/['"`]\/?(?:api\/)?(?:workspaces\/[^'"`]+\/)?forecast(?:\/|['"`])/i.test(source), false, 'No forecast page or route may exist');
  }
  assert.equal(naive4([8, 10, 12, 10, 9, 11, 13, 11]), 11);
  assert.deepEqual(parseSkillValues([' API, React ', 'react']).names, ['api', 'react']);
  assert.deepEqual(readLeaveCsv('email,start_date,end_date,reason\na@example.test,2026-10-12,2026-10-13,private\n'), [{ email_lower: 'a@example.test', start_date: '2026-10-12', end_date: '2026-10-13' }]);
  assert.throws(() => readLeaveCsv('email,start_date,end_date\na@example.test,2026-10-13,2026-10-12\n'), /line[s]?: 2/);
  assert.equal(wmape([10, 0, 20], [8, 2, 25]), 0.30);
  assert.equal(naive4([10, 10, 10, 200]) - naive4([10, 10, 10, 10]), 47.5);
  assert.equal(percentile7([1, 2, 3, 4], 0.1), 1.3);
  assert.equal(chooseMethod(Array(30).fill(10)).method, 'naive4');
  assert.equal(chooseMethod(Array.from({ length: 35 }, (_, i) => 5 + i * 2)).method, 'holt_damped');
  assert.ok(holtDamped(Array.from({ length: 20 }, (_, i) => 5 + i * 2), 1) > 0);

  const base = fixture();
  const current = forecastV1(base);
  const same = forecastV1(base);
  assert.deepEqual(same, current);
  assert.equal(current.observed_weeks, 8);
  assert.equal(current.weeks[0].confidence, 'Low');
  assert.equal(current.weeks[0].supply, 17); // 34 usable hours split across two skills.
  assert.equal(current.weeks[0].gap, Math.round((current.weeks[0].demand_p50 - 17) * 10) / 10);
  const withDraft = forecastV1({ ...base, draft: { primary_skill_id: 'skill-a', start_date: '2026-10-12', due_date: '2026-10-18', estimated_hours: 40 } });
  assert.equal(withDraft.weeks[0].if_added_gap, 23);
  assert.equal(withDraft.weeks[0].becomes_deficit, true);
  const withoutEstimate = forecastV1({ ...base, draft: { primary_skill_id: 'skill-a', start_date: '2026-10-12', due_date: '2026-10-18', estimated_hours: null } });
  assert.equal(withoutEstimate.weeks[0].if_added_gap, current.weeks[0].gap);

  const leave = { ...base, org_leave: [{ user_id: 'u', email_lower: 'u@example.test', start_date: '2026-10-12', end_date: '2026-10-13', imported_at: '2026-10-10T11:00:00.000Z' }] };
  assert.equal(forecastV1(leave).weeks[0].supply, 9); // (40 * .85 - 16) / two skills.
  const oneSkill = { ...leave, users: [{ ...base.users[0], skills: ['alpha'] }] };
  assert.equal(forecastV1(oneSkill).weeks[0].supply, 18);
  assert.equal(forecastV1(fixture(7)).weeks[0].status, 'Not shown');
  assert.deepEqual(Object.keys(forecastV1(fixture(7)).weeks[0]).sort(), ['status', 'week_start']);
  const sample = forecastV1(forecastSampleInput(fixture(7), 'Alpha'));
  assert.equal(sample.observed_weeks, 12);
  assert.equal(sample.weeks[0].status, 'Shown');
  assert.equal(sample.weeks[0].supply, 26);
  assert.equal(sample.leave_status, 'current');
  const missingWeek = fixture();
  missingWeek.time_entries[3].entry_date = missingWeek.time_entries[2].entry_date;
  assert.equal(forecastV1(missingWeek).observed_weeks, 7);
  const future = { ...base, tasks: [...base.tasks, { id: 'future', projectId: 'p', status: 'To Do', start_date: base.start_date, due_date: base.due_date, estimatedHours: 200, createdAt: '2026-10-11T00:00:00Z' }], time_entries: [...base.time_entries, { id: 'future-entry', task_id: 'observed-task', user_id: 'u', entry_date: base.time_entries[0].entry_date, hours: 200, created_at: '2026-10-11T00:00:00Z' }] };
  assert.deepEqual(forecastV1(future), current);
  const missingDue = { ...base, tasks: [...base.tasks, { id: 'bad', projectId: 'p', status: 'To Do', start_date: '2026-10-12', estimatedHours: 20 }], task_skills: [...base.task_skills, { task_id: 'bad', skill_id: 'skill-a', is_primary: true }] };
  assert.equal(forecastV1(missingDue).excluded_invalid_dates, 1);
  const stale = { ...base, org_leave_imports: [{ imported_at: '2026-10-08T00:00:00Z' }] };
  assert.equal(forecastV1(stale).leave_status, 'stale');
  console.log('Forecast engine fixtures passed.');
}

module.exports = run;
