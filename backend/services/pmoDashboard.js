const { Op } = require('sequelize');
const {
  Workspace, WorkspaceMember, Project, Task, Dependency, Milestone, Risk,
  User, PmoAction, PmoReport, OrgLeave, TaskReviewEvent, TaskSkill, Skill
} = require('../models/index');
const { accessibleWorkspaceIds, httpError } = require('./workspaceScope');
const { buildPlan, remaining } = require('./pmoPlanning');
const { dateKey, addDays, daysBetween, complete, validDate } = require('./pmoDates');
const { assertNoFinancialFields } = require('./operationalSerialization');

const OPEN_PROJECTS = ['In Progress', 'Active', 'Planning'];
const STOPPED = new Set(['Blocked', 'Paused', 'On Hold']);
const plain = records => records.map(record => record.toJSON());
const number = value => Number.isFinite(Number(value)) ? Number(value) : 0;
const isoDate = value => validDate(value) ? value : null;
const businessDays = (first, last) => {
  if (!validDate(first) || !validDate(last) || first > last) return [];
  const result = [];
  for (let day = first, count = 0; day <= last && count < 366; day = addDays(day, 1), count++) {
    if (![0, 6].includes(new Date(day).getUTCDay())) result.push(day);
  }
  return result;
};

async function loadOperationalData(user, workspaceId, asOf = new Date()) {
  if (String(user.role || '').toLowerCase() !== 'pmo') throw httpError(403, 'PMO dashboard access required.');
  const allowed = await accessibleWorkspaceIds(user);
  if (workspaceId && !allowed.includes(workspaceId)) throw httpError(403, 'Workspace is outside your access.');
  const workspaces = await Workspace.findAll({ where: { id: { [Op.in]: workspaceId ? [workspaceId] : allowed }, status: 'active' }, attributes: ['id', 'name', 'timezone'] });
  const workspaceIds = workspaces.map(row => row.id);
  const projects = await Project.findAll({ where: { workspace_id: { [Op.in]: workspaceIds }, status: { [Op.in]: OPEN_PROJECTS } },
    attributes: ['id', 'workspace_id', 'name', 'code', 'status', 'managerId', 'endDate', 'baselineEndDate', 'progress'] });
  const projectIds = projects.map(row => row.id);
  const [tasks, dependencies, milestones, risks, actions, memberships, leave] = await Promise.all([
    Task.findAll({ where: { projectId: { [Op.in]: projectIds } }, attributes: ['id', 'projectId', 'title', 'status', 'priority', 'assigneeId', 'deadline', 'plannedStart', 'plannedWorkDate', 'baselineDeadline', 'remainingHours', 'estimatedHours', 'progress', 'dependsOn', 'startedAt', 'completedAt', 'lastActivityAt', 'updatedAt', 'blocked_cause', 'complexity', 'taskType'] }),
    Dependency.findAll({ where: { status: 'Active' }, attributes: ['fromTaskId', 'toTaskId', 'status'] }),
    Milestone.findAll({ where: { projectId: { [Op.in]: projectIds } }, attributes: ['id', 'projectId', 'title', 'status', 'dueDate', 'baselineDueDate', 'taskIds'] }),
    Risk.findAll({ where: { projectId: { [Op.in]: projectIds } }, attributes: ['id', 'projectId', 'score', 'status'] }),
    PmoAction.findAll({ where: { workspace_id: { [Op.in]: workspaceIds }, status: { [Op.ne]: 'Resolved' } }, attributes: ['id', 'workspace_id', 'projectId', 'taskId', 'title', 'rule', 'status', 'severity', 'ownerId', 'nextAction', 'firstDetectedAt', 'lastDetectedAt', 'escalatedAt', 'escalationId', 'escalationStage', 'stageChangedAt', 'evidence', 'reminderCount', 'generation', 'updatedAt'] }),
    WorkspaceMember.findAll({ where: { workspace_id: { [Op.in]: workspaceIds }, status: 'active' }, attributes: ['workspace_id', 'user_id'] }),
    OrgLeave.findAll({ where: { start_date: { [Op.lte]: addDays(dateKey(asOf), 35) }, end_date: { [Op.gte]: addDays(dateKey(asOf), -7) } }, attributes: ['user_id', 'start_date', 'end_date'] })
  ]);
  const taskSkills = await TaskSkill.findAll({ where: { task_id: { [Op.in]: tasks.map(task => task.id) } }, attributes: ['task_id', 'skill_id'] });
  const skills = await Skill.findAll({ where: { id: { [Op.in]: taskSkills.map(row => row.skill_id) } }, attributes: ['id', 'name'] });
  const memberIds = [...new Set(memberships.map(row => row.user_id))];
  const users = await User.findAll({ where: { id: { [Op.in]: memberIds }, status: 'active' },
    attributes: ['id', 'name', 'role', 'weeklyCapacityHours', 'unavailableDates', 'available', 'skills'] });
  const events = await TaskReviewEvent.findAll({ where: { task_id: { [Op.in]: tasks.map(task => task.id) } },
    attributes: ['task_id', 'from_status', 'to_status', 'blocked_cause', 'occurred_at'], order: [['occurred_at', 'ASC']] });
  const previousReports = (await Promise.all(workspaceIds.map(id => PmoReport.findOne({ where: { workspace_id: id }, attributes: ['workspace_id', 'snapshot'], order: [['generatedAt', 'DESC']] })))).filter(Boolean);
  return { workspaces: plain(workspaces), projects: plain(projects), tasks: plain(tasks), dependencies: plain(dependencies), milestones: plain(milestones), risks: plain(risks), actions: plain(actions), memberships: plain(memberships), leave: plain(leave), users: plain(users), events: plain(events), taskSkills: plain(taskSkills), skills: plain(skills), previousReports: plain(previousReports) };
}

