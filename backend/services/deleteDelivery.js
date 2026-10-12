const { Op } = require('sequelize');
const {
  Project, Task, TaskSkill, TaskReviewEvent, TimeEntry, AssignmentDecision, PmoAction,
  PmoActionEvent, ActivityFeed, ActivityRequest, TaskCompletionHistory,
  Notification, Upload, PmoPolicy, PmoReport, Program, KnowledgeArticle,
  Meeting, Vendor, TaskSuggestion, Workspace
} = require('../models/index');

async function deleteActions(where, transaction) {
  const actions = await PmoAction.findAll({ where, attributes: ['id'], transaction });
  const ids = actions.map(action => action.id);
  if (ids.length) await PmoActionEvent.destroy({ where: { actionId: { [Op.in]: ids } }, transaction });
  await PmoAction.destroy({ where, transaction });
}

async function deleteProject(project, transaction) {
  const projectId = project.id;
  const tasks = await Task.findAll({ where: { projectId }, attributes: ['id'], transaction });
  const taskIds = tasks.map(task => task.id);
  await TaskReviewEvent.destroy({ where: { project_id: projectId }, transaction });
  await deleteActions({ projectId }, transaction);
  if (taskIds.length) {
    const where = { [Op.in]: taskIds };
    await TaskSkill.destroy({ where: { task_id: where }, transaction });
    await TimeEntry.destroy({ where: { task_id: where }, transaction });
    await AssignmentDecision.destroy({ where: { task_id: where }, transaction });
  }
  for (const model of [ActivityFeed, ActivityRequest, TaskCompletionHistory, Notification, Upload]) {
    await model.destroy({ where: { projectId }, transaction });
  }
  // The database cascades project-owned tasks, milestones, risks and governance rows.
  await project.destroy({ transaction });
  return { taskCount: taskIds.length };
}

async function deleteWorkspace(workspace, transaction) {
  const projects = await Project.findAll({ where: { workspace_id: workspace.id }, transaction, lock: transaction.LOCK.UPDATE });
  let taskCount = 0;
  for (const project of projects) taskCount += (await deleteProject(project, transaction)).taskCount;
  await deleteActions({ workspace_id: workspace.id }, transaction);
  for (const model of [AssignmentDecision, TimeEntry, TaskSuggestion, PmoReport, PmoPolicy, Program, KnowledgeArticle, Meeting, Vendor, Notification]) {
    await model.destroy({ where: { workspace_id: workspace.id }, transaction });
  }
  // Memberships, invitations, requests and activities follow the workspace FK cascade.
  await Workspace.destroy({ where: { id: workspace.id }, transaction });
  return { projectCount: projects.length, taskCount };
}

module.exports = { deleteProject, deleteWorkspace };
