const router = require('express').Router();
const { randomUUID } = require('crypto');
const { Dependency, AuditLog, Task, Project, Workspace, WorkspaceMember, sequelize } = require('../models/index');
const { verifyToken } = require('../middleware/auth');
const { domainScope, httpError } = require('../services/workspaceScope');
const { validateDependency } = require('../services/dependencyGraph');
const { serialized } = require('../services/pmoOperations');
const { notifyRecipients } = require('../services/notifyRecipients');
const { resolveWorkflowActions } = require('../services/workflowNotifications');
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
    const linked = await validateDependency(fromTaskId, toTaskId, transaction);
    if (req.body.type && req.body.type !== 'Finish-to-Start') throw httpError(400, 'Only finish-to-start dependencies are supported.');
    if (req.body.impact && !['Low', 'Medium', 'High', 'Critical'].includes(req.body.impact)) throw httpError(400, 'Invalid dependency impact.');
    const ownerId = req.body.ownerId || linked.to.assigneeId || null;
    if (ownerId && !await WorkspaceMember.findOne({ where: { workspace_id: linked.workspaceId, user_id: ownerId, status: 'active' }, transaction })) throw httpError(400, 'The owner must be an active workspace member.');
    const [record, created] = await Dependency.findOrCreate({ where: { fromTaskId, toTaskId, status: 'Active' }, defaults: { id: 'dep_' + randomUUID(), type: 'Finish-to-Start', impact: req.body.impact || 'Medium', ownerId }, transaction });
    if (created) {
      await audit(req, record.id, 'Linked ' + fromTaskId + ' to ' + toTaskId, transaction);
      await notifyRecipients({ eventKey: `dependency:${record.id}:created`, type: 'dependency', title: 'Task dependency added',
        message: `“${linked.to.title}” is waiting for “${linked.from.title}”.`,
        recipientIds: [ownerId, linked.to.assigneeId], projectId: linked.to.projectId, workspaceId: linked.workspaceId, taskId: linked.to.id,
        sender: req.user, priority: record.impact === 'Critical' ? 'Critical' : 'High',
        navigateTo: `/raid?tab=dependencies&itemId=${encodeURIComponent(record.id)}`, transaction });
    }
    return record;
  }));
  res.status(201).json(dep);
}));
router.put('/:id', handle(async (req, res) => {
  const dep = await serialized(() => sequelize.transaction(async transaction => {
    const record = await Dependency.findByPk(req.params.id, { transaction });
    if (!record) throw httpError(404, 'Dependency not found.');
    const to = await Task.findByPk(record.toTaskId, { transaction });
    const project = await Project.findByPk(to.projectId, { transaction });
    const previousStatus = record.status;
    const previousOwnerId = record.ownerId;
    const fields = {};
    if (req.body.ownerId !== undefined) {
      if (req.body.ownerId && !await WorkspaceMember.findOne({ where: { workspace_id: project.workspace_id, user_id: req.body.ownerId, status: 'active' }, transaction })) throw httpError(400, 'The owner must be an active workspace member.');
      fields.ownerId = req.body.ownerId || null;
    }
    if (req.body.impact !== undefined) {
      if (!['Low', 'Medium', 'High', 'Critical'].includes(req.body.impact)) throw httpError(400, 'Invalid dependency impact.');
      fields.impact = req.body.impact;
    }
    if (req.body.status !== undefined) {
      if (!['Active', 'Resolved'].includes(req.body.status)) throw httpError(400, 'Invalid dependency status.');
      if (req.body.status === 'Resolved') {
        const reason = req.body.resolutionNote ?? record.resolutionNote;
        if (typeof reason !== 'string' || !reason.trim() || reason.length > 4000) throw httpError(400, 'Record why this dependency is resolved (up to 4000 characters).');
        fields.resolutionNote = reason.trim();
        fields.resolvedAt = record.status === 'Resolved' ? record.resolvedAt : new Date();
        await to.update({ dependsOn: (to.dependsOn || []).filter(id => id !== record.fromTaskId) }, { transaction });
      } else {
        fields.resolvedAt = null;
        if (record.status === 'Resolved') await validateDependency(record.fromTaskId, record.toTaskId, transaction);
      }
      fields.status = req.body.status;
    }
    if (req.body.resolutionNote !== undefined && req.body.status !== 'Resolved') {
      if (typeof req.body.resolutionNote !== 'string' || req.body.resolutionNote.length > 4000) throw httpError(400, 'Resolution note must be at most 4000 characters.');
      fields.resolutionNote = req.body.resolutionNote;
    }
    await record.update(fields, { transaction });
    await audit(req, record.id, 'Updated dependency ' + record.fromTaskId + ' to ' + record.toTaskId + ': ' + record.status + (fields.resolutionNote ? '. ' + fields.resolutionNote : ''), transaction);
    if (record.ownerId !== previousOwnerId && previousOwnerId) await resolveWorkflowActions({ entityType: 'dependency', entityId: record.id, recipientIds: [previousOwnerId], transaction });
    if (record.status === 'Resolved') await resolveWorkflowActions({ entityType: 'dependency', entityId: record.id, transaction });
    if (record.status !== previousStatus || record.ownerId !== previousOwnerId) await notifyRecipients({
      eventKey: `dependency:${record.id}:${record.updatedAt.getTime()}`, type: 'dependency',
      title: record.status === 'Resolved' ? 'Task dependency resolved' : 'Task dependency updated',
      message: `The dependency affecting “${to.title}” is ${record.status.toLowerCase()}.`,
      recipientIds: [record.ownerId, previousOwnerId, to.assigneeId], projectId: to.projectId, workspaceId: project.workspace_id, taskId: to.id,
      sender: req.user, priority: record.status === 'Resolved' ? 'Normal' : 'High',
      navigateTo: `/raid?tab=dependencies&itemId=${encodeURIComponent(record.id)}`, transaction });
    return record;
  }));
  res.json(dep);
}));
router.delete('/:id', handle(async (req, res) => {
  await serialized(() => sequelize.transaction(async transaction => {
    const dep = await Dependency.findByPk(req.params.id, { transaction });
    if (!dep) throw httpError(404, 'Dependency not found.');
    const task = await Task.findByPk(dep.toTaskId, { transaction });
    if (task) await task.update({ dependsOn: (task.dependsOn || []).filter(id => id !== dep.fromTaskId) }, { transaction });
    await dep.destroy({ transaction });
    await resolveWorkflowActions({ entityType: 'dependency', entityId: dep.id, transaction });
    await audit(req, dep.id, 'Removed ' + dep.fromTaskId + ' to ' + dep.toTaskId, transaction);
  }));
  res.json({ success: true });
}));
module.exports = router;
