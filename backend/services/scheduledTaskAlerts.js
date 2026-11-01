const { Op } = require('sequelize');
const { Workspace, Project, Task } = require('../models/index');
const { dateKey, weekStart, complete } = require('./pmoDates');
const { notifyWorkflow } = require('./workflowNotifications');

// Used when the broader PMO scan is disabled for a local pilot. It creates only
// current due/overdue task events; it never releases historical PMO follow-ups.
async function scanScheduledTaskAlerts(now = new Date()) {
  let created = 0;
  const workspaces = await Workspace.findAll({ where: { status: 'active' } });
  for (const workspace of workspaces) {
    const timezone = workspace.timezone || 'Asia/Kolkata';
    const today = dateKey(now, timezone);
    const projects = await Project.findAll({ where: { workspace_id: workspace.id }, attributes: ['id', 'name', 'status'] });
    const activeProjects = new Map(projects.filter(project => !complete(project.status)).map(project => [project.id, project]));
    if (!activeProjects.size) continue;
    const tasks = await Task.findAll({ where: { projectId: { [Op.in]: [...activeProjects.keys()] }, deadline: { [Op.lte]: today } },
      attributes: ['id', 'projectId', 'title', 'status', 'assigneeId', 'deadline'] });
    for (const task of tasks) {
      if (!task.assigneeId || complete(task.status) || ['Blocked', 'Paused', 'On Hold'].includes(task.status)) continue;
      const overdue = task.deadline < today;
      const period = overdue ? weekStart(now, timezone) : today;
      const notices = await notifyWorkflow({ eventKey: `task:${task.id}:${overdue ? 'overdue' : 'due'}:${period}`,
        type: overdue ? 'task_overdue' : 'task_due', category: 'action', priority: 'High',
        title: overdue ? 'Overdue task needs an update' : 'Task due today',
        message: overdue
          ? `“${task.title}” in ${activeProjects.get(task.projectId).name} was due ${task.deadline}. Complete it or record a revised date and blocker.`
          : `“${task.title}” in ${activeProjects.get(task.projectId).name} is due today. Update its status or report a blocker.`,
        projectId: task.projectId, workspaceId: workspace.id, taskId: task.id, recipientIds: [task.assigneeId],
        entityType: overdue ? 'task_overdue' : 'task_due', entityId: task.id,
        navigateTo: `/tasks?taskId=${encodeURIComponent(task.id)}` });
      created += notices.length;
    }
  }
  return { created };
}

module.exports = { scanScheduledTaskAlerts };
