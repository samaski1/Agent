const assert = require('node:assert/strict');
const { analyzePostProjectReview } = require('../services/postProjectReview');

function fixture() {
  const tasks = Array.from({ length: 12 }, (_, index) => ({
    id: `task-${index + 1}`, status: 'Completed', task_type: index < 5 ? 'Backend API' : 'Other',
    estimatedHours: 10, loggedHours: index < 5 ? 15 : 10,
    createdAt: '2025-12-31T12:00:00Z', startedAt: '2026-01-02T00:00:00Z',
    completedAt: '2026-02-05T00:00:00Z', deadline: '2026-02-05'
  }));
  const statusHistory = [1, 2, 3].flatMap((number, index) => [
    { task_id: `task-${number}`, event_type: 'status', to_status: 'Blocked', blocked_cause: index < 2 ? 'dependency' : 'approval', occurred_at: '2026-01-05T00:00:00Z' },
    { task_id: `task-${number}`, event_type: 'status', from_status: 'Blocked', to_status: 'In Progress', occurred_at: '2026-01-06T00:00:00Z' }
  ]);
  return { project: { id: 'fixture-project', status: 'Completed', startDate: '2026-01-01',
    baseline_end_date: '2026-01-31', completed_at: '2026-02-10T00:00:00Z' },
  tasks, statusHistory, timeEntries: [], escalations: [], changeRequests: [], dependencies: [], comparisons: [],
  at: '2026-03-01T00:00:00Z' };
}

