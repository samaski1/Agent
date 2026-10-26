const express = require('express');
const router = express.Router();
const { TimeEntry, BillingTimeCharge, Task, Project, Workspace, WorkspaceMember, User, sequelize } = require('../models/index');
const { verifyToken } = require('../middleware/auth');

router.use(verifyToken);
const dateOk = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
const hoursOk = value => Number.isFinite(Number(value)) && Number(value) > 0 && Number(value) <= 12 && Number(value) * 4 % 1 === 0;
const today = (timezone = 'Asia/Kolkata') => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
};

async function checkTask(userId, taskId, workspaceId, transaction) {
  const task = await Task.findByPk(taskId, { transaction, lock: transaction.LOCK.UPDATE });
  const project = task && await Project.findByPk(task.projectId, { transaction });
  const workspace = project && await Workspace.findByPk(workspaceId, { transaction });
  if (!task || !project || !workspace || workspace.status !== 'active' || project.workspace_id !== workspaceId) return null;
  const member = await WorkspaceMember.findOne({ where: { workspace_id: workspaceId, user_id: userId, status: 'active' }, transaction });
  return member ? task : null;
}

router.get('/daily-total', async (req, res) => {
  const date = req.query.date || today();
  if (!dateOk(date)) return res.status(400).json({ error: 'Date must be YYYY-MM-DD.' });
  try {
    const total = await TimeEntry.sum('hours', { where: { user_id: req.user.id, entry_date: date } });
    res.json({ entry_date: date, hours: Number(total || 0) });
  } catch (_) { res.status(500).json({ error: 'Daily total could not be loaded.' }); }
});

router.post('/', async (req, res) => {
  if (!['user', 'manager', 'pmo'].includes(req.user.role)) return res.status(403).json({ error: 'Time logging is unavailable for this role.' });
  if (req.body.user_id && req.body.user_id !== req.user.id) return res.status(403).json({ error: 'You may log time only for yourself.' });
  const { task_id, workspace_id } = req.body;
  const workspaceForDate = workspace_id && await Workspace.findByPk(workspace_id);
  const entry_date = req.body.entry_date || today(workspaceForDate?.timezone || 'Asia/Kolkata');
  const hours = Number(req.body.hours);
  if (!dateOk(entry_date) || !hoursOk(hours)) return res.status(400).json({ error: 'Enter a valid date and 0.25 to 12 hours in quarter-hour steps.' });
  try {
    const result = await sequelize.transaction(async transaction => {
      await User.findByPk(req.user.id, { transaction, lock: transaction.LOCK.UPDATE });
      const task = await checkTask(req.user.id, task_id, workspace_id, transaction);
      if (!task) return { status: 404, error: 'Task not found in an active workspace membership.' };
      const current = Number(await TimeEntry.sum('hours', { where: { user_id: req.user.id, entry_date }, transaction }) || 0);
      if (current + hours > 16) return { status: 400, error: 'A user may log at most 16 hours in a day.' };
      const entry = await TimeEntry.create({ workspace_id, task_id, user_id: req.user.id, entry_date, hours }, { transaction });
      await task.update({ loggedHours: Number(task.loggedHours || 0) + hours }, { transaction });
      return { entry, daily_total: current + hours };
    });
    res.status(result.status || 201).json(result.status ? { error: result.error } : result);
  } catch (_) { res.status(500).json({ error: 'Hours could not be logged.' }); }
});

router.patch('/:id', async (req, res) => {
  if (!['user', 'manager', 'pmo'].includes(req.user.role)) return res.status(403).json({ error: 'Time logging is unavailable for this role.' });
  if (req.body.user_id && req.body.user_id !== req.user.id) return res.status(403).json({ error: 'You may edit only your own time entries.' });
  const entry_date = req.body.entry_date;
  const hours = Number(req.body.hours);
  if (!dateOk(entry_date) || !hoursOk(hours)) return res.status(400).json({ error: 'Enter a valid date and 0.25 to 12 hours in quarter-hour steps.' });
  try {
    const result = await sequelize.transaction(async transaction => {
      await User.findByPk(req.user.id, { transaction, lock: transaction.LOCK.UPDATE });
      const entry = await TimeEntry.findByPk(req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
      if (!entry || entry.user_id !== req.user.id) return { status: 404, error: 'Time entry not found.' };
      if (await BillingTimeCharge.findByPk(entry.id, { transaction })) return { status: 409, error: 'Reopen the approved billing charge before editing these hours.' };
      const task = await checkTask(req.user.id, entry.task_id, entry.workspace_id, transaction);
      if (!task) return { status: 404, error: 'Task not found in an active workspace membership.' };
      const current = Number(await TimeEntry.sum('hours', { where: { user_id: req.user.id, entry_date }, transaction }) || 0);
      const adjusted = current - (entry.entry_date === entry_date ? Number(entry.hours) : 0) + hours;
      if (adjusted > 16) return { status: 400, error: 'A user may log at most 16 hours in a day.' };
      const oldHours = Number(entry.hours);
      await entry.update({ entry_date, hours }, { transaction });
      await task.update({ loggedHours: Math.max(0, Number(task.loggedHours || 0) + hours - oldHours) }, { transaction });
      return { entry, daily_total: adjusted };
    });
    res.status(result.status || 200).json(result.status ? { error: result.error } : result);
  } catch (_) { res.status(500).json({ error: 'Time entry could not be updated.' }); }
});

module.exports = router;
