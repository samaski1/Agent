const { transaction: deliveryTransaction } = require('../services/transactions');
const express = require('express');
const router = express.Router();
const { Task, Project, User, Notification, AuditLog, TaskCompletionHistory, sequelize } = require('../models/index');
const { verifyToken } = require('../middleware/auth');
const { domainScope, accessibleProjects, requireProject, memberUsers } = require('../services/workspaceScope');
const { completeTask } = require('../services/taskCompletion');
router.use(verifyToken, domainScope('Task'));
const { scoreAndRankCandidates, getScoringWeights } = require('../utils/candidateScoringEngine');

// GET current scoring weights
router.get('/candidate-scoring-weights', verifyToken, (req, res) => {
  res.json(getScoringWeights());
});

// Helper to log audit log within transaction
async function logAudit(userId, actionType, entity, detail, ipAddress, transaction) {
  await AuditLog.create({
    id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
    timestamp: new Date().toISOString(),
    userId: userId || 'system',
    actionType,
    entity,
    detail,
    ipAddress: ipAddress || '127.0.0.1'
  }, { transaction });
}

// Helper to create notifications within transaction
async function notifyManagers(projectId, taskId, title, message, priority, navigateTo, transaction) {
  const proj = await Project.findByPk(projectId, { transaction });
  if (!proj) return;

  const recipients = new Set();
  if (proj.managerId) recipients.add(proj.managerId);
  if (proj.pmoId) recipients.add(proj.pmoId);

  for (const recipientId of recipients) {
    await Notification.create({
      id: `notif_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      type: 'task_update',
      title,
      message,
      projectId,
      taskId,
      timestamp: new Date().toISOString(),
      priority: priority || 'Normal',
      read: false,
      recipientId,
      navigateTo: navigateTo || '/daily-plan'
    }, { transaction });
  }
}

// GET all tasks
router.get('/', verifyToken, async (req, res) => {
  try {
    const tasks = await Task.findAll({ order: [['createdAt', 'DESC']] });
    res.json(tasks);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch tasks.' });
  }
});

// GET task by ID
router.get('/:id', verifyToken, async (req, res) => {
  try {
    const task = await Task.findByPk(req.params.id);
    if (!task) return res.status(404).json({ error: 'Task not found.' });
    res.json(task);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch task.' });
  }
});

// POST candidate suggestions for a task
router.post('/candidate-suggestions', verifyToken, async (req, res) => {
  try {
    const { candidate_ids, task, taskId, task_id } = req.body;

    // Edge Case 17: candidate_ids list sent with 0 candidates
    if (!candidate_ids || !Array.isArray(candidate_ids) || candidate_ids.length === 0) {
      return res.status(400).json({ error: 'candidate_ids must be a non-empty array' });
    }

    let targetTask = task;
    const tId = taskId || task_id;
    if (!targetTask && tId) {
      const dbTask = await Task.findByPk(tId);
      if (dbTask) { await requireProject(req.user, dbTask.projectId); }
      if (dbTask) targetTask = dbTask.toJSON ? dbTask.toJSON() : dbTask;
    }
    if (!targetTask) {
      targetTask = {
        id: tId || 'temp_task',
        title: req.body.title || 'New Task',
        taskType: req.body.taskType || req.body.task_type || 'Backend',
        complexity: req.body.complexity || 'Medium',
        required_skills: req.body.required_skills || req.body.requiredSkills || [],
        estimated_hours: req.body.estimated_hours || req.body.estimatedHours || 8
      };
    }

    // Edge Case 9: Fetch candidate users, skip non-existent or deactivated silently
    const project = targetTask.projectId ? await requireProject(req.user, targetTask.projectId) : null;
    const projectList = await accessibleProjects(req.user);
    const allowedUsers = project ? await memberUsers(project.workspace_id) : (await Promise.all([...new Set(projectList.map(p => p.workspace_id))].map(memberUsers))).flat();
    const candidateUsers = await User.findAll({ where: { id: candidate_ids.filter(id => allowedUsers.some(user => user.id === id)) }, attributes: ['id', 'name', 'role', 'skills', 'workload', 'available', 'department', 'weeklyCapacityHours'] });

    const candidateData = candidateUsers.map(u => u.toJSON ? u.toJSON() : u);

    // Fetch historical task completions
    const historyRecords = await TaskCompletionHistory.findAll({ where: { projectId: projectList.map(p => p.id) } });
    const history = historyRecords.map(h => h.toJSON ? h.toJSON() : h);

    const rankedCandidates = scoreAndRankCandidates({
      task: targetTask,
      candidates: candidateData,
      history,
      customWeights: req.body.weights || req.body.scoring_weights || null
    });

    res.json({
      taskId: targetTask.id,
      ranked_candidates: rankedCandidates,
      tiebreaker_rule: 'Lowest current workload wins ties, followed by stable alphabetical sorting'
    });
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ error: err.message });
    }
    console.error('[Tasks API] Candidate suggestions error:', err);
    res.status(500).json({ error: 'Failed to generate candidate suggestions.' });
  }
});

// POST create task (if non-manager, creates activity request)
router.post('/', verifyToken, async (req, res) => {
  const { id, projectId, title, description, priority, assigneeId, deadline, estimatedHours } = req.body;
  const taskId = id || `t_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
  const { validDate } = require('../services/pmoDates');
  if (typeof title !== 'string' || !title.trim() || title.length > 200) return res.status(400).json({ error: 'Enter a task title of 1 to 200 characters.' });
  if (![deadline, req.body.plannedStart].every(date => !date || validDate(date))) return res.status(400).json({ error: 'Task dates must use YYYY-MM-DD.' });
  if (!Number.isFinite(Number(estimatedHours ?? 8)) || Number(estimatedHours ?? 8) < 0) return res.status(400).json({ error: 'Estimated hours must be nonnegative.' });
  if ((req.body.dependsOn || []).length) return res.status(400).json({ error: 'Create the task, then link prerequisites in the dependency register.' });
  try {
    const task = await deliveryTransaction(async transaction => {
      const record = await Task.create({
      id: taskId,
      projectId,
      title: title.trim(),
      description,
      status: 'To Do',
      priority: priority || 'Medium',
      assigneeId: assigneeId || null,
      deadline: deadline || null,
      plannedStart: req.body.plannedStart || null,
      progress: 0,
      estimatedHours: Number(estimatedHours ?? 8),
      loggedHours: 0,
      tags: Array.isArray(req.body.tags) ? req.body.tags : [],
      dependsOn: [],
      complexity: req.body.complexity || 'Medium',
      taskType: req.body.taskType || 'General',
      progressNotes: []
      }, { transaction });

    // Create Audit Log
    const ipAddress = req.ip || req.connection.remoteAddress;
      await logAudit(req.user.id, 'CREATE_TASK', `Task (${taskId})`, `Task "${title}" created under project ${projectId}.`, ipAddress, transaction);
      if (assigneeId) await Notification.create({ id: 'notif_' + require('crypto').randomUUID(), type: 'task_update', title: 'Task Assigned', message: 'You have been assigned: ' + title, projectId, taskId, recipientId: assigneeId, timestamp: new Date().toISOString(), navigateTo: '/daily-plan' }, { transaction });
      return record;
    });

    res.status(201).json(task);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to create task.' });
  }
});

// PUT update task
router.put('/:id', verifyToken, async (req, res) => {
  try { res.json(await require('../services/taskUpdate').updateTask(req.params.id, req.user, req.body, req.ip)); }
  catch (error) { res.status(error.status || 500).json({ error: error.status ? error.message : 'Task update failed; no changes were saved.' }); }
});

router.post('/:id/candidate-suggestions', verifyToken, async (req, res) => {
  try {
    const { candidate_ids, task } = req.body;

    // Edge Case 17: candidate_ids list sent with 0 candidates
    if (!candidate_ids || !Array.isArray(candidate_ids) || candidate_ids.length === 0) {
      return res.status(400).json({ error: 'candidate_ids must be a non-empty array' });
    }

    let targetTask = task;
    const scopedTask = await Task.findByPk(req.params.id);
    if (!scopedTask) return res.status(404).json({ error: 'Task not found.' });
    await requireProject(req.user, scopedTask.projectId);
    targetTask = { ...(task || scopedTask.toJSON()), projectId: scopedTask.projectId };
    if (!targetTask) {
      const dbTask = await Task.findByPk(req.params.id);
      if (!dbTask) {
        return res.status(404).json({ error: 'Task not found.' });
      }
      targetTask = dbTask.toJSON ? dbTask.toJSON() : dbTask;
    }

    // Edge Case 9: Fetch candidate users, skip non-existent or deactivated silently
    const project = targetTask.projectId ? await requireProject(req.user, targetTask.projectId) : null;
    const projectList = await accessibleProjects(req.user);
    const allowedUsers = project ? await memberUsers(project.workspace_id) : (await Promise.all([...new Set(projectList.map(p => p.workspace_id))].map(memberUsers))).flat();
    const candidateUsers = await User.findAll({ where: { id: candidate_ids.filter(id => allowedUsers.some(user => user.id === id)) }, attributes: ['id', 'name', 'role', 'skills', 'workload', 'available', 'department', 'weeklyCapacityHours'] });

    const candidateData = candidateUsers.map(u => u.toJSON ? u.toJSON() : u);
    const historyRecords = await TaskCompletionHistory.findAll({ where: { projectId: projectList.map(p => p.id) } });
    const history = historyRecords.map(h => h.toJSON ? h.toJSON() : h);

    const rankedCandidates = scoreAndRankCandidates({
      task: targetTask,
      candidates: candidateData,
      history,
      customWeights: req.body.weights || req.body.scoring_weights || null
    });

    res.json({
      taskId: targetTask.id,
      ranked_candidates: rankedCandidates,
      tiebreaker_rule: 'Lowest current workload wins ties, followed by stable alphabetical sorting'
    });
  } catch (err) {
    if (err.status) {
      return res.status(err.status).json({ error: err.message });
    }
    console.error('[Tasks API] Candidate suggestions error:', err);
    res.status(500).json({ error: 'Failed to generate candidate suggestions.' });
  }
});

// Mutex queue to serialize transactions when using SQLite (which has single-writer limits)
let sqliteTxLock = Promise.resolve();

async function runWithRetryTransaction(fn) {
  if (sequelize.getDialect() === 'sqlite') {
    const prevLock = sqliteTxLock;
    let release;
    sqliteTxLock = new Promise(r => { release = r; });
    await prevLock.catch(() => {});
    try {
      const t = await deliveryTransaction();
      try {
        const res = await fn(t);
        await t.commit();
        return res;
      } catch (err) {
        await t.rollback().catch(() => {});
        throw err;
      }
    } finally {
      release();
    }
  } else {
    const t = await deliveryTransaction();
    try {
      const res = await fn(t);
      await t.commit();
      return res;
    } catch (err) {
      await t.rollback();
      throw err;
    }
  }
}


// POST assign candidate to task
router.post('/:id/assign', verifyToken, async (req, res) => {
  const taskId = req.params.id;
  const candidateId = req.body.candidateId || req.body.candidate_id || req.body.assigneeId;
  const ipAddress = req.ip || req.connection.remoteAddress;

  if (!candidateId) {
    return res.status(400).json({ error: 'candidateId is required' });
  }

  try {
    const result = await runWithRetryTransaction(async (t) => {
      const task = await Task.findByPk(taskId, { transaction: t });

      // Edge Case 13: Task deleted or status changed to Completed
      if (!task || task.status === 'Completed') {
        const notAvailErr = new Error('This task is no longer available');
        notAvailErr.status = 400;
        throw notAvailErr;
      }

      // Validate candidate exists and is active
      const candidateUser = await User.findByPk(candidateId, { transaction: t });
      if (!candidateUser || candidateUser.status === 'deactivated' || candidateUser.is_active === false || candidateUser.is_verified === false || candidateUser.deactivated === true) {
        const userErr = new Error('Selected candidate is not available or does not exist.');
        userErr.status = 400;
        throw userErr;
      }

      // Edge Case 12: Manager clicks "Assign" twice rapidly (double-click)
      // Must not create two duplicate assignment records or fire two audit log entries
      if (task.assigneeId === candidateId) {
        return {
          success: true,
          message: 'Candidate is already assigned to this task (duplicate prevented).',
          task,
          duplicatePrevented: true
        };
      }

      const prevAssigneeId = task.assigneeId;

      // Edge Case 10: Candidate's workload changed (increased) before click -> Assignment still succeeds!
      // Edge Case 11: Two managers assign same person to two different tasks simultaneously -> Both succeed independently!
      await task.update({
        assigneeId: candidateId,
        reassignmentCount: prevAssigneeId ? (task.reassignmentCount || 0) + 1 : (task.reassignmentCount || 0),
        lastUpdated: new Date().toISOString()
      }, { transaction: t });

      // Audit Log
      await logAudit(
        req.user ? req.user.id : 'system',
        'ASSIGN_TASK',
        `Task (${task.id})`,
        `Assigned candidate "${candidateId}" to task "${task.title}".`,
        ipAddress,
        t
      );

      // Notification
      await Notification.create({
        id: `notif_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
        type: 'task_update',
        title: 'Task Assigned',
        message: `You have been assigned the task: "${task.title}".`,
        projectId: task.projectId,
        taskId: task.id,
        timestamp: new Date().toISOString(),
        priority: 'Normal',
        read: false,
        recipientId: candidateId,
        navigateTo: '/daily-plan'
      }, { transaction: t });

      return { success: true, task };
    });

    // Trigger asynchronous background workload recalculation for future suggestions
    (async () => {
      try {
        const activeCount = await Task.count({
          where: {
            assigneeId: candidateId,
            status: ['To Do', 'In Progress', 'Paused', 'Review']
          }
        });
        const recalculatedWorkload = Math.min(100, activeCount * 15);
        await User.update({ workload: recalculatedWorkload }, { where: { id: candidateId } });
      } catch (workloadErr) {
        console.warn('[Tasks API] Background workload recalculation note:', workloadErr.message);
      }
    })();

    res.json(result);
  } catch (err) {
    if (err.status === 400 || err.message === 'This task is no longer available') {
      return res.status(400).json({ error: 'This task is no longer available' });
    }
    console.error('[Tasks API] Assignment error:', err);
    res.status(500).json({ error: 'Failed to assign candidate to task.' });
  }
});



// DELETE task
router.delete('/:id', verifyToken, async (req, res) => {
  try {
    const task = await Task.findByPk(req.params.id);
    if (!task) return res.status(404).json({ error: 'Task not found.' });

    const title = task.title;
    await task.destroy();

    const ipAddress = req.ip || req.connection.remoteAddress;
    await logAudit(req.user.id, 'DELETE_TASK', `Task (${req.params.id})`, `Deleted task: "${title}".`, ipAddress, null);

    res.json({ success: true, message: 'Task deleted successfully.' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete task.' });
  }
});

// POST start task (TRANSACTION RULE)
router.post('/:id/start', verifyToken, async (req, res) => {
  const taskId = req.params.id;
  const ipAddress = req.ip || req.connection.remoteAddress;
  const timeNow = new Date().toISOString();

  const t = await deliveryTransaction();

  try {
    const task = await Task.findByPk(taskId, { transaction: t });
    if (!task) {
      await t.rollback();
      return res.status(404).json({ error: 'Task not found.' });
    }

    const startNote = {
      timestamp: timeNow,
      note: `${req.user.name} started working on the task.`,
      progress: task.progress || 0
    };

    const updatedNotes = [startNote, ...(task.progressNotes || [])];

    await task.update({
      status: 'In Progress',
      startedAt: timeNow,
      lastUpdated: timeNow,
      progressNotes: updatedNotes
    }, { transaction: t });

    // Notify Managers
    await notifyManagers(
      task.projectId,
      task.id,
      'Task Started',
      `${req.user.name} has started working on '${task.title}'.`,
      'Normal',
      '/daily-plan',
      t
    );

    // Audit Log
    await logAudit(
      req.user.id,
      'START_TASK',
      `Task (${task.id})`,
      `Status set to In Progress. startedAt set.`,
      ipAddress,
      t
    );

    await t.commit();
    res.json(task);
  } catch (err) {
    await t.rollback();
    console.error('[Transaction Failed] START_TASK failed, rolled back:', err);
    res.status(500).json({ error: 'Failed to start task. Transaction rolled back.' });
  }
});

// POST pause task (TRANSACTION RULE)
router.post('/:id/pause', verifyToken, async (req, res) => {
  const taskId = req.params.id;
  const ipAddress = req.ip || req.connection.remoteAddress;
  const timeNow = new Date().toISOString();

  const t = await deliveryTransaction();

  try {
    const task = await Task.findByPk(taskId, { transaction: t });
    if (!task) {
      await t.rollback();
      return res.status(404).json({ error: 'Task not found.' });
    }

    const pauseNote = {
      timestamp: timeNow,
      note: `${req.user.name} paused the task.`,
      progress: task.progress || 0
    };

    const updatedNotes = [pauseNote, ...(task.progressNotes || [])];

    await task.update({
      status: 'Paused',
      lastUpdated: timeNow,
      progressNotes: updatedNotes
    }, { transaction: t });

    // Notify Managers
    await notifyManagers(
      task.projectId,
      task.id,
      'Task Paused',
      `${req.user.name} paused working on '${task.title}'.`,
      'Normal',
      '/daily-plan',
      t
    );

    // Audit Log
    await logAudit(
      req.user.id,
      'PAUSE_TASK',
      `Task (${task.id})`,
      `Status set to Paused.`,
      ipAddress,
      t
    );

    await t.commit();
    res.json(task);
  } catch (err) {
    await t.rollback();
    console.error('[Transaction Failed] PAUSE_TASK failed, rolled back:', err);
    res.status(500).json({ error: 'Failed to pause task. Transaction rolled back.' });
  }
});

// POST resume task (TRANSACTION RULE)
router.post('/:id/resume', verifyToken, async (req, res) => {
  const taskId = req.params.id;
  const ipAddress = req.ip || req.connection.remoteAddress;
  const timeNow = new Date().toISOString();

  const t = await deliveryTransaction();

  try {
    const task = await Task.findByPk(taskId, { transaction: t });
    if (!task) {
      await t.rollback();
      return res.status(404).json({ error: 'Task not found.' });
    }

    const resumeNote = {
      timestamp: timeNow,
      note: `${req.user.name} resumed working on the task.`,
      progress: task.progress || 0
    };

    const updatedNotes = [resumeNote, ...(task.progressNotes || [])];

    await task.update({
      status: 'In Progress',
      lastUpdated: timeNow,
      progressNotes: updatedNotes
    }, { transaction: t });

    // Notify Managers
    await notifyManagers(
      task.projectId,
      task.id,
      'Task Resumed',
      `${req.user.name} resumed working on '${task.title}'.`,
      'Normal',
      '/daily-plan',
      t
    );

    // Audit Log
    await logAudit(
      req.user.id,
      'RESUME_TASK',
      `Task (${task.id})`,
      `Status set to In Progress (Resumed).`,
      ipAddress,
      t
    );

    await t.commit();
    res.json(task);
  } catch (err) {
    await t.rollback();
    console.error('[Transaction Failed] RESUME_TASK failed, rolled back:', err);
    res.status(500).json({ error: 'Failed to resume task. Transaction rolled back.' });
  }
});

// POST update task progress with note (TRANSACTION RULE)
router.post('/:id/progress', verifyToken, async (req, res) => {
  const taskId = req.params.id;
  const { progress, note } = req.body;
  const ipAddress = req.ip || req.connection.remoteAddress;
  const timeNow = new Date().toISOString();

  if (!Number.isFinite(Number(progress)) || Number(progress) < 0 || Number(progress) > 100) return res.status(400).json({ error: 'Progress must be between 0 and 100.' });
  if (Number(progress) === 100) {
    try { return res.json(await completeTask(taskId, req.user, { updates: { progressNotes: note ? [{ timestamp: timeNow, note, progress: 100 }] : [] }, ipAddress })); }
    catch (err) { return res.status(err.status || 500).json({ error: err.message }); }
  }

  const t = await deliveryTransaction();

  try {
    const task = await Task.findByPk(taskId, { transaction: t });
    if (!task) {
      await t.rollback();
      return res.status(404).json({ error: 'Task not found.' });
    }

    const progressNote = {
      timestamp: timeNow,
      note: note || `Progress updated to ${progress}%.`,
      progress: progress
    };

    const updatedNotes = [progressNote, ...(task.progressNotes || [])];

    await task.update({
      progress: progress,
      lastUpdated: timeNow,
      progressNotes: updatedNotes
    }, { transaction: t });

    // Notify Managers
    await notifyManagers(
      task.projectId,
      task.id,
      'Task Progress Updated',
      `${req.user.name} updated the task progress to ${progress}%.`,
      'Normal',
      '/daily-plan',
      t
    );

    // Audit Log
    await logAudit(
      req.user.id,
      'UPDATE_PROGRESS',
      `Task (${task.id})`,
      `Progress updated to ${progress}%. Note: "${note || ''}"`,
      ipAddress,
      t
    );

    await t.commit();
    res.json(task);
  } catch (err) {
    await t.rollback();
    console.error('[Transaction Failed] UPDATE_PROGRESS failed, rolled back:', err);
    res.status(500).json({ error: 'Failed to update progress. Transaction rolled back.' });
  }
});

// Every completion entry point commits the same task/history/notification transaction.
router.post('/:id/complete', verifyToken, async (req, res) => {
  try {
    res.json(await completeTask(req.params.id, req.user, { simulateFailure: process.env.NODE_ENV === 'test' && req.query.simulate_failure === 'true', ipAddress: req.ip }));
  } catch (err) { res.status(err.status || 500).json({ error: err.message }); }
});

module.exports = router;
