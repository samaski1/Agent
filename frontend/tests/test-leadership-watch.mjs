import assert from 'node:assert/strict';
import { groupWatchProjects } from '../src/pages/leadershipWatch.js';

const repeated = Array.from({ length: 20 }, (_, index) => ({
  key: `high-${index}`, projectId: 'project-a', projectName: 'Alpha',
  severity: 'High', type: 'escalation', href: `/escalations?item=${index}`,
}));
const critical = { key: 'critical', projectId: 'project-b', projectName: 'Beta', severity: 'Critical', type: 'escalation', href: '/escalations?item=critical' };
const medium = { key: 'medium', projectId: 'project-c', projectName: 'Charlie', severity: 'Medium', type: 'delivery', href: '/projects/project-c' };
const grouped = groupWatchProjects([...repeated, medium, critical]);

assert.equal(grouped.length, 3, 'count projects rather than exception rows');
assert.equal(grouped[0].projectId, 'project-b', 'Critical project ranks before projects with only High exceptions');
assert.equal(grouped[0].primary.key, 'critical');
assert.equal(grouped[1].items.length, 20, 'keep every individual exception and deep link available');
assert.deepEqual(grouped[1].items.map(item => item.href), repeated.map(item => item.href));
assert.equal(grouped[2].projectId, 'project-c');

const mixed = groupWatchProjects([
  { key: 'low', projectId: 'same', projectName: 'Same', severity: 'Low' },
  { key: 'critical-two', projectId: 'same', projectName: 'Same', severity: 'critical' },
]);
assert.equal(mixed[0].primary.key, 'critical-two', 'highest severity is the visible project exception');
assert.deepEqual(groupWatchProjects(), []);
console.log('Leadership watch grouping checks passed.');
