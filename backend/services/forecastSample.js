const { monday } = require('./forecastV1');

const DAY = 86400000;
const addDays = (date, days) => new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);

function localDate(asOf, timezone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(asOf).filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

// Illustrative history for the task form when the selected skill has too little
// recorded work. This input is used only for the response and is never persisted.
function forecastSampleInput(base, skillName) {
  const asOf = new Date(base.as_of);
  const currentWeek = monday(localDate(asOf, base.timezone));
  const firstForecastWeek = monday(base.start_date > localDate(asOf, base.timezone) ? base.start_date : localDate(asOf, base.timezone));
  const sampleUserId = '__forecast_sample_member__';
  const sampleTaskId = '__forecast_sample_task__';
  const sampleProjectId = '__forecast_sample_project__';
  const hours = [10, 11, 12, 9, 13, 12, 14, 11, 15, 13, 14, 12];
  return {
    ...base,
    projects: [{ id: sampleProjectId, status: 'Planning' }],
    tasks: [{ id: sampleTaskId, projectId: sampleProjectId, status: 'Completed' }],
    task_skills: [{ task_id: sampleTaskId, skill_id: base.primary_skill_id, is_primary: true }],
    time_entries: hours.map((amount, index) => {
      const entryDate = addDays(currentWeek, (index - hours.length) * 7);
      return { task_id: sampleTaskId, user_id: sampleUserId, entry_date: entryDate, hours: amount, created_at: `${entryDate}T12:00:00.000Z` };
    }),
    members: [{ user_id: sampleUserId, status: 'active' }],
    users: [{ id: sampleUserId, status: 'active', role: 'user', skills: [skillName], email: 'forecast-sample@example.invalid' }],
    skills: [{ id: base.primary_skill_id, name: skillName }],
    org_leave: [{ user_id: sampleUserId, email_lower: 'forecast-sample@example.invalid', start_date: addDays(firstForecastWeek, 1), end_date: addDays(firstForecastWeek, 1), imported_at: asOf.toISOString() }],
    org_leave_imports: [{ imported_at: asOf.toISOString() }]
  };
}

module.exports = { forecastSampleInput };
