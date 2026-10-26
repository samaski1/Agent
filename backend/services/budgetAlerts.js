const { Op } = require('sequelize');
const { User, WorkspaceMember } = require('../models/index');
const billing = require('./billing');
const { notifyWorkflow } = require('./workflowNotifications');

const atThreshold = row => Number(row.budgetPaise) > 0 && Number(row.actualPaise) * 5 >= Number(row.budgetPaise) * 4;
const percentUsed = row => Math.round(Number(row.actualPaise) / Number(row.budgetPaise) * 1000) / 10;
const money = paise => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(Number(paise) / 100);

async function check(user, workspaceId, month) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month || ''))) throw Object.assign(new Error('Choose a valid reporting month.'), { status: 400 });
  // portfolio applies the same active-workspace and project-manager scope as the finance screen.
  const portfolio = await billing.portfolio(user, workspaceId, month);
  const reached = portfolio.projects.filter(atThreshold);
  if (!reached.length) return { projects: [], notificationsSent: 0 };

  const memberships = await WorkspaceMember.findAll({ where: { workspace_id: workspaceId, status: 'active' }, attributes: ['user_id'] });
  const users = await User.findAll({ where: { id: { [Op.in]: memberships.map(row => row.user_id) }, status: 'active' }, attributes: ['id', 'role'] });
  const leaders = users.filter(person => String(person.role).toLowerCase() === 'leadership').map(person => person.id);
  const activeManagers = new Set(users.filter(person => String(person.role).toLowerCase() === 'manager').map(person => person.id));
  let notificationsSent = 0;
  for (const row of reached) {
    const percent = percentUsed(row);
    const recipients = [...new Set([...leaders, ...(activeManagers.has(row.managerId) ? [row.managerId] : [])])];
    const created = await notifyWorkflow({
      eventKey: `budget:utilization:80:${workspaceId}:${row.projectId}:${month}`,
      type: 'budget', category: 'action', priority: 'High',
      title: `${row.projectName} has reached 80% budget utilization`,
      message: `${percent}% used (${money(row.actualPaise)} of ${money(row.budgetPaise)}). Review project expenditure and remaining budget.`,
      workspaceId, projectId: row.projectId, recipientIds: recipients,
      entityType: 'budget_utilization', entityId: row.projectId,
      navigateTo: `/budget?projectId=${encodeURIComponent(row.projectId)}&month=${encodeURIComponent(month)}`
    });
    notificationsSent += created.length;
  }
  return { projects: reached.map(row => ({ projectId: row.projectId, projectName: row.projectName, percentUsed: percentUsed(row) })), notificationsSent };
}

module.exports = { check, atThreshold, percentUsed };
