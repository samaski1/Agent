import { taskDueDate } from '../utils/taskDelay.js';

export function pmoBoardAttention(tasks, today, { projectId = 'All', assigneeId = null, blockedTaskIds = new Set() } = {}) {
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 2);
  const soonLimit = date.toISOString().slice(0, 10);
  const counts = { overdue: 0, blocked: 0, unassigned: 0, dueSoon: 0, today: 0 };
  const queue = [];

  for (const task of tasks || []) {
    if (projectId !== 'All' && task.projectId !== projectId) continue;
    if (assigneeId !== null && task.assigneeId !== assigneeId) continue;
    if (task.status === 'Completed' || task.approvalStatus === 'Rejected') continue;
    const due = taskDueDate(task);
    const overdue = Boolean(due && due < today);
    const blocked = ['Blocked', 'Paused', 'On Hold'].includes(task.status) || blockedTaskIds.has(task.id);
    const unassigned = !task.assigneeId;
    const dueSoon = Boolean(due && due >= today && due <= soonLimit);
    const plannedToday = task.plannedWorkDate === today;
    const isToday = due === today || plannedToday;
    if (overdue) counts.overdue++;
    if (blocked) counts.blocked++;
    if (unassigned) counts.unassigned++;
    if (dueSoon) counts.dueSoon++;
    if (isToday) counts.today++;
    if (overdue || blocked || unassigned || dueSoon || isToday) {
      const rank = (overdue ? 0 : blocked ? 1 : unassigned ? 2 : isToday ? 3 : 4);
      queue.push({ task, due, overdue, blocked, unassigned, dueSoon, isToday, rank });
    }
  }
  queue.sort((a, b) => a.rank - b.rank || (a.due || '9999-12-31').localeCompare(b.due || '9999-12-31') || String(a.task.title).localeCompare(String(b.task.title)));
  return { counts, queue };
}
