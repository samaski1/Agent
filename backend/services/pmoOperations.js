const { Op, Transaction } = require('sequelize');
const { randomUUID } = require('crypto');
const models = require('../models/index');
const { sequelize, Workspace, Project, Task, Milestone, Risk, Issue, Assumption, Dependency, ChangeRequest, BudgetAllocation, ExpenseBudget, PmoAction, PmoActionEvent, PmoPolicy, PmoReport, Escalation, AuditLog, OrgLeave, WorkspaceHoliday, TaskReviewEvent, Notification } = models;
const { dateKey, addDays, weekStart, complete, DAY } = require('./pmoDates');
const { memberUsers } = require('./workspaceScope');
const { buildPlan, remaining } = require('./pmoPlanning');
const { findOrCreateNotification } = require('./notificationDelivery');
const { resolveWorkflowActions } = require('./workflowNotifications');

async function loadWorkspaceData(workspaceId, transaction) {
  const projects = await Project.findAll({ where: { workspace_id: workspaceId }, transaction });
  const where = { projectId: { [Op.in]: projects.map(p => p.id) } };
  const [tasks, milestones, risks, issues, assumptions, changes, budgets, expenseBudgets, allEdges, users, escalations] = await Promise.all([
    Task.findAll({ where, transaction }), Milestone.findAll({ where, transaction }), Risk.findAll({ where, transaction }),
    Issue.findAll({ where, transaction }), Assumption.findAll({ where, transaction }), ChangeRequest.findAll({ where, transaction }), BudgetAllocation.findAll({ where, transaction }), ExpenseBudget.findAll({ where: { projectId: { [Op.in]: projects.map(p => p.id) } }, transaction }), Dependency.findAll({ transaction }), memberUsers(workspaceId, transaction), Escalation.findAll({ where, transaction })
  ]);
  const ids = new Set(tasks.map(t => t.id));
  const plain = rows => rows.map(r => r.toJSON ? r.toJSON() : r);
  const utcToday = new Date().toISOString().slice(0, 10);
  const from = addDays(utcToday, -1); const to = addDays(utcToday, 731);
  const [leave, holidays] = await Promise.all([
    require('./leavePlanning').availabilityFractions(workspaceId, from, to, transaction),
    WorkspaceHoliday.findAll({ where: { workspaceId, date: { [Op.between]: [from, to] } }, attributes: ['date'], transaction })
  ]);
  const holidayDates = holidays.map(item => item.date);
  const availableUsers = plain(users).map(user => ({ ...user, leaveFractions: leave.get(user.id) || {}, holidayDates }));
  return { projects: plain(projects), tasks: plain(tasks), milestones: plain(milestones), risks: plain(risks), issues: plain(issues), assumptions: plain(assumptions), changes: plain(changes), budgets: plain(budgets), expenseBudgets: plain(expenseBudgets), dependencies: plain(allEdges.filter(d => ids.has(d.toTaskId))), users: availableUsers, escalations: plain(escalations) };
}