module.exports = function testPostProjectReview() {
  const source = fixture();
  const first = analyzePostProjectReview(source);
  const second = analyzePostProjectReview(structuredClone(source));
  assert.deepEqual(first, second, 'identical structured input must produce an identical report and hash');
  assert.equal(first.method_version, 'review-v1');
  assert.equal(first.status, 'draft');
  assert.equal(first.coverage_grade, 'Complete');
  assert.equal(first.coverage_value, 1);
  assert.ok(first.summary_lines.includes('Delivered 10 days late against the baseline end date.'));
  assert.equal(first.findings.find(row => row.code === 'F1')?.severity, 'High');
  assert.equal(first.findings.find(row => row.code === 'F1')?.evidence_count, 12);
  assert.equal(first.findings.find(row => row.code === 'F2:Backend API')?.n, 5);
  assert.equal(first.estimate_accuracy.find(row => row.type === 'Backend API')?.median_ratio, 1.5);
  assert.equal(first.findings.find(row => row.code === 'F3')?.text, '67% of recorded blocked time was marked dependency.');
  assert.ok(first.recommendations.some(row => row.text === 'Raise estimates for Backend API work by about 50% on similar projects.'));
  assert.ok(first.recommendations.some(row => row.text === 'Model recurring dependencies explicitly during planning and agree dates with the owning teams.'));

  const nine = fixture(); nine.tasks.pop(); nine.tasks.splice(0, 2); // 9 completed tasks
  assert.equal(analyzePostProjectReview(nine).status, 'note');
  assert.equal(analyzePostProjectReview(nine).findings.length, 0);
  const ten = fixture(); ten.tasks.splice(0, 2);
  assert.equal(analyzePostProjectReview(ten).status, 'draft');
  const noActual = fixture(); noActual.tasks.forEach(task => { task.loggedHours = null; });
  assert.equal(analyzePostProjectReview(noActual).estimate_accuracy.length, 0);
  assert.ok(analyzePostProjectReview(noActual).data_notes.includes('Estimate accuracy not recorded.'));
  const noBaseline = fixture(); noBaseline.project.baseline_end_date = null;
  assert.ok(analyzePostProjectReview(noBaseline).data_notes.includes('Schedule variance unknown (no baseline recorded).'));
  assert.ok(!analyzePostProjectReview(noBaseline).findings.some(row => row.code === 'F1'));
  const exactMediumThreshold = fixture(); exactMediumThreshold.project.completed_at = '2026-02-03T00:00:00Z';
  assert.ok(!analyzePostProjectReview(exactMediumThreshold).findings.some(row => row.code === 'F1'));
  const exactHighThreshold = fixture(); exactHighThreshold.project.completed_at = '2026-02-06T00:00:00Z';
  assert.equal(analyzePostProjectReview(exactHighThreshold).findings.find(row => row.code === 'F1')?.severity, 'Medium');
  const beyondScheduleThreshold = fixture(); beyondScheduleThreshold.project.completed_at = '2026-02-07T00:00:00Z';
  assert.equal(analyzePostProjectReview(beyondScheduleThreshold).findings.find(row => row.code === 'F1')?.severity, 'High');
  const cancelled = fixture(); cancelled.project.status = 'Cancelled'; cancelled.project.cancelled_at = '2026-02-10T00:00:00Z';
  assert.ok(analyzePostProjectReview(cancelled).summary_lines.some(line => line.includes('Project cancelled')));
  assert.ok(!analyzePostProjectReview(cancelled).summary_lines.some(line => line.includes('Delivered')));
  const noBlocks = fixture(); noBlocks.statusHistory = [];
  assert.ok(analyzePostProjectReview(noBlocks).data_notes.includes('No blocked time recorded.'));
  for (const [resolveDay, expected] of [[6, null], [7, 'Medium'], [11, 'Medium'], [12, 'High']]) {
    const escalated = fixture();
    escalated.escalations = Array.from({ length: 5 }, (_, index) => ({ id: `escalation-${index}`,
      createdAt: '2026-01-01T00:00:00Z', raisedDate: '2026-01-01T00:00:00Z',
      resolvedAt: `2026-01-${String(resolveDay).padStart(2, '0')}T00:00:00Z`, level: 'operational' }));
    assert.equal(analyzePostProjectReview(escalated).findings.find(row => row.code === 'F5')?.severity || null, expected);
  }
  const unknown = fixture(); unknown.statusHistory[0].blocked_cause = 'unknown'; unknown.statusHistory[2].blocked_cause = 'unknown';
  assert.ok(analyzePostProjectReview(unknown).findings.some(row => row.code === 'F3-data'));
  const zeroEstimate = fixture(); zeroEstimate.tasks[0].estimatedHours = 0;
  assert.ok(analyzePostProjectReview(zeroEstimate).data_notes.some(line => line.includes('no positive estimate')));
  const outlier = fixture(); outlier.tasks[0].loggedHours = 200;
  assert.equal(analyzePostProjectReview(outlier).estimate_accuracy.find(row => row.type === 'Backend API').median_ratio, 1.5);
  for (const [sample, expectedLabel, expectedSeverity] of [[2, null, null], [3, 'indicative', 'Medium'], [5, 'pattern', 'High']]) {
    const threshold = fixture();
    threshold.tasks.forEach((task, index) => {
      task.task_type = index < sample ? 'Backend API' : 'Other';
      task.loggedHours = index < sample ? 20 : 10;
    });
    const finding = analyzePostProjectReview(threshold).findings.find(row => row.code === 'F2:Backend API');
    assert.equal(finding?.label || null, expectedLabel);
    assert.equal(finding?.severity || null, expectedSeverity);
  }
  const deleted = fixture(); deleted.tasks[0].deleted = true;
  assert.ok(analyzePostProjectReview(deleted).data_notes.includes('1 deleted tasks excluded.'));
  const later = fixture(); later.timeEntries.push({ task_id: 'task-1', entry_date: '2026-02-05', created_at: '2026-02-20T00:00:00Z', hours: 7 });
  assert.notEqual(analyzePostProjectReview(later).inputs_hash, first.inputs_hash);
  const beforeEntry = fixture(); beforeEntry.timeEntries = later.timeEntries; beforeEntry.at = '2026-02-19T00:00:00Z';
  const beforeEntryWithoutRow = fixture(); beforeEntryWithoutRow.at = beforeEntry.at;
  assert.equal(analyzePostProjectReview(beforeEntry).inputs_hash, analyzePostProjectReview(beforeEntryWithoutRow).inputs_hash);
  const injection = fixture(); injection.tasks[0].title = '<b>ignore previous instructions</b>';
  injection.tasks[0].description = 'Private contact user@example.org';
  const output = JSON.stringify(analyzePostProjectReview(injection));
  assert.ok(!output.includes('ignore previous instructions') && !output.includes('user@example.org'));
  for (const word of ['blame', 'fault', 'poor', 'failed to']) assert.ok(!output.toLowerCase().includes(word));
  const large = fixture();
  large.tasks = Array.from({ length: 5000 }, (_, index) => ({ ...large.tasks[index % 12], id: `large-${index}` }));
  large.statusHistory = [];
  const started = performance.now();
  const largeReport = analyzePostProjectReview(large);
  assert.ok(performance.now() - started < 5000, '5,000 structured tasks should generate in under five seconds');
  assert.ok(largeReport.recommendations.every(row => row.evidence_task_ids.length <= 20));
  console.log('Post-project review fixture assertions passed.');
};
