const { Op } = require('sequelize');
const {
  sequelize, Project, Workspace, WorkspaceMember, User, BillingTerms, BillingDocument,
  BillingAllocation, BillingEvent, WorkspaceHoliday, LeaveRequest, OrgLeave, Notification
} = require('../models/index');
const { notifyWorkflow } = require('./workflowNotifications');
const { BILLING_HOURS_PER_DAY, billingDayHours, clientRatePaise } = require('./billingPolicy');

const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const role = user => String(user?.role || '').toLowerCase();
const plain = row => row?.toJSON ? row.toJSON() : row;
const nextDay = day => new Date(Date.parse(day + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
const range = month => {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month || ''))) fail(400, 'Choose a billing month in YYYY-MM format.');
  return { from: month + '-01', to: new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).toISOString().slice(0, 10) };
};
const weekday = day => ![0, 6].includes(new Date(day + 'T00:00:00Z').getUTCDay());
const total = values => values.reduce((sum, value) => sum + Number(value || 0), 0);

async function context(user, projectId, month, tx = null, write = false) {
  const dates = range(month);
  if (!['manager', 'leadership'].includes(role(user))) fail(403, 'Only Managers and Leadership can view monthly billing allocations.');
  const project = await Project.findByPk(projectId, { transaction: tx });
  if (!project) fail(404, 'Project not found.');
  const [workspace, member, terms] = await Promise.all([
    Workspace.findByPk(project.workspace_id, { transaction: tx }),
    WorkspaceMember.findOne({ where: { workspace_id: project.workspace_id, user_id: user.id, status: 'active' }, transaction: tx }),
    BillingTerms.findOne({ where: { projectId, status: 'APPROVED' }, order: [['version', 'DESC']], transaction: tx })
  ]);
  if (!workspace || workspace.status !== 'active' || !member) fail(404, 'Project not found in an active workspace.');
  if (role(user) === 'manager' && project.managerId !== user.id) fail(403, 'Only the assigned Manager can access this project.');
  if (write && role(user) !== 'leadership' && (role(user) !== 'manager' || project.managerId !== user.id)) fail(403, 'Only the assigned Manager or workspace Leadership can change monthly allocations.');
  return { project, workspace, terms, dates };
}

function requestFractions(requests, from, to) {
  const fractions = new Map();
  for (const request of requests) {
    for (let day = request.startDate < from ? from : request.startDate; day <= request.endDate && day <= to; day = nextDay(day)) {
      if (weekday(day)) fractions.set(day, Math.max(fractions.get(day) || 0, request.dayPart === 'FULL' ? 1 : 0.5));
    }
  }
  return fractions;
}

async function personCalendar(workspaceId, user, month, dates, tx = null, preloaded = null) {
  const [holidays, leave, imported, bookings] = preloaded || await Promise.all([
    WorkspaceHoliday.findAll({ where: { workspaceId, date: { [Op.between]: [dates.from, dates.to] } }, attributes: ['date', 'name'], transaction: tx }),
    LeaveRequest.findAll({ where: { userId: user.id, status: { [Op.in]: ['PENDING', 'CONFIRMED'] }, startDate: { [Op.lte]: dates.to }, endDate: { [Op.gte]: dates.from } }, transaction: tx }),
    OrgLeave.findAll({ where: { user_id: user.id, start_date: { [Op.lte]: dates.to }, end_date: { [Op.gte]: dates.from } }, transaction: tx }),
    BillingAllocation.findAll({ where: { userId: user.id, month }, transaction: tx })
  ]);
  const holidayDates = new Set(holidays.map(item => item.date));
  const confirmed = requestFractions(leave.filter(item => item.status === 'CONFIRMED'), dates.from, dates.to);
  const pending = requestFractions(leave.filter(item => item.status === 'PENDING'), dates.from, dates.to);
  const importedDates = new Set();
  for (const item of imported) for (let day = item.start_date < dates.from ? dates.from : item.start_date; day <= item.end_date && day <= dates.to; day = nextDay(day)) importedDates.add(day);
  const legacy = new Set(Array.isArray(user.unavailableDates) ? user.unavailableDates : []);
  const daily = billingDayHours(user);
  const days = [];
  for (let day = dates.from; day <= dates.to; day = nextDay(day)) {
    const isWeekend = !weekday(day);
    const isHoliday = holidayDates.has(day);
    const leaveFraction = isWeekend || isHoliday ? 0 : Math.max(confirmed.get(day) || 0, importedDates.has(day) ? 1 : 0);
    const confirmedFraction = Math.max(leaveFraction, legacy.has(day) ? 1 : 0);
    const pendingFraction = isWeekend || isHoliday ? 0 : pending.get(day) || 0;
    const capacityHours = isWeekend || isHoliday ? 0 : Math.floor(daily * (1 - confirmedFraction) * 4 + 1e-9) / 4;
    days.push({ date: day, weekend: isWeekend, holiday: holidays.find(item => item.date === day)?.name || null,
      confirmedFraction, leaveFraction, pendingFraction, capacityHours });
  }
  return { days, bookings, holidays, dailyHours: daily };
}

