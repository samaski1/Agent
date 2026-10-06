const { Dependency, Task, Project } = require('../models/index');
const { httpError } = require('./workspaceScope');
async function validateDependency(fromTaskId, toTaskId, transaction) {
  if (!fromTaskId || !toTaskId || fromTaskId === toTaskId) throw httpError(400, 'Choose two different tasks.');
  const from = await Task.findByPk(fromTaskId, { transaction });
  const to = await Task.findByPk(toTaskId, { transaction });
  if (!from || !to) throw httpError(400, 'Both dependency tasks must exist.');
  const a = await Project.findByPk(from.projectId, { transaction });
  const b = await Project.findByPk(to.projectId, { transaction });
  if (!a.workspace_id || a.workspace_id !== b.workspace_id) throw httpError(400, 'Dependency tasks must belong to the same workspace.');
  const graph = new Map();
  const add = (parent, child) => { if (!graph.has(parent)) graph.set(parent, new Set()); graph.get(parent).add(child); };
  for (const edge of await Dependency.findAll({ where: { status: 'Active' }, transaction })) add(edge.fromTaskId, edge.toTaskId);
  for (const task of await Task.findAll({ transaction })) for (const parent of task.dependsOn || []) add(parent, task.id);
  const visited = new Set();
  const reaches = id => {
    if (id === fromTaskId) return true;
    if (visited.has(id)) return false;
    visited.add(id);
    return [...(graph.get(id) || [])].some(reaches);
  };
  if (reaches(toTaskId)) throw httpError(400, 'This dependency would create a cycle.');
  return { from, to, workspaceId: a.workspace_id };
}
module.exports = { validateDependency };
