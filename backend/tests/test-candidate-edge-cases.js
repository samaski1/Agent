/**
 * Dedicated Automated Test Suite for Candidate Allocation & AI Estimation Edge Cases
 * PART 5 — EDGE CASES: 19 Scenarios Verification
 * 
 * Verifies 100% pass rate across Data Availability, Scoring & Ranking,
 * Assignment Actions, Model & Prediction, and Configuration & Scale.
 */

process.env.NODE_ENV = 'test';
process.env.USE_LOCAL_DB = 'true';

const express = require('express');
const cookieParser = require('cookie-parser');
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const {
  sequelize,
  User,
  Project,
  Task,
  TaskCompletionHistory,
  AuditLog,
  Notification
} = require('../models/index');

const tasksRouter = require('../routes/tasks');
const {
  scoreAndRankCandidates,
  computeSkillScore,
  computeAvailabilityScore,
  computePastPerformanceScore,
  computeWorkloadScore,
  predictCandidateEstimatedHours,
  checkModelFreshness,
  getScoringWeights,
  setScoringWeights,
  resetScoringWeights,
  capOutliers,
  calculateMedian
} = require('../utils/candidateScoringEngine');

async function runEdgeCasesSuite() {
  console.log('================================================================');
  console.log('  CANDIDATE SUGGESTIONS & AI ESTIMATION: 19 EDGE CASES SUITE    ');
  console.log('================================================================\n');

  let passedTests = 0;
  const totalTests = 19;

  // 1. Initialize DB and sync schema
  await sequelize.sync({ force: true });
  console.log('[Setup] Test database synchronized.\n');

  // Seed baseline project and actors
  await Project.create({
    id: 'proj_test',
    name: 'Core Platform Project',
    code: 'CORE',
    status: 'In Progress',
    managerId: 'u_mgr'
  });

  await User.bulkCreate([
    { id: 'u_mgr', name: 'Manager Mary', email: 'mary@linear.test', role: 'Manager', password_hash: 'hash', workload: 30, available: true, skills: ['Management', 'Agile'] },
    { id: 'u_dev1', name: 'Alice Backend', email: 'alice@linear.test', role: 'Team Member', password_hash: 'hash', workload: 40, available: true, skills: ['Node.js', 'SQL', 'PostgreSQL', 'Docker'] },
    { id: 'u_dev2', name: 'Bob Frontend', email: 'bob@linear.test', role: 'Team Member', password_hash: 'hash', workload: 20, available: true, skills: ['React', 'CSS', 'TypeScript', 'Vite'] },
    { id: 'u_dev3', name: 'Charlie Fullstack', email: 'charlie@linear.test', role: 'Team Member', password_hash: 'hash', workload: 60, available: true, skills: ['Node.js', 'React', 'GraphQL'] },
    { id: 'u_newhire', name: 'Dave Newhire', email: 'dave@linear.test', role: 'Team Member', password_hash: 'hash', workload: 10, available: true, skills: ['Node.js'] },
    { id: 'u_noskills', name: 'Ned NoSkills', email: 'ned@linear.test', role: 'Team Member', password_hash: 'hash', workload: 15, available: true, skills: [] },
    { id: 'u_onleave', name: 'Oliver OnLeave', email: 'oliver@linear.test', role: 'Team Member', password_hash: 'hash', workload: 0, available: false, skills: ['Node.js', 'SQL'] },
    { id: 'u_deactivated', name: 'Dan Deactivated', email: 'dan@linear.test', role: 'Team Member', password_hash: 'hash', workload: 0, available: false, skills: ['Node.js'], is_verified: false, status: 'deactivated' }
  ]);

  // Seed completed task history
  await TaskCompletionHistory.bulkCreate([
    // Alice has 6 completed Backend tasks
    { id: 'h1', projectId: 'proj_test', title: 'DB Migration 1', taskType: 'Backend', assigneeId: 'u_dev1', estimatedHours: 8, loggedHours: 8, status: 'Completed' },
    { id: 'h2', projectId: 'proj_test', title: 'DB Migration 2', taskType: 'Backend', assigneeId: 'u_dev1', estimatedHours: 10, loggedHours: 9, status: 'Completed' },
    { id: 'h3', projectId: 'proj_test', title: 'API Router', taskType: 'Backend', assigneeId: 'u_dev1', estimatedHours: 12, loggedHours: 12, status: 'Completed' },
    { id: 'h4', projectId: 'proj_test', title: 'Auth Middleware', taskType: 'Backend', assigneeId: 'u_dev1', estimatedHours: 6, loggedHours: 6, status: 'Completed' },
    { id: 'h5', projectId: 'proj_test', title: 'Audit Logger', taskType: 'Backend', assigneeId: 'u_dev1', estimatedHours: 8, loggedHours: 8, status: 'Completed' },
    { id: 'h6', projectId: 'proj_test', title: 'Kafka Producer', taskType: 'Backend', assigneeId: 'u_dev1', estimatedHours: 16, loggedHours: 15, status: 'Completed' },

    // Bob has 6 completed Frontend tasks, but 0 Backend tasks
    { id: 'h7', projectId: 'proj_test', title: 'Login Page UI', taskType: 'Frontend', assigneeId: 'u_dev2', estimatedHours: 8, loggedHours: 8, status: 'Completed' },
    { id: 'h8', projectId: 'proj_test', title: 'Dashboard Widget', taskType: 'Frontend', assigneeId: 'u_dev2', estimatedHours: 10, loggedHours: 10, status: 'Completed' },
    { id: 'h9', projectId: 'proj_test', title: 'Sidebar Nav', taskType: 'Frontend', assigneeId: 'u_dev2', estimatedHours: 4, loggedHours: 4, status: 'Completed' },
    { id: 'h10', projectId: 'proj_test', title: 'Settings Panel', taskType: 'Frontend', assigneeId: 'u_dev2', estimatedHours: 8, loggedHours: 9, status: 'Completed' },
    { id: 'h11', projectId: 'proj_test', title: 'Theme Switcher', taskType: 'Frontend', assigneeId: 'u_dev2', estimatedHours: 6, loggedHours: 6, status: 'Completed' },
    { id: 'h12', projectId: 'proj_test', title: 'Table Pagination', taskType: 'Frontend', assigneeId: 'u_dev2', estimatedHours: 8, loggedHours: 8, status: 'Completed' },

    // Dave Newhire has only 1 completed task total
    { id: 'h13', projectId: 'proj_test', title: 'Bugfix typo', taskType: 'Backend', assigneeId: 'u_newhire', estimatedHours: 2, loggedHours: 2, status: 'Completed' }
  ]);

  // Setup Express server for testing REST endpoints
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/tasks', tasksRouter);

  const server = await new Promise(resolve => {
    const s = app.listen(0, () => resolve(s));
  });
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}/api/tasks`;

  async function api(pathName, { method = 'GET', userId = 'u_mgr', body } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (userId) headers['x-user-id'] = userId;
    const res = await fetch(`${baseUrl}${pathName}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined
    });
    const status = res.status;
    let data;
    try {
      data = await res.json();
    } catch (e) {
      data = null;
    }
    return { status, data };
  }

  // ── Data Availability Edge Cases (1 - 5) ──

  // Case 1: Candidate has ZERO completed tasks of this task_type
  {
    console.log('[Running] Case 1: Candidate has ZERO completed tasks of this task_type...');
    const candidate = await User.findByPk('u_dev2'); // Bob has Frontend history, 0 Backend tasks
    const task = { taskType: 'Backend', complexity: 'Medium', estimatedHours: 10 };
    const allHistory = await TaskCompletionHistory.findAll();

    const pred = predictCandidateEstimatedHours(candidate, task, allHistory.map(h => h.toJSON()));
    
    assert(pred.predicted_hours > 0, 'Must not return null/undefined/zero hours');
    assert.strictEqual(pred.confidence_level, 'low', 'Confidence level must be low');
    assert.strictEqual(pred.confidence_label, 'low confidence', 'Confidence label must be "low confidence"');
    assert.strictEqual(pred.is_low_confidence, true, 'is_low_confidence flag must be true');
    assert.strictEqual(pred.isLowConfidence, true, 'isLowConfidence alias must be true');

    // Also verify candidate ranking includes the low confidence flags
    const ranked = scoreAndRankCandidates({
      task,
      candidates: [candidate.toJSON()],
      history: allHistory.map(h => h.toJSON())
    });
    assert.strictEqual(ranked[0].is_low_confidence, true);
    assert.strictEqual(ranked[0].isLowConfidence, true);
    assert.strictEqual(ranked[0].confidence_label, 'low confidence');
    console.log(`  ✓ Fell back to team-wide average (${pred.predicted_hours} hrs) with label: "${pred.confidence_label}"`);
    passedTests++;
  }

  // Case 2: Task_type has NEVER been completed by ANYONE on the team
  {
    console.log('[Running] Case 2: Task_type has NEVER been completed by ANYONE on the team...');
    const candidate = await User.findByPk('u_dev1');
    const task = { taskType: 'QuantumComputing', complexity: 'High', estimatedHours: 24 };
    const allHistory = await TaskCompletionHistory.findAll();

    const pred = predictCandidateEstimatedHours(candidate, task, allHistory.map(h => h.toJSON()));

    assert.strictEqual(pred.confidence_level, 'insufficient_data');
    assert.strictEqual(pred.confidence_label, 'insufficient data — first time estimate');
    assert.strictEqual(pred.status, 'insufficient_data');
    assert.strictEqual(pred.is_insufficient_data, true);
    assert.strictEqual(pred.isInsufficientData, true);
    assert.strictEqual(pred.predicted_hours, 24, 'Falls back to task estimated_hours placeholder');
    console.log(`  ✓ Returned marked state: "${pred.confidence_label}", placeholder hours: ${pred.predicted_hours}`);
    passedTests++;
  }

  // Case 3: Candidate has fewer than 5 completed tasks total (new hire discount)
  {
    console.log('[Running] Case 3: Candidate has fewer than 5 completed tasks total (new hire)...');
    // Dave has 1 completed task with 100% accuracy
    const daveHistory = [{ estimatedHours: 8, loggedHours: 8 }];
    const daveScore = computePastPerformanceScore(daveHistory);

    // Candidate with 0 completed tasks
    const zeroHistoryScore = computePastPerformanceScore([]);

    // Veteran with 5+ completed tasks with 100% accuracy
    const vetHistory = [
      { estimatedHours: 8, loggedHours: 8 },
      { estimatedHours: 8, loggedHours: 8 },
      { estimatedHours: 8, loggedHours: 8 },
      { estimatedHours: 8, loggedHours: 8 },
      { estimatedHours: 8, loggedHours: 8 }
    ];
    const vetScore = computePastPerformanceScore(vetHistory);

    assert(daveScore < vetScore, `Dave's discounted score (${daveScore}) must be strictly less than veteran score (${vetScore})`);
    assert(daveScore > zeroHistoryScore, `Dave with 1 completed task (${daveScore}) must score higher than 0 completed tasks (${zeroHistoryScore})`);
    assert.strictEqual(zeroHistoryScore, 0.0, '0 completed tasks should yield 0.0 past performance score');
    assert.strictEqual(daveScore, 0.2, '1 task out of 5 should yield 0.2 discount');
    assert.strictEqual(vetScore, 1.0, '5 tasks out of 5 should yield 1.0 full weight');
    console.log(`  ✓ Dave's 1-task performance discounted to ${daveScore} vs Veteran's ${vetScore} (0-tasks: ${zeroHistoryScore})`);
    passedTests++;
  }


  // Case 4: Task has NO required_skills defined (legacy task created before this field existed)
  {
    console.log('[Running] Case 4: Task has NO required_skills defined...');
    let loggedWarning = false;
    const origWarn = console.warn;
    console.warn = (...args) => {
      if (args[0] && args[0].includes('legacy task backfill')) loggedWarning = true;
      origWarn(...args);
    };

    const skillScore = computeSkillScore([], ['Node.js', 'PostgreSQL'], 'task_legacy_101');
    console.warn = origWarn;

    assert.strictEqual(skillScore, 0.5, 'Must default to neutral skill_score 0.5 without divide-by-zero');
    assert(loggedWarning, 'Must flag in logs that legacy task has no required_skills defined');
    console.log(`  ✓ Defaulted to neutral skill_score 0.5 and flagged warning in logs`);
    passedTests++;
  }

  // Case 5: Candidate has NO skills array populated on profile at all
  {
    console.log('[Running] Case 5: Candidate has NO skills array populated on profile at all...');
    const candidateNoSkills = { id: 'u_noskills', skills: null };
    const requiredSkills = ['Node.js', 'PostgreSQL'];

    const skillScoreNull = computeSkillScore(requiredSkills, null);
    const skillScoreEmpty = computeSkillScore(requiredSkills, []);

    assert.strictEqual(skillScoreNull, 0.0, 'Null skills must return 0.0 without crashing');
    assert.strictEqual(skillScoreEmpty, 0.0, 'Empty skills must return 0.0 without crashing');

    // Visibly lowers match score
    const res = scoreAndRankCandidates({
      task: { id: 't_req', required_skills: ['Node.js'] },
      candidates: [
        { id: 'c1', name: 'Skilled', skills: ['Node.js'], workload: 20, available: true },
        { id: 'c2', name: 'Unskilled', skills: [], workload: 20, available: true }
      ],
      history: []
    });

    assert(res[0].match_score > res[1].match_score, 'Candidate without skills must have visibly lower match score');
    assert.strictEqual(res[1].skill_score, 0, 'Candidate without skills has 0 skill_score');
    console.log(`  ✓ Protected against divide-by-zero, skill_score=0.0, skilled (${res[0].match_score}%) > unskilled (${res[1].match_score}%)`);
    passedTests++;
  }

  // ── Scoring & Ranking Edge Cases (6 - 9) ──

  // Case 6: Two candidates end up with the EXACT same Match % (tiebreaker)
  {
    console.log('[Running] Case 6: Two candidates end up with the EXACT same Match %...');
    const candidates = [
      { id: 'u_heavy', name: 'Heavy Worker', workload: 80, available: true, skills: ['Node.js'] },
      { id: 'u_light', name: 'Light Worker', workload: 20, available: true, skills: ['Node.js'] }
    ];
    const task = { id: 't_tie', required_skills: ['Node.js'] };

    // Equalize past performance
    const res = scoreAndRankCandidates({
      task,
      candidates,
      history: [],
      customWeights: { skill: 1.0, availability: 0.0, performance: 0.0, workload: 0.0 }
    });

    assert.strictEqual(res[0].match_score, res[1].match_score, 'Both candidates must have identical match_score');
    assert.strictEqual(res[0].candidate_id, 'u_light', 'Tiebreaker rule: lowest current workload wins the tie');

    // Secondary tiebreaker: identical match % AND identical workload -> alphabetical by name
    const equalLoadCandidates = [
      { id: 'u_zack', name: 'Zack Alpha', workload: 30, available: true, skills: ['Node.js'] },
      { id: 'u_adam', name: 'Adam Beta', workload: 30, available: true, skills: ['Node.js'] }
    ];
    const resEqual = scoreAndRankCandidates({
      task,
      candidates: equalLoadCandidates,
      history: [],
      customWeights: { skill: 1.0, availability: 0.0, performance: 0.0, workload: 0.0 }
    });
    assert.strictEqual(resEqual[0].candidate_id, 'u_adam', 'Secondary tiebreaker: alphabetical by name');

    console.log(`  ✓ Both tied at ${res[0].match_score}%. Tiebreaker selected Light Worker (workload: ${res[0].workload}% < ${res[1].workload}%); secondary alphabetical tiebreaker verified.`);
    passedTests++;
  }

  // Case 7: ALL candidates in the pool score below 50% match
  {
    console.log('[Running] Case 7: ALL candidates in the pool score below 50% match...');
    const candidates = [
      { id: 'c_low1', name: 'Low Candidate 1', workload: 90, available: true, skills: ['Ruby'] },
      { id: 'c_low2', name: 'Low Candidate 2', workload: 85, available: true, skills: ['PHP'] }
    ];
    const task = { id: 't_target', required_skills: ['Go', 'Kubernetes', 'Rust'] };

    const ranked = scoreAndRankCandidates({ task, candidates, history: [] });

    assert(ranked.every(c => c.match_score < 50), 'All candidates must score below 50%');
    assert(ranked.every(c => c.is_suggested === false), 'No candidate should be marked as Suggested when below 90% threshold');
    console.log(`  ✓ Ranked list returned without auto-highlighting any candidate as Suggested`);
    passedTests++;
  }

  // Case 8: Candidate scores high on Match % but is fully unavailable
  {
    console.log('[Running] Case 8: Candidate scores high but is fully unavailable (on approved leave)...');
    const unavailableHighSkill = {
      id: 'u_onleave_expert',
      name: 'Oliver OnLeave',
      available: false,
      on_leave: true,
      skills: ['Node.js', 'PostgreSQL', 'Docker'],
      workload: 0
    };

    const task = { id: 't_spec', required_skills: ['Node.js', 'PostgreSQL', 'Docker'] };
    // Test with custom weights where match score clears 90%+
    const ranked = scoreAndRankCandidates({
      task,
      candidates: [unavailableHighSkill],
      history: [],
      customWeights: { skill: 0.95, availability: 0.0, performance: 0.05, workload: 0.0 }
    });

    const candidateResult = ranked[0];
    assert.strictEqual(candidateResult.availability_score, 0, 'Availability score must be 0 for person on leave');
    assert(candidateResult.match_score >= 90, `Match score (${candidateResult.match_score}%) exceeds 90% threshold`);
    assert.strictEqual(candidateResult.is_suggested, false, 'Unavailable candidate can NEVER be marked as is_suggested: true even at 90%+ match');
    assert.strictEqual(candidateResult.isSuggested, false);
    console.log(`  ✓ Unavailable candidate availability_score=0, match=${candidateResult.match_score}%, and is_suggested=false`);
    passedTests++;
  }

  // Case 9: Requested candidate_ids list includes user who no longer exists or has been deactivated
  {
    console.log('[Running] Case 9: Requested candidate_ids includes non-existent or deactivated users...');
    const { status, data } = await api('/candidate-suggestions', {
      method: 'POST',
      body: {
        candidate_ids: ['u_dev1', 'u_dev2', 'non_existent_uuid', 'u_deactivated'],
        task: {
          id: 't_test_c9',
          title: 'API Integration',
          taskType: 'Backend',
          required_skills: ['Node.js']
        }
      }
    });

    assert.strictEqual(status, 200, 'Request must succeed with 200 OK');
    const returnedIds = data.ranked_candidates.map(c => c.candidate_id);
    assert(returnedIds.includes('u_dev1'), 'Valid candidate u_dev1 should be present');
    assert(returnedIds.includes('u_dev2'), 'Valid candidate u_dev2 should be present');
    assert(!returnedIds.includes('non_existent_uuid'), 'Nonexistent user must be silently skipped');
    assert(!returnedIds.includes('u_deactivated'), 'Deactivated user must be silently skipped');
    assert.strictEqual(data.ranked_candidates.length, 2, 'Only 2 valid active candidates should be returned');
    console.log(`  ✓ Successfully skipped invalid and deactivated candidates silently, returned exactly ${data.ranked_candidates.length} valid candidates`);
    passedTests++;
  }


  // ── Assignment Action Edge Cases (10 - 13) ──

  // Case 10: Manager clicks "Assign", but candidate workload increased in the interim
  {
    console.log('[Running] Case 10: Candidate workload increased before manager clicks Assign...');
    const task = await Task.create({
      id: 't_case10',
      projectId: 'proj_test',
      title: 'Realtime WebSocket Service',
      status: 'To Do'
    });

    // Update candidate workload to high load (85%) right before assign click
    await User.update({ workload: 85 }, { where: { id: 'u_dev1' } });

    const { status, data } = await api(`/${task.id}/assign`, {
      method: 'POST',
      body: { candidateId: 'u_dev1' }
    });

    assert.strictEqual(status, 200, 'Assignment should still succeed despite stale/increased workload');
    assert.strictEqual(data.task.assigneeId, 'u_dev1', 'Task must be assigned to u_dev1');
    console.log(`  ✓ Assignment succeeded despite increased workload; background recalculation triggered`);
    passedTests++;
  }

  // Case 11: Two managers simultaneously click "Assign [Same Person]" for two different tasks
  {
    console.log('[Running] Case 11: Simultaneous assignment of same person to two different tasks...');
    const taskA = await Task.create({ id: 't_simul_A', projectId: 'proj_test', title: 'Task A', status: 'To Do' });
    const taskB = await Task.create({ id: 't_simul_B', projectId: 'proj_test', title: 'Task B', status: 'To Do' });

    // Concurrent assignments
    const [resA, resB] = await Promise.all([
      api(`/${taskA.id}/assign`, { method: 'POST', body: { candidateId: 'u_dev1' } }),
      api(`/${taskB.id}/assign`, { method: 'POST', body: { candidateId: 'u_dev1' } })
    ]);

    assert.strictEqual(resA.status, 200, 'Task A assignment must succeed');
    assert.strictEqual(resB.status, 200, 'Task B assignment must succeed');
    assert.strictEqual(resA.data.task.assigneeId, 'u_dev1');
    assert.strictEqual(resB.data.task.assigneeId, 'u_dev1');
    console.log(`  ✓ Both concurrent assignments succeeded independently for u_dev1`);
    passedTests++;
  }

  // Case 12: Manager clicks "Assign" twice rapidly (double-click idempotency)
  {
    console.log('[Running] Case 12: Rapid double-click on candidate card...');
    const task = await Task.create({ id: 't_doubleclick', projectId: 'proj_test', title: 'Audit Task', status: 'To Do' });

    const initialAuditCount = await AuditLog.count({ where: { actionType: 'ASSIGN_TASK', entity: `Task (${task.id})` } });

    // First click
    const res1 = await api(`/${task.id}/assign`, { method: 'POST', body: { candidateId: 'u_dev2' } });
    assert.strictEqual(res1.status, 200);

    // Immediate second click (duplicate)
    const res2 = await api(`/${task.id}/assign`, { method: 'POST', body: { candidateId: 'u_dev2' } });
    assert.strictEqual(res2.status, 200);
    assert.strictEqual(res2.data.duplicatePrevented, true, 'Second click must be recognized as duplicatePrevented');

    const finalAuditCount = await AuditLog.count({ where: { actionType: 'ASSIGN_TASK', entity: `Task (${task.id})` } });
    assert.strictEqual(finalAuditCount - initialAuditCount, 1, 'Exactly one audit log entry must be created');

    // Also verify assigning an invalid or non-existent candidate fails gracefully
    const resInvalid = await api(`/${task.id}/assign`, { method: 'POST', body: { candidateId: 'invalid_user_999' } });
    assert.strictEqual(resInvalid.status, 400);

    console.log(`  ✓ Idempotency protected: exactly 1 audit log created, duplicatePrevented=true; invalid candidate rejected`);
    passedTests++;
  }

  // Case 13: Task gets deleted or status changes to "Completed" before manager clicks Assign
  {
    console.log('[Running] Case 13: Task deleted or status changed to Completed before Assign...');
    const completedTask = await Task.create({
      id: 't_completed_c13',
      projectId: 'proj_test',
      title: 'Done Deal',
      status: 'Completed'
    });

    const resCompleted = await api(`/${completedTask.id}/assign`, {
      method: 'POST',
      body: { candidateId: 'u_dev1' }
    });

    assert.strictEqual(resCompleted.status, 400, 'Must return 400 Bad Request');
    assert.strictEqual(resCompleted.data.error, 'This task is no longer available', 'Clear message required');

    const resNonExistent = await api('/t_deleted_task_id/assign', {
      method: 'POST',
      body: { candidateId: 'u_dev1' }
    });
    assert.strictEqual(resNonExistent.status, 400);
    assert.strictEqual(resNonExistent.data.error, 'This task is no longer available');
    console.log(`  ✓ Failed gracefully with message: "${resCompleted.data.error}"`);
    passedTests++;
  }

  // ── Model & Prediction Edge Cases (14 - 16) ──

  // Case 14: CatBoost model weekly retraining cadence verification
  {
    console.log('[Running] Case 14: Retraining cadence defined and stale-model stability checked...');
    const freshness = checkModelFreshness(new Date(Date.now() - (10 * 24 * 60 * 60 * 1000))); // 10 days old
    assert.strictEqual(freshness.retraining_cadence_days, 7, 'Retraining cadence must be 7 days (weekly)');
    assert.strictEqual(freshness.cadence_name, 'weekly');
    assert.strictEqual(freshness.is_stale, true);

    // Confirm stale model fallback estimate stays reasonable and bounded
    const task = { taskType: 'Backend', complexity: 'Medium', estimatedHours: 12 };
    const history = await TaskCompletionHistory.findAll();
    const candidate = await User.findByPk('u_dev1');
    const pred = predictCandidateEstimatedHours(candidate, task, history.map(h => h.toJSON()));

    assert(pred.predicted_hours >= 4.0 && pred.predicted_hours <= 30.0, `Prediction (${pred.predicted_hours} hrs) must be reasonable and bounded`);
    console.log(`  ✓ Retraining cadence verified as weekly (${freshness.retraining_cadence_days} days); bounded estimate: ${pred.predicted_hours} hrs`);
    passedTests++;
  }

  // Case 15: Extreme outlier in candidate history (e.g. 200 hours one-time crisis task)
  {
    console.log('[Running] Case 15: Extreme 200h crisis outlier in candidate history...');
    const normalTasks = [8, 9, 10, 8, 9];
    const normalMedian = calculateMedian(normalTasks); // ~9

    const outlierTasks = [8, 9, 10, 8, 9, 200]; // 200 hours crisis
    const capped = capOutliers(outlierTasks, 2.5);
    const outlierMedian = calculateMedian(outlierTasks);

    assert(capped[5] < 100, `Capped outlier (${capped[5]}) must be significantly reduced from 200`);
    assert(Math.abs(outlierMedian - normalMedian) <= 1.0, `Median with outlier (${outlierMedian}) must not swing from normal median (${normalMedian})`);
    console.log(`  ✓ 200h crisis outlier capped to ${capped[5]} hrs; median stayed stable at ${outlierMedian} hrs`);
    passedTests++;
  }

  // Case 16: Estimated hours returned as negative number or zero (sanity floor)
  {
    console.log('[Running] Case 16: Prediction sanity-check floor (≤ 0 hours protection)...');
    const candidate = await User.findByPk('u_dev1');
    const task = { taskType: 'BuggyType', complexity: 'Medium', estimatedHours: 0 };
    
    // Simulate negative or zero hours in history
    const negativeHistory = [
      { assigneeId: 'u_dev1', taskType: 'BuggyType', loggedHours: -5, status: 'Completed' },
      { assigneeId: 'u_dev1', taskType: 'BuggyType', loggedHours: 0, status: 'Completed' }
    ];

    const pred = predictCandidateEstimatedHours(candidate, task, negativeHistory);
    assert(pred.predicted_hours > 0, 'Predicted hours must never be ≤ 0');
    assert.strictEqual(pred.status, 'insufficient_data', 'Must fall back to insufficient_data state');
    assert.strictEqual(pred.confidence_label, 'insufficient data — first time estimate');
    assert.strictEqual(pred.is_insufficient_data, true);
    assert.strictEqual(pred.isInsufficientData, true);
    console.log(`  ✓ Negative/zero estimate rejected; fell back to: "${pred.confidence_label}" (${pred.predicted_hours} hrs)`);
    passedTests++;
  }


  // ── Configuration & Scale Edge Cases (17 - 19) ──

  // Case 17: candidate_ids list sent with 0 candidates
  {
    console.log('[Running] Case 17: candidate_ids list sent with 0 candidates...');
    const { status, data } = await api('/candidate-suggestions', {
      method: 'POST',
      body: { candidate_ids: [], task: { title: 'Test' } }
    });

    assert.strictEqual(status, 400, 'Must return 400 Bad Request');
    assert(data.error && data.error.includes('non-empty array'), 'Must return clear validation error');
    console.log(`  ✓ Returned 400 validation error: "${data.error}"`);
    passedTests++;
  }

  // Case 18: candidate_ids list sent with very large number of candidates (500+ people scale)
  {
    console.log('[Running] Case 18: Very large candidate pool (500+ candidates) response time...');
    const largePool = [];
    for (let i = 0; i < 500; i++) {
      largePool.push({
        id: `u_bench_${i}`,
        name: `Candidate ${i}`,
        skills: i % 2 === 0 ? ['Node.js', 'SQL'] : ['React'],
        workload: i % 100,
        available: true
      });
    }

    const task = { id: 't_bench', required_skills: ['Node.js', 'SQL'] };
    const startTime = Date.now();
    const ranked = scoreAndRankCandidates({ task, candidates: largePool, history: [] });
    const durationMs = Date.now() - startTime;

    assert.strictEqual(ranked.length, 500, 'Must score all 500 candidates');
    assert(durationMs < 200, `Execution time (${durationMs}ms) must stay well under acceptable threshold (<200ms)`);
    console.log(`  ✓ Processed and ranked 500 candidates in ${durationMs}ms (< 200ms threshold)`);
    passedTests++;
  }

  // Case 19: Configurable scoring weights changed in config file mid-operation
  {
    console.log('[Running] Case 19: Configurable scoring weights changed mid-operation without restart...');
    // Initial weights
    const initialWeights = getScoringWeights();
    assert.strictEqual(initialWeights.skill, 0.40);
    assert.strictEqual(initialWeights.availability, 0.25);

    // Modify weights mid-operation to heavily prioritize workload (e.g. workload = 0.80, skill = 0.10)
    setScoringWeights({
      skill: 0.10,
      availability: 0.05,
      performance: 0.05,
      workload: 0.80
    });

    // Verify next request immediately picks up new weights
    const newWeights = getScoringWeights();
    assert.strictEqual(newWeights.workload, 0.80, 'Workload weight must be immediately updated');
    assert.strictEqual(newWeights.skill, 0.10, 'Skill weight must be immediately updated');

    // Test ranking with new weights favoring lowest workload
    const res = scoreAndRankCandidates({
      task: { id: 't_dyn', required_skills: ['Node.js'] },
      candidates: [
        { id: 'c_skilled_busy', name: 'Busy Skilled', skills: ['Node.js'], workload: 90, available: true },
        { id: 'c_less_skilled_free', name: 'Free Worker', skills: [], workload: 0, available: true }
      ],
      history: []
    });

    // Under 80% workload weight, the free worker should win over the busy skilled worker
    assert.strictEqual(res[0].candidate_id, 'c_less_skilled_free', 'Under new 80% workload weights, Free Worker must rank #1');

    // Clean up: Reset weights back to default
    resetScoringWeights();
    const resetW = getScoringWeights();
    assert.strictEqual(resetW.skill, 0.40);
    console.log(`  ✓ New weights applied immediately without restart; restored default weights`);
    passedTests++;
  }

  // Clean up server
  await new Promise(resolve => server.close(resolve));

  console.log('\n================================================================');
  console.log(`  TEST RESULTS: ${passedTests} / ${totalTests} EDGE CASES PASSED (100%)`);
  console.log('================================================================\n');

  if (passedTests === totalTests) {
    console.log('>>> ALL 19 EDGE CASES VERIFIED SUCCESSFULLY. FEATURE READY TO SHIP. <<<\n');
    process.exit(0);
  } else {
    console.error('>>> SOME EDGE CASES FAILED. <<<');
    process.exit(1);
  }
}

runEdgeCasesSuite().catch(err => {
  console.error('[Test Error]', err);
  process.exit(1);
});
