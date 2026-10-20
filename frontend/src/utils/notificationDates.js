const DAY = 86400000;

export const DATE_FILTERS = [
  ['all', 'All dates'],
  ['today', 'Today'],
  ['yesterday', 'Yesterday'],
  ['week', 'Last 7 days'],
  ['custom', 'Custom range']
];

export function notificationInstant(notification) {
  for (const value of [notification?.createdAt, notification?.timestamp]) {
    if (!value) continue;
    const instant = new Date(value);
    if (Number.isFinite(instant.getTime())) return instant;
  }
  return null;
}

export function dateKey(value, timeZone = 'Asia/Kolkata') {
  if (value == null) return null;
  const instant = new Date(value);
  if (!Number.isFinite(instant.getTime())) return null;
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(instant);
    const get = part => parts.find(item => item.type === part)?.value;
    return `${get('year')}-${get('month')}-${get('day')}`;
  } catch { return null; }
}

function addDays(key, amount) {
  return new Date(Date.parse(`${key}T12:00:00Z`) + amount * DAY).toISOString().slice(0, 10);
}

export function matchesNotificationDate(notification, filter, { from = '', to = '' } = {}, timeZone = 'Asia/Kolkata', now = new Date()) {
  if (filter === 'all') return true;
  const key = dateKey(notificationInstant(notification), timeZone);
  const today = dateKey(now, timeZone);
  if (!key || !today) return false;
  if (filter === 'today') return key === today;
  if (filter === 'yesterday') return key === addDays(today, -1);
  if (filter === 'week') return key >= addDays(today, -6) && key <= today;
  if (filter === 'custom') return (!from || key >= from) && (!to || key <= to) && Boolean(from || to);
  return true;
}

export function formatNotificationTime(notification, timeZone = 'Asia/Kolkata', withDate = false) {
  const instant = notificationInstant(notification);
  if (!instant) return 'Date unavailable';
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone,
      ...(withDate ? { day: 'numeric', month: 'short', year: 'numeric' } : {}),
      hour: '2-digit', minute: '2-digit'
    }).format(instant);
  } catch { return 'Date unavailable'; }
}

export function sortNotifications(records = []) {
  return [...records].sort((left, right) =>
    (notificationInstant(right)?.getTime() || 0) - (notificationInstant(left)?.getTime() || 0)
  );
}
