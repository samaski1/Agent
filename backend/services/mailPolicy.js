// Major events only. The in-app notification stream remains the record of all updates.
function majorEvent(notification) {
  if (!notification?.recipientId) return false;
  if (notification.type === 'account_request' || notification.type === 'report') return true;
  if (['action', 'decision'].includes(notification.category)) return true;
  if (['High', 'Critical'].includes(notification.priority)) return true;
  if (notification.type === 'billing' && (notification.entityType === 'billing_allocation'
    || ['Monthly billing allocation needs review', 'Monthly allocation needs review'].includes(notification.title))) return true;
  if (notification.type === 'expense' && notification.title === 'Expense approval reminder') return true;
  if (['pmo_follow_up', 'task_reminder', 'collaboration', 'dependency_cleared'].includes(notification.type)) return true;
  return /assigned|overdue|due today|due tomorrow|blocked|paused|on hold|approved|declined|rejected|completed|escalat/i.test(notification.title || '');
}

function roleAllowsEvent(notification, recipient, project = null) {
  const rawRole = String(recipient?.role || '').toLowerCase();
  const role = rawRole === 'team member' ? 'user' : rawRole;
  if (!majorEvent(notification)) return false;
  if (role === 'access_admin') return notification.type === 'account_request';
  if (notification.type === 'account_request') return notification.title === 'Account request approved'
    || notification.title === 'Account request declined';
  if (role === 'leadership') {
    if (notification.type === 'report') return true;
    if (notification.type === 'escalation') return notification.priority === 'Critical';
    if (notification.type === 'change_request') return ['action', 'decision'].includes(notification.category);
    return ['risk', 'issue', 'budget', 'billing', 'expense', 'pmo_recovery'].includes(notification.type)
      && ['High', 'Critical'].includes(notification.priority);
  }
  if (role === 'manager' && project && project.managerId !== recipient.id && notification.type !== 'report') return false;
  if (role === 'user' && notification.type === 'report') return false;
  return ['user', 'manager', 'pmo'].includes(role);
}

module.exports = { majorEvent, roleAllowsEvent };