// Earlier confirmed bookings retain the available hours when later leave reduces capacity.
// Drafts never consume confirmed financial capacity.
function confirmedEffectiveByDay(days, bookings) {
  const result = new Map();
  const ordered = bookings.filter(item => item.status === 'CONFIRMED').sort((a, b) =>
    String(a.confirmedAt || '').localeCompare(String(b.confirmedAt || '')) || String(a.id).localeCompare(String(b.id)));
  for (const day of days) {
    let available = day.capacityHours;
    for (const booking of ordered) {
      const requested = Number(booking.dailyHours?.[day.date] || 0);
      if (!requested) continue;
      const effective = Math.max(0, Math.min(requested, available));
      if (!result.has(booking.id)) result.set(booking.id, new Map());
      result.get(booking.id).set(day.date, effective);
      available -= effective;
    }
  }
  return result;
}

function describeAllocation(userId, allocation, days, bookings, terms) {
  const bookedByOther = new Map();
  for (const other of bookings.filter(item => item.status === 'CONFIRMED')) {
    if (other.projectId === allocation?.projectId) continue;
    for (const [day, hours] of Object.entries(other.dailyHours || {})) bookedByOther.set(day, (bookedByOther.get(day) || 0) + Number(hours));
  }
  const requested = allocation?.dailyHours || {};
  const conflicts = days.filter(day => Number(requested[day.date] || 0) > Math.max(0, day.capacityHours - (bookedByOther.get(day.date) || 0)) + 1e-9).map(day => day.date);
  const confirmedDays = allocation?.status === 'CONFIRMED' ? confirmedEffectiveByDay(days, bookings).get(allocation.id) : null;
  const effectiveHours = confirmedDays ? total([...confirmedDays.values()]) : total(days.map(day => Math.min(Number(requested[day.date] || 0), Math.max(0, day.capacityHours - (bookedByOther.get(day.date) || 0)))));
  const plannedHours = total(Object.values(requested));
  const level = terms?.levels?.find(item => item.userIds.includes(userId));
  const rate = allocation?.status === 'CONFIRMED' ? Number(allocation.netRatePaise) : level ? clientRatePaise(level) : 0;
  const costRate = allocation?.status === 'CONFIRMED' ? Number(allocation.costRatePaise) : Number(level?.costRatePaise || 0);
  return { conflicts, plannedHours, effectiveHours, netRatePaise: rate, costRatePaise: costRate,
    estimatedRevenuePaise: terms?.contractType === 'TIME_MATERIALS' ? Math.round(effectiveHours * rate) : null,
    estimatedCostPaise: Math.round(effectiveHours * costRate),
    displayStatus: (allocation?.status === 'CONFIRMED' && effectiveHours + 1e-9 < plannedHours) || (allocation?.status !== 'CONFIRMED' && conflicts.length) ? 'NEEDS_REBALANCE' : allocation?.status || 'UNASSIGNED',
    rateCardChanged: !!allocation && allocation.termsId !== terms?.id };
}

