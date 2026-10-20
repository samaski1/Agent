import test from 'node:test';
import assert from 'node:assert/strict';
import { dateKey, matchesNotificationDate, sortNotifications } from './notificationDates.js';

const now = new Date('2026-10-19T18:00:00.000Z'); // 19 Oct UTC, 20 Oct in Kolkata
const item = createdAt => ({ id: createdAt, createdAt });

test('Today and Yesterday use the workspace timezone at midnight', () => {
  assert.equal(dateKey(now, 'Asia/Kolkata'), '2026-10-19');
  assert.equal(matchesNotificationDate(item('2026-10-19T18:30:00Z'), 'today', {}, 'Asia/Kolkata', now), false);
  const kolkataNow = new Date('2026-10-19T19:00:00Z');
  assert.equal(matchesNotificationDate(item('2026-10-19T18:30:00Z'), 'today', {}, 'Asia/Kolkata', kolkataNow), true);
  assert.equal(matchesNotificationDate(item('2026-10-19T17:00:00Z'), 'yesterday', {}, 'Asia/Kolkata', kolkataNow), true);
  assert.equal(matchesNotificationDate(item('2026-10-19T18:30:00Z'), 'today', {}, 'UTC', kolkataNow), true);
});

test('Last 7 days and custom ranges include their date boundaries', () => {
  const today = new Date('2026-10-20T08:00:00Z');
  assert.equal(matchesNotificationDate(item('2026-10-14T00:00:00Z'), 'week', {}, 'UTC', today), true);
  assert.equal(matchesNotificationDate(item('2026-10-13T23:59:59Z'), 'week', {}, 'UTC', today), false);
  assert.equal(matchesNotificationDate(item('2026-10-20T22:00:00Z'), 'custom', { from: '2026-10-19', to: '2026-10-20' }, 'UTC', today), true);
  assert.equal(matchesNotificationDate(item('2026-10-18T22:00:00Z'), 'custom', { from: '2026-10-19', to: '2026-10-20' }, 'UTC', today), false);
  assert.equal(matchesNotificationDate(item('2026-10-19T10:00:00Z'), 'custom', {}, 'UTC', today), false);
});

test('Unknown dates remain in All and use stored creation time for sorting', () => {
  assert.equal(matchesNotificationDate({ id: 'old' }, 'all'), true);
  assert.equal(matchesNotificationDate({ id: 'old' }, 'today'), false);
  assert.deepEqual(sortNotifications([item('2026-10-18T00:00:00Z'), item('2026-10-19T00:00:00Z')]).map(record => record.createdAt), ['2026-10-19T00:00:00Z', '2026-10-18T00:00:00Z']);
});
