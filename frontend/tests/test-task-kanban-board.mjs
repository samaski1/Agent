import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { createServer } from 'vite';
import { taskBoardColumns, taskBoardStage } from '../src/utils/taskBoardStage.js';
import { matchesTaskDateFilter, taskViewDefaults } from '../src/utils/taskDateFilter.js';

assert.deepEqual(taskBoardColumns.map(column => column.label), ['Backlog', 'Planned / To Do', 'In Progress', 'In Review', 'Done']);
assert.equal(taskBoardStage({ status: 'Blocked', progress: 42 }), 'In Progress');
assert.equal(taskBoardStage({ status: 'Paused', progress: 0 }), 'To Do');
assert.equal(taskBoardStage({ status: 'On Hold', startedAt: '2026-10-19T08:00:00Z' }), 'In Progress');
assert.equal(taskBoardStage({ status: 'Review' }), 'Review');
assert.equal(taskBoardStage({ status: 'Completed' }), 'Completed');
assert.deepEqual(taskViewDefaults('manager'), { scope: 'team', date: 'all', view: 'board' });
assert.deepEqual(taskViewDefaults('pmo'), { scope: 'team', date: 'all', view: 'board' });
assert.deepEqual(taskViewDefaults('leadership'), { scope: 'team', date: 'all', view: 'board' });
assert.deepEqual(taskViewDefaults('user'), { scope: 'mine', date: 'pending', view: 'board' });

const completed = { id: 'done', status: 'Completed', deadline: '2026-10-19' };
const inProgress = { ...completed, status: 'In Progress' };
assert.equal(matchesTaskDateFilter(inProgress, 'pending', '2026-10-20'), true);
assert.equal(matchesTaskDateFilter(completed, 'pending', '2026-10-20'), false);
assert.equal(matchesTaskDateFilter(completed, 'overdue', '2026-10-20'), false);
assert.equal(matchesTaskDateFilter(completed, 'all', '2026-10-20'), true);
assert.equal(matchesTaskDateFilter({ ...inProgress, status: 'Blocked' }, 'blocked', '2026-10-20'), true);
assert.equal(matchesTaskDateFilter({ ...inProgress, status: 'Review' }, 'blocked', '2026-10-20'), false);

const vite = await createServer({ cacheDir: 'node_modules/.vite-tests/task-kanban', server: { middlewareMode: true } });

try {
  const { default: TaskKanbanBoard } = await vite.ssrLoadModule('/src/components/TaskKanbanBoard.jsx');
  const task = {
    id: 't1', projectId: 'p1', assigneeId: 'u1', title: 'Repair payment reconciliation',
    status: 'Blocked', priority: 'Critical', progress: 42, deadline: '2026-10-19',
  };
  const html = renderToString(createElement(TaskKanbanBoard, {
    columns: taskBoardColumns,
    tasks: [task, { ...task, id: 't2', title: 'Await PMO decision', status: 'Paused', progress: 0 }, { ...task, id: 't3', title: 'Finished reconciliation', status: 'Completed', progress: 100 }],
    projects: new Map([['p1', { name: 'Payments', code: 'PAY' }]]),
    users: new Map([['u1', { name: 'Sam Maski' }]]),
    blockerByTask: new Map([['t1', [{ title: 'Finish gateway API' }]]]),
    canDragTask: () => true,
    isOverdue: () => true,
    delayActionFor: () => 'propose',
    onOpenTask: () => {},
    onDelayReport: () => {},
    onMoveTask: () => {},
  }));

  for (const label of ['Backlog', 'Planned / To Do', 'In Progress', 'In Review', 'Done', 'Blocked', 'Paused', 'Repair payment reconciliation', 'Await PMO decision', 'Finished reconciliation', 'PAY', 'Sam Maski', 'Finish gateway API', 'Critical', '42%', '19 Oct 26', 'Propose new date']) {
    assert.ok(html.includes(label), `Board should show ${label}`);
  }
  assert.ok(html.includes('Drop tasks here'), 'Empty statuses remain visible as drop targets');
  assert.equal((html.match(/data-kanban-status=/g) || []).length, 5, 'Board renders only the five requested columns');
  for (const status of ['Blocked', 'Paused', 'On Hold']) {
    assert.ok(!html.includes(`data-kanban-status="${status}"`), `${status} is not a separate column`);
  }
  assert.ok(html.includes('Open task: Repair payment reconciliation'), 'Card retains an accessible detail action');
  assert.ok(html.includes('Planned / To Do: 1 tasks'), 'Paused work remains visible in the planned lane');
  assert.ok(html.includes('In Progress: 1 tasks'), 'Blocked work remains visible in the active lane');
  assert.ok(html.includes('Done: 1 tasks'), 'Completed work remains visible in the Done lane');
  console.log('Task Kanban board rendering passed.');
} finally {
  await vite.close();
}
