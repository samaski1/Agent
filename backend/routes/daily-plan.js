const express = require('express');
const router = express.Router();
const { Op } = require('sequelize');
const { randomUUID } = require('crypto');
const { DailyPlanItem, AuditLog, Project, Task, Dependency, User, WorkspaceMember } = require('../models/index');
const { verifyToken } = require('../middleware/auth');
const { requireWorkspace } = require('../services/workspaceScope');
const { transaction } = require('../services/transactions');
const { validDateOnly, workspaceDate, buildDailyOverview } = require('../services/dailyPlanOverview');

const teamRole = user => ['manager', 'pmo', 'leadership'].includes(String(user.role || '').toLowerCase());
const planningRole = user => ['manager', 'pmo'].includes(String(user.role || '').toLowerCase());
const handleOverview = handler => async (req, res) => {
  try { await handler(req, res); }
  catch (error) { res.status(error.status || 500).json({ error: error.status ? error.message : 'Daily plan could not be loaded.' }); }
};

// Every login receives its own task view. Team data is available only to workspace managers and PMOs.
router.get('/overview', verifyToken, handleOverview(async (req, res) => {
  const workspace = await requireWorkspace(req.user, req.query.workspaceId);
  const team = req.query.scope === 'team';
  if (team && !teamRole(req.user)) return res.status(403).json({ error: 'Team view requires Manager or PMO access.' });
  const memberships = await WorkspaceMember.findAll({ where: { workspace_id: workspace.id, status: 'active' } });
  const memberIds = [...new Set(memberships.map(member => member.user_id))];
  const selectedUserId = team ? null : teamRole(req.user) && req.query.userId ? String(req.query.userId) : req.user.id;
  if (selectedUserId && !memberIds.includes(selectedUserId) && selectedUserId !== req.user.id) {
    return res.status(403).json({ error: 'This user is outside the workspace.' });
  }
  const projects = await Project.findAll({ where: { workspace_id: workspace.id } });
  const projectIds = projects.map(project => project.id);
  const allTasks = projectIds.length ? await Task.findAll({ where: { projectId: { [Op.in]: projectIds } } }) : [];
  const workspaceTaskIds = allTasks.map(task => task.id);
  const dependencies = workspaceTaskIds.length ? await Dependency.findAll({ where: { toTaskId: { [Op.in]: workspaceTaskIds } } }) : [];
  const userIds = [...new Set([...memberIds, selectedUserId].filter(Boolean))];
  const users = userIds.length ? await User.findAll({ where: { id: { [Op.in]: userIds } }, attributes: ['id', 'name', 'role', 'weeklyCapacityHours'] }) : [];
  const today = workspaceDate(new Date(), workspace.timezone || 'Asia/Kolkata');
  const visibleTasks = allTasks.filter(task => team ? (!task.assigneeId || memberIds.includes(task.assigneeId)) : task.assigneeId === selectedUserId);
  const overview = buildDailyOverview({
    tasks: visibleTasks.map(task => task.toJSON()),
    lookupTasks: allTasks.map(task => task.toJSON()),
    projects: projects.map(project => project.toJSON()),
    dependencies: dependencies.map(dependency => dependency.toJSON()),
    users: users.map(user => user.toJSON()), today, timezone: workspace.timezone || 'Asia/Kolkata'
  });
  const teamSummary = team ? users.map(user => {
    const rows = overview.groups.all.filter(task => task.ownerId === user.id);
    return { userId: user.id, name: user.name, weeklyCapacityHours: user.weeklyCapacityHours,
      assignedHours: rows.filter(task => task.pending).reduce((sum, task) => sum + task.remainingHours, 0),
      today: rows.filter(task => task.today).length, nextTwoDays: rows.filter(task => task.nextTwoDays).length,
      overdue: rows.filter(task => task.overdue).length, blocked: rows.filter(task => task.blocked).length,
      pending: rows.filter(task => task.pending).length };
  }) : null;
  res.json({ ...overview, workspaceId: workspace.id, selectedUserId, teamSummary });
}));

