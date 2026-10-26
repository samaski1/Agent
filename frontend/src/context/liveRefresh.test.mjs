import assert from 'node:assert/strict';
import test from 'node:test';
import { liveRefreshPlan } from './liveRefresh.js';

test('task writes refresh task-related state without a whole workspace reload', () => {
  assert.deepEqual(liveRefreshPlan(['tasks'], '/tasks', 'ws 1'), [
    { key: 'tasks', endpoint: '/tasks?workspaceId=ws%201' },
    { key: 'dependencies', endpoint: '/dependencies?workspaceId=ws%201' },
    { key: 'taskCompletionHistory', endpoint: '/task-history?workspaceId=ws%201' }
  ]);
});

test('concurrent task and dependency revisions fetch each collection once', () => {
  assert.equal(liveRefreshPlan(['tasks', 'dependencies'], '/tasks', 'ws').filter(item => item.key === 'dependencies').length, 1);
});

test('page-only data stays page-only and unknown writes use the full refresh', () => {
  assert.deepEqual(liveRefreshPlan(['meetings'], '/tasks', 'ws'), []);
  assert.deepEqual(liveRefreshPlan(['meetings'], '/calendar', 'ws'), [{ key: 'meetings', endpoint: '/meetings' }]);
  assert.equal(liveRefreshPlan(['workspaces'], '/tasks', 'ws'), null);
  assert.equal(liveRefreshPlan([], '/tasks', 'ws'), null);
});

test('change approval updates its project and task views', () => {
  assert.deepEqual(liveRefreshPlan(['change-requests'], '/governance', 'ws', 'manager').map(item => item.key), ['changeRequests', 'projects', 'tasks']);
  assert.deepEqual(liveRefreshPlan(['change-requests'], '/overview', 'ws', 'user').map(item => item.key), ['projects', 'tasks']);
});

test('date approvals refresh tasks, while expenses retain the full refresh for budget effects', () => {
  assert.deepEqual(liveRefreshPlan(['task-delay-reports'], '/tasks', 'ws', 'pmo').map(item => item.key), ['tasks', 'changeRequests']);
  assert.deepEqual(liveRefreshPlan(['task-delay-reports'], '/tasks', 'ws', 'user').map(item => item.key), ['tasks']);
  assert.equal(liveRefreshPlan(['expenses'], '/expenses', 'ws'), null);
});

test('audit view includes its live audit log after a task write', () => {
  assert.deepEqual(liveRefreshPlan(['tasks'], '/audit-log', 'ws').map(item => item.key), ['tasks', 'dependencies', 'taskCompletionHistory', 'auditLog']);
});