function buildDependencyIndex(tasks, dependencies) {
  const ids = new Set(tasks.map(task => task.id));
  const children = new Map(tasks.map(task => [task.id, new Set()]));
  const parents = new Map(tasks.map(task => [task.id, new Set()]));
  const add = (parent, child) => {
    if (!ids.has(parent) || !ids.has(child)) return;
    children.get(parent).add(child);
    parents.get(child).add(parent);
  };
  for (const edge of dependencies) add(edge.fromTaskId, edge.toTaskId);
  for (const task of tasks) for (const parent of task.dependsOn || []) add(parent, task.id);
  const descendants = id => {
    const visited = new Set();
    const queue = [...(children.get(id) || [])];
    while (queue.length) {
      const child = queue.shift();
      if (child === id || visited.has(child)) continue;
      visited.add(child);
      queue.push(...(children.get(child) || []));
    }
    return [...visited];
  };
  const state = new Map(), cycles = new Set();
  const visit = (id, trail = []) => {
    if (state.get(id) === 2) return;
    if (state.get(id) === 1) { trail.slice(trail.indexOf(id)).forEach(key => cycles.add(key)); return; }
    state.set(id, 1);
    for (const next of children.get(id) || []) visit(next, [...trail, id]);
    state.set(id, 2);
  };
  for (const id of ids) visit(id);
  return { children, parents, descendants, cycles };
}

