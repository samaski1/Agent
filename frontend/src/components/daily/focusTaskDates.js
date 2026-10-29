export const taskDeadline = task => {
  for (const due of [task?.due_date, task?.deadline]) {
    const key = typeof due === 'string' ? due.slice(0, 10) : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) continue;
    const parsed = new Date(`${key}T00:00:00Z`);
    if (!Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === key) return key;
  }
  return '';
};

export const shiftDateKey = (key, days) => {
  const date = new Date(`${key}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

export const isOverdueFocusTask = (task, today) => {
  const due = taskDeadline(task);
  return Boolean(due && due < today && task.status !== 'Completed' && task.approvalStatus !== 'Rejected');
};

export const summarizeFocusTasksByDate = (tasks, today) => tasks.reduce((dates, task) => {
  const due = taskDeadline(task);
  if (!due) return dates;
  const counts = dates[due] || (dates[due] = { completed: 0, overdue: 0, other: 0 });
  if (task.status === 'Completed') counts.completed += 1;
  else if (isOverdueFocusTask(task, today)) counts.overdue += 1;
  else counts.other += 1;
  return dates;
}, {});

export const filterFocusTasks = (tasks, projectId, period, today) => {
  const tomorrow = shiftDateKey(today, 1);
  return tasks.filter(task => {
    if (projectId !== 'all' && task.projectId !== projectId) return false;
    if (period === 'all') return true;
    if (task.status === 'Completed' || task.approvalStatus === 'Rejected') return false;
    if (period === 'pending') return true;
    const due = taskDeadline(task);
    if (period === 'today') return due === today;
    if (period === 'tomorrow') return due === tomorrow;
    if (period === 'overdue') return Boolean(due && due < today);
    if (period === 'upcoming') return Boolean(due && due > tomorrow);
    return true;
  }).sort((a, b) => (taskDeadline(a) || '9999-12-31').localeCompare(taskDeadline(b) || '9999-12-31'));
};

export const monthDays = monthKey => {
  const [year, month] = monthKey.split('-').map(Number);
  const first = new Date(Date.UTC(year, month - 1, 1));
  const offset = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return Array.from({ length: offset + days }, (_, index) => index < offset ? null : `${monthKey}-${String(index - offset + 1).padStart(2, '0')}`);
};

export const shiftMonth = (monthKey, months) => {
  const [year, month] = monthKey.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1 + months, 1)).toISOString().slice(0, 7);
};
