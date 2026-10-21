import { test } from 'node:test';
import assert from 'node:assert/strict';
import { displayFilterDate, monthGrid, setRangeBound, shiftDayKey, shiftMonthKey } from './notificationCalendar.js';

test('month navigation and calendar cells handle year and leap-day boundaries', () => {
  assert.equal(shiftMonthKey('2026-12', 1), '2027-01');
  assert.equal(shiftMonthKey('2026-01', -1), '2025-12');
  assert.equal(shiftDayKey('2024-02-28', 1), '2024-02-29');
  assert.equal(shiftDayKey('2024-02-29', 1), '2024-03-01');
  const leap = monthGrid('2024-02');
  assert.equal(leap.length, 35);
  assert.equal(leap.filter(Boolean).length, 29);
  assert.equal(leap[3], '2024-02-01');
  assert.equal(monthGrid('2025-02').filter(Boolean).length, 28);
});

test('changing either range boundary never leaves an inverted date range', () => {
  assert.deepEqual(setRangeBound({ from: '2026-10-01', to: '2026-10-10' }, 'from', '2026-10-12'), { from: '2026-10-12', to: '' });
  assert.deepEqual(setRangeBound({ from: '2026-10-01', to: '2026-10-10' }, 'to', '2026-09-30'), { from: '', to: '2026-09-30' });
  assert.deepEqual(setRangeBound({ from: '2026-10-01', to: '2026-10-10' }, 'from', ''), { from: '', to: '2026-10-10' });
  assert.equal(displayFilterDate('2026-10-21'), '21 Oct 2026');
});
