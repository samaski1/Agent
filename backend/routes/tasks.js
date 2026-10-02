const express = require('express');
const router = express.Router();
const { Task, Project, User, Notification, AuditLog, TaskCompletionHistory, sequelize } = require('../models/index');
const { verifyToken } = require('../middleware/auth');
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
    const candidateUsers = await User.findAll({
      where: {
        id: candidate_ids
      }
    });

    const candidateData = candidateUsers.map(u => u.toJSON ? u.toJSON() : u);

    // Fetch historical task completions
    const historyRecords = await TaskCompletionHistory.findAll();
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
    if (err.status === 400) {
      return res.status(400).json({ error: err.message });
    }
    console.error('[Tasks API] Candidate suggestions error:', err);
    res.status(500).json({ error: 'Failed to generate candidate suggestions.' });
  }
});

// POST create task (if non-manager, creates activity request)
router.post('/', verifyToken, async (req, res) => {
  const { id, projectId, title, description, priority, assigneeId, deadline, estimatedHours } = req.body;
  const taskId = id || `t_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;

  try {
    const task = await Task.create({
      id: taskId,
      projectId,
      title,
      description,
      status: 'To Do',
      priority: priority || 'Medium',
      assigneeId,
      deadline,
      progress: 0,
      estimatedHours: estimatedHours || 8,
      loggedHours: 0,
      tags: [],
      dependsOn: [],
      complexity: 'Medium',
      taskType: 'Backend',
      progressNotes: []
    });

    // Create Audit Log
    const ipAddress = req.ip || req.connection.remoteAddress;
    await logAudit(req.user.id, 'CREATE_TASK', `Task (${taskId})`, `Task "${title}" created under project ${projectId}.`, ipAddress, null);

    res.status(201).json(task);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to create task.' });
  }
});

// PUT update task
router.put('/:id', verifyToken, async (req, res) => {
  try {
    const task = await Task.findByPk(req.params.id);
    if (!task) return res.status(404).json({ error: 'Task not found.' });

    // Edge Case 13: Assignment to a completed task must fail
    if (req.body.assigneeId && task.status === 'Completed') {
      return res.status(400).json({ error: 'This task is no longer available' });
    }

    const prevAssigneeId = task.assigneeId;
    await task.update(req.body);

    const ipAddress = req.ip || req.connection.remoteAddress;
    await logAudit(req.user.id, 'UPDATE_TASK', `Task (${task.id})`, `Updated task fields: ${Object.keys(req.body).join(', ')}`, ipAddress, null);

    // If reassigned, create notification
    if (req.body.assigneeId && req.body.assigneeId !== prevAssigneeId) {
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
        recipientId: req.body.assigneeId,
        navigateTo: '/daily-plan'
      });
    }

    res.json(task);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to update task.' });
  }
});

// POST candidate suggestions for a specific task ID
router.post('/:id/candidate-suggestions', verifyToken, async (req, res) => {
  try {
    const { candidate_ids, task } = req.body;

    // Edge Case 17: candidate_ids list sent with 0 candidates
    if (!candidate_ids || !Array.isArray(candidate_ids) || candidate_ids.length === 0) {
      return res.status(400).json({ error: 'candidate_ids must be a non-empty array' });
    }

    let targetTask = task;
    if (!targetTask) {
      const dbTask = await Task.findByPk(req.params.id);
      if (!dbTask) {
        return res.status(404).json({ error: 'Task not found.' });
      }
      targetTask = dbTask.toJSON ? dbTask.toJSON() : dbTask;
    }

    // Edge Case 9: Fetch candidate users, skip non-existent or deactivated silently
    const candidateUsers = await User.findAll({
      where: {
        id: candidate_ids
      }
    });

    const candidateData = candidateUsers.map(u => u.toJSON ? u.toJSON() : u);
    const historyRecords = await TaskCompletionHistory.findAll();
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
    if (err.status === 400) {
      return res.status(400).json({ error: err.message });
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
      const t = await sequelize.transaction();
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
    const t = await sequelize.transaction();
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

  const t = await sequelize.transaction();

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

  const t = await sequelize.transaction();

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

  const t = await sequelize.transaction();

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

  const t = await sequelize.transaction();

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

// POST complete task (TRANSACTION RULE)
router.post('/:id/complete', verifyToken, async (req, res) => {
  const taskId = req.params.id;
  const ipAddress = req.ip || req.connection.remoteAddress;
  const timeNow = new Date().toISOString();

  const t = await sequelize.transaction();

  try {
    const task = await Task.findByPk(taskId, { transaction: t });
    if (!task) {
      await t.rollback();
      return res.status(404).json({ error: 'Task not found.' });
    }

    const completeNote = {
      timestamp: timeNow,
      note: `Task marked as completed by ${req.user.name}.`,
      progress: 100
    };

    const updatedNotes = [completeNote, ...(task.progressNotes || [])];

    // 1. Update Task
    await task.update({
      status: 'Completed',
      progress: 100,
      completedAt: timeNow,
      lastUpdated: timeNow,
      progressNotes: updatedNotes
    }, { transaction: t });

    // 2. Insert into TaskCompletionHistory
    await TaskCompletionHistory.create({
      id: `h_${task.id}_${Date.now()}`,
      projectId: task.projectId,
      title: task.title,
      taskType: task.taskType || 'Backend',
      complexity: task.complexity || 'Medium',
      priority: task.priority || 'Medium',
      assigneeId: task.assigneeId,
      estimatedHours: task.estimatedHours || 8,
      loggedHours: task.loggedHours || task.estimatedHours || 8,
      startedAt: task.startedAt || timeNow,
      completedAt: timeNow,
      delayReason: task.delayReason,
      reassignmentCount: task.reassignmentCount || 0,
      tags: task.tags || [],
      status: 'Completed',
      progress: 100
    }, { transaction: t });

    // 3. Notify Managers
    await notifyManagers(
      task.projectId,
      task.id,
      'Task Completed',
      `${req.user.name} has completed '${task.title}'.`,
      'High',
      '/daily-plan',
      t
    );

    // 4. Audit Log
    await logAudit(
      req.user.id,
      'COMPLETE_TASK',
      `Task (${task.id})`,
      `Status set to Completed. progress=100%. Recorded in history.`,
      ipAddress,
      t
    );

    // Support transaction testing parameter to trigger artificial failure
    if (req.query.simulate_failure === 'true') {
      throw new Error('Simulated database write crash during task completion transaction.');
    }

    await t.commit();
    res.json(task);
  } catch (err) {
    await t.rollback();
    console.error('[Transaction Failed] COMPLETE_TASK failed, rolled back:', err);
    res.status(500).json({ error: `Failed to complete task: ${err.message}. Transaction rolled back.` });
  }
});

module.exports = router;
