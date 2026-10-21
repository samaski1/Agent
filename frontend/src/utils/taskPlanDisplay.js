export function plannedDateLabel(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return value || '';
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) return value;
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC'
  }).format(date);
}

export function plannedTimeLabel(value, timezone) {
  if (!/^\d{2}:\d{2}$/.test(String(value || ''))) return value || '';
  const [hour, minute] = value.split(':').map(Number);
  if (hour > 23 || minute > 59) return value;
  const suffix = hour < 12 ? 'AM' : 'PM';
  const zone = timezone === 'Asia/Kolkata' ? 'IST' : timezone || '';
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${suffix}${zone ? ` ${zone}` : ''}`;
}
