const { transaction: deliveryTransaction } = require('../services/transactions');
const express = require('express');
const router = express.Router();
const { Task, TaskReviewEvent, Project, Workspace, User, Notification, ExternalDelivery, AuditLog, TaskCompletionHistory, TaskType, Skill, TaskSkill, TaskSuggestion, AssignmentDecision, WorkspaceMember, WorkspaceActivity, sequelize } = require('../models/index');
const { randomUUID } = require('crypto');
const { verifyToken } = require('../middleware/auth');
const { domainScope, accessibleProjects, requireProject, memberUsers } = require('../services/workspaceScope');
const { completeTask } = require('../services/taskCompletion');
const multer = require('multer');
const path = require('path');
const { parseWorkbook, sameTask, predecessor } = require('../services/kanbanImport');
const { dateKey, validDate, workspaceDateTime, complete } = require('../services/pmoDates');
const { notifyWorkflow } = require('../services/workflowNotifications');
router.use(verifyToken, domainScope('Task'));
const { scoreAndRankCandidates, getScoringWeights } = require('../utils/candidateScoringEngine');
const importUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 } });
const importPreviews = new Map();
const importError = (status, message) => Object.assign(new Error(message), { status });
const canImport = user => ['manager', 'pmo', 'leadership'].includes(String(user?.role || '').toLowerCase());
const importProject = (user, id) => requireProject(user, id, String(user?.role || '').toLowerCase() !== 'leadership');
const importHandle = fn => async (req, res) => {
  try { await fn(req, res); }
  catch (error) { res.status(error.status || 500).json({ error: error.status ? error.message : 'Could not import workbook.' }); }
};

router.get('/import/template', (req, res) => {
  if (!canImport(req.user)) return res.status(403).json({ error: 'Manager, PMO, or Leadership access required.' });
  const filename = 'PMO_Kanban_Plan_Template_v3.xlsx';
  return res.download(path.join(__dirname, '..', 'templates', filename), filename);
});

router.post('/import/preview', (req, res, next) => importUpload.single('file')(req, res, error => {
  if (!error) return next();
  res.status(error.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ error: error.code === 'LIMIT_FILE_SIZE' ? 'Workbook must be under 10 MB.' : 'Could not upload workbook.' });
}), importHandle(async (req, res) => {
  if (!canImport(req.user)) throw importError(403, 'Manager, PMO, or Leadership access required.');
  if (!req.file || !/\.(xlsx|xls|csv)$/i.test(req.file.originalname)) throw importError(400, 'Choose an Excel or CSV file.');
  const project = await importProject(req.user, req.body.projectId);
  const [users, existing] = await Promise.all([memberUsers(project.workspace_id), Task.findAll({ where: { projectId: project.id } })]);
  let preview;
  try { preview = parseWorkbook(req.file.buffer, req.file.originalname, users, existing, { dateOrder: req.body.dateOrder || null }); }
  catch (error) { throw importError(error.status || 400, error.message || 'Could not read the workbook.'); }
  for (const [token, entry] of importPreviews) if (entry.expires < Date.now()) importPreviews.delete(token);
  if (importPreviews.size >= 100) importPreviews.delete(importPreviews.keys().next().value);
  const token = randomUUID();
  importPreviews.set(token, { ...preview, filename: preview.filename.slice(0, 200).replace(/[\r\n]/g, ' '), projectId: project.id, userId: req.user.id, expires: Date.now() + 30 * 60 * 1000 });
  res.json({ token, projectId: project.id, rows: preview.rows, warnings: preview.warnings,
    members: users.filter(user => user.status === 'active').map(user => ({ id: user.id, name: user.name })).sort((a, b) => a.name.localeCompare(b.name)),
    expiresInMinutes: 30 });
}));