function detectActions(data, policy, now = new Date(), workspace) {
  const today = dateKey(now, policy.timezone);
  const projects = new Map(data.projects.filter(p => !complete(p.status)).map(p => [p.id, p]));
  const users = new Set(data.users.map(u => u.id));
  const actions = [];
  const ownerFor = (project, preferred) => [preferred, project.managerId, project.pmoId, workspace.created_by].find(id => users.has(id)) || null;
  function add(projectId, sourceType, source, rule, title, severity, nextAction, evidence, preferred) {
    const project = projects.get(projectId);
    if (!project) return;
    actions.push({ workspace_id: workspace.id, fingerprint: workspace.id + ':' + rule + ':' + source.id, projectId, taskId: sourceType === 'task' ? source.id : null, sourceType, sourceId: source.id, rule, title, severity, ownerId: ownerFor(project, preferred), nextAction, evidence: { ...evidence, sourceUpdatedAt: source.updatedAt || null, evaluatedAt: now.toISOString() } });
  }
  for (const task of data.tasks.filter(t => !complete(t.status))) {
    if (!task.assigneeId || !users.has(task.assigneeId)) add(task.projectId, 'task', task, 'unassigned', 'Assign an owner: ' + task.title, 'High', 'Assign an active workspace member and confirm the estimate.', { assigneeId: task.assigneeId });
    if (task.deadline && task.deadline < today) add(task.projectId, 'task', task, 'overdue', 'Overdue task: ' + task.title, 'High', 'Update the remaining effort and recovery date, or complete the task.', { deadline: task.deadline, progress: task.progress }, task.assigneeId);
    if (task.status === 'Blocked') add(task.projectId, 'task', task, 'blocked', 'Remove blocker: ' + task.title, 'Critical', 'Record the blocker and agree a resolution with the project manager.', { status: task.status, dependsOn: task.dependsOn, progress: task.progress }, task.assigneeId);
    const timestamps = [task.lastUpdated, task.lastActivityAt, task.startedAt, task.updatedAt, task.createdAt].filter(Boolean).map(v => new Date(v).getTime()).filter(Number.isFinite);
    const lastActivity = timestamps.length ? Math.max(...timestamps) : null;
    if (['In Progress', 'Blocked', 'Review'].includes(task.status) && lastActivity && now.getTime() - lastActivity >= policy.staleDays * DAY) add(task.projectId, 'task', task, 'stale', 'Missing update: ' + task.title, 'Medium', 'Post a progress note with remaining effort and current blockers.', { lastActivityAt: new Date(lastActivity).toISOString(), staleDays: policy.staleDays }, task.assigneeId);
  }
  for (const milestone of data.milestones.filter(m => !complete(m.status))) {
    if (milestone.dueDate && milestone.dueDate <= addDays(today, policy.milestoneLeadDays)) add(milestone.projectId, 'milestone', milestone, 'milestone', (milestone.dueDate < today ? 'Overdue milestone: ' : 'Confirm milestone readiness: ') + milestone.title, milestone.dueDate < today ? 'High' : 'Medium', 'Review dependent work and confirm completion evidence or recovery plan.', { dueDate: milestone.dueDate, baselineDueDate: milestone.baselineDueDate, status: milestone.status });
  }
  for (const risk of data.risks.filter(r => !['Closed', 'Resolved', 'Mitigated'].includes(r.status))) {
    if (!users.has(risk.ownerId) || !risk.mitigation?.trim() || (Number(risk.score) >= 6 && !risk.reviewDate) || (risk.reviewDate && risk.reviewDate < today)) add(risk.projectId, 'risk', risk, 'risk_review', 'Review risk: ' + risk.title, Number(risk.score) >= 6 ? 'High' : 'Medium', 'Confirm a risk owner, mitigation action and next review date.', { ownerId: risk.ownerId, mitigation: risk.mitigation, reviewDate: risk.reviewDate, score: risk.score }, risk.ownerId);
  }
  for (const issue of data.issues.filter(i => !complete(i.status) && i.status !== 'Resolved')) add(issue.projectId, 'issue', issue, 'issue', 'Resolve issue: ' + issue.title, issue.severity || 'High', 'Update the resolution plan and record closure evidence.', { resolutionPlan: issue.resolutionPlan, dateRaised: issue.dateRaised }, issue.assignedToId);
  for (const assumption of data.assumptions.filter(a => !['Validated', 'Rejected'].includes(a.status))) {
    if (assumption.targetValidationDate && assumption.targetValidationDate <= today) add(assumption.projectId, 'assumption', assumption, 'assumption', 'Validate assumption: ' + assumption.text.slice(0, 80), 'Medium', 'Validate or reject the assumption and record the evidence.', { targetValidationDate: assumption.targetValidationDate }, assumption.ownerId);
  }
  for (const change of data.changes.filter(c => c.status === 'Pending Review')) add(change.projectId, 'change', change, 'approval', 'Decision needed: ' + change.title, change.reviewDueDate && change.reviewDueDate < today ? 'High' : 'Medium', 'Review the proposed impact and record an approval or rejection.', { authorityLevelRequired: change.authorityLevelRequired, costImpact: change.costImpact, reviewDueDate: change.reviewDueDate });
  const plan = buildPlan(data.projects, data.tasks, data.dependencies, data.users, now, policy.timezone);
  for (const project of plan.projects.filter(item => Number(item.varianceDays) > 7)) {
    add(project.id, 'project', project, 'schedule_slip', 'Schedule variance: ' + project.name,
      'High', 'Review the forecast finish and agree a recovery plan or approved baseline change.',
      { varianceDays: project.varianceDays, forecastFinish: project.forecastFinish, baselineEndDate: project.baselineEndDate }, project.managerId);
  }
  for (const person of plan.capacity.filter(item => item.availableHours > 0)) {
    const dueTasks = data.tasks.filter(task => !complete(task.status) && task.assigneeId === person.id
      && task.deadline && task.deadline <= addDays(today, 6) && projects.has(task.projectId));
    if (!dueTasks.length || dueTasks.some(task => remaining(task) == null)) continue;
    const dueHours = dueTasks.reduce((sum, task) => sum + remaining(task), 0);
    if (dueHours <= person.availableHours) continue;
    const affectedProjects = new Set(dueTasks.map(task => task.projectId));
    for (const projectId of affectedProjects) {
      const project = projects.get(projectId);
      if (!project) continue;
      add(projectId, 'capacity', { id: `${person.id}:${projectId}` }, 'capacity', 'Capacity over plan: ' + person.name,
        'High', 'Review planned hours and rebalance work or revise the schedule.',
        { availableHours: person.availableHours, dueHours, taskCount: dueTasks.length }, project.managerId);
    }
  }
  return actions;
}

