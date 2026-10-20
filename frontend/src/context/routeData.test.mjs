import assert from 'node:assert/strict';
import test from 'node:test';
import { routeExtraEndpoint, routeExtraKeys } from './routeData.js';

test('ordinary navigation does not request page-only data', () => {
  assert.deepEqual(routeExtraKeys('/tasks'), []);
  assert.deepEqual(routeExtraKeys('/reports'), []);
});

test('special pages request only their required resources', () => {
  assert.deepEqual(routeExtraKeys('/audit-log'), ['auditLog']);
  assert.deepEqual(routeExtraKeys('/knowledge-base'), ['knowledgeBase']);
  assert.deepEqual(routeExtraKeys('/calendar'), ['meetings']);
  assert.deepEqual(routeExtraKeys('/daily-plan'), ['meetings', 'dailyPlanItems', 'activityRequests']);
  assert.deepEqual(routeExtraKeys('/activity-requests'), ['meetings', 'dailyPlanItems', 'activityRequests']);
  assert.equal(routeExtraKeys('/agent').length, 11);
});

test('workspace-scoped resources keep their workspace filter', () => {
  assert.equal(routeExtraEndpoint('activityFeed', 'ws / 1'), '/activity-feed?workspaceId=ws%20%2F%201');
  assert.equal(routeExtraEndpoint('documents', 'ws-1'), '/documents?workspaceId=ws-1');
  assert.equal(routeExtraEndpoint('meetings', 'ws-1'), '/meetings');
});
