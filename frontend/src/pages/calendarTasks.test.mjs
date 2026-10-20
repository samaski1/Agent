import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calendarEventsByDate, calendarTaskEvents, filterCalendarTasks,
  shiftCalendarDate, startOfCalendarWeek, validCalendarDate, workspaceToday
} from './calendarTasks.js';

test('workspace today follows the workspace timezone near midnight', () => {
  const now = new Date('2026-10-18T20:00:00Z');
  assert.equal(workspaceToday('Asia/Kolkata', now), '2026-10-19');
  assert.equal(workspaceToday('America/New_York', now), '2026-10-18');
});

test('date math works across month and year boundaries without local timezone shifts', () => {
  assert.equal(shiftCalendarDate('2026-12-31', 1), '2027-01-01');
  assert.equal(startOfCalendarWeek('2026-11-01'), '2026-11-01');
  assert.equal(startOfCalendarWeek('2026-11-02'), '2026-11-01');
  assert.equal(validCalendarDate('2026-02-30'), '');
  assert.equal(validCalendarDate('2028-02-29'), '2028-02-29');
});

test('planned and due dates are distinct, with one card when both match', () => {
  const tasks = [
    { id: 'one', title: 'One', plannedWorkDate: '2026-10-19', deadline: '2026-10-19' },
    { id: 'two', title: 'Two', plannedWorkDate: '2026-10-19', deadline: '2026-10-21' },
    { id: 'three', title: 'Three' },
    { id: 'four', title: 'Four', deadline: 'bad date' }
  ];
  const events = calendarTaskEvents(tasks);
  assert.equal(events.length, 3);
  assert.deepEqual(events.filter(event => event.task.id === 'one').map(event => [event.planned, event.due]), [[true, true]]);
  assert.deepEqual(events.filter(event => event.task.id === 'two').map(event => event.date), ['2026-10-19', '2026-10-21']);
  const grouped = calendarEventsByDate(events);
  assert.equal(grouped.get('2026-10-19').length, 2);
  assert.equal(grouped.get('2026-10-21')[0].due, true);
});

test('personal and team filters keep assignments and statuses separate', () => {
  const tasks = [
    { id: 'mine', projectId: 'p1', assigneeId: 'u1', status: 'To Do' },
    { id: 'peer', projectId: 'p1', assigneeId: 'u2', status: 'Blocked' },
    { id: 'done', projectId: 'p2', assigneeId: 'u1', status: 'Completed' },
    { id: 'unassigned', projectId: 'p2', assigneeId: null, status: 'Paused' }
  ];
  assert.deepEqual(filterCalendarTasks(tasks, { userId: 'u1' }).map(task => task.id), ['mine', 'done']);
  assert.deepEqual(filterCalendarTasks(tasks, { userId: 'u1', scope: 'team', projectId: 'p1', status: 'blocked' }).map(task => task.id), ['peer']);
  assert.deepEqual(filterCalendarTasks(tasks, { userId: 'u1', scope: 'team', assigneeId: 'u2' }).map(task => task.id), ['peer']);
  assert.deepEqual(filterCalendarTasks(tasks, { userId: 'u1', status: 'active' }).map(task => task.id), ['mine']);
});