async function event(action, type, note, now, transaction, userId = null, data = {}) {
  await PmoActionEvent.create({ actionId: action.id, type, note, occurredAt: now, userId, data }, { transaction });
  await AuditLog.create({ id: 'audit_' + randomUUID(), timestamp: now.toISOString(), userId: userId || 'pmo-automation', actionType: 'PMO_' + type.toUpperCase(), entity: 'PMO Action (' + action.id + ')', detail: note }, { transaction });
}

const { serialized } = require('./transactions');

async function runWorkspaceCycle(workspaceId, now = new Date()) {
  return serialized(() => sequelize.transaction({ type: Transaction.TYPES.IMMEDIATE }, async transaction => {
    const workspace = await Workspace.findByPk(workspaceId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!workspace || workspace.status !== 'active') return { skipped: true };
    const [policy] = await PmoPolicy.findOrCreate({ where: { workspace_id: workspaceId }, transaction });
    if (!policy.enabled) return { skipped: true, reason: 'Automation paused' };
    const data = await loadWorkspaceData(workspaceId, transaction);
    const taskById = new Map(data.tasks.map(task => [task.id, task]));
    const today = dateKey(now, policy.timezone);
    const activeMembers = new Set(data.users.filter(user => user.status === 'active').map(user => user.id));
    const oldDueNotices = await Notification.findAll({ where: { workspace_id: workspaceId, type: 'task_due',
      actionRequired: true, resolvedAt: null }, transaction });
    for (const notice of oldDueNotices) {
      const currentTask = taskById.get(notice.taskId);
      if (!currentTask || currentTask.deadline !== today || currentTask.assigneeId !== notice.recipientId
        || complete(currentTask.status) || ['Blocked', 'Paused', 'On Hold'].includes(currentTask.status)) {
        await resolveWorkflowActions({ entityType: 'task_due', entityId: notice.taskId,
          recipientIds: [notice.recipientId], transaction });
      }
    }
    for (const task of data.tasks.filter(item => !complete(item.status) && !['Blocked', 'Paused', 'On Hold'].includes(item.status)
      && item.deadline === today && activeMembers.has(item.assigneeId))) {
      const legacy = await Notification.findByPk(`pmo_task_due_${task.id}_${today}`, { transaction });
      if (legacy && legacy.recipientId === task.assigneeId && !legacy.resolvedAt) continue;
      await findOrCreateNotification({ where: { id: `pmo_task_due_${task.id}_${today}_${task.assigneeId}` }, defaults: {
        type: 'task_due', title: 'Task due today', message: `“${task.title}” is due today. Update its status or report a blocker.`,
        projectId: task.projectId, taskId: task.id, workspace_id: workspaceId, recipientId: task.assigneeId,
        priority: 'High', category: 'action', actionRequired: true, entityType: 'task_due', entityId: task.id,
        timestamp: now.toISOString(), navigateTo: `/tasks?taskId=${encodeURIComponent(task.id)}`
      }, transaction });
    }
    for (const task of data.tasks.filter(item => item.status === 'Blocked' && item.blocked_cause === 'dependency')) {
      const parentIds = [...new Set([...(task.dependsOn || []), ...data.dependencies.filter(edge => edge.toTaskId === task.id && edge.status === 'Active').map(edge => edge.fromTaskId)])];
      if (parentIds.some(id => !taskById.has(id) || !complete(taskById.get(id).status))) continue;
      const started = dateKey(now, policy.timezone);
      const [changed] = await Task.update({ status: 'To Do', blocked_cause: null, delayReason: null, plannedStart: started, lastActivityAt: now.toISOString() }, { where: { id: task.id, status: 'Blocked', blocked_cause: 'dependency' }, transaction });
      if (!changed) continue;
      await TaskReviewEvent.create({ task_id: task.id, project_id: task.projectId, event_type: 'status_change', from_status: 'Blocked', to_status: 'To Do', blocked_cause: 'dependency', reason: 'All recorded prerequisites completed; forecast can be recalculated.', changed_by: null, occurred_at: now }, { transaction });
      await AuditLog.create({ id: 'audit_' + randomUUID(), timestamp: now.toISOString(), userId: 'pmo-automation', actionType: 'AUTO_RESOLVED_UPSTREAM_CLEARED', entity: 'Task (' + task.id + ')', detail: 'Recorded prerequisites completed. Task is ready to start; working deadline remains subject to date approval.' }, { transaction });
      if (task.assigneeId) await findOrCreateNotification({ where: { id: 'pmo_ready_' + task.id + '_' + started }, defaults: { type: 'dependency_cleared', title: 'Task is ready to start', message: task.title, projectId: task.projectId, taskId: task.id, workspace_id: workspaceId, recipientId: task.assigneeId, category: 'update', timestamp: now.toISOString(), navigateTo: '/tasks?taskId=' + encodeURIComponent(task.id) }, transaction });
      task.status = 'To Do'; task.blocked_cause = null; task.plannedStart = started; task.lastActivityAt = now.toISOString();
    }
    const detected = detectActions(data, policy, now, workspace);
    const stored = await PmoAction.findAll({ where: { workspace_id: workspaceId }, transaction, lock: transaction.LOCK.UPDATE });
    const byKey = new Map(stored.map(a => [a.fingerprint, a]));
    const activeKeys = new Set(detected.map(d => d.fingerprint));
    const stats = { detected: detected.length, created: 0, resolved: 0, reminded: 0, escalated: 0 };
    for (const source of detected) {
      let action = byKey.get(source.fingerprint);
      if (!action) {
        action = await PmoAction.create({ ...source, firstDetectedAt: now, lastDetectedAt: now, nextFollowUpAt: now }, { transaction });
        await event(action, 'detected', source.title, now, transaction);
        stats.created++;
      } else if (action.status === 'Resolved') {
        await action.update({ ...source, status: 'Open', generation: action.generation + 1, firstDetectedAt: now, lastDetectedAt: now, nextFollowUpAt: now, reminderCount: 0, lastReminderAt: null, escalatedAt: null, escalationId: null, escalationStage: 0, stageChangedAt: null, resolvedAt: null, resolutionNote: null }, { transaction });
        await event(action, 'reopened', 'The source condition has recurred.', now, transaction);
      } else await action.update({ ...source, evidence: { ...source.evidence, fastTrackedManagerUnavailable: action.evidence?.fastTrackedManagerUnavailable || false }, lastDetectedAt: now }, { transaction });
      if (source.sourceType === 'task' && source.rule === 'overdue' && policy.autoEscalate) {
        const task = data.tasks.find(item => item.id === source.taskId);
        const project = data.projects.find(item => item.id === source.projectId);
        const age = Math.max(0, Math.floor((new Date(dateKey(now, policy.timezone)) - new Date(task?.deadline || dateKey(action.firstDetectedAt, policy.timezone))) / DAY));
        const memberIds = new Set(data.users.filter(user => user.status === 'active').map(user => user.id));
        const manager = data.users.find(user => user.id === project?.managerId);
        const managerLeave = manager && await OrgLeave.findOne({ where: { user_id: manager.id, start_date: { [Op.lte]: dateKey(now, policy.timezone) }, end_date: { [Op.gte]: dateKey(now, policy.timezone) } }, transaction });
        const managerUnavailable = !manager || manager.status !== 'active' || !memberIds.has(manager.id) || manager.available === false || (manager.unavailableDates || []).includes(dateKey(now, policy.timezone)) || !!managerLeave;
        const targetStage = age >= 9 ? 3 : age >= 7 ? managerUnavailable ? 3 : 2 : age >= 5 ? 1 : 0;
        if (targetStage > Number(action.escalationStage || 0)) {
          const nextStage = targetStage;
          const recipient = nextStage === 1 ? task?.assigneeId : nextStage === 2 ? manager?.id : project?.pmoId;
          const fallbackPmo = nextStage === 3 && !memberIds.has(recipient) ? data.users.find(user => user.status === 'active' && String(user.role).toLowerCase() === 'pmo')?.id : null;
          const assignee = memberIds.has(recipient) ? recipient : fallbackPmo;
          if (assignee) {
            const label = nextStage === 1 ? 'Assignee reminder' : nextStage === 2 ? 'Manager escalation' : 'PMO escalation';
            const notificationId = 'pmo_stage_' + action.id + '_' + action.generation + '_' + nextStage;
            if (nextStage >= 2) {
              const escalationId = action.escalationId || 'pmo_esc_' + action.id + '_' + action.generation;
              const [escalation] = await Escalation.findOrCreate({ where: { id: escalationId }, defaults: { projectId: action.projectId, title: action.title, detail: action.nextAction, level: nextStage === 2 ? 'Manager' : 'PMO', status: 'Open', raisedById: workspace.created_by, assignedToId: assignee, priority: action.severity, raisedDate: dateKey(now, policy.timezone), dueDate: addDays(dateKey(now, policy.timezone), 2) }, transaction });
              await escalation.update({ level: nextStage === 2 ? 'Manager' : 'PMO', assignedToId: assignee }, { transaction });
              action.escalationId = escalationId;
            }
            const fastTracked = nextStage === 3 && age < 9 && managerUnavailable;
            await action.update({ escalationStage: nextStage, stageChangedAt: now, escalatedAt: nextStage >= 2 ? now : action.escalatedAt, escalationId: action.escalationId, evidence: { ...action.evidence, fastTrackedManagerUnavailable: fastTracked || action.evidence?.fastTrackedManagerUnavailable } }, { transaction });
            await findOrCreateNotification({ where: { id: notificationId }, defaults: { type: 'escalation', title: label + ': ' + action.title, message: action.nextAction, projectId: action.projectId, taskId: action.taskId, recipientId: assignee, workspace_id: workspaceId, priority: action.severity, category: 'action', actionRequired: true, entityType: 'pmo_action', entityId: action.id, timestamp: now.toISOString(), navigateTo: '/pmo-actions' }, transaction });
            await event(action, 'escalated', fastTracked ? 'FAST_TRACKED_MANAGER_UNAVAILABLE' : label, now, transaction, null, { recipientId: assignee, stage: nextStage });
            stats.escalated++;
          }
        }
      }
      const followUpDue = !action.nextFollowUpAt || new Date(action.nextFollowUpAt) <= now;
      if (['Snoozed', 'Acknowledged'].includes(action.status) && !followUpDue) continue;
      if (['Snoozed', 'Acknowledged'].includes(action.status)) await action.update({ status: 'Open' }, { transaction });
      if (action.ownerId && followUpDue) {
        const id = 'pmo_' + action.id + '_' + action.generation + '_' + action.reminderCount;
        await findOrCreateNotification({ where: { id }, defaults: { type: 'pmo_follow_up', title: action.title, message: action.nextAction, projectId: action.projectId, taskId: action.taskId, workspace_id: workspaceId, recipientId: action.ownerId, priority: action.severity, category: 'action', actionRequired: true, entityType: 'pmo_action', entityId: action.id, timestamp: now.toISOString(), navigateTo: '/pmo-actions' }, transaction });
        await action.update({ reminderCount: action.reminderCount + 1, lastReminderAt: now, nextFollowUpAt: new Date(now.getTime() + policy.reminderHours * 3600000) }, { transaction });
        await event(action, 'reminder', 'In-app follow-up delivered to the action owner.', now, transaction, null, { recipientId: action.ownerId });
        stats.reminded++;
      }
      if (!(source.sourceType === 'task' && source.rule === 'overdue') && policy.autoEscalate && !action.escalatedAt && now - new Date(action.firstDetectedAt) >= policy.escalationHours * 3600000) {
        const project = data.projects.find(p => p.id === action.projectId);
        const ids = new Set(data.users.map(u => u.id));
        const recipient = [project?.managerId, project?.pmoId, workspace.created_by].find(id => ids.has(id));
        if (recipient) {
          const id = 'pmo_esc_' + action.id + '_' + action.generation;
          await Escalation.findOrCreate({ where: { id }, defaults: { projectId: action.projectId, title: action.title, detail: action.nextAction + '\nEvidence: ' + JSON.stringify(action.evidence), level: 'Manager', status: 'Open', raisedById: workspace.created_by, assignedToId: recipient, priority: action.severity, raisedDate: dateKey(now, policy.timezone), dueDate: addDays(dateKey(now, policy.timezone), 2) }, transaction });
          await action.update({ escalatedAt: now, escalationId: id }, { transaction });
          await findOrCreateNotification({ where: { id: id + '_notification' }, defaults: { type: 'escalation', title: 'PMO follow-up escalated', message: action.title, projectId: action.projectId, workspace_id: workspaceId, recipientId: recipient, priority: 'High', category: 'action', actionRequired: true, entityType: 'pmo_action', entityId: action.id, timestamp: now.toISOString(), navigateTo: '/pmo-actions' }, transaction });
          await event(action, 'escalated', 'Escalated to the project decision owner.', now, transaction, null, { recipientId: recipient });
          stats.escalated++;
        }
      }
    }
    for (const action of stored.filter(a => a.status !== 'Resolved' && !activeKeys.has(a.fingerprint))) {
      await action.update({ status: 'Resolved', resolvedAt: now, nextFollowUpAt: null, resolutionNote: 'The monitored source condition has cleared.' }, { transaction });
      await resolveWorkflowActions({ entityType: 'pmo_action', entityId: action.id, transaction });
      if (action.escalationId) await Escalation.update({ status: 'Resolved', resolvedAt: now, resolutionNote: 'The monitored source condition has cleared.' }, { where: { id: action.escalationId }, transaction });
      await event(action, 'resolved', 'The monitored source condition has cleared.', now, transaction);
      stats.resolved++;
    }
    await policy.update({ lastScannedAt: now }, { transaction });
    return stats;
  }));
}