function buildWorkload(data, today, timezone) {
  const start = addDays(today, -((new Date(today).getUTCDay() + 6) % 7));
  const weeks = Array.from({ length: 5 }, (_, index) => addDays(start, index * 7));
  const byUser = new Map(data.users.map(user => [user.id, { id: user.id, name: user.name, role: user.role, skills: user.skills || [], weeks: weeks.map(weekStartDate => ({ weekStart: weekStartDate, availableHours: 0, allocatedHours: 0, utilization: null, missingEffortTasks: 0, projects: new Set() })) }]));
  const leaveByUser = new Map();
  for (const row of data.leave) if (row.user_id) {
    const dates = leaveByUser.get(row.user_id) || new Set();
    for (const date of businessDays(row.start_date, row.end_date)) dates.add(date);
    leaveByUser.set(row.user_id, dates);
  }
  for (const user of data.users) {
    const row = byUser.get(user.id);
    const daysOff = new Set([...(user.unavailableDates || []), ...(leaveByUser.get(user.id) || [])]);
    for (const week of row.weeks) {
      for (const day of businessDays(week.weekStart, addDays(week.weekStart, 6))) {
        if (user.available !== false && !daysOff.has(day)) week.availableHours += Math.max(0, number(user.weeklyCapacityHours)) / 5;
      }
    }
  }
  for (const task of data.tasks.filter(task => !complete(task.status))) {
    const row = byUser.get(task.assigneeId);
    if (!row) continue;
    const hours = remaining(task);
    const from = [isoDate(task.plannedWorkDate), isoDate(task.plannedStart), today].find(Boolean);
    const due = isoDate(task.deadline) || addDays(today, 34);
    const dates = businessDays(from < today ? today : from, due < today ? today : due);
    if (hours == null || !dates.length) { row.weeks[0].missingEffortTasks++; continue; }
    for (const day of dates) {
      const week = row.weeks.find(item => day >= item.weekStart && day <= addDays(item.weekStart, 6));
      if (!week) continue;
      week.allocatedHours += hours / dates.length;
      week.projects.add(task.projectId);
    }
  }
  return { weeks, people: [...byUser.values()].map(row => ({ ...row, weeks: row.weeks.map(week => ({ weekStart: week.weekStart, availableHours: +week.availableHours.toFixed(1), allocatedHours: +week.allocatedHours.toFixed(1), utilization: week.availableHours > 0 ? Math.round(week.allocatedHours / week.availableHours * 100) : week.allocatedHours > 0 ? 999 : null, missingEffortTasks: week.missingEffortTasks, projectCount: week.projects.size, projectIds: [...week.projects], tier: week.availableHours === 0 ? 'NO_CAPACITY' : week.allocatedHours > week.availableHours ? 'OVERLOADED' : week.allocatedHours / week.availableHours >= .8 ? 'OPTIMAL' : week.allocatedHours / week.availableHours < .6 ? 'AVAILABLE' : 'MODERATE' })) })).sort((a, b) => (b.weeks[0].utilization || 0) - (a.weeks[0].utilization || 0)) };
}