async function list(user, projectId, month) {
  const { project, terms, dates } = await context(user, projectId, month);
  const [members, existing, docs] = await Promise.all([
    WorkspaceMember.findAll({ where: { workspace_id: project.workspace_id, status: 'active' }, attributes: ['user_id'] }),
    BillingAllocation.findAll({ where: { projectId, month } }),
    BillingDocument.findOne({ where: { projectId, periodMonth: month, status: { [Op.in]: ['APPROVED', 'ISSUED', 'PAID'] } } })
  ]);
  const assigned = new Set(members.map(item => item.user_id));
  for (const id of terms?.levels?.flatMap(item => item.userIds) || []) assigned.add(id);
  for (const allocation of existing) assigned.add(allocation.userId);
  const active = new Set(members.map(item => item.user_id));
  const users = await User.findAll({ where: { id: { [Op.in]: [...assigned] } }, attributes: ['id', 'name', 'weeklyCapacityHours', 'unavailableDates', 'status'] });
  const userIds = users.map(person => person.id);
  const [holidays, leave, imported, bookings] = await Promise.all([
    WorkspaceHoliday.findAll({ where: { workspaceId: project.workspace_id, date: { [Op.between]: [dates.from, dates.to] } }, attributes: ['date', 'name'] }),
    LeaveRequest.findAll({ where: { userId: { [Op.in]: userIds }, status: { [Op.in]: ['PENDING', 'CONFIRMED'] }, startDate: { [Op.lte]: dates.to }, endDate: { [Op.gte]: dates.from } } }),
    OrgLeave.findAll({ where: { user_id: { [Op.in]: userIds }, start_date: { [Op.lte]: dates.to }, end_date: { [Op.gte]: dates.from } } }),
    BillingAllocation.findAll({ where: { userId: { [Op.in]: userIds }, month } })
  ]);
  const people = await Promise.all(users.map(async person => {
    const { days, bookings: personBookings, dailyHours } = await personCalendar(project.workspace_id, person, month, dates, null,
      [holidays, leave.filter(item => item.userId === person.id), imported.filter(item => item.user_id === person.id), bookings.filter(item => item.userId === person.id)]);
    const allocation = existing.find(item => item.userId === person.id);
    const level = terms?.levels?.find(item => item.userIds.includes(person.id));
    const otherBooked = new Map();
    for (const other of personBookings.filter(item => item.status === 'CONFIRMED' && item.projectId !== projectId)) for (const [day, hours] of Object.entries(other.dailyHours || {})) otherBooked.set(day, (otherBooked.get(day) || 0) + Number(hours));
    const displayDays = days.map(day => ({ ...day, otherBookedHours: otherBooked.get(day.date) || 0,
      freeHours: Math.max(0, day.capacityHours - (otherBooked.get(day.date) || 0)),
      allocatedHours: Number(allocation?.dailyHours?.[day.date] || 0) }));
    const metrics = describeAllocation(person.id, allocation, days, personBookings, terms);
    return { userId: person.id, name: person.name, active: active.has(person.id) && person.status === 'active',
      levelCode: level?.code || allocation?.levelCode || null, levelName: level?.name || null,
      dailyCapacityHours: dailyHours, days: displayDays,
      workingDays: days.filter(day => !day.weekend && !day.holiday).length,
      confirmedLeaveHours: total(days.map(day => day.leaveFraction * dailyHours)),
      pendingLeaveHours: total(days.map(day => day.pendingFraction * dailyHours)),
      availableHours: total(displayDays.map(day => day.capacityHours)),
      otherBookedHours: total(displayDays.map(day => day.otherBookedHours)),
      freeHours: total(displayDays.map(day => day.freeHours)),
      allocation: plain(allocation), ...metrics };
  }));
  return { month, billingHoursPerDay: BILLING_HOURS_PER_DAY, project: { id: project.id, name: project.name, code: project.code }, terms: terms ? {
    id: terms.id, version: terms.version, wbsCode: terms.wbsCode, costCenterCode: terms.costCenterCode, contractType: terms.contractType
  } : null, closed: !!docs, people: people.sort((a, b) => a.name.localeCompare(b.name)) };
}