async function createReport(workspaceId, userId = null, now = new Date(), automated = false) {
  return serialized(() => sequelize.transaction({ type: Transaction.TYPES.IMMEDIATE }, async transaction => {
    const workspace = await Workspace.findByPk(workspaceId, { transaction, lock: transaction.LOCK.UPDATE });
    if (!workspace || workspace.status !== 'active') return null;
    const policy = await PmoPolicy.findByPk(workspaceId, { transaction });
    const timezone = policy?.timezone || 'Asia/Kolkata';
    const periodStart = weekStart(now, timezone);
    const id = automated ? 'weekly_' + workspaceId + '_' + periodStart : randomUUID();
    const existing = await PmoReport.findByPk(id, { transaction });
    if (existing) return existing;
    const data = await loadWorkspaceData(workspaceId, transaction);
    const actions = (await PmoAction.findAll({ where: { workspace_id: workspaceId, status: { [Op.ne]: 'Resolved' } }, transaction })).map(a => a.toJSON());
    const previous = await PmoReport.findOne({ where: { workspace_id: workspaceId, periodStart: { [Op.lt]: periodStart } }, order: [['periodStart', 'DESC'], ['generatedAt', 'DESC']], transaction });
    const plan = buildPlan(data.projects, data.tasks, data.dependencies, data.users, now, timezone);
    const financialRows = (await require('./projectFinancials').calculate(data.projects.map(project => project.id), null, { transaction })).projects;
    const financialById = new Map(financialRows.map(row => [row.projectId, row]));
    const today = dateKey(now, timezone);
    const projects = plan.projects.map(project => {
      const tasks = data.tasks.filter(t => t.projectId === project.id);
      const overdue = tasks.filter(t => !complete(t.status) && t.deadline && t.deadline < today).length;
      const blocked = tasks.filter(t => t.status === 'Blocked').length;
      const progress = Number(project.progress || 0);
      const projectActions = actions.filter(a => a.projectId === project.id);
      const health = blocked || (project.varianceDays || 0) > 7 ? 'Delayed' : overdue || projectActions.length || project.incompleteForecast || (project.varianceDays || 0) > 0 ? 'At Risk' : 'On Track';
      const budget = data.budgets.find(b => b.projectId === project.id);
      const actualSpent = Number(financialById.get(project.id)?.actualPaise || 0) / 100;
      const previousProject = previous?.snapshot?.projects?.find(p => p.id === project.id);
      return { id: project.id, name: project.name, code: project.code, status: project.status, progress, health, healthReasons: [blocked ? blocked + ' blocked tasks' : null, overdue ? overdue + ' overdue tasks' : null, project.incompleteForecast ? 'Forecast needs owner or capacity data' : null, project.varianceDays > 0 ? project.varianceDays + ' days beyond baseline' : null].filter(Boolean), endDate: project.endDate, baselineEndDate: project.baselineEndDate, forecastFinish: project.forecastFinish, varianceDays: project.varianceDays, taskCount: tasks.length, completedTasks: tasks.filter(t => complete(t.status)).length, blockedTasks: blocked, overdueTasks: overdue, completedThisWeek: tasks.filter(t => complete(t.status) && t.completedAt && dateKey(t.completedAt, timezone) >= periodStart && dateKey(t.completedAt, timezone) <= today).length, progressChange: previousProject ? progress - previousProject.progress : null, previousHealth: previousProject?.health || null, budget: Number(budget?.total ?? project.budget ?? 0), recordedSpent: actualSpent, expenseSpent: 0, spent: actualSpent, sourceUpdatedAt: project.updatedAt };
    });
    const snapshot = { workspace: { id: workspace.id, name: workspace.name }, timezone, asOf: now.toISOString(), previousReportId: previous?.id || null, previousPeriodStart: previous?.periodStart || null, assumptions: plan.assumptions, projects, tasks: data.tasks, milestones: data.milestones, risks: data.risks.filter(r => !['Closed', 'Resolved', 'Mitigated'].includes(r.status)).sort((a, b) => Number(b.score) - Number(a.score)), issues: data.issues.filter(i => i.status !== 'Resolved'), assumptionsRegister: data.assumptions, decisions: data.changes.filter(c => c.status === 'Pending Review'), actions, capacity: plan.capacity, totals: { projects: projects.length, completedThisWeek: projects.reduce((s, p) => s + p.completedThisWeek, 0), overdueTasks: projects.reduce((s, p) => s + p.overdueTasks, 0), blockedTasks: projects.reduce((s, p) => s + p.blockedTasks, 0), openActions: actions.length, budget: projects.reduce((s, p) => s + p.budget, 0), spent: projects.reduce((s, p) => s + p.spent, 0) } };
    const report = await PmoReport.create({ id, workspace_id: workspaceId, periodStart, periodEnd: addDays(periodStart, 6), generatedAt: now, generatedBy: userId || 'pmo-automation', snapshot }, { transaction });
    await AuditLog.create({ id: 'audit_' + randomUUID(), timestamp: now.toISOString(), userId: userId || 'pmo-automation', actionType: 'PMO_REPORT_CREATED', entity: 'PMO Report (' + id + ')', detail: 'Saved immutable weekly status snapshot for ' + workspace.name }, { transaction });
    return report;
  }));
}

