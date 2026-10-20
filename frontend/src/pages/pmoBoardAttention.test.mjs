import assert from 'node:assert/strict';
import test from 'node:test';
import { pmoBoardAttention } from './pmoBoardAttention.js';

test('PMO queue counts active work and sorts overdue before other attention items', () => {
  const tasks = [
    { id: 'soon', title: 'Due soon', projectId: 'p1', assigneeId: 'u1', status: 'To Do', deadline: '2026-10-21' },
    { id: 'late', title: 'Overdue', projectId: 'p1', assigneeId: 'u1', status: 'In Progress', deadline: '2026-10-18' },
    { id: 'blocked', title: 'Blocked', projectId: 'p1', assigneeId: 'u1', status: 'Blocked' },
    { id: 'dependent', title: 'Waiting', projectId: 'p1', assigneeId: 'u1', status: 'To Do' },
    { id: 'unassigned', title: 'Needs owner', projectId: 'p1', assigneeId: null, status: 'To Do' },
    { id: 'today', title: 'Due today', projectId: 'p1', assigneeId: 'u1', status: 'To Do', due_date: '2026-10-19' },
    { id: 'done', title: 'Completed', projectId: 'p1', assigneeId: null, status: 'Completed', deadline: '2026-10-01' },
    { id: 'rejected', title: 'Rejected', projectId: 'p1', assigneeId: null, status: 'To Do', approvalStatus: 'Rejected' },
    { id: 'other', title: 'Other project', projectId: 'p2', assigneeId: null, status: 'To Do', deadline: '2026-10-01' }
  ];
  const result = pmoBoardAttention(tasks, '2026-10-19', { projectId: 'p1', blockedTaskIds: new Set(['dependent']) });
  assert.deepEqual(result.counts, { overdue: 1, blocked: 2, unassigned: 1, dueSoon: 2, today: 1 });
  assert.equal(result.queue[0].task.id, 'late');
  assert.equal(result.queue.some(item => item.task.id === 'done' || item.task.id === 'rejected' || item.task.id === 'other'), false);
});

test('today includes planned work and excludes completed or rejected tasks', () => {
  const tasks = [
    { id: 'planned', title: 'Planned today', projectId: 'p1', assigneeId: 'u1', status: 'To Do', plannedWorkDate: '2026-10-19' },
    { id: 'done', title: 'Done today', projectId: 'p1', assigneeId: 'u1', status: 'Completed', deadline: '2026-10-19' },
    { id: 'rejected', title: 'Rejected today', projectId: 'p1', assigneeId: 'u1', status: 'To Do', approvalStatus: 'Rejected', plannedWorkDate: '2026-10-19' }
  ];
  const result = pmoBoardAttention(tasks, '2026-10-19');
  assert.equal(result.counts.today, 1);
  assert.equal(result.queue.length, 1);
  assert.equal(result.queue[0].task.id, 'planned');
});

test('personal attention excludes teammates and unassigned work', () => {
  const tasks = [
    { id: 'mine', title: 'My overdue task', projectId: 'p1', assigneeId: 'u1', status: 'To Do', deadline: '2026-10-18' },
    { id: 'teammate', title: 'Their overdue task', projectId: 'p1', assigneeId: 'u2', status: 'To Do', deadline: '2026-10-18' },
    { id: 'unassigned', title: 'Unassigned task', projectId: 'p1', assigneeId: null, status: 'To Do', deadline: '2026-10-18' }
  ];
  const mine = pmoBoardAttention(tasks, '2026-10-19', { assigneeId: 'u1' });
  const team = pmoBoardAttention(tasks, '2026-10-19');
  assert.equal(mine.counts.overdue, 1);
  assert.equal(mine.counts.unassigned, 0);
  assert.deepEqual(mine.queue.map(item => item.task.id), ['mine']);
  assert.equal(team.counts.overdue, 3);
  assert.equal(team.counts.unassigned, 1);
});
