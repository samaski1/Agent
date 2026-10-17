export function taskDueDate(task) {
  for (const value of [task?.due_date, task?.deadline]) {
    const date = typeof value === 'string' ? value.slice(0, 10) : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const parsed = new Date(`${date}T00:00:00Z`);
    if (!Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date) return date;
  }
  return '';
}

export function taskDelayAction(task, userId, today, activeReport) {
  if (!task || !userId || task.assigneeId !== userId) return null;
  if (activeReport) return activeReport.status === 'More Info Requested' ? 'reply' : 'view';
  if (task.status === 'Completed' || task.approvalStatus === 'Rejected') return null;
  const due = taskDueDate(task);
  return due && due < today ? 'propose' : null;
}

export const taskDelayActionLabel = {
  propose: 'Propose new date',
  reply: 'Reply to PMO',
  view: 'View date request'
};
