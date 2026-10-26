const { Op } = require('sequelize');
const { Project, BudgetAllocation, BillingTimeCharge, BillingAllocation, TimeEntry, User, ExpenseClaim, ExtraExpenditure, BillingDocument, BillingPayment } = require('../models/index');
const { personCalendar, confirmedEffectiveByDay, range } = require('./billingAllocations');

const sum = (rows, key) => rows.reduce((total, row) => total + Number(row[key] || 0), 0);
const monthOf = value => String(value || '').slice(0, 7);
const checkedMonth = month => {
  if (month && !/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw Object.assign(new Error('Choose a valid month.'), { status: 400 });
  return month || null;
};

async function calculate(projectIds, month = null, options = {}) {
  checkedMonth(month);
  if (!projectIds.length) return { projects: [], totals: totals([]), ledger: [] };
  const where = { projectId: { [Op.in]: projectIds } };
  const [projects, budgets, charges, allocations, claims, extras, documents, payments] = await Promise.all([
    Project.findAll({ where: { id: { [Op.in]: projectIds } }, transaction: options.transaction }),
    BudgetAllocation.findAll({ where, transaction: options.transaction }),
    BillingTimeCharge.findAll({ where, transaction: options.transaction }),
    BillingAllocation.findAll({ where: { ...where, status: 'CONFIRMED' }, transaction: options.transaction }),
    ExpenseClaim.findAll({ where: { ...where, status: { [Op.in]: ['APPROVED', 'PAID'] } }, transaction: options.transaction }),
    ExtraExpenditure.findAll({ where, transaction: options.transaction }),
    BillingDocument.findAll({ where, transaction: options.transaction }),
    BillingPayment.findAll({ where, transaction: options.transaction })
  ]);
  const entries = charges.length ? await TimeEntry.findAll({ where: { id: { [Op.in]: charges.map(row => row.timeEntryId) } }, attributes: ['id', 'entry_date'], transaction: options.transaction }) : [];
  const dates = new Map(entries.map(row => [row.id, String(row.entry_date)]));
  const budgetById = new Map(budgets.map(row => [row.projectId, row]));
  const approvedHours = new Map();
  for (const charge of charges) {
    const date = dates.get(charge.timeEntryId);
    if (!date) continue;
    const key = `${charge.projectId}\u0000${charge.userId}\u0000${date}`;
    approvedHours.set(key, (approvedHours.get(key) || 0) + Number(charge.hours));
  }
  const bookingLedger = [];
  if (allocations.length) {
    const userIds = [...new Set(allocations.map(item => item.userId))];
    const months = [...new Set(allocations.map(item => item.month))];
    const [users, allConfirmed] = await Promise.all([
      User.findAll({ where: { id: { [Op.in]: userIds } }, attributes: ['id', 'name', 'weeklyCapacityHours', 'unavailableDates'], transaction: options.transaction }),
      BillingAllocation.findAll({ where: { userId: { [Op.in]: userIds }, month: { [Op.in]: months }, status: 'CONFIRMED' }, transaction: options.transaction })
    ]);
    const people = new Map(users.map(user => [user.id, user]));
    const groups = new Map();
    for (const allocation of allConfirmed) {
      const key = `${allocation.userId}\u0000${allocation.month}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(allocation);
    }
    const included = new Set(allocations.map(item => item.id));
    for (const group of groups.values()) {
      if (!group.some(item => included.has(item.id))) continue;
      const person = people.get(group[0].userId);
      if (!person) continue;
      const datesInMonth = range(group[0].month);
      const workspaceIds = [...new Set(group.map(item => item.workspaceId))];
      const calendars = await Promise.all(workspaceIds.map(workspaceId => personCalendar(workspaceId, person, group[0].month, datesInMonth, options.transaction)));
      const calendarDays = calendars[0].days.map((day, index) => ({
        date: day.date, capacityHours: Math.min(...calendars.map(calendar => calendar.days[index].capacityHours))
      }));
      const effective = confirmedEffectiveByDay(calendarDays, group);
      for (const allocation of group) {
        if (!included.has(allocation.id)) continue;
        for (const [date, effectiveHours] of effective.get(allocation.id) || []) {
          const usedHours = approvedHours.get(`${allocation.projectId}\u0000${allocation.userId}\u0000${date}`) || 0;
          const unapprovedHours = Math.max(0, effectiveHours - usedHours);
          if (!unapprovedHours) continue;
          bookingLedger.push({ id: `${allocation.id}:${date}`, projectId: allocation.projectId, source: 'booking', date,
            description: `${person.name} · ${allocation.levelCode} · ${unapprovedHours} h confirmed`,
            category: 'Booked labor', reference: allocation.wbsCode, amountPaise: Math.round(unapprovedHours * Number(allocation.costRatePaise)),
            reversed: false });
        }
      }
    }
  }
  const ledger = [
    ...charges.map(row => ({ id: row.timeEntryId, projectId: row.projectId, source: 'labor', date: dates.get(row.timeEntryId) || String(row.approvedAt).slice(0, 10), description: `${row.levelCode} · ${Number(row.hours)} h`, amountPaise: Number(row.costAmountPaise), reversed: false })),
    ...claims.map(row => ({ id: row.id, projectId: row.projectId, source: 'claim', date: String(row.spendDate), description: row.title, category: row.category, amountPaise: Number(row.amountPaise), reversed: false })),
    ...extras.map(row => ({ id: row.id, projectId: row.projectId, source: 'extra', date: String(row.spendDate), description: row.description, category: row.category, reference: row.reference, evidence: row.evidence, amountPaise: Number(row.amountPaise), reversed: Boolean(row.reversedAt), reversalReason: row.reversalReason })),
    ...bookingLedger
  ].sort((a, b) => b.date.localeCompare(a.date));
  const currentMonth = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' }).slice(0, 7);
  const rows = projects.map(project => {
    const budget = budgetById.get(project.id);
    const eligible = ledger.filter(row => row.projectId === project.id && !row.reversed && (!month || monthOf(row.date) <= month) && (row.source !== 'booking' || monthOf(row.date) <= (month || currentMonth)));
    const selected = eligible.filter(row => !month || monthOf(row.date) === month);
    const bySource = rows => ({ laborPaise: sum(rows.filter(row => row.source === 'labor'), 'amountPaise'), bookedLaborPaise: sum(rows.filter(row => row.source === 'booking'), 'amountPaise'), claimsPaise: sum(rows.filter(row => row.source === 'claim'), 'amountPaise'), extraPaise: sum(rows.filter(row => row.source === 'extra'), 'amountPaise') });
    const cumulative = bySource(eligible);
    const monthly = bySource(selected);
    const billed = documents.filter(doc => doc.projectId === project.id && ['ISSUED', 'PAID'].includes(doc.status) && doc.externalInvoiceTotalPaise != null && (!month || monthOf(doc.issuedAt) <= month));
    const paid = payments.filter(payment => payment.projectId === project.id && !payment.reversedAt && (!month || monthOf(payment.paidDate) <= month));
    const budgetPaise = Number(budget?.total ?? project.budget ?? 0) * 100;
    const actualPaise = cumulative.laborPaise + cumulative.bookedLaborPaise + cumulative.claimsPaise + cumulative.extraPaise;
    return { projectId: project.id, projectName: project.name, projectCode: project.code, managerId: project.managerId,
      budgetPaise, legacySpentPaise: Number(budget?.spent ?? project.spent ?? 0) * 100, actualPaise, remainingPaise: budgetPaise - actualPaise,
      bookedLaborPaise: cumulative.bookedLaborPaise, approvedLaborPaise: cumulative.laborPaise,
      monthly: { ...monthly, actualPaise: monthly.laborPaise + monthly.bookedLaborPaise + monthly.claimsPaise + monthly.extraPaise },
      cumulative, invoicedPaise: sum(billed, 'externalInvoiceTotalPaise'), collectedPaise: sum(paid, 'amountPaise'),
      outstandingPaise: sum(billed, 'externalInvoiceTotalPaise') - sum(paid, 'amountPaise'),
      reconciliationCount: documents.filter(doc => doc.projectId === project.id && doc.status === 'PAID' && doc.externalInvoiceTotalPaise == null).length };
  });
  return { projects: rows, totals: totals(rows), ledger: ledger.filter(row =>
    (!month || monthOf(row.date) <= month) && (row.source !== 'booking' || monthOf(row.date) <= (month || currentMonth))) };
}

function totals(rows) {
  return ['budgetPaise', 'actualPaise', 'remainingPaise', 'bookedLaborPaise', 'approvedLaborPaise', 'invoicedPaise', 'collectedPaise', 'outstandingPaise', 'legacySpentPaise']
    .reduce((result, key) => ({ ...result, [key]: sum(rows, key) }), {});
}

module.exports = { calculate };