async function listMine(user, workspaceId, month) {
  const dates = range(month);
  if (!['user', 'team member', 'pmo'].includes(role(user))) fail(403, 'This view is for team members and PMO assignees.');
  if (!workspaceId) fail(400, 'Choose a workspace.');
  const [workspace, membership, person] = await Promise.all([
    Workspace.findByPk(workspaceId, { attributes: ['id', 'status'] }),
    WorkspaceMember.findOne({ where: { workspace_id: workspaceId, user_id: user.id, status: 'active' }, attributes: ['user_id'] }),
    User.findByPk(user.id, { attributes: ['id', 'status', 'weeklyCapacityHours', 'unavailableDates'] })
  ]);
  if (!workspace || workspace.status !== 'active' || !membership || person?.status !== 'active')
    fail(404, 'Active workspace membership not found.');

  const allocations = await BillingAllocation.findAll({
    where: { workspaceId, userId: user.id, month, status: 'CONFIRMED' },
    attributes: ['id', 'projectId', 'termsId', 'levelCode', 'wbsCode', 'dailyHours', 'confirmedAt'],
    order: [['projectId', 'ASC']]
  });
  if (!allocations.length) return { month, billingHoursPerDay: BILLING_HOURS_PER_DAY, projects: [] };
  const [projects, terms, calendar] = await Promise.all([
    Project.findAll({ where: { id: { [Op.in]: allocations.map(item => item.projectId) }, workspace_id: workspaceId }, attributes: ['id', 'name', 'code'] }),
    BillingTerms.findAll({ where: { id: { [Op.in]: allocations.map(item => item.termsId) } }, attributes: ['id', 'levels'] }),
    personCalendar(workspaceId, person, month, dates)
  ]);
  const projectById = new Map(projects.map(item => [item.id, item]));
  const termsById = new Map(terms.map(item => [item.id, item]));
  const dailyHours = calendar.dailyHours;
  return { month, billingHoursPerDay: BILLING_HOURS_PER_DAY, projects: allocations.flatMap(allocation => {
    const project = projectById.get(allocation.projectId);
    if (!project) return [];
    const level = termsById.get(allocation.termsId)?.levels?.find(item => item.code === allocation.levelCode);
    const otherBooked = new Map();
    for (const other of calendar.bookings) {
      if (other.projectId === allocation.projectId) continue;
      for (const [date, hours] of Object.entries(other.dailyHours || {}))
        otherBooked.set(date, (otherBooked.get(date) || 0) + Number(hours));
    }
    const effectiveBooked = confirmedEffectiveByDay(calendar.days, calendar.bookings).get(allocation.id);
    const bookedDates = calendar.days.flatMap(day => {
      const plannedHours = Number(allocation.dailyHours?.[day.date] || 0);
      if (!plannedHours) return [];
      return [{ date: day.date, plannedHours,
        effectiveHours: effectiveBooked?.get(day.date) || 0,
        approvedLeaveHours: day.leaveFraction * dailyHours,
        pendingLeaveHours: day.pendingFraction * dailyHours,
        holiday: day.holiday,
        otherBookedHours: otherBooked.get(day.date) || 0 }];
    });
    const plannedHours = total(bookedDates.map(day => day.plannedHours));
    const effectiveHours = total(bookedDates.map(day => day.effectiveHours));
    return [{ projectId: project.id, projectName: project.name, projectCode: project.code,
      designationCode: allocation.levelCode, designationName: level?.name || allocation.levelCode,
      wbsCode: allocation.wbsCode, confirmedAt: allocation.confirmedAt,
      status: effectiveHours + 1e-9 < plannedHours ? 'NEEDS_REVIEW' : 'CONFIRMED',
      dailyCapacityHours: dailyHours,
      workingDays: calendar.days.filter(day => !day.weekend && !day.holiday).length,
      holidayDays: calendar.days.filter(day => !day.weekend && day.holiday).length,
      approvedLeaveHours: total(calendar.days.map(day => day.leaveFraction * dailyHours)),
      pendingLeaveHours: total(calendar.days.map(day => day.pendingFraction * dailyHours)),
      otherBookedHours: total(calendar.days.map(day => otherBooked.get(day.date) || 0)),
      plannedHours, effectiveHours, days: bookedDates }];
  }) };
}

async function assertOpen(projectId, month, tx) {
  const billed = await BillingDocument.findOne({ where: { projectId, periodMonth: month, status: { [Op.in]: ['APPROVED', 'ISSUED', 'PAID'] } }, transaction: tx });
  if (billed) fail(409, 'This billing month has an approved document. Its allocation is closed.');
}

async function target(userId, workspaceId, tx) {
  const [person, membership] = await Promise.all([
    User.findByPk(userId, { transaction: tx, lock: tx.LOCK.UPDATE }),
    WorkspaceMember.findOne({ where: { workspace_id: workspaceId, user_id: userId, status: 'active' }, transaction: tx })
  ]);
  if (!person || person.status !== 'active' || !membership) fail(400, 'Choose an active team member in this workspace.');
  return person;
}

