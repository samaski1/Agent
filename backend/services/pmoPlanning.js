const { dateKey, validDate, addDays, daysBetween, complete } = require('./pmoDates');
const remaining = task => {
  if (complete(task.status)) return 0;
  if (task.remainingHours == null && (task.estimatedHours == null || task.estimatedHours === '' || Number(task.estimatedHours) === 0)) return null;
  const hours = task.remainingHours == null ? Number(task.estimatedHours) * (1 - Math.min(100, Math.max(0, Number(task.progress || 0))) / 100) : Number(task.remainingHours);
  return Number.isFinite(hours) && hours >= 0 ? hours : null;
};

function buildPlan(projects, tasks, dependencies, users, now = new Date(), timezone = 'Asia/Kolkata') {
  const today = dateKey(now, timezone);
  const taskMap = new Map(tasks.map(t => [t.id, t]));
  const userMap = new Map(users.map(u => [u.id, u]));
  const projectMap = new Map(projects.map(p => [p.id, p]));
  const parents = new Map(tasks.map(t => [t.id, new Set(Array.isArray(t.dependsOn) ? t.dependsOn : [])]));
  for (const edge of dependencies.filter(d => d.status === 'Active')) {
    if (parents.has(edge.toTaskId)) parents.get(edge.toTaskId).add(edge.fromTaskId);
  }
  const results = new Map();
  const visiting = new Set();
  const cycleIds = new Set();
  const bookings = new Map();
  function forecast(id) {
    if (results.has(id)) return results.get(id);
    if (visiting.has(id)) { [...visiting].forEach(key => cycleIds.add(key)); return null; }
    visiting.add(id);
    const task = taskMap.get(id);
    const prerequisites = [...parents.get(id)].filter(key => taskMap.has(key)).map(forecast);
    visiting.delete(id);
    const hours = remaining(task);
    let finish = null;
    const invalidStart = !!task.plannedStart && !validDate(task.plannedStart);
    let start = !invalidStart && task.plannedStart && task.plannedStart > today ? task.plannedStart : today;
    const blockers = [...parents.get(id)].filter(key => taskMap.has(key) && !complete(taskMap.get(key).status));
    const missingPrerequisites = [...parents.get(id)].filter(key => !taskMap.has(key));
    const needsUnblockDate = ['Blocked', 'Paused', 'On Hold'].includes(task.status) && (!task.plannedStart || task.plannedStart < today);
    const closedProject = complete(projectMap.get(task.projectId)?.status);
    const user = userMap.get(task.assigneeId);
    if (complete(task.status)) finish = task.completedAt && Number.isFinite(new Date(task.completedAt).getTime()) ? dateKey(task.completedAt, timezone) : null;
    else if (!closedProject && !invalidStart && hours != null && !cycleIds.has(id) && !missingPrerequisites.length && !needsUnblockDate && prerequisites.every(p => p?.forecastFinish || complete(p?.status)) && user?.available !== false && Number(user?.weeklyCapacityHours || 0) > 0 && Number(user?.weeklyCapacityHours) <= 80) {
      for (const parent of prerequisites) if (!complete(parent.status) && parent.forecastFinish) {
        const ready = addDays(parent.forecastFinish, 1);
        if (ready > start) start = ready;
      }
      const dailyCapacity = Number(user.weeklyCapacityHours) / 5;
      const leave = new Set(Array.isArray(user.unavailableDates) ? user.unavailableDates : []);
      const holidays = new Set(Array.isArray(user.holidayDates) ? user.holidayDates : []);
      const allocation = bookings.get(user.id) || new Map();
      bookings.set(user.id, allocation);
      let outstanding = hours;
      let cursor = start;
      // Finite planning horizon: unknown is surfaced rather than manufacturing a date.
      for (let day = 0; day < 730; day++, cursor = addDays(cursor, 1)) {
        const weekday = new Date(cursor).getUTCDay();
        if (weekday === 0 || weekday === 6 || holidays.has(cursor)) continue;
        const leaveFraction = Math.max(leave.has(cursor) ? 1 : 0, Number(user.leaveFractions?.[cursor] || 0));
        const free = Math.max(0, dailyCapacity * (1 - leaveFraction) - (allocation.get(cursor) || 0));
        if (free === 0) continue;
        const used = Math.min(free, outstanding);
        allocation.set(cursor, (allocation.get(cursor) || 0) + used);
        outstanding -= used;
        if (outstanding < 0.001) { finish = cursor; break; }
      }
    }
    const reference = task.baselineDeadline || task.deadline;
    const warning = cycleIds.has(id) ? 'Dependency cycle' : closedProject && !complete(task.status) ? 'Project is closed; no future capacity allocated' : invalidStart ? 'Planned start date is invalid' : hours == null ? 'Record remaining effort or an effort estimate' : missingPrerequisites.length ? 'Missing prerequisite records: ' + missingPrerequisites.join(', ') : needsUnblockDate ? 'Record an expected unblock/resume date to forecast this task' : complete(task.status) && !finish ? 'Completion date not recorded' : !finish ? 'Missing available owner, dependency forecast, or capacity within planning horizon' : ['Blocked', 'Paused', 'On Hold'].includes(task.status) ? 'Assumes work can resume by the planned start date' : null;
    const result = { id, projectId: task.projectId, title: task.title, status: task.status, assigneeId: task.assigneeId, plannedStart: task.plannedStart, deadline: task.deadline, baselineDeadline: task.baselineDeadline, remainingHours: hours, forecastFinish: finish, varianceDays: finish && validDate(reference) ? daysBetween(reference, finish) : null, blockedBy: [...blockers, ...missingPrerequisites], warning };
    results.set(id, result);
    return result;
  }
  [...tasks].sort((a, b) => String(a.deadline || '9999').localeCompare(String(b.deadline || '9999'))).forEach(t => forecast(t.id));
  const nextWeek = addDays(today, 7);
  const capacity = users.map(user => {
    let availableHours = 0;
    let allocatedHours = 0;
    for (let date = today; date < nextWeek; date = addDays(date, 1)) {
      if (![0, 6].includes(new Date(date).getUTCDay()) && !user.holidayDates?.includes(date) && user.available !== false) {
        const legacyUnavailable = Array.isArray(user.unavailableDates) && user.unavailableDates.includes(date) ? 1 : 0;
        const leaveFraction = Math.max(legacyUnavailable, Number(user.leaveFractions?.[date] || 0));
        availableHours += Math.max(0, Math.min(80, Number(user.weeklyCapacityHours) || 0)) / 5 * (1 - leaveFraction);
      }
      allocatedHours += bookings.get(user.id)?.get(date) || 0;
    }
    const assigned = tasks.filter(t => t.assigneeId === user.id && !complete(projectMap.get(t.projectId)?.status));
    const missingEffortTasks = assigned.filter(t => remaining(t) == null).length;
    const outstandingHours = assigned.reduce((sum, t) => sum + (remaining(t) || 0), 0);
    return { ...user, unavailableDates: Array.isArray(user.unavailableDates) ? user.unavailableDates : [], availableHours, allocatedHours, outstandingHours, missingEffortTasks, utilization: availableHours ? Math.round(allocatedHours / availableHours * 100) : 0 };
  });
  return { asOf: now.toISOString(), today, timezone, assumptions: 'Forecast uses recorded remaining effort, shared weekday capacity, workspace holidays, leave and dependencies. An unfinished prerequisite reserves its finish day; dependent work starts on the next working day. Working hours are spread across five weekdays. Missing effort is not treated as zero. Scope and effort changes can alter the forecast.', tasks: [...results.values()], projects: projects.map(project => {
    const entries = [...results.values()].filter(t => t.projectId === project.id && !complete(t.status));
    const dates = entries.map(t => t.forecastFinish).filter(Boolean).sort();
    const actuals = [...results.values()].filter(t => t.projectId === project.id && complete(t.status)).map(t => t.forecastFinish).filter(Boolean).sort();
    const finish = entries.some(t => !t.forecastFinish) ? null : dates.at(-1) || actuals.at(-1) || null;
    return { ...project, forecastFinish: finish, varianceDays: finish && validDate(project.baselineEndDate) ? daysBetween(project.baselineEndDate, finish) : null, incompleteForecast: !finish };
  }), capacity, cycles: [...cycleIds] };
}
module.exports = { buildPlan, remaining };