let timer;
let activeTick = false;
async function runAutomationTick(now = new Date()) {
  if (activeTick) return;
  activeTick = true;
  try {
    const workspaces = await Workspace.findAll({ where: { status: 'active' } }).catch(err => {
      console.warn('[PMO Automation] Failed to query active workspaces:', err.message);
      return [];
    });
    for (const workspace of workspaces) {
      try {
        const result = await runWorkspaceCycle(workspace.id, now);
        if (!result.skipped) await createReport(workspace.id, null, now, true);
      } catch (err) { console.error('[PMO Automation] Workspace ' + workspace.id + ': ' + err.message); }
    }
    try { await require('./expenses').processExpenseEscalations(now); }
    catch (error) { console.error('[Expense Automation]', error.message); }
    try { await require('./leavePlanning').sendMonthlyReminders(now); }
    catch (error) { console.error('[Leave Reminders]', error.message); }
  } catch (outerErr) {
    console.warn('[PMO Automation Tick Error]:', outerErr.message);
  } finally {
    activeTick = false;
  }
}
function startAutomation() {
  if (timer || process.env.NODE_ENV === 'test' || process.env.PMO_AUTOMATION_ENABLED === 'false') return;
  void runAutomationTick();
  timer = setInterval(() => void runAutomationTick(), Math.max(10000, Number(process.env.PMO_SCAN_INTERVAL_MS) || 60000));
  timer.unref();
}
function stopAutomation() { clearInterval(timer); timer = null; }
module.exports = { loadWorkspaceData, detectActions, runWorkspaceCycle, createReport, event, serialized, runAutomationTick, startAutomation, stopAutomation };