router.put('/tasks/:taskId/plan', verifyToken, handleOverview(async (req, res) => {
  const workspace = await requireWorkspace(req.user, req.body.workspaceId);
  const task = await Task.findByPk(req.params.taskId);
  const project = task ? await Project.findByPk(task.projectId) : null;
  if (!task || !project || project.workspace_id !== workspace.id) return res.status(404).json({ error: 'Task not found in workspace.' });
  if (task.assigneeId !== req.user.id && !planningRole(req.user)) return res.status(403).json({ error: 'Only the task owner or workspace manager can plan this task.' });
  if (task.status === 'Completed' || task.approvalStatus === 'Rejected') return res.status(409).json({ error: 'This task cannot be planned.' });
  const plannedDate = req.body.plannedDate;
  if (plannedDate !== null && !validDateOnly(plannedDate)) return res.status(400).json({ error: 'Use a valid YYYY-MM-DD planned date, or clear it.' });
  await task.update({ plannedWorkDate: plannedDate });
  await AuditLog.create({ id: `audit_${randomUUID()}`, timestamp: new Date().toISOString(), userId: req.user.id,
    actionType: 'TASK_PLANNED', entity: `Task (${task.id})`, detail: `Planned work date ${plannedDate || 'cleared'}.`, ipAddress: req.ip });
  res.json({ taskId: task.id, plannedDate: task.plannedWorkDate });
}));

// GET items for current user (or queried user for PMO/Managers)
router.get('/', verifyToken, async (req, res) => {
  try {
    const targetUserId = req.query.userId && teamRole(req.user) ? String(req.query.userId) : req.user.id;
    const workspaceId = req.query.workspaceId || null;
    if (workspaceId) await requireWorkspace(req.user, workspaceId);
    if (targetUserId !== req.user.id) {
      if (!workspaceId) return res.status(400).json({ error: 'Choose a workspace to view a team member’s checklist.' });
      const member = await WorkspaceMember.findOne({ where: { workspace_id: workspaceId, user_id: targetUserId, status: 'active' } });
      if (!member) return res.status(403).json({ error: 'This user is outside the workspace.' });
    }
    const items = await DailyPlanItem.findAll({
      where: { userId: targetUserId, ...(workspaceId ? { workspaceId } : {}) },
      order: [['createdAt', 'ASC']]
    });
    
    const formatted = items.map(item => {
      const data = item.toJSON();
      data.status = data.completed ? 'Completed' : 'Pending';
      return data;
    });

    res.json(formatted);
  } catch (err) {
    console.error(err);
    res.status(err.status || 500).json({ error: err.status ? err.message : 'Failed to fetch checklist items.' });
  }
});

router.get('/unassigned', verifyToken, async (req, res) => {
  try {
    const items = await DailyPlanItem.findAll({ where: { userId: req.user.id, workspaceId: null }, order: [['createdAt', 'ASC']] });
    res.json(items);
  } catch {
    res.status(500).json({ error: 'Unable to load older personal checklist items.' });
  }
});

router.post('/:id/assign-workspace', verifyToken, async (req, res) => {
  try {
    const workspace = await requireWorkspace(req.user, req.body.workspaceId);
    const item = await transaction(async tx => {
      const record = await DailyPlanItem.findOne({ where: { id: req.params.id, userId: req.user.id, workspaceId: null }, transaction: tx, lock: tx.LOCK.UPDATE });
      if (!record) return null;
      await record.update({ workspaceId: workspace.id }, { transaction: tx });
      await AuditLog.create({ id: 'audit_' + randomUUID(), timestamp: new Date().toISOString(), userId: req.user.id,
        actionType: 'ASSIGN_PLAN_ITEM_WORKSPACE', entity: `DailyPlanItem (${record.id})`, detail: `Assigned personal checklist item to workspace ${workspace.id}.` }, { transaction: tx });
      return record;
    });
    if (!item) return res.status(404).json({ error: 'Unassigned personal checklist item not found.' });
    res.json(item);
  } catch (error) {
    res.status(error.status || 500).json({ error: error.status ? error.message : 'Unable to assign the checklist item.' });
  }
});

