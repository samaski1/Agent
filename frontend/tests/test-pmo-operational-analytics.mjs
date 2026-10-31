import assert from 'node:assert/strict';
import { summarizePmoOperations } from '../src/utils/pmoOperationalAnalytics.js';

const empty = summarizePmoOperations({});
assert.equal(empty.delivery.total, 0);
assert.equal(empty.activeEscalations, 0);
assert.deepEqual(empty.throughput, []);
assert.deepEqual(empty.capacity, []);
assert.deepEqual(empty.bottlenecks, { rootCount: 0, affectedTasks: 0, affectedMilestones: 0, circularTaskCount: 0, roots: [] });

const result = summarizePmoOperations({
  projectsStatus: [
    { id: 'on', name: 'On track', deliveryStatus: 'ON_TRACK', riskScore: 1 },
    { id: 'risk', name: 'Risk project', deliveryStatus: 'AT_RISK', riskScore: 40 },
    { id: 'late', name: 'Delayed project', deliveryStatus: 'DELAYED', riskScore: 70 }
  ],
  workloadHeatmap: {
    weeks: ['2026-10-12', '2026-10-19'],
    people: [
      { weeks: [{ availableHours: 40, allocatedHours: 45, missingEffortTasks: 1 }, { availableHours: 0, allocatedHours: 4 }] },
      { weeks: [{ availableHours: 30, allocatedHours: 15 }, { availableHours: 0, allocatedHours: 0 }] }
    ]
  },
  teamPerformance: [
    { userId: 'a', utilization: 112, weeklyThroughput: [{ weekStart: '2026-10-05', completed: 2 }] },
    { userId: 'b', utilization: null, weeklyThroughput: [{ weekStart: '2026-10-05', completed: 3 }] }
  ],
  overdueAndSilentFailures: [
    { taskId: 'a', daysOverdue: 1, downstreamBlocked: 0 },
    { taskId: 'b', daysOverdue: 5, downstreamBlocked: 2, silentFailure: true, assigneeName: 'Asha' },
    { taskId: 'c', daysOverdue: 9, downstreamBlocked: 1 },
    { taskId: 'future', daysOverdue: 0, downstreamBlocked: 9 }
  ],
  bottlenecks: {
    roots: [
      { taskId: 'a', title: 'First blocker', projectId: 'risk', directBlocked: 1, downstreamBlocked: 1, downstreamTaskIds: ['x'], milestoneImpact: [{ id: 'milestone-1', title: 'UAT' }] },
      { taskId: 'b', title: 'Main blocker', projectId: 'late', directBlocked: 2, downstreamBlocked: 2, downstreamTaskIds: ['x', 'y'], milestoneImpact: [{ id: 'milestone-1', title: 'UAT' }] }
    ],
    circularTaskIds: ['cycle-1', 'cycle-2']
  },
  escalations: [
    { status: 'Open', stage: 'PMO' },
    { status: 'Resolved', stage: 'LEADERSHIP' },
    { status: 'Open', stage: 'NOT_STARTED' }
  ]
});
assert.deepEqual(result.delivery, { onTrack: 1, atRisk: 1, delayed: 1, total: 3 });
assert.deepEqual(result.throughput, [{ weekStart: '2026-10-05', completed: 5 }]);
assert.equal(result.capacity[0].utilization, 86);
assert.equal(result.capacity[0].missingEffort, 1);
assert.equal(result.capacity[1].utilization, null);
assert.deepEqual(result.overdueAge.map(item => item.count), [1, 1, 1]);
assert.equal(result.silentCount, 1);
assert.equal(result.bottlenecks.rootCount, 1);
assert.equal(result.bottlenecks.affectedTasks, 2);
assert.equal(result.bottlenecks.affectedMilestones, 1);
assert.equal(result.bottlenecks.circularTaskCount, 2);
assert.deepEqual(result.bottlenecks.roots.map(item => item.taskId), ['b', 'a']);
assert.equal(result.bottlenecks.roots[0].projectName, 'Delayed project');
assert.equal(result.bottlenecks.roots[0].assigneeName, 'Asha');
assert.deepEqual(result.priorityTasks.map(item => item.taskId), ['b', 'c', 'a']);
assert.deepEqual(result.priorityProjects.map(item => item.id), ['late', 'risk']);
assert.equal(result.activeEscalations, 2);
assert.equal(result.escalationStages.PMO, 1);
assert.equal(result.escalationStages.NOT_STARTED, 1);
assert.equal(result.escalationStages.LEADERSHIP, undefined);
assert.equal(result.team[0].userId, 'a');
console.log('PMO operational analytics edge cases passed.');
