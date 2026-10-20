// Excel imports retain an unmatched Activity Owner in the task description.
// This is source metadata, not a PMO login or an actual task assignment.
export function taskSourceOwner(task) {
  if (!task || task.assigneeId) return '';
  const line = String(task.description || '').split(/\r?\n/).find(value => value.startsWith('Source owner: '));
  return line?.slice('Source owner: '.length).trim() || '';
}