router.post('/import/commit', importHandle(async (req, res) => {
  if (!canImport(req.user)) throw importError(403, 'Manager, PMO, or Leadership access required.');
  const preview = importPreviews.get(req.body.token);
  if (!preview || preview.expires < Date.now() || preview.userId !== req.user.id) throw importError(409, 'Import preview expired. Upload the workbook again.');
  const project = await importProject(req.user, preview.projectId);
  const workspace = await Workspace.findByPk(project.workspace_id);
  const selected = req.body.selectedKeys;
  if (!Array.isArray(selected) || selected.length === 0 || selected.length > 1000 || selected.some(value => typeof value !== 'string')) throw importError(400, 'Select at least one valid task.');
  if (new Set(selected).size !== selected.length) throw importError(400, 'A task cannot be selected twice.');
  const byKey = new Map(preview.rows.map(row => [row.sourceKey, row]));
  const chosen = selected.map(value => byKey.get(value));
  if (chosen.some(row => !row || row.invalid)) throw importError(400, 'Selection includes an invalid workbook row.');
  const completionDates = req.body.completionDates || {};
  if (!completionDates || typeof completionDates !== 'object' || Array.isArray(completionDates)) throw importError(400, 'Completion dates must be a map of task rows to dates.');
  const today = dateKey(new Date(), workspace?.timezone);
  for (const row of chosen) {
    if (row.status !== 'Completed') continue;
    const completionDate = row.actualEnd || completionDates[row.sourceKey];
    if (!validDate(completionDate) || completionDate > today) throw importError(400, `${row.sheet}, row ${row.rowNumber}: enter a valid actual completion date on or before today.`);
  }
  const members = await memberUsers(project.workspace_id);
  const allowedAssignees = new Set(members.filter(member => member.status === 'active').map(member => member.id));
  if (chosen.some(row => row.assigneeId && !allowedAssignees.has(row.assigneeId))) throw importError(409, 'A matched owner is no longer an active workspace member. Preview again.');
  const ownerAssignments = req.body.ownerAssignments || {};
  const unmatchedOwners = new Set(preview.rows.filter(row => row.ownerText && !row.assigneeId).map(row => row.ownerText));
  if (!ownerAssignments || typeof ownerAssignments !== 'object' || Array.isArray(ownerAssignments) || Object.keys(ownerAssignments).length > 100 ||
    Object.entries(ownerAssignments).some(([name, id]) => !unmatchedOwners.has(name) || !allowedAssignees.has(id)))
    throw importError(400, 'Choose active workspace members for the workbook owner mappings.');
  const assignedUser = row => row.assigneeId || (Object.hasOwn(ownerAssignments, row.ownerText) ? ownerAssignments[row.ownerText] : null);
  const result = await deliveryTransaction(async transaction => {
    const existing = await Task.findAll({ where: { projectId: project.id }, transaction });
    const knownTasks = [...existing];
    const created = [];
    const updated = [];
    const skipped = [];
    const ids = new Map();
    const referenceIds = new Map();
    for (const row of preview.rows) {
      const match = existing.find(task => sameTask(row, task));
      if (match) referenceIds.set(row.sourceKey, match.id);
    }
    for (const row of chosen) {
      const matchingTask = knownTasks.find(task => sameTask(row, task));
      if (matchingTask) {
        referenceIds.set(row.sourceKey, matchingTask.id);
        if (row.needsCompletionDate && matchingTask.status === 'Completed' && !matchingTask.completedAt) {
          await matchingTask.update({ completedAt: workspaceDateTime(row.actualEnd || completionDates[row.sourceKey], workspace?.timezone) }, { transaction });
          updated.push({ sourceKey: row.sourceKey, id: matchingTask.id });
        } else skipped.push({ sourceKey: row.sourceKey, reason: 'Already exists in project' });
        continue;
      }
      const id = 't_' + randomUUID();
      const assigneeId = assignedUser(row);
      const record = await Task.create({ id, projectId: project.id, title: row.title, description: row.description,
        status: row.status, priority: row.priority, assigneeId,
        plannedStart: row.plannedStart, plannedStartTime: row.plannedStartTime, plannedEndTime: row.plannedEndTime,
        plannedTimeZone: row.plannedTimeZone || workspace?.timezone || 'Asia/Kolkata',
        baselineStart: row.plannedStart, deadline: row.deadline, baselineDeadline: row.deadline,
        progress: row.status === 'Completed' ? 100 : 0, completedAt: row.status === 'Completed' ? workspaceDateTime(row.actualEnd || completionDates[row.sourceKey], workspace?.timezone) : null,
        estimatedHours: row.estimatedHours, loggedHours: row.actualHours ?? 0, startedAt: row.actualStart ? workspaceDateTime(row.actualStart, workspace?.timezone) : null, tags: [row.sourceKey], dependsOn: [],
        delayReason: ['Blocked', 'Paused', 'On Hold'].includes(row.status) ? row.reason : null,
        blocked_cause: row.status === 'Blocked' ? 'unknown' : null, taskType: row.phase || row.module || 'General', progressNotes: [] }, { transaction });
      created.push(record);
      knownTasks.push(record);
      ids.set(row.sourceKey, id);
      referenceIds.set(row.sourceKey, id);
      if (assigneeId && row.status !== 'Completed') await Notification.create({ id: 'notif_' + randomUUID(), type: 'task_update', title: 'Task Assigned',
        message: `Imported task: ${row.title}`, projectId: project.id, taskId: id, recipientId: assigneeId,
        workspace_id: project.workspace_id, category: 'action', actionRequired: true, entityType: 'task_assignment', entityId: id,
        timestamp: new Date().toISOString(), navigateTo: '/tasks?taskId=' + encodeURIComponent(id) }, { transaction });
      if (['Blocked', 'Paused', 'On Hold'].includes(row.status)) {
        const timestamp = new Date().toISOString();
        await TaskReviewEvent.create({ id: randomUUID(), task_id: id, project_id: project.id, event_type: 'status',
          from_status: null, to_status: row.status, blocked_cause: row.status === 'Blocked' ? 'unknown' : null,
          reason: row.reason, changed_by: req.user.id, occurred_at: timestamp }, { transaction });
        const recipients = new Set([project.managerId, project.pmoId]);
        if (row.status === 'On Hold') recipients.add(assigneeId);
        recipients.delete(req.user.id);
        recipients.delete(null);
        recipients.delete(undefined);
        for (const recipientId of recipients) await Notification.create({ id: 'notif_' + randomUUID(), type: 'task_update',
          title: `Task ${row.status}`, message: `Imported task "${row.title}" is ${row.status.toLowerCase()}. Reason: ${row.reason}`,
          projectId: project.id, taskId: id, workspace_id: project.workspace_id, recipientId,
          category: row.status === 'Blocked' ? 'action' : 'update', actionRequired: row.status === 'Blocked',
          entityType: row.status === 'Blocked' ? 'task_blocker' : 'task', entityId: id,
          timestamp, priority: row.status === 'Blocked' ? 'High' : 'Normal',
          navigateTo: `/tasks?workspaceId=${encodeURIComponent(project.workspace_id)}&taskId=${encodeURIComponent(id)}` }, { transaction });
      }
    }
    const links = [];
    const linkWarnings = [];
    for (const row of chosen) {
      if (!ids.has(row.sourceKey) || !row.predecessorText) continue;
      for (const code of row.predecessorText.split(/[,;\n]+/).map(value => value.trim()).filter(Boolean)) {
        const match = predecessor(row, code, preview.rows, existing);
        const fromTaskId = match.task?.id || (match.row && referenceIds.get(match.row.sourceKey));
        if (!fromTaskId || match.issue) {
          linkWarnings.push(`${row.sheet}, row ${row.rowNumber}: ${match.issue || `predecessor ${code} was not selected for import`}.`);
          continue;
        }
        const toTaskId = ids.get(row.sourceKey);
        const link = await require('../services/dependencyGraph').validateDependency(fromTaskId, toTaskId, transaction);
        if (link) {
          await require('../models/index').Dependency.create({ id: 'dep_' + randomUUID(), fromTaskId, toTaskId, type: 'Finish-to-Start', impact: 'Medium', status: 'Active' }, { transaction });
          links.push({ fromTaskId, toTaskId });
        }
      }
    }
    await AuditLog.create({ id: 'audit_' + randomUUID(), timestamp: new Date().toISOString(), userId: req.user.id,
      actionType: 'IMPORT_TASKS', entity: `Project (${project.id})`, detail: `Imported ${created.length} tasks and repaired ${updated.length} completion dates from ${preview.filename}; skipped ${skipped.length} duplicates.`, ipAddress: req.ip }, { transaction });
    return { created, updated, skipped, links, warnings: linkWarnings };
  });
  importPreviews.delete(req.body.token);
  res.status(201).json(result);
}));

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
      category: /blocked|review|overdue|delay/i.test(title) ? 'action' : 'update',
      actionRequired: /blocked|review|overdue|delay/i.test(title), entityType: 'task', entityId: taskId,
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

