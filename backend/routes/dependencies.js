const router = require('express').Router();
const { randomUUID } = require('crypto');
const { Dependency, AuditLog, Task, Project, Workspace, sequelize } = require('../models/index');
const { verifyToken } = require('../middleware/auth');
const { domainScope, httpError } = require('../services/workspaceScope');
const { validateDependency } = require('../services/dependencyGraph');
const { serialized } = require('../services/pmoOperations');
router.use(verifyToken, domainScope('Dependency'));
const handle = fn => async (req, res) => {
  try { await fn(req, res); }
  catch (err) { res.status(err.status || 500).json({ error: err.status ? err.message : 'Dependency operation failed.' }); }
};
async function audit(req, id, detail, transaction) {
  await AuditLog.create({ id: 'audit_' + randomUUID(), timestamp: new Date().toISOString(), userId: req.user.id, actionType: 'DEPENDENCY_CHANGED', entity: 'Dependency (' + id + ')', detail, ipAddress: req.ip }, { transaction });
}
router.get('/', handle(async (req, res) => res.json(await Dependency.findAll())));
router.post('/', handle(async (req, res) => {
  const { fromTaskId, toTaskId } = req.body;
  const dep = await serialized(() => sequelize.transaction(async transaction => {
    const task = await Task.findByPk(fromTaskId, { transaction });
    if (!task) throw httpError(400, 'Prerequisite task not found.');
    const project = await Project.findByPk(task.projectId, { transaction });
    await Workspace.findByPk(project.workspace_id, { transaction, lock: transaction.LOCK.UPDATE });
    await validateDependency(fromTaskId, toTaskId, transaction);
    if (req.body.type && req.body.type !== 'Finish-to-Start') throw httpError(400, 'Only finish-to-start dependencies are supported.');
    const [record, created] = await Dependency.findOrCreate({ where: { fromTaskId, toTaskId, status: 'Active' }, defaults: { id: 'dep_' + randomUUID(), type: 'Finish-to-Start', impact: req.body.impact || 'Medium' }, transaction });
    if (created) await audit(req, record.id, 'Linked ' + fromTaskId + ' to ' + toTaskId, transaction);
    return record;
  }));
  res.status(201).json(dep);
}));
router.delete('/:id', handle(async (req, res) => {
  await serialized(() => sequelize.transaction(async transaction => {
    const dep = await Dependency.findByPk(req.params.id, { transaction });
    if (!dep) throw httpError(404, 'Dependency not found.');
    const task = await Task.findByPk(dep.toTaskId, { transaction });
    if (task) await task.update({ dependsOn: (task.dependsOn || []).filter(id => id !== dep.fromTaskId) }, { transaction });
    await dep.destroy({ transaction });
    await audit(req, dep.id, 'Removed ' + dep.fromTaskId + ' to ' + dep.toTaskId, transaction);
  }));
  res.json({ success: true });
}));
module.exports = router;
