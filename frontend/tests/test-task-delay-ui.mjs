import assert from 'node:assert/strict';
import { taskDelayAction, taskDueDate } from '../src/utils/taskDelay.js';

const today = '2026-10-15';
const task = { id: 't1', assigneeId: 'owner', status: 'To Do', deadline: '2026-10-14' };
assert.equal(taskDelayAction(task, 'owner', today), 'propose', 'overdue To Do task');
assert.equal(taskDelayAction({ ...task, status: 'In Progress' }, 'owner', today), 'propose', 'overdue task in progress');
assert.equal(taskDelayAction(task, 'manager', today), null, 'other users cannot propose for the owner');
assert.equal(taskDelayAction({ ...task, deadline: today }, 'owner', today), null, 'due today is not overdue');
assert.equal(taskDelayAction({ ...task, deadline: '2026-10-16' }, 'owner', today), null, 'future task');
assert.equal(taskDelayAction({ ...task, status: 'Completed' }, 'owner', today), null, 'completed task');
assert.equal(taskDelayAction({ ...task, approvalStatus: 'Rejected' }, 'owner', today), null, 'rejected task');
assert.equal(taskDelayAction({ ...task, deadline: null }, 'owner', today), null, 'task without deadline');
assert.equal(taskDelayAction(task, 'owner', today, { status: 'More Info Requested' }), 'reply', 'open report needs a reply');
assert.equal(taskDelayAction(task, 'owner', today, { status: 'Open' }), 'view', 'duplicate request is not offered');
assert.equal(taskDueDate({ due_date: '2026-10-20', deadline: task.deadline }), '2026-10-20', 'revised working date wins');
assert.equal(taskDueDate({ due_date: '2026-02-30', deadline: task.deadline }), task.deadline, 'invalid revised date falls back');
console.log('PASS: date request availability and working deadline edge cases');