function buildOperationalDashboard(data, options = {}) {
  const now = options.now || new Date();
  const timezone = data.workspaces.length === 1 ? (data.workspaces[0].timezone || 'Asia/Kolkata') : 'Asia/Kolkata';
  const today = dateKey(now, timezone);
  const users = new Map(data.users.map(user => [user.id, user]));
  const projects = new Map(data.projects.map(project => [project.id, project]));
  const tasks = new Map(data.tasks.map(task => [task.id, task]));
  const graph = buildDependencyIndex(data.tasks, data.dependencies);
  const workload = buildWorkload(data, today, timezone);
  const currentLoad = new Map(workload.people.map(person => [person.id, person.weeks[0]]));
  const skillName = new Map((data.skills || []).map(skill => [skill.id, skill.name.toLowerCase()]));
  const requiredSkills = new Map();
  for (const link of data.taskSkills || []) {
    const group = requiredSkills.get(link.task_id) || new Set();
    if (skillName.has(link.skill_id)) group.add(skillName.get(link.skill_id));
    requiredSkills.set(link.task_id, group);
  }
  const bestFit = task => {
    const required = requiredSkills.get(task.id);
    const hours = remaining(task);
    if (!required?.size || hours == null) return null;
    const workspaceId = projects.get(task.projectId)?.workspace_id;
    const members = new Set(data.memberships.filter(item => item.workspace_id === workspaceId).map(item => item.user_id));
    const from = [isoDate(task.plannedWorkDate), isoDate(task.plannedStart), today].find(Boolean);
    const due = isoDate(task.deadline) || addDays(today, 34);
    const days = businessDays(from < today ? today : from, due < today ? today : due);
    if (!days.length) return null;
    const demand = new Map();
    for (const day of days) {
      const week = workload.weeks.find(start => day >= start && day <= addDays(start, 6));
      if (week) demand.set(week, (demand.get(week) || 0) + hours / days.length);
    }
    const match = workload.people.filter(person => person.id !== task.assigneeId && members.has(person.id) && required.size && [...required].every(skill => (person.skills || []).some(value => String(typeof value === 'string' ? value : value?.name || '').toLowerCase() === skill)))
      .map(person => ({ person, freeHours: Math.min(...person.weeks.filter(week => demand.has(week.weekStart)).map(week => week.availableHours - week.allocatedHours - demand.get(week.weekStart))) }))
      .filter(item => Number.isFinite(item.freeHours) && item.freeHours >= 0)
      .sort((a, b) => a.freeHours - b.freeHours)[0];
    return match ? { userId: match.person.id, name: match.person.name, spareHoursAfterAssignment: +match.freeHours.toFixed(1), requiredHours: hours } : null;
  };
  const actionsByTask = new Map();
  for (const action of data.actions.filter(item => item.taskId)) {
    const current = actionsByTask.get(action.taskId);
    if (!current || Number(action.escalationStage || 0) > Number(current.escalationStage || 0) || (action.rule === 'overdue' && current.rule !== 'overdue')) actionsByTask.set(action.taskId, action);
  }
  workload.proposals = workload.people.filter(person => person.weeks.some(week => week.tier === 'OVERLOADED')).flatMap(person =>
    data.tasks.filter(task => task.assigneeId === person.id && !complete(task.status) && ['Backlog', 'To Do'].includes(task.status))
      .map(task => ({ taskId: task.id, title: task.title, projectId: task.projectId, status: task.status, updatedAt: task.updatedAt, fromUserId: person.id, fromName: person.name, replacement: bestFit(task) }))
      .filter(item => item.replacement)
  ).slice(0, 30);
  const planByWorkspace = new Map();
  for (const workspace of data.workspaces) {
    const scopedProjects = data.projects.filter(project => project.workspace_id === workspace.id);
    const scopedIds = new Set(scopedProjects.map(project => project.id));
    planByWorkspace.set(workspace.id, buildPlan(scopedProjects, data.tasks.filter(task => scopedIds.has(task.projectId)), data.dependencies, data.users, now, workspace.timezone || timezone));
  }
  const bottlenecks = data.tasks.filter(task => !complete(task.status)).map(task => {
    const downstream = graph.descendants(task.id).filter(id => !complete(tasks.get(id)?.status));
    const direct = [...(graph.children.get(task.id) || [])].filter(id => !complete(tasks.get(id)?.status));
    if (!downstream.length && task.status !== 'Blocked') return null;
    const milestones = data.milestones.filter(milestone => !complete(milestone.status) && (milestone.taskIds || []).some(id => downstream.includes(id) || id === task.id));
    const project = projects.get(task.projectId);
    const forecastTasks = planByWorkspace.get(project?.workspace_id)?.tasks || [];
    return { taskId: task.id, title: task.title, projectId: task.projectId, directBlocked: direct.length, downstreamBlocked: downstream.length, downstreamTaskIds: downstream, milestoneImpact: milestones.map(milestone => {
      const finishes = forecastTasks.filter(item => (milestone.taskIds || []).includes(item.id) && isoDate(item.forecastFinish)).map(item => item.forecastFinish);
      const forecastFinish = finishes.length ? finishes.sort().at(-1) : null;
      return { id: milestone.id, title: milestone.title, dueDate: milestone.dueDate, forecastFinish, estimatedSlipDays: forecastFinish && isoDate(milestone.dueDate) ? Math.max(0, daysBetween(milestone.dueDate, forecastFinish)) : null };
    }), cycle: graph.cycles.has(task.id) };
  }).filter(Boolean).sort((a, b) => b.downstreamBlocked - a.downstreamBlocked);
  const impact = new Map(bottlenecks.map(item => [item.taskId, item.downstreamBlocked]));
  const overdueAndSilentFailures = data.tasks.filter(task => !complete(task.status)).map(task => {
    const dueDate = isoDate(task.deadline);
    const updated = task.lastActivityAt || task.updatedAt;
    const updatedDate = updated ? dateKey(updated, projects.get(task.projectId) && data.workspaces.find(workspace => workspace.id === projects.get(task.projectId).workspace_id)?.timezone || timezone) : null;
    const daysOverdue = dueDate && dueDate < today ? daysBetween(dueDate, today) : 0;
    const daysSinceActivity = updatedDate ? Math.max(0, daysBetween(updatedDate, today)) : null;
    if (!daysOverdue && !STOPPED.has(task.status)) return null;
    const action = actionsByTask.get(task.id);
    return { taskId: task.id, title: task.title, projectId: task.projectId, projectName: projects.get(task.projectId)?.name || '', assigneeId: task.assigneeId, assigneeName: users.get(task.assigneeId)?.name || 'Unassigned', status: task.status, updatedAt: task.updatedAt, dueDate, daysOverdue, daysSinceActivity, silentFailure: daysOverdue > 4 && daysSinceActivity != null && daysSinceActivity > 4, downstreamBlocked: impact.get(task.id) || 0, escalationId: action?.id || null, escalationStage: ['NOT_STARTED', 'ASSIGNEE', 'MANAGER', 'PMO', 'LEADERSHIP'][action?.escalationStage || 0], blockedCause: task.blocked_cause || null, bestFitReplacement: bestFit(task) };
  }).filter(Boolean).sort((a, b) => b.downstreamBlocked - a.downstreamBlocked || b.daysOverdue - a.daysOverdue);
  const projectsStatus = data.projects.map(project => {
    const ownTasks = data.tasks.filter(task => task.projectId === project.id);
    const incomplete = ownTasks.filter(task => !complete(task.status));
    const blocked = incomplete.filter(task => task.status === 'Blocked');
    const overdue = overdueAndSilentFailures.filter(task => task.projectId === project.id && task.daysOverdue > 0);
    const projectRisks = data.risks.filter(risk => risk.projectId === project.id && !['Closed', 'Resolved', 'Mitigated'].includes(risk.status));
    const forecast = planByWorkspace.get(project.workspace_id)?.projects.find(item => item.id === project.id);
    const milestone = data.milestones.filter(item => item.projectId === project.id && !complete(item.status)).sort((a, b) => String(a.dueDate || '').localeCompare(String(b.dueDate || '')))[0];
    const criticalMilestone = milestone && (milestone.taskIds || []).some(id => incomplete.some(task => task.id === id && (task.status === 'Blocked' || (isoDate(task.deadline) || '9999') < today)));
    const varianceDays = forecast?.varianceDays ?? (isoDate(project.endDate) && isoDate(project.baselineEndDate) ? daysBetween(project.baselineEndDate, project.endDate) : null);
    const deliveryStatus = (criticalMilestone && (varianceDays || 0) > 3) || (varianceDays || 0) > 7 ? 'DELAYED' : criticalMilestone || overdue.length || blocked.length || forecast?.incompleteForecast || (varianceDays || 0) > 0 ? 'AT_RISK' : 'ON_TRACK';
    const score = Math.min(100, blocked.length * 15 + overdue.length * 8 + projectRisks.reduce((sum, risk) => sum + Math.min(10, number(risk.score)) * 2, 0) + Math.max(0, varianceDays || 0) * 3 + (criticalMilestone ? 20 : 0));
    const report = (data.previousReports || []).find(item => item.workspace_id === project.workspace_id);
    const priorRisks = report?.snapshot?.risks?.filter(risk => risk.projectId === project.id);
    const riskPoints = projectRisks.reduce((sum, risk) => sum + number(risk.score), 0);
    const oldRiskPoints = priorRisks?.reduce((sum, risk) => sum + number(risk.score), 0);
    const riskTrend = !priorRisks ? 'NO_HISTORY' : riskPoints > oldRiskPoints ? 'RISING' : riskPoints < oldRiskPoints ? 'FALLING' : 'STEADY';
    return { id: project.id, workspaceId: project.workspace_id, name: project.name, code: project.code, managerId: project.managerId, managerName: users.get(project.managerId)?.name || 'Not assigned', currentMilestone: milestone?.title || null, completionPct: ownTasks.length ? Math.round((ownTasks.length - incomplete.length) / ownTasks.length * 100) : null, varianceDays, activeBlockers: blocked.length, riskScore: score, riskTrend, deliveryStatus, criticalMilestone: !!criticalMilestone, forecastFinish: forecast?.forecastFinish || null, recoveryTaskIds: overdue.slice(0, 3).map(task => task.taskId) };
  });
  const escalations = data.actions.map(action => ({ id: action.id, workspaceId: action.workspace_id, projectId: action.projectId, taskId: action.taskId, title: action.title, severity: action.severity, status: action.status, ownerId: action.ownerId, ownerName: users.get(action.ownerId)?.name || null, stage: ['NOT_STARTED', 'ASSIGNEE', 'MANAGER', 'PMO', 'LEADERSHIP'][action.escalationStage || (action.escalatedAt ? 2 : 0)], fastTrackedManagerUnavailable: !!action.evidence?.fastTrackedManagerUnavailable, firstDetectedAt: action.firstDetectedAt, stageChangedAt: action.stageChangedAt, escalatedAt: action.escalatedAt, updatedAt: action.updatedAt, generation: action.generation, nextAction: action.nextAction }));
  const teamPerformance = data.users.map(user => {
    const memberTasks = data.tasks.filter(task => task.assigneeId === user.id);
    const completed = memberTasks.filter(task => complete(task.status) && task.completedAt && dateKey(task.completedAt, timezone) >= addDays(today, -28));
    const dated = completed.filter(task => isoDate(task.deadline));
    const taskEvents = new Map();
    for (const entry of data.events || []) {
      const events = taskEvents.get(entry.task_id) || [];
      events.push(entry);
      taskEvents.set(entry.task_id, events);
    }
    const clientBlockedDays = task => {
      let started = null, days = 0;
      for (const entry of taskEvents.get(task.id) || []) {
        if (entry.to_status === 'Blocked' && entry.blocked_cause === 'client') started = entry.occurred_at;
        if (started && entry.from_status === 'Blocked' && entry.to_status !== 'Blocked') {
          days += Math.max(0, daysBetween(dateKey(started, timezone), dateKey(entry.occurred_at, timezone)));
          started = null;
        }
      }
      if (started) days += Math.max(0, daysBetween(dateKey(started, timezone), dateKey(task.completedAt || now, timezone)));
      return days;
    };
    const onTime = dated.filter(task => dateKey(task.completedAt, timezone) <= addDays(task.deadline, clientBlockedDays(task))).length;
    const cycles = completed.filter(task => task.startedAt && new Date(task.completedAt) >= new Date(task.startedAt)).map(task => (new Date(task.completedAt) - new Date(task.startedAt)) / 86400000);
    const utilization = currentLoad.get(user.id)?.utilization ?? null;
    const onTimeRate = dated.length ? Math.round(onTime / dated.length * 100) : null;
    const weeklyThroughput = Array.from({ length: 4 }, (_, index) => {
      const first = addDays(today, -((3 - index) * 7 + 6));
      const last = addDays(first, 6);
      return { weekStart: first, completed: completed.filter(task => { const date = dateKey(task.completedAt, timezone); return date >= first && date <= last; }).length };
    });
    const stalledTasks = memberTasks.filter(task => !complete(task.status) && task.lastActivityAt && daysBetween(dateKey(task.lastActivityAt, timezone), today) >= 5).length;
    const responsivenessStallRate = memberTasks.length ? Math.round(stalledTasks / memberTasks.length * 100) : null;
    const blockedSpans = [];
    for (const task of memberTasks) {
      let started = null;
      for (const entry of taskEvents.get(task.id) || []) {
        if (entry.to_status === 'Blocked') started = entry.occurred_at;
        if (started && entry.from_status === 'Blocked' && entry.to_status !== 'Blocked') { blockedSpans.push(Math.max(0, daysBetween(dateKey(started, timezone), dateKey(entry.occurred_at, timezone)))); started = null; }
      }
    }
    return { userId: user.id, name: user.name, completedTasks: completed.length, onTimeRate, datedCompletions: dated.length, averageCycleDays: cycles.length ? +(cycles.reduce((sum, value) => sum + value, 0) / cycles.length).toFixed(1) : null, utilization, weeklyThroughput, responsivenessStallRate, averageBlockerResolutionDays: blockedSpans.length ? +(blockedSpans.reduce((sum, value) => sum + value, 0) / blockedSpans.length).toFixed(1) : null, status: dated.length < 3 ? 'INSUFFICIENT_DATA' : onTimeRate < 70 && utilization > 110 ? 'CAPACITY_OVERLOAD_IMPACT' : onTimeRate < 70 ? 'NEEDS_SUPPORT' : 'ON_TRACK' };
  });
  const throughput = teamPerformance.reduce((totals, person) => person.weeklyThroughput.map((week, index) => totals[index] + week.completed), [0, 0, 0, 0]);
  const priorPace = (throughput[0] + throughput[1] + throughput[2]) / 3;
  const roots = bottlenecks.filter(item => [...(graph.parents.get(item.taskId) || [])].every(id => complete(tasks.get(id)?.status)));
  const overviewKpis = { activeProjects: projectsStatus.length, onTrack: projectsStatus.filter(item => item.deliveryStatus === 'ON_TRACK').length, atRisk: projectsStatus.filter(item => item.deliveryStatus === 'AT_RISK').length, delayed: projectsStatus.filter(item => item.deliveryStatus === 'DELAYED').length, weeklyThroughput: throughput[3], velocityDriftPct: priorPace ? Math.round((throughput[3] - priorPace) / priorPace * 100) : null, overdueTasks: overdueAndSilentFailures.filter(item => item.daysOverdue > 0).length, silentFailures: overdueAndSilentFailures.filter(item => item.silentFailure).length, activeEscalations: escalations.filter(item => item.stage === 'PMO').length, rootBottlenecks: roots.filter(item => item.downstreamBlocked >= 2).length, overloadedPeople: workload.people.filter(person => person.weeks.some(week => week.tier === 'OVERLOADED')).length };
  const parallelizable = data.tasks.filter(task => !complete(task.status) && ['Backlog', 'To Do'].includes(task.status) && (!isoDate(task.plannedStart) || task.plannedStart > today) && [...(graph.parents.get(task.id) || [])].every(id => complete(tasks.get(id)?.status))).slice(0, 20).map(task => ({ taskId: task.id, title: task.title, projectId: task.projectId, status: task.status, updatedAt: task.updatedAt }));
  return { meta: { asOf: now.toISOString(), timezone, scope: data.workspaces.map(workspace => ({ id: workspace.id, name: workspace.name })) }, overviewKpis, projectsStatus, workloadHeatmap: workload, overdueAndSilentFailures, bottlenecks: { roots, parallelizable, circularTaskIds: [...graph.cycles] }, escalations, teamPerformance };
}

module.exports = { loadOperationalData, buildOperationalDashboard, buildDependencyIndex, buildWorkload, assertNoFinancialFields };
