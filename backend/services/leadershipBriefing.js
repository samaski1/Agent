const { Op } = require('sequelize');
const {
  ExpenseClaim, LeaveRequest, PmoReport, BillingAllocation, WorkspaceMember,
  WorkspaceHoliday, OrgLeave, User
} = require('../models/index');
const { requireWorkspace, httpError } = require('./workspaceScope');
const { loadWorkspaceData } = require('./pmoOperations');
const { buildPlan } = require('./pmoPlanning');
const { complete, dateKey } = require('./pmoDates');
const billing = require('./billing');
const { atThreshold } = require('./budgetAlerts');
const { personCalendar, confirmedEffectiveByDay, range } = require('./billingAllocations');

const amount = value => Number(value || 0);
const activeRisk = risk => !['Closed', 'Resolved', 'Mitigated'].includes(risk.status) && amount(risk.score) >= 8;
const openEscalation = item => !['Resolved', 'Closed'].includes(item.status);
const link = (path, values) => path + '?' + new URLSearchParams(values).toString();
const totalHours = booking => Object.values(booking.dailyHours || {}).reduce((sum, hours) => sum + amount(hours), 0);

function deliveryPosition(project, forecast, tasks, risks, escalations, today) {
  if (complete(project.status)) return { status: 'Completed', reason: 'Project is closed.' };
  const activeTasks = tasks.filter(task => task.projectId === project.id && !complete(task.status));
  const blocked = activeTasks.filter(task => ['Blocked', 'Paused', 'On Hold'].includes(task.status)).length;
  const overdue = activeTasks.filter(task => task.deadline && task.deadline < today).length;
  const highRisks = risks.filter(risk => risk.projectId === project.id && activeRisk(risk)).length;
  const open = escalations.filter(item => item.projectId === project.id && openEscalation(item)).length;
  if (amount(forecast?.varianceDays) > 0) return { status: 'Delayed', reason: `Forecast is ${forecast.varianceDays} day(s) past the baseline.` };
  if (overdue) return { status: 'Delayed', reason: `${overdue} overdue task${overdue === 1 ? '' : 's'}.` };
  if (blocked || highRisks || open) {
    const reasons = [blocked && `${blocked} blocked task${blocked === 1 ? '' : 's'}`, highRisks && `${highRisks} high risk${highRisks === 1 ? '' : 's'}`, open && `${open} open escalation${open === 1 ? '' : 's'}`].filter(Boolean);
    return { status: 'At risk', reason: reasons.join(' · ') + '.' };
  }
  if (forecast?.incompleteForecast || !project.baselineEndDate) return { status: 'Needs forecast', reason: !project.baselineEndDate ? 'Baseline finish is not recorded.' : 'Task effort, owner, or capacity needs review.' };
  return { status: 'On track', reason: 'Forecast is within the recorded baseline.' };
}

async function bookingWatch(workspaceId, month, projects) {
  const projectIds = projects.map(project => project.id);
  if (!projectIds.length) return [];
  const selected = await BillingAllocation.findAll({ where: { projectId: { [Op.in]: projectIds }, month, status: 'CONFIRMED' } });
  if (!selected.length) return [];
  const userIds = [...new Set(selected.map(row => row.userId))];
  const dates = range(month);
  const [users, allBookings, leave, imported] = await Promise.all([
    User.findAll({ where: { id: { [Op.in]: userIds } }, attributes: ['id', 'name', 'weeklyCapacityHours', 'unavailableDates'] }),
    BillingAllocation.findAll({ where: { userId: { [Op.in]: userIds }, month, status: 'CONFIRMED' } }),
    LeaveRequest.findAll({ where: { userId: { [Op.in]: userIds }, status: { [Op.in]: ['PENDING', 'CONFIRMED'] }, startDate: { [Op.lte]: dates.to }, endDate: { [Op.gte]: dates.from } } }),
    OrgLeave.findAll({ where: { user_id: { [Op.in]: userIds }, start_date: { [Op.lte]: dates.to }, end_date: { [Op.gte]: dates.from } } })
  ]);
  const workspaceIds = [...new Set(allBookings.map(row => row.workspaceId))];
  const holidays = await WorkspaceHoliday.findAll({ where: { workspaceId: { [Op.in]: workspaceIds }, date: { [Op.between]: [dates.from, dates.to] } }, attributes: ['workspaceId', 'date', 'name'] });
  const byUser = new Map(users.map(user => [user.id, user]));
  const byProject = new Map(projects.map(project => [project.id, project]));
  const selectedIds = new Set(selected.map(row => row.id));
  const items = [];
  for (const userId of userIds) {
    const person = byUser.get(userId);
    if (!person) continue;
    const bookings = allBookings.filter(row => row.userId === userId);
    const calendars = await Promise.all([...new Set(bookings.map(row => row.workspaceId))].map(id =>
      personCalendar(id, person, month, dates, null, [
        holidays.filter(row => row.workspaceId === id),
        leave.filter(row => row.userId === userId),
        imported.filter(row => row.user_id === userId), bookings
      ])
    ));
    if (!calendars.length) continue;
    const days = calendars[0].days.map((day, index) => ({
      date: day.date, capacityHours: Math.min(...calendars.map(calendar => calendar.days[index].capacityHours))
    }));
    const effective = confirmedEffectiveByDay(days, bookings);
    for (const booking of bookings.filter(row => selectedIds.has(row.id))) {
      const plannedHours = totalHours(booking);
      const effectiveHours = [...(effective.get(booking.id)?.values() || [])].reduce((sum, hours) => sum + amount(hours), 0);
      if (effectiveHours + 1e-9 >= plannedHours) continue;
      const project = byProject.get(booking.projectId);
      items.push({ key: `booking:${booking.id}`, type: 'booking', projectId: booking.projectId,
        projectName: project?.name || 'Project', title: `${person.name} booking needs review`,
        detail: `${plannedHours} h saved · ${effectiveHours} h effective`, severity: 'High',
        href: link('/budget', { workspaceId, projectId: booking.projectId, month, billingTab: 'allocations' }) });
    }
  }
  return items;
}

