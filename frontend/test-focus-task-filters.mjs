import assert from 'node:assert/strict';
import { filterFocusTasks, monthDays, shiftDateKey, shiftMonth, taskDeadline } from './src/components/daily/focusTaskDates.js';

const today = '2026-10-15';
const tasks = [
  { id: 'overdue', projectId: 'a', deadline: '2026-10-14', status: 'To Do' },
  { id: 'today', projectId: 'a', due_date: today, deadline: '2026-10-20', status: 'In Progress' },
  { id: 'tomorrow', projectId: 'b', deadline: '2026-10-16', status: 'Blocked' },
  { id: 'upcoming', projectId: 'a', deadline: '2026-10-17', status: 'To Do' },
  { id: 'completed', projectId: 'a', deadline: today, status: 'Completed' },
  { id: 'undated', projectId: 'a', status: 'To Do' },
];
const ids = (period, project = 'all') => filterFocusTasks(tasks, project, period, today).map(task => task.id);

assert.deepEqual(ids('today'), ['today']);
assert.deepEqual(ids('tomorrow'), ['tomorrow']);
assert.deepEqual(ids('overdue'), ['overdue']);
assert.deepEqual(ids('upcoming'), ['upcoming']);
assert.deepEqual(ids('pending'), ['overdue', 'today', 'tomorrow', 'upcoming', 'undated']);
assert.deepEqual(ids('tomorrow', 'a'), []);
assert.equal(ids('all').length, tasks.length);
assert.equal(taskDeadline(tasks[1]), today, 'working due date takes precedence over baseline deadline');
assert.equal(taskDeadline({ due_date: '2026-02-30' }), '', 'invalid dates do not appear on the calendar');
assert.equal(taskDeadline({ due_date: '2026-02-30', deadline: today }), today, 'invalid revised dates fall back to the deadline');
assert.equal(shiftDateKey('2026-12-31', 1), '2027-01-01');
assert.equal(shiftMonth('2026-12', 1), '2027-01');
assert.equal(monthDays('2026-10').filter(Boolean).length, 31);
assert.equal(monthDays('2026-10')[0], null, 'calendar starts on Monday');
console.log('PASS: focus task period, project, due date, and calendar edge cases');
