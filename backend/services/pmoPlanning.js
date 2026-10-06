const { dateKey, addDays, daysBetween, complete } = require('./pmoDates');
const remaining = task => complete(task.status) ? 0 : Math.max(0, task.remainingHours == null ? Number(task.estimatedHours || 0) * (1 - Math.min(100, Math.max(0, Number(task.progress || 0))) / 100) : Number(task.remainingHours));

function buildPlan(projects, tasks, dependencies, users, now = new Date(), timezone = 'Asia/Kolkata') {
  const today = dateKey(now, timezone);
  const taskMap = new Map(tasks.map(t => [t.id, t]));
  const userMap = new Map(users.map(u => [u.id, u]));
  const parents = new Map(tasks.map(t => [t.id, new Set((t.dependsOn || []).filter(id => taskMap.has(id)))]));
  for (const edge of dependencies.filter(d => d.status === 'Active')) {
    if (taskMap.has(edge.fromTaskId) && parents.has(edge.toTaskId)) parents.get(edge.toTaskId).add(edge.fromTaskId);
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
    const prerequisites = [...parents.get(id)].map(forecast);
    visiting.delete(id);
    const hours = remaining(task);
    let finish = null;
    let start = task.plannedStart && task.plannedStart > today ? task.plannedStart : today;
    const blockers = [...parents.get(id)].filter(key => !complete(taskMap.get(key).status));
    const missingPrerequisites = (task.dependsOn || []).filter(key => !taskMap.has(key));
    const needsUnblockDate = task.status === 'Blocked' && (!task.plannedStart || task.plannedStart < today);
    const user = userMap.get(task.assigneeId);
    if (complete(task.status)) finish = task.completedAt && Number.isFinite(new Date(task.completedAt).getTime()) ? dateKey(task.completedAt, timezone) : null;
    else if (!cycleIds.has(id) && !missingPrerequisites.length && !needsUnblockDate && prerequisites.every(p => p?.forecastFinish || complete(p?.status)) && user?.available !== false && Number(user?.weeklyCapacityHours || 0) > 0) {
      for (const parent of prerequisites) if (parent.forecastFinish && parent.forecastFinish > start) start = parent.forecastFinish;
      const dailyCapacity = Number(user.weeklyCapacityHours) / 5;
      const leave = new Set(user.unavailableDates || []);
      const allocation = bookings.get(user.id) || new Map();
      bookings.set(user.id, allocation);
      let outstanding = hours;
      let cursor = start;
      // Finite planning horizon: unknown is surfaced rather than manufacturing a date.
      for (let day = 0; day < 730; day++, cursor = addDays(cursor, 1)) {
        const weekday = new Date(cursor).getUTCDay();
        if (weekday === 0 || weekday === 6 || leave.has(cursor)) continue;
        const free = Math.max(0, dailyCapacity - (allocation.get(cursor) || 0));
        if (free === 0) continue;
        const used = Math.min(free, outstanding);
        allocation.set(cursor, (allocation.get(cursor) || 0) + used);
        outstanding -= used;
        if (outstanding < 0.001) { finish = cursor; break; }
      }
    }
    const reference = task.baselineDeadline || task.deadline;
    const warning = cycleIds.has(id) ? 'Dependency cycle' : missingPrerequisites.length ? 'Missing prerequisite records: ' + missingPrerequisites.join(', ') : needsUnblockDate ? 'Record an expected unblock/start date to forecast this task' : complete(task.status) && !finish ? 'Completion date not recorded' : !finish ? 'Missing available owner, dependency forecast, or capacity within planning horizon' : task.status === 'Blocked' ? 'Assumes blocker is cleared by the planned start date' : null;
    const result = { id, projectId: task.projectId, title: task.title, status: task.status, assigneeId: task.assigneeId, plannedStart: task.plannedStart, deadline: task.deadline, baselineDeadline: task.baselineDeadline, remainingHours: hours, forecastFinish: finish, varianceDays: finish && reference ? daysBetween(reference, finish) : null, blockedBy: [...blockers, ...missingPrerequisites], warning };
    results.set(id, result);
    return result;
  }
  [...tasks].sort((a, b) => String(a.deadline || '9999').localeCompare(String(b.deadline || '9999'))).forEach(t => forecast(t.id));
  const nextWeek = addDays(today, 7);
  const capacity = users.map(user => {
    let availableHours = 0;
    let allocatedHours = 0;
    for (let date = today; date < nextWeek; date = addDays(date, 1)) {
      if (![0, 6].includes(new Date(date).getUTCDay()) && user.available !== false && !(user.unavailableDates || []).includes(date)) availableHours += Number(user.weeklyCapacityHours || 0) / 5;
      allocatedHours += bookings.get(user.id)?.get(date) || 0;
    }
    const outstandingHours = tasks.filter(t => t.assigneeId === user.id).reduce((sum, t) => sum + remaining(t), 0);
    return { ...user, availableHours, allocatedHours, outstandingHours, utilization: availableHours ? Math.round(allocatedHours / availableHours * 100) : 0 };
  });
  return { asOf: now.toISOString(), today, timezone, assumptions: 'Forecast uses remaining effort, shared weekday capacity, recorded leave and dependencies. Working hours are spread across five weekdays; holidays must be entered as unavailable dates. Scope and effort changes can alter the forecast.', tasks: [...results.values()], projects: projects.map(project => {
    const entries = [...results.values()].filter(t => t.projectId === project.id && !complete(t.status));
    const dates = entries.map(t => t.forecastFinish).filter(Boolean).sort();
    const actuals = [...results.values()].filter(t => t.projectId === project.id && complete(t.status)).map(t => t.forecastFinish).filter(Boolean).sort();
    const finish = entries.some(t => !t.forecastFinish) ? null : dates.at(-1) || actuals.at(-1) || null;
    return { ...project, forecastFinish: finish, varianceDays: finish && project.baselineEndDate ? daysBetween(project.baselineEndDate, finish) : null, incompleteForecast: !finish };
  }), capacity, cycles: [...cycleIds] };
}
module.exports = { buildPlan, remaining };