// POST create custom item
router.post('/', verifyToken, async (req, res) => {
  const { id, title, priority, completed, status } = req.body;
  const itemId = id || `dp_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
  const ipAddress = req.ip || req.connection.remoteAddress;

  const isCompleted = completed === true || status === 'Completed';

  try {
    if (!req.body.workspaceId) return res.status(400).json({ error: 'Choose a workspace for this checklist item.' });
    const workspace = await requireWorkspace(req.user, req.body.workspaceId);
    const item = await DailyPlanItem.create({
      id: itemId,
      userId: req.user.id,
      workspaceId: workspace.id,
      title,
      priority: priority || 'Medium',
      completed: isCompleted,
      plannedDate: workspaceDate(new Date(), workspace?.timezone || 'Asia/Kolkata'),
      completedAt: isCompleted ? new Date() : null
    });

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'ADD_PLAN_ITEM',
      entity: `DailyPlanItem (${itemId})`,
      detail: `Created daily checklist item: "${title}".`,
      ipAddress
    });

    const data = item.toJSON();
    data.status = data.completed ? 'Completed' : 'Pending';
    res.status(201).json(data);
  } catch (err) {
    console.error(err);
    res.status(err.status || 500).json({ error: err.status ? err.message : 'Failed to create daily plan item.' });
  }
});

// PUT update custom item
router.put('/:id', verifyToken, async (req, res) => {
  const itemId = req.params.id;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const item = await DailyPlanItem.findOne({
      where: { id: itemId, userId: req.user.id }
    });
    if (!item) return res.status(404).json({ error: 'Checklist item not found.' });
    if (req.query.workspaceId) {
      await requireWorkspace(req.user, req.query.workspaceId);
      if (item.workspaceId !== req.query.workspaceId) return res.status(404).json({ error: 'Checklist item not found in this workspace.' });
    }

    const updates = { ...req.body };
    if (req.body.status !== undefined) {
      updates.completed = req.body.status === 'Completed';
    }
    if (req.body.completed !== undefined) {
      updates.completed = req.body.completed === true;
    }

    delete updates.id;
    delete updates.userId;
    delete updates.workspaceId;
    updates.completedAt = updates.completed === true ? item.completedAt || new Date() : updates.completed === false ? null : item.completedAt;
    await item.update(updates);

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'UPDATE_PLAN_ITEM',
      entity: `DailyPlanItem (${itemId})`,
      detail: `Updated daily plan checklist item: "${item.title}".`,
      ipAddress
    });

    const data = item.toJSON();
    data.status = data.completed ? 'Completed' : 'Pending';
    res.json(data);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update checklist item.' });
  }
});

// DELETE custom item
router.delete('/:id', verifyToken, async (req, res) => {
  const itemId = req.params.id;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const item = await DailyPlanItem.findOne({
      where: { id: itemId, userId: req.user.id }
    });
    if (!item) return res.status(404).json({ error: 'Checklist item not found.' });
    if (req.query.workspaceId) {
      await requireWorkspace(req.user, req.query.workspaceId);
      if (item.workspaceId !== req.query.workspaceId) return res.status(404).json({ error: 'Checklist item not found in this workspace.' });
    }

    const title = item.title;
    await item.destroy();

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'DELETE_PLAN_ITEM',
      entity: `DailyPlanItem (${itemId})`,
      detail: `Deleted daily plan item: "${title}".`,
      ipAddress
    });

    res.json({ success: true, message: 'Checklist item deleted.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete checklist item.' });
  }
});

module.exports = router;
