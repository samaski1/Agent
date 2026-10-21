const pad = value => String(value).padStart(2, '0');

export function shiftMonthKey(monthKey, offset) {
  const [year, month] = monthKey.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1 + offset, 1));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}`;
}

export function shiftDayKey(dayKey, offset) {
  const date = new Date(`${dayKey}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

export function monthGrid(monthKey) {
  const [year, month] = monthKey.split('-').map(Number);
  const leading = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells = Math.ceil((leading + days) / 7) * 7;
  return Array.from({ length: cells }, (_, index) => {
    const day = index - leading + 1;
    return day > 0 && day <= days ? `${monthKey}-${pad(day)}` : null;
  });
}

export function setRangeBound(range, bound, date) {
  if (bound === 'from') return { from: date, to: range.to && date && range.to < date ? '' : range.to };
  return { from: range.from && date && range.from > date ? '' : range.from, to: date };
}

export function displayFilterDate(key) {
  if (!key) return 'Choose date';
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${key}T12:00:00Z`));
}
