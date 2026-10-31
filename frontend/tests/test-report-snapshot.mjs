import assert from 'node:assert/strict';
import { reportWithSnapshot } from '../src/components/pmo/reportSnapshot.js';

const oldApiReport = { id: 'r1', snapshot: { workspace: { name: 'Test' } } };
assert.equal(reportWithSnapshot(oldApiReport, null, 'w1'), oldApiReport, 'An older API list can provide its own snapshot');

const summary = { id: 'r1', status: 'Draft' };
assert.equal(reportWithSnapshot(summary, null, 'w1'), null, 'A summary waits for its detail');
const detail = { workspaceId: 'w1', report: { id: 'r1', snapshot: { workspace: { name: 'Test' } } } };
assert.equal(reportWithSnapshot(summary, detail, 'w1'), detail.report, 'The selected detail is shown');
assert.equal(reportWithSnapshot({ id: 'r2' }, detail, 'w1'), null, 'A previous selection cannot appear under another report');
assert.equal(reportWithSnapshot(summary, detail, 'w2'), null, 'A previous workspace cannot leak into another workspace');
console.log('PASS: report snapshots work with both API versions and remain workspace scoped');
