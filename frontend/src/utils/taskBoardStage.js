export const taskBoardColumns = [
  { status: 'Backlog', label: 'Backlog' },
  { status: 'To Do', label: 'Planned / To Do' },
  { status: 'In Progress', label: 'In Progress' },
  { status: 'Review', label: 'In Review' },
  { status: 'Completed', label: 'Done' },
];

export const isInterruptedTask = task => ['Blocked', 'Paused', 'On Hold'].includes(task?.status);

export function taskBoardStage(task) {
  if (isInterruptedTask(task)) {
    return task.startedAt || Number(task.progress) > 0 ? 'In Progress' : 'To Do';
  }
  return task?.status || 'Backlog';
}
