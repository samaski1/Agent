import { taskDueDate } from '../utils/taskDelay.js';

export function validCalendarDate(value) {
  const date = typeof value === 'string' ? value.slice(0, 10) : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return '';
  const parsed = new Date(`${date}T12:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date ? date : '';
}

export function workspaceToday(timezone, now = new Date()) {
  try {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
      timeZone: timezone || 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit'
    }).formatToParts(now).filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
    return `${parts.year}-${parts.month}-${parts.day}`;
  } catch {
    return now.toISOString().slice(0, 10);
  }
}

export function shiftCalendarDate(date, days) {
  const parsed = new Date(`${date}T12:00:00Z`);
  parsed.setUTCDate(parsed.getUTCDate() + days);
  return parsed.toISOString().slice(0, 10);
}

export function startOfCalendarWeek(date) {
  const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
  return shiftCalendarDate(date, -weekday);
}

export function calendarTaskEvents(tasks) {
  const events = [];
  for (const task of tasks || []) {
    if (!task?.id || task.approvalStatus === 'Rejected') continue;
    const planned = validCalendarDate(task.plannedWorkDate);
    const due = taskDueDate(task);
    if (planned) events.push({ key: `${task.id}:${planned}`, date: planned, task, planned: true, due: planned === due });
    if (due && due !== planned) events.push({ key: `${task.id}:${due}`, date: due, task, planned: false, due: true });
  }
  return events;
}

export function filterCalendarTasks(tasks, { userId, scope = 'mine', projectId = 'all', assigneeId = 'all', status = 'all' }) {
  return (tasks || []).filter(task => {
    if (task.approvalStatus === 'Rejected') return false;
    if (scope !== 'team' && task.assigneeId !== userId) return false;
    if (projectId !== 'all' && task.projectId !== projectId) return false;
    if (assigneeId !== 'all' && task.assigneeId !== assigneeId) return false;
    if (status === 'active' && (task.status === 'Completed' || task.approvalStatus === 'Rejected')) return false;
    if (status === 'completed' && task.status !== 'Completed') return false;
    if (status === 'blocked' && !['Blocked', 'Paused', 'On Hold'].includes(task.status)) return false;
    return true;
  });
}

export function calendarEventsByDate(events) {
  const grouped = new Map();
  for (const event of events) {
    if (!grouped.has(event.date)) grouped.set(event.date, []);
    grouped.get(event.date).push(event);
  }
  for (const dayEvents of grouped.values()) {
    dayEvents.sort((a, b) => Number(b.due) - Number(a.due) || String(a.task.title).localeCompare(String(b.task.title)));
  }
  return grouped;
}