function validatedDailyHours(input, month) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail(400, 'Enter allocation hours by date.');
  const dailyHours = {};
  for (const [date, raw] of Object.entries(input)) {
    const hours = Number(raw);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date.slice(0, 7) !== month || Number.isNaN(Date.parse(date + 'T00:00:00Z')))
      fail(400, 'Allocation dates must belong to the selected month.');
    if (!Number.isFinite(hours) || hours < 0 || hours > 24 || !Number.isInteger(hours * 4)) fail(400, 'Daily hours must use quarter-hour increments between 0 and 24.');
    if (hours) dailyHours[date] = hours;
  }
  return dailyHours;
}

async function save(user, projectId, month, userId, body) {
  const dailyHours = validatedDailyHours(body?.dailyHours, month);
  const note = String(body?.note || '').trim();
  if (note.length > 500) fail(400, 'Allocation note must be at most 500 characters.');
  return sequelize.transaction(async tx => {
    const { project, terms, dates } = await context(user, projectId, month, tx, true);
    await assertOpen(projectId, month, tx);
    const person = await target(userId, project.workspace_id, tx);
    const existing = await BillingAllocation.findOne({ where: { projectId, userId, month }, transaction: tx, lock: tx.LOCK.UPDATE });
    if (existing?.status === 'CONFIRMED') fail(409, 'Reopen the confirmed allocation before changing it.');
    if (!Object.keys(dailyHours).length) {
      if (existing) {
        await existing.destroy({ transaction: tx });
        await BillingEvent.create({ projectId, entityType: 'allocation', entityId: existing.id, action: 'CLEARED', actorId: user.id, detail: { month, userId } }, { transaction: tx });
      }
      return { cleared: true };
    }
    if (!terms?.wbsCode) fail(409, 'Approve a rate card with the project WBS code before assigning monthly billing.');
    const level = terms.levels.find(item => item.userIds.includes(userId));
    if (!level) fail(409, 'Assign this person to an approved rate-card level first.');
    const { days, bookings } = await personCalendar(project.workspace_id, person, month, dates, tx);
    const allowed = new Map(days.map(day => [day.date, day.capacityHours]));
    const other = new Map();
    for (const allocation of bookings.filter(item => item.status === 'CONFIRMED' && item.projectId !== projectId)) {
      for (const [day, hours] of Object.entries(allocation.dailyHours || {})) other.set(day, (other.get(day) || 0) + Number(hours));
    }
    for (const [day, hours] of Object.entries(dailyHours)) {
      if (hours > Math.max(0, (allowed.get(day) || 0) - (other.get(day) || 0)) + 1e-9)
        fail(409, 'Allocation exceeds available hours on ' + day + '. Refresh the month to see leave or other project bookings.');
    }
    const fields = { workspaceId: project.workspace_id, projectId, userId, month, status: 'DRAFT', dailyHours, termsId: terms.id,
      levelCode: level.code, wbsCode: terms.wbsCode,
      // netRatePaise is the existing snapshot column name for the client rate.
      netRatePaise: clientRatePaise(level),
      costRatePaise: Number(level.costRatePaise), note: note || null, updatedById: user.id, confirmedById: null, confirmedAt: null };
    const allocation = existing ? await existing.update(fields, { transaction: tx }) : await BillingAllocation.create(fields, { transaction: tx });
    await BillingEvent.create({ projectId, entityType: 'allocation', entityId: allocation.id, action: 'SAVED', actorId: user.id,
      detail: { month, userId, plannedHours: total(Object.values(dailyHours)) } }, { transaction: tx });
    return plain(allocation);
  });
}

