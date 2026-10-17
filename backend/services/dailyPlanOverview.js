const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

function validDateOnly(value) {
  if (typeof value !== 'string' || !DATE_ONLY.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function workspaceDate(instant, timezone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(instant).filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function addDays(date, days) {
  const value = new Date(`${date}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function openTask(task) {
  return task.status !== 'Completed' && task.approvalStatus !== 'Rejected';
}

function buildDailyOverview({ tasks, lookupTasks = tasks, projects, dependencies, users, today, timezone }) {
  const tomorrow = addDays(today, 1);
  const dayAfter = addDays(today, 2);
  const projectById = new Map(projects.map(project => [project.id, project]));
  const taskById = new Map(lookupTasks.map(task => [task.id, task]));
  const userById = new Map(users.map(user => [user.id, user]));
  const prerequisites = new Map();
  for (const dependency of dependencies) {
    if (dependency.status && dependency.status !== 'Active') continue;
    if (!taskById.has(dependency.toTaskId)) continue;
    const prerequisite = taskById.get(dependency.fromTaskId);
    if (!prerequisite || !openTask(prerequisite)) continue;
    if (!prerequisites.has(dependency.toTaskId)) prerequisites.set(dependency.toTaskId, []);
    prerequisites.get(dependency.toTaskId).push(prerequisite);
  }
  const rows = tasks.map(task => {
    const dueDate = validDateOnly(task.due_date) ? task.due_date : validDateOnly(task.deadline) ? task.deadline : null;
    const plannedDate = validDateOnly(task.plannedWorkDate) ? task.plannedWorkDate : null;
    const blockers = (prerequisites.get(task.id) || []).map(prerequisite => ({
      id: prerequisite.id,
      title: prerequisite.title,
      status: prerequisite.status,
      owner: userById.get(prerequisite.assigneeId)?.name || 'Unassigned'
    }));
    const pending = openTask(task);
    const blocked = pending && (['Blocked', 'Paused', 'On Hold'].includes(task.status) || blockers.length > 0);
    const overdue = pending && !!dueDate && dueDate < today;
    const dueToday = pending && dueDate === today;
    const dueTomorrow = pending && dueDate === tomorrow;
    const dueInTwoDays = pending && dueDate === dayAfter;
    const plannedToday = pending && plannedDate === today;
    const plannedTomorrow = pending && plannedDate === tomorrow;
    return {
      id: task.id, title: task.title, projectId: task.projectId,
      project: projectById.get(task.projectId)?.name || 'Unknown project',
      ownerId: task.assigneeId, owner: userById.get(task.assigneeId)?.name || 'Unassigned',
      status: task.status, approvalStatus: task.approvalStatus, priority: task.priority || 'Medium',
      dueDate, plannedDate, remainingHours: Number(task.remainingHours) || 0,
      blockedCause: task.blocked_cause || null, blockedReason: task.delayReason || null,
      blockers, pending, blocked, overdue, dueToday, dueTomorrow, dueInTwoDays,
      plannedToday, plannedTomorrow,
      today: plannedToday || dueToday,
      tomorrow: plannedTomorrow || dueTomorrow,
      nextTwoDays: plannedTomorrow || dueTomorrow || dueInTwoDays || (pending && plannedDate === dayAfter),
      upcoming: pending && !!dueDate && dueDate > dayAfter
    };
  });
  const sortRows = items => items.sort((a, b) => {
    const rank = { Critical: 0, High: 1, Medium: 2, Low: 3 };
    return (rank[a.priority] ?? 4) - (rank[b.priority] ?? 4)
      || (a.dueDate || '9999-12-31').localeCompare(b.dueDate || '9999-12-31')
      || a.title.localeCompare(b.title);
  });
  const groups = {
    today: sortRows(rows.filter(row => row.today)),
    tomorrow: sortRows(rows.filter(row => row.tomorrow)),
    nextTwoDays: sortRows(rows.filter(row => row.nextTwoDays)),
    overdue: sortRows(rows.filter(row => row.overdue)),
    blocked: sortRows(rows.filter(row => row.blocked)),
    upcoming: sortRows(rows.filter(row => row.upcoming)),
    pending: sortRows(rows.filter(row => row.pending)),
    all: sortRows([...rows])
  };
  return { today, tomorrow, dayAfter, timezone, groups, counts: Object.fromEntries(Object.entries(groups).map(([key, value]) => [key, value.length])) };
}

module.exports = { validDateOnly, workspaceDate, addDays, buildDailyOverview };
