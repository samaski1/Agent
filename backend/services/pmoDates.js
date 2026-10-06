const DAY = 86400000;
function dateKey(value = new Date(), timezone = 'Asia/Kolkata') {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  const get = type => parts.find(p => p.type === type).value;
  return get('year') + '-' + get('month') + '-' + get('day');
}
function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}
function addDays(value, count) { return new Date(Date.parse(value) + count * DAY).toISOString().slice(0, 10); }
function daysBetween(start, end) { return Math.round((Date.parse(end) - Date.parse(start)) / DAY); }
function weekStart(now, timezone) {
  const key = dateKey(now, timezone);
  return addDays(key, -((new Date(key).getUTCDay() + 6) % 7));
}
const complete = status => ['completed', 'done', 'cancelled', 'archived'].includes(String(status || '').toLowerCase());
module.exports = { DAY, dateKey, validDate, addDays, daysBetween, weekStart, complete };