async function confirm(user, projectId, month, userId) {
  return sequelize.transaction(async tx => {
    const { project, terms, dates } = await context(user, projectId, month, tx, true);
    await assertOpen(projectId, month, tx);
    const person = await target(userId, project.workspace_id, tx);
    const allocation = await BillingAllocation.findOne({ where: { projectId, userId, month }, transaction: tx, lock: tx.LOCK.UPDATE });
    if (!allocation || allocation.status !== 'DRAFT') fail(409, 'Save a draft allocation before confirming it.');
    if (!terms?.wbsCode || allocation.termsId !== terms.id) fail(409, 'The approved rate card changed. Save the allocation again before confirming.');
    const level = terms.levels.find(item => item.userIds.includes(userId));
    if (!level) fail(409, 'Assign this person to the approved rate card before confirming.');
    const { days, bookings } = await personCalendar(project.workspace_id, person, month, dates, tx);
    const metrics = describeAllocation(userId, allocation, days, bookings, terms);
    if (metrics.conflicts.length) fail(409, 'Capacity changed on ' + metrics.conflicts[0] + '. Rebalance and save the allocation.');
    const rate = clientRatePaise(level);
    await allocation.update({ status: 'CONFIRMED', netRatePaise: rate, costRatePaise: Number(level.costRatePaise), confirmedById: user.id, confirmedAt: new Date() }, { transaction: tx });
    await BillingEvent.create({ projectId, entityType: 'allocation', entityId: allocation.id, action: 'CONFIRMED', actorId: user.id,
      detail: { month, userId, plannedHours: metrics.plannedHours } }, { transaction: tx });
    if (userId !== user.id) await Notification.create({ id: 'notif_' + require('crypto').randomUUID(), type: 'billing',
      title: 'Monthly project allocation confirmed', message: project.name + ' · ' + month + ' · ' + metrics.plannedHours + ' hours',
      recipientId: userId, projectId, workspace_id: project.workspace_id, category: 'update', entityType: 'billing_allocation', entityId: allocation.id, timestamp: new Date().toISOString(),
      priority: 'Normal', navigateTo: allocationLink(project.workspace_id, projectId, month) }, { transaction: tx });
    return plain(allocation);
  });
}

async function reopen(user, projectId, month, userId) {
  return sequelize.transaction(async tx => {
    const { project } = await context(user, projectId, month, tx, true);
    await assertOpen(projectId, month, tx);
    await target(userId, project.workspace_id, tx);
    const allocation = await BillingAllocation.findOne({ where: { projectId, userId, month }, transaction: tx, lock: tx.LOCK.UPDATE });
    if (!allocation || allocation.status !== 'CONFIRMED') fail(409, 'Only confirmed allocations can be reopened.');
    await allocation.update({ status: 'DRAFT', confirmedById: null, confirmedAt: null, updatedById: user.id }, { transaction: tx });
    await BillingEvent.create({ projectId, entityType: 'allocation', entityId: allocation.id, action: 'REOPENED', actorId: user.id,
      detail: { month, userId } }, { transaction: tx });
    await notifyWorkflow({ eventKey: `billing:allocation:${allocation.id}:reopened:${allocation.updatedAt.getTime()}`,
      type: 'billing', category: 'update', title: 'Monthly project allocation reopened',
      message: `${project.name} · ${month} is being revised.`, recipientIds: [userId],
      projectId, workspaceId: project.workspace_id, sender: user, entityType: 'billing_allocation', entityId: allocation.id,
      navigateTo: allocationLink(project.workspace_id, projectId, month), transaction: tx });
    return plain(allocation);
  });
}

async function remove(user, projectId, month, userId) {
  return sequelize.transaction(async tx => {
    const { project } = await context(user, projectId, month, tx, true);
    await assertOpen(projectId, month, tx);
    const allocation = await BillingAllocation.findOne({ where: { projectId, userId, month }, transaction: tx, lock: tx.LOCK.UPDATE });
    if (!allocation) fail(404, 'Monthly allocation not found.');
    const previous = plain(allocation);
    await allocation.destroy({ transaction: tx });
    await BillingEvent.create({ projectId, entityType: 'allocation', entityId: previous.id, action: 'REMOVED', actorId: user.id,
      detail: { month, userId, previousStatus: previous.status, dailyHours: previous.dailyHours,
        termsId: previous.termsId, levelCode: previous.levelCode, wbsCode: previous.wbsCode,
        netRatePaise: previous.netRatePaise, costRatePaise: previous.costRatePaise, confirmedAt: previous.confirmedAt } }, { transaction: tx });
    if (previous.status === 'CONFIRMED') await notifyWorkflow({ eventKey: `billing:allocation:${previous.id}:removed`,
      type: 'billing', category: 'update', title: 'Monthly project allocation removed',
      message: `${project.name} · ${month} is no longer assigned to you.`, recipientIds: [userId],
      projectId, workspaceId: project.workspace_id, sender: user, entityType: 'billing_allocation', entityId: previous.id,
      navigateTo: allocationLink(project.workspace_id, projectId, month), transaction: tx });
    return { removed: true, allocationId: previous.id };
  });
}

const allocationLink = (workspaceId, projectId, month) => '/expenses?' + new URLSearchParams({ workspaceId, projectId, month }).toString();

module.exports = { list, listMine, save, confirm, reopen, remove, personCalendar, confirmedEffectiveByDay, range };