// PMO reminder for the current task assignee; one notification per task and workspace day.
router.post('/:id/completion-reminder', verifyToken, async (req, res) => {
  if (String(req.user.role || '').toLowerCase() !== 'pmo') {
    return res.status(403).json({ error: 'Only PMO can send task completion reminders.' });
  }
  try {
    const result = await sequelize.transaction(async transaction => {
      const task = await Task.findByPk(req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
      if (!task) return { status: 404, error: 'Task not found.' };
      const project = await Project.findByPk(task.projectId, { transaction });
      const workspace = project ? await Workspace.findByPk(project.workspace_id, { transaction }) : null;
      if (!project || !workspace || workspace.status !== 'active') return { status: 404, error: 'Active project workspace not found.' };
      if (complete(task.status)) return { status: 409, error: 'This task is already completed or cancelled.' };
      if (['blocked', 'paused', 'on hold'].includes(String(task.status || '').toLowerCase())) {
        return { status: 409, error: 'Resolve the task blocker or hold before requesting completion.' };
      }
      if (!task.assigneeId) return { status: 409, error: 'Assign this task before sending a reminder.' };
      if (task.assigneeId === req.user.id) return { status: 409, error: 'A PMO cannot send this reminder to themselves.' };
      const [recipient, member] = await Promise.all([
        User.findByPk(task.assigneeId, { transaction }),
        WorkspaceMember.findOne({ where: { workspace_id: workspace.id, user_id: task.assigneeId, status: 'active' }, transaction })
      ]);
      if (!recipient || recipient.status !== 'active' || !recipient.email || !member) {
        return { status: 409, error: 'The assignee needs an active account and workspace membership.' };
      }
      const today = dateKey(new Date(), workspace.timezone || 'Asia/Kolkata');
      const created = await notifyWorkflow({
        eventKey: `task:${task.id}:completion-reminder:${recipient.id}:${today}`,
        type: 'task_reminder', category: 'action', title: 'Task completion reminder',
        message: `PMO reminder: Please complete "${task.title}" in ${project.name}${task.deadline ? ` by ${task.deadline}` : ''}. If you are blocked, update the task status and reason.`,
        projectId: project.id, workspaceId: workspace.id, taskId: task.id,
        recipientIds: [recipient.id], sender: req.user,
        entityType: 'task_completion_reminder', entityId: task.id,
        navigateTo: `/tasks?taskId=${encodeURIComponent(task.id)}`, transaction
      });
      return { notificationId: created[0]?.id || null, alreadySent: created.length === 0 };
    });
    if (result.status) return res.status(result.status).json({ error: result.error });
    const delivery = result.notificationId ? await ExternalDelivery.findOne({ where: { notificationId: result.notificationId } }) : null;
    return res.json({ sent: !result.alreadySent, alreadySent: result.alreadySent,
      emailStatus: delivery?.status || 'not_queued' });
  } catch (error) {
    return res.status(500).json({ error: 'Could not send the task completion reminder.' });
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
  const taskTypeCode = req.body.task_type;
  const primarySkillId = req.body.primary_skill_id;
  const skillIds = req.body.required_skill_ids;
  const startDate = req.body.start_date || req.body.plannedStart;
  const dueDate = req.body.due_date || deadline;
  const newAssignment = taskTypeCode !== undefined || primarySkillId !== undefined || skillIds !== undefined || req.body.suggestion_id !== undefined;
  if (typeof title !== 'string' || !title.trim() || title.length > 200) return res.status(400).json({ error: 'Enter a task title of 1 to 200 characters.' });
  if (![dueDate, startDate].every(date => !date || validDate(date))) return res.status(400).json({ error: 'Task dates must use YYYY-MM-DD.' });
  if (startDate && dueDate && dueDate < startDate) return res.status(400).json({ error: 'Due date cannot precede start date.' });
  if (newAssignment && (typeof taskTypeCode !== 'string' || typeof primarySkillId !== 'string' || !Array.isArray(skillIds) || skillIds.length > 30 || skillIds.some(skillId => typeof skillId !== 'string'))) return res.status(400).json({ error: 'Choose a task type and up to 30 valid skills.' });
  if (newAssignment && (estimatedHours === '' || estimatedHours == null ? false : !Number.isFinite(Number(estimatedHours)) || Number(estimatedHours) <= 0 || Number(estimatedHours) > 500)) return res.status(400).json({ error: 'Estimated hours must be greater than zero and at most 500.' });
  if (!newAssignment && (!Number.isFinite(Number(estimatedHours ?? 8)) || Number(estimatedHours ?? 8) < 0)) return res.status(400).json({ error: 'Estimated hours must be nonnegative.' });
  if ((req.body.dependsOn || []).length) return res.status(400).json({ error: 'Create the task, then link prerequisites in the dependency register.' });
  try {
    const task = await deliveryTransaction(async transaction => {
      const project = await Project.findByPk(projectId, { transaction });
      if (!project) throw Object.assign(new Error('Project not found.'), { status: 404 });
      if (assigneeId) {
        const member = await WorkspaceMember.findOne({ where: { workspace_id: project.workspace_id, user_id: assigneeId, status: 'active' }, transaction });
        const person = member && await User.findByPk(assigneeId, { transaction });
        if (!person || person.status !== 'active' || !['user', 'manager', 'pmo'].includes(person.role)) throw Object.assign(new Error('That person is no longer available. Choose again.'), { status: 409 });
      }
      let suggestion = null;
      let required = [];
      if (newAssignment) {
        const type = await TaskType.findOne({ where: { code: taskTypeCode, active: true }, transaction });
        if (!type) throw Object.assign(new Error('Choose an active task type.'), { status: 400 });
        if (!primarySkillId || !Array.isArray(skillIds) || !skillIds.includes(primarySkillId)) throw Object.assign(new Error('Exactly one primary skill is required among the task skills.'), { status: 400 });
        const uniqueSkillIds = [...new Set(skillIds)];
        required = await Skill.findAll({ where: { id: uniqueSkillIds }, transaction });
        if (required.length !== uniqueSkillIds.length) throw Object.assign(new Error('Choose valid skills.'), { status: 400 });
        if (req.body.suggestion_id) {
          suggestion = await TaskSuggestion.findByPk(req.body.suggestion_id, { transaction });
          if (!suggestion || suggestion.workspace_id !== project.workspace_id || suggestion.requested_by !== req.user.id) throw Object.assign(new Error('Suggestion is not valid for this workspace.'), { status: 409 });
          if (Date.now() - new Date(suggestion.created_at).getTime() > 30 * 60000) throw Object.assign(new Error('Suggestion expired. Refresh and press Create again.'), { status: 409, code: 'SUGGESTION_EXPIRED' });
          const override = Boolean(assigneeId && assigneeId !== suggestion.top_user_id);
          const allowedReasons = ['domain_knowledge', 'unavailable_not_recorded', 'workload', 'client_preference', 'other'];
          if (override && !allowedReasons.includes(req.body.override_reason)) throw Object.assign(new Error('Choose a reason for the assignment override.'), { status: 400 });
        }
      }
      const record = await Task.create({
      id: taskId,
      projectId,
      title: title.trim(),
      description,
      status: 'To Do',
      priority: priority || 'Medium',
      assigneeId: assigneeId || null,
      deadline: dueDate || null,
      plannedStart: startDate || null,
      due_date: newAssignment ? dueDate || null : null,
      start_date: newAssignment ? startDate || null : null,
      task_type: newAssignment ? taskTypeCode : null,
      ai_estimate_hours: newAssignment && assigneeId && assigneeId === suggestion?.top_user_id ? suggestion.top_estimate_hours || null : null,
      progress: 0,
      estimatedHours: newAssignment ? (estimatedHours === '' || estimatedHours == null ? null : Number(estimatedHours)) : Number(estimatedHours ?? 8),
      loggedHours: 0,
      tags: Array.isArray(req.body.tags) ? req.body.tags : [],
      dependsOn: [],
      complexity: req.body.complexity || 'Medium',
      taskType: req.body.taskType || 'General',
      progressNotes: []
      }, { transaction });

      if (newAssignment) {
        await TaskSkill.bulkCreate(required.map(skill => ({ task_id: taskId, skill_id: skill.id, is_primary: skill.id === primarySkillId })), { transaction });
        await WorkspaceActivity.create({ workspace_id: project.workspace_id, user_id: req.user.id, action: 'task_created', metadata: { task_id: taskId } }, { transaction });
        await AssignmentDecision.create({ suggestion_id: suggestion?.id || null, workspace_id: project.workspace_id, task_id: taskId, shown_user_ids: suggestion?.shown_user_ids || [], top_user_id: suggestion?.top_user_id || null, chosen_user_id: assigneeId || null, override: Boolean(suggestion && assigneeId && assigneeId !== suggestion.top_user_id), override_reason: suggestion && assigneeId !== suggestion.top_user_id ? req.body.override_reason || null : null, human_estimate_hours: estimatedHours === '' || estimatedHours == null ? null : Number(estimatedHours), ai_estimate_hours: assigneeId && assigneeId === suggestion?.top_user_id ? suggestion.top_estimate_hours || null : null, decided_by: req.user.id }, { transaction });
      }

    // Create Audit Log
    const ipAddress = req.ip || req.connection.remoteAddress;
      await logAudit(req.user.id, 'CREATE_TASK', `Task (${taskId})`, `Task "${title}" created under project ${projectId}.`, ipAddress, transaction);
      if (assigneeId) await Notification.create({ id: 'notif_' + require('crypto').randomUUID(), type: 'task_update', title: 'Task Assigned', message: 'You have been assigned: ' + title, projectId, taskId, recipientId: assigneeId, workspace_id: project.workspace_id, category: 'action', actionRequired: true, entityType: 'task_assignment', entityId: taskId, timestamp: new Date().toISOString(), navigateTo: `/tasks?taskId=${encodeURIComponent(taskId)}` }, { transaction });
      return record;
    });

    res.status(201).json(task);
  } catch (err) {
    if (err.status) return res.status(err.status).json({ error: err.message, code: err.code });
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
        category: 'action', actionRequired: true, entityType: 'task_assignment', entityId: task.id,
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

    const ipAddress = req.ip || req.connection.remoteAddress;
    await deliveryTransaction(async transaction => {
      await TaskReviewEvent.create({ id: randomUUID(), task_id: task.id, project_id: task.projectId,
        event_type: 'deleted', occurred_at: new Date() }, { transaction });
      await task.destroy({ transaction });
      await logAudit(req.user.id, 'DELETE_TASK', `Task (${req.params.id})`, `Deleted task: "${task.title}".`, ipAddress, transaction);
    });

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
    if (task.status === 'On Hold' && !['manager', 'pmo'].includes(String(req.user.role || '').toLowerCase())) {
      await t.rollback();
      return res.status(403).json({ error: 'Only a Manager or PMO can release a task On Hold.' });
    }

    const previousStatus = task.status;
    const startNote = {
      timestamp: timeNow,
      note: `${req.user.name} started working on the task.`,
      progress: task.progress || 0
    };

    const updatedNotes = [startNote, ...(task.progressNotes || [])];

    await task.update({
      status: 'In Progress',
      delayReason: null,
      blocked_cause: null,
      startedAt: timeNow,
      lastUpdated: timeNow,
      progressNotes: updatedNotes
    }, { transaction: t });
    if (previousStatus !== 'In Progress') await TaskReviewEvent.create({ id: randomUUID(), task_id: task.id, project_id: task.projectId, event_type: 'status', from_status: previousStatus, to_status: 'In Progress', changed_by: req.user.id, occurred_at: timeNow }, { transaction: t });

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
  try {
    res.json(await require('../services/taskUpdate').updateTask(req.params.id, req.user, {
      status: 'Paused', delayReason: req.body?.reason
    }, req.ip));
  } catch (err) {
    res.status(err.status || 500).json({ error: err.status ? err.message : 'Failed to pause task.' });
  }
});

router.get('/:id/status-history', verifyToken, async (req, res) => {
  try {
    const task = await Task.findByPk(req.params.id);
    if (!task) return res.status(404).json({ error: 'Task not found.' });
    const events = await TaskReviewEvent.findAll({ where: { task_id: task.id, event_type: 'status' }, order: [['occurred_at', 'DESC']], limit: 50 });
    res.json(events);
  } catch (error) { res.status(500).json({ error: 'Could not load task status history.' }); }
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
    if (task.status === 'On Hold' && !['manager', 'pmo'].includes(String(req.user.role || '').toLowerCase())) {
      await t.rollback();
      return res.status(403).json({ error: 'Only a Manager or PMO can release a task On Hold.' });
    }

    const previousStatus = task.status;
    const resumeNote = {
      timestamp: timeNow,
      note: `${req.user.name} resumed working on the task.`,
      progress: task.progress || 0
    };

    const updatedNotes = [resumeNote, ...(task.progressNotes || [])];

    await task.update({
      status: 'In Progress',
      delayReason: null,
      blocked_cause: null,
      lastUpdated: timeNow,
      progressNotes: updatedNotes
    }, { transaction: t });
    if (previousStatus !== 'In Progress') await TaskReviewEvent.create({ id: randomUUID(), task_id: task.id, project_id: task.projectId, event_type: 'status', from_status: previousStatus, to_status: 'In Progress', changed_by: req.user.id, occurred_at: timeNow }, { transaction: t });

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
