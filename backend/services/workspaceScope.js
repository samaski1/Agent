const { Op } = require('sequelize');
const { Workspace, WorkspaceMember, Project, Task, User } = require('../models/index');
function httpError(status, message) { return Object.assign(new Error(message), { status }); }
function normRole(role) {
  const r = String(role || '').toLowerCase();
  if (r === 'team member') return 'user';
  return r;
}
async function accessibleWorkspaceIds(user) {
  const active = await Workspace.findAll({ where: { status: 'active' }, attributes: ['id'] });
  let workspaceIds = active.map(w => w.id);
  if (normRole(user.role) !== 'pmo') {
    const members = await WorkspaceMember.findAll({ where: { user_id: user.id, status: 'active', workspace_id: { [Op.in]: workspaceIds } } });
    workspaceIds = members.map(m => m.workspace_id);
  }
  return workspaceIds;
}
async function accessibleProjects(user) {
  return Project.findAll({ where: { workspace_id: { [Op.in]: await accessibleWorkspaceIds(user) } } });
}
async function requireWorkspace(user, id, manage = false) {
  const workspace = await Workspace.findByPk(id);
  if (!workspace || workspace.status !== 'active') throw httpError(404, 'Active workspace not found.');
  const member = await WorkspaceMember.findOne({ where: { workspace_id: id, user_id: user.id, status: 'active' } });
  if (normRole(user.role) !== 'pmo' && !member) throw httpError(403, 'You do not have access to this workspace.');
  if (manage && !['pmo', 'manager'].includes(normRole(user.role))) throw httpError(403, 'A Manager or PMO must perform this action.');
  return workspace;
}
async function requireProject(user, id, manage = false) {
  const project = await Project.findByPk(id);
  if (!project) throw httpError(404, 'Project not found.');
  await requireWorkspace(user, project.workspace_id, manage);
  return project;
}
async function memberUsers(workspaceId, transaction) {
  const members = await WorkspaceMember.findAll({ where: { workspace_id: workspaceId, status: 'active' }, transaction });
  return User.findAll({ where: { id: { [Op.in]: members.map(m => m.user_id) } }, attributes: ['id', 'name', 'role', 'status', 'weeklyCapacityHours', 'unavailableDates', 'available', 'skills'], transaction });
}
// Apply the same workspace boundary to existing project-domain routers. Authentication
// is unchanged; list responses and direct reads/writes are scoped to accessible projects.
function domainScope(modelName) {
  return async (req, res, next) => {
    try {
      let projects = await accessibleProjects(req.user);
      if (req.query.workspaceId) { await requireWorkspace(req.user, req.query.workspaceId); projects = projects.filter(project => project.workspace_id === req.query.workspaceId); }
      const ids = new Set(projects.map(p => p.id));
      req.scopeProjectIds = [...ids];
      req.scopeWhere = { projectId: { [Op.in]: [...ids] } };
      const models = require('../models/index');
      let entity;
      const pathId = req.params.id || decodeURIComponent(req.path.split('/').filter(Boolean)[0] || '');
      if (pathId) entity = await models[modelName].findByPk(pathId);
      if (entity && req.body?.id !== undefined && req.body.id !== entity.id) throw httpError(400, 'A record ID cannot be changed.');
      if (entity) for (const key of ['id', 'createdAt', 'updatedAt']) delete req.body[key];
      const projectId = modelName === 'Project' ? entity?.id : entity?.projectId;
      const targetId = req.body?.projectId || req.params.projectId || (modelName === 'BudgetAllocation' ? pathId : null);
      if (['POST', 'PUT', 'DELETE'].includes(req.method)) {
        const leadershipKanbanImport = modelName === 'Task' && req.method === 'POST' && ['/import/preview', '/import/commit'].includes(req.path);
        if (normRole(req.user.role) === 'leadership' && modelName !== 'ChangeRequest' && !leadershipKanbanImport) throw httpError(403, 'Leadership has read-only delivery access.');
        if (normRole(req.user.role) === 'user') {
          const ownTask = modelName === 'Task' && entity?.assigneeId === req.user.id && !req.body?.assigneeId && !req.body?.projectId && req.method !== 'DELETE';
          if (!ownTask && modelName !== 'ActivityFeed') throw httpError(403, 'A Manager or PMO must change this delivery record.');
          if (ownTask && Object.keys(req.body || {}).some(key => !['status', 'progress', 'note', 'loggedHours', 'remainingHours', 'delayReason', 'blocked_cause', 'progressNotes'].includes(key))) throw httpError(403, 'Task owners can update progress, effort and blockers.');
        }
      }
      if (projectId && !ids.has(projectId)) throw httpError(403, 'Project is outside your accessible workspaces.');
      if (targetId && !ids.has(targetId)) throw httpError(403, 'Project is outside your accessible workspaces.');
      if (req.method === 'POST' && req.path === '/' && !['Project', 'Dependency'].includes(modelName) && !req.body?.projectId) throw httpError(400, 'Choose a project for this record.');
      if (modelName === 'Project' && req.body?.workspace_id) await requireWorkspace(req.user, req.body.workspace_id);
      if (modelName === 'Project' && req.method === 'POST' && !req.body?.workspace_id) throw httpError(400, 'Choose a workspace for this project.');
      if (entity && req.body?.projectId && req.body.projectId !== entity.projectId) throw httpError(400, 'A record cannot be moved to a different project.');
      if (req.body?.assigneeId || req.body?.ownerId || req.body?.assignedToId || req.body?.candidateId || req.body?.candidate_id || req.body?.managerId || req.body?.pmoId) {
        const project = projects.find(p => p.id === (targetId || projectId));
        if (project) for (const userId of [req.body.assigneeId, req.body.ownerId, req.body.assignedToId, req.body.candidateId, req.body.candidate_id, req.body.managerId, req.body.pmoId].filter(Boolean)) {
          if (modelName === 'Task' && req.method === 'POST' && userId === req.body.assigneeId) continue;
          const member = await WorkspaceMember.findOne({ where: { workspace_id: project.workspace_id, user_id: userId, status: 'active' } });
          if (!member) throw httpError(400, 'The owner must be an active member of the project workspace.');
        }
      }
      if (modelName === 'Project' && req.body.programId) {
        const program = await models.Program.findByPk(req.body.programId);
        const workspaceId = req.body.workspace_id || entity?.workspace_id;
        if (!program || program.workspace_id !== workspaceId) throw httpError(400, 'The program must belong to the project workspace.');
      }
      if (modelName === 'Project' && req.method === 'POST') {
        // A PMO may claim the PMO owner slot for themselves. Project creation
        // adds their workspace membership in the same transaction as the project.
        const selfAssignedPmoId = normRole(req.user.role) === 'pmo' && req.body.pmoId === req.user.id && req.body.managerId !== req.user.id
          ? req.user.id : null;
        for (const userId of [...(Array.isArray(req.body.teamIds) ? req.body.teamIds : []), req.body.managerId, req.body.pmoId].filter(Boolean)) {
          if (userId === selfAssignedPmoId) continue;
          if (!await WorkspaceMember.findOne({ where: { workspace_id: req.body.workspace_id, user_id: userId, status: 'active' } })) throw httpError(400, 'Project owners and team must be active workspace members.');
        }
      }
      if (modelName === 'Dependency') {
        for (const taskId of [entity?.fromTaskId, entity?.toTaskId, req.body?.fromTaskId, req.body?.toTaskId].filter(Boolean)) {
          const task = await Task.findByPk(taskId);
          if (!task || !ids.has(task.projectId)) throw httpError(403, 'Dependency task is outside your accessible workspaces.');
        }
      }
      const json = res.json.bind(res);
      const tasks = modelName === 'Dependency' ? await Task.findAll({ where: { projectId: { [Op.in]: [...ids] } }, attributes: ['id'] }) : [];
      const taskIds = new Set(tasks.map(t => t.id));
      res.json = data => json(Array.isArray(data) ? data.filter(item => {
        if (modelName === 'Project') return ids.has(item.id);
        if (modelName === 'Dependency') return taskIds.has(item.fromTaskId) && taskIds.has(item.toTaskId);
        return item.projectId ? ids.has(item.projectId) : false;
      }) : data);
      next();
    } catch (err) { res.status(err.status || 500).json({ error: err.status ? err.message : 'Unable to verify project access.' }); }
  };
}
module.exports = { httpError, normRole, accessibleWorkspaceIds, accessibleProjects, requireWorkspace, requireProject, memberUsers, domainScope };

