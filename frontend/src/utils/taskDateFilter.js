import { taskDueDate } from './taskDelay.js';

export const isPendingTask = task => task.status !== 'Completed' && task.approvalStatus !== 'Rejected';
export const isOverdueTask = (task, today) => isPendingTask(task) && !!taskDueDate(task) && taskDueDate(task) < today;

export function taskViewDefaults(role) {
  const normalizedRole = String(role || '').toLowerCase();
  const teamView = ['manager', 'pmo', 'leadership'].includes(normalizedRole);
  return {
    scope: teamView ? 'team' : 'mine',
    date: teamView ? 'all' : 'pending',
    view: normalizedRole === 'pmo' ? 'board' : 'list',
  };
}

export function matchesTaskDateFilter(task, filter, today, blockerByTask = new Map()) {
  if (filter === 'all') return true;
  if (!isPendingTask(task)) return false;

  const dateAfter = days => {
    const date = new Date(`${today}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  };
  const due = taskDueDate(task);
  const planned = task.plannedWorkDate;
  const tomorrow = dateAfter(1);
  const dayAfterTomorrow = dateAfter(2);

  switch (filter) {
    case 'pending': return true;
    case 'today': return due === today || planned === today;
    case 'tomorrow': return due === tomorrow || planned === tomorrow;
    case 'nextTwoDays': return [tomorrow, dayAfterTomorrow].includes(due) || [tomorrow, dayAfterTomorrow].includes(planned);
    case 'dueSoon': return !!due && due >= today && due <= dayAfterTomorrow;
    case 'overdue': return isOverdueTask(task, today);
    case 'blocked': return ['Blocked', 'Paused', 'On Hold'].includes(task.status) || blockerByTask.has(task.id);
    case 'upcoming': return due > dayAfterTomorrow;
    default: return false;
  }
}