async function getBriefing(user, workspaceId, month, now = new Date()) {
  if (String(user?.role || '').toLowerCase() !== 'leadership') throw httpError(403, 'Leadership access required.');
  if (!workspaceId) throw httpError(400, 'Choose a workspace.');
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month || ''))) throw httpError(400, 'Choose a valid reporting month.');
  const workspace = await requireWorkspace(user, workspaceId);
  const [data, finance, expenses, pendingLeave, reports, activeMembers] = await Promise.all([
    loadWorkspaceData(workspaceId),
    billing.portfolio(user, workspaceId, month),
    ExpenseClaim.findAll({ where: { workspaceId, requiredApproverRole: 'leadership', status: { [Op.in]: ['PENDING_LEADERSHIP_APPROVAL', 'ESCALATED'] }, claimantId: { [Op.ne]: user.id } }, attributes: ['id', 'projectId', 'claimNumber', 'title', 'amountPaise', 'status', 'submittedAt', 'createdAt'] }),
    LeaveRequest.findAll({ where: { workspaceId, reviewerId: user.id, userId: { [Op.ne]: user.id }, status: 'PENDING' }, attributes: ['id', 'userId', 'startDate', 'endDate', 'dayPart', 'createdAt'] }),
    PmoReport.findAll({ where: { workspace_id: workspaceId }, attributes: ['id', 'periodStart', 'periodEnd', 'generatedAt', 'status'], order: [['generatedAt', 'DESC']] }),
    WorkspaceMember.findAll({ where: { workspace_id: workspaceId, status: 'active' }, attributes: ['user_id'] })
  ]);
  const today = dateKey(now, workspace.timezone || 'Asia/Kolkata');
  const projectById = new Map(data.projects.map(project => [project.id, project]));
  const names = new Map(data.users.map(person => [person.id, person.name]));
  const activeIds = new Set(activeMembers.map(member => member.user_id));
  const plan = buildPlan(data.projects, data.tasks, data.dependencies, data.users, now, workspace.timezone || 'Asia/Kolkata');
  const forecastById = new Map(plan.projects.map(project => [project.id, project]));
  const financeById = new Map(finance.projects.map(row => [row.projectId, row]));
  const decisions = [];
  for (const change of data.changes.filter(row => row.status === 'Pending Review' && row.reviewerId === user.id && row.reviewerRole === 'Leadership' && row.submittedById !== user.id)) {
    decisions.push({ key: `change:${change.id}`, type: 'change', title: change.title, projectId: change.projectId,
      projectName: projectById.get(change.projectId)?.name || 'Project', dueDate: change.reviewDueDate || null,
      impactPaise: amount(change.costImpact) * 100, createdAt: change.createdAt,
      href: link('/governance', { workspaceId, changeRequestId: change.id }) });
  }
  for (const claim of expenses.filter(row => projectById.has(row.projectId))) {
    decisions.push({ key: `expense:${claim.id}`, type: 'expense', title: claim.title, projectId: claim.projectId,
      projectName: projectById.get(claim.projectId).name, dueDate: null, impactPaise: amount(claim.amountPaise),
      createdAt: claim.submittedAt || claim.createdAt,
      href: link('/expenses', { workspaceId, claimId: claim.id }) });
  }
  for (const leave of pendingLeave.filter(row => activeIds.has(row.userId))) {
    decisions.push({ key: `leave:${leave.id}`, type: 'leave', title: `${names.get(leave.userId) || 'Team member'} · ${leave.dayPart === 'FULL' ? 'Full day' : 'Half day'} leave`,
      projectId: null, projectName: workspace.name, dueDate: leave.startDate, impactPaise: null,
      impact: `Capacity · ${leave.startDate}${leave.endDate !== leave.startDate ? ` to ${leave.endDate}` : ''}`, createdAt: leave.createdAt,
      href: link('/calendar', { workspaceId, leave: '1', month: String(leave.startDate).slice(0, 7), leaveRequestId: leave.id }) });
  }
  const seenPeriods = new Set();
  for (const report of reports) {
    const period = `${report.periodStart}:${report.periodEnd}`;
    if (seenPeriods.has(period)) continue;
    seenPeriods.add(period);
    if (report.status === 'Approved') continue;
    decisions.push({ key: `report:${report.id}`, type: 'report', title: `Weekly status · ${report.periodStart} to ${report.periodEnd}`,
      projectId: null, projectName: workspace.name, dueDate: null, impactPaise: null, impact: 'Workspace report sign-off', createdAt: report.generatedAt,
      href: link('/board-deck', { workspaceId, reportId: report.id }) });
  }
  const urgency = item => item.dueDate && item.dueDate < today ? 0 : item.dueDate ? 1 : item.type === 'expense' ? 2 : 3;
  decisions.sort((a, b) => urgency(a) - urgency(b) || String(a.dueDate || '9999').localeCompare(String(b.dueDate || '9999')) || String(a.createdAt || '').localeCompare(String(b.createdAt || '')));

  const portfolio = data.projects.map(project => {
    const position = deliveryPosition(project, forecastById.get(project.id), data.tasks, data.risks, data.escalations, today);
    const money = financeById.get(project.id) || {};
    return { projectId: project.id, name: project.name, code: project.code, projectStatus: project.status,
      managerName: names.get(project.managerId) || 'Unassigned', deliveryStatus: position.status, deliveryReason: position.reason,
      forecastFinish: forecastById.get(project.id)?.forecastFinish || null,
      varianceDays: forecastById.get(project.id)?.varianceDays ?? null,
      budgetPaise: amount(money.budgetPaise), actualPaise: amount(money.actualPaise), remainingPaise: amount(money.remainingPaise),
      monthlyCostPaise: amount(money.monthly?.actualPaise), monthlyBookedLaborPaise: amount(money.monthly?.bookedLaborPaise),
      monthlyApprovedLaborPaise: amount(money.monthly?.laborPaise) };
  });
  const watch = [];
  for (const project of portfolio) {
    if (['Delayed', 'At risk', 'Needs forecast'].includes(project.deliveryStatus)) watch.push({
      key: `delivery:${project.projectId}`, type: 'delivery', projectId: project.projectId,
      projectName: project.name, title: project.deliveryStatus, detail: project.deliveryReason,
      severity: project.deliveryStatus === 'Delayed' ? 'High' : 'Medium',
      href: link('/projects/' + encodeURIComponent(project.projectId), { workspaceId }) });
  }
  for (const item of data.escalations.filter(openEscalation)) {
    const project = projectById.get(item.projectId);
    if (!project) continue;
    watch.push({ key: `escalation:${item.id}`, type: 'escalation', projectId: item.projectId,
      projectName: project.name, title: item.title, detail: item.detail || 'Open escalation needs follow-up.',
      severity: item.priority || 'High', href: link('/escalations', { workspaceId, escalationId: item.id }) });
  }
  for (const row of finance.projects.filter(atThreshold)) watch.push({
    key: `budget:${row.projectId}`, type: 'budget', projectId: row.projectId, projectName: row.projectName,
    title: 'Budget at or above 80%', detail: `${(amount(row.actualPaise) / amount(row.budgetPaise) * 100).toFixed(1)}% of approved budget used`,
    severity: 'High', href: link('/budget', { workspaceId, projectId: row.projectId, month }) });
  watch.push(...await bookingWatch(workspaceId, month, data.projects));
  const severityRank = severity => ({ critical: 0, high: 1, medium: 2, low: 3 })[String(severity || '').toLowerCase()] ?? 2;
  watch.sort((a, b) => severityRank(a.severity) - severityRank(b.severity) || a.projectName.localeCompare(b.projectName));
  const monthlyCostPaise = portfolio.reduce((sum, row) => sum + row.monthlyCostPaise, 0);
  return { workspace: { id: workspace.id, name: workspace.name, timezone: workspace.timezone || 'Asia/Kolkata' }, month,
    asOf: now.toISOString(), today, counts: {
      decisions: decisions.length, projectsNeedingAttention: portfolio.filter(row => !complete(row.projectStatus) && ['Delayed', 'At risk', 'Needs forecast'].includes(row.deliveryStatus)).length,
      budgetAlerts: finance.projects.filter(atThreshold).length, monthlyCostPaise
    }, decisions: decisions.map(({ createdAt, ...item }) => item), watch, portfolio,
    financialTotals: { budgetPaise: amount(finance.totals.budgetPaise), actualPaise: amount(finance.totals.actualPaise),
      remainingPaise: amount(finance.totals.remainingPaise), monthlyCostPaise,
      bookedLaborPaise: portfolio.reduce((sum, row) => sum + row.monthlyBookedLaborPaise, 0),
      approvedLaborPaise: portfolio.reduce((sum, row) => sum + row.monthlyApprovedLaborPaise, 0) } };
}

module.exports = { getBriefing, deliveryPosition };