function workspaceEntityScope(modelName) {
  return async (req, res, next) => {
    try {
      const workspaceIds = await accessibleWorkspaceIds(req.user);
      const selectedWorkspaceId = req.query.workspaceId || null;
      if (selectedWorkspaceId) await requireWorkspace(req.user, selectedWorkspaceId);
      req.workspaceWhere = selectedWorkspaceId ? { workspace_id: selectedWorkspaceId } : normRole(req.user.role) === 'pmo' ? { [Op.or]: [{ workspace_id: { [Op.in]: workspaceIds } }, { workspace_id: null }] } : { workspace_id: { [Op.in]: workspaceIds } };
      const model = require('../models/index')[modelName];
      const id = req.path.split('/').filter(Boolean)[0];
      if (id) {
        const record = await model.findOne({ where: { [Op.and]: [req.workspaceWhere, { id }] } });
        if (!record) throw httpError(404, 'Record not found in your workspace.');
        if (req.body?.workspace_id !== undefined && req.body.workspace_id !== record.workspace_id) throw httpError(400, 'Records cannot move to another workspace.');
        for (const key of ['id','createdAt','updatedAt','workspace_id']) if (req.body) delete req.body[key];
      }
      if (req.method !== 'GET') {
        if (!['pmo','manager'].includes(normRole(req.user.role))) throw httpError(403, 'Manager or PMO access required.');
        if (selectedWorkspaceId && !id && req.body?.workspace_id !== selectedWorkspaceId) throw httpError(400, 'Choose the selected workspace for this record.');
        if (!id && req.body.workspace_id) await requireWorkspace(req.user, req.body.workspace_id, true);
      }
      next();
    } catch (error) { res.status(error.status || 500).json({ error: error.status ? error.message : 'Unable to verify workspace access.' }); }
  };
}
module.exports.workspaceEntityScope = workspaceEntityScope;
