/**
 * AI Candidate Scoring & Recommendation Engine
 * 
 * Implements weighted scoring, tiebreaker logic, outlier handling,
 * confidence discounting, and edge-case protections across candidate allocation.
 */

const fs = require('fs');
const path = require('path');

const CONFIG_PATH = path.join(__dirname, '../config/candidate-scoring.json');
const DEFAULT_WEIGHTS = {
  skill: 0.40,
  availability: 0.25,
  performance: 0.25,
  workload: 0.10
};

// Edge Case 14: Retraining cadence defined per AI Estimation Engine spec (Weekly = 7 days)
const RETRAINING_CADENCE_DAYS = 7;

/**
 * Edge Case 19: Get scoring weights dynamically from configuration
 * Mid-operation edits to candidate-scoring.json are picked up immediately on the next request.
 */
function getScoringWeights() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const content = fs.readFileSync(CONFIG_PATH, 'utf8');
      const parsed = JSON.parse(content);
      if (
        typeof parsed.skill === 'number' &&
        typeof parsed.availability === 'number' &&
        typeof parsed.performance === 'number' &&
        typeof parsed.workload === 'number'
      ) {
        return { ...parsed };
      }
    }
  } catch (err) {
    console.warn('[CandidateEngine] Could not read candidate-scoring.json, falling back to defaults:', err.message);
  }
  return { ...DEFAULT_WEIGHTS };
}

function setScoringWeights(weights) {
  const merged = { ...DEFAULT_WEIGHTS, ...weights };
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(merged, null, 2), 'utf8');
  return merged;
}

function resetScoringWeights() {
  return setScoringWeights(DEFAULT_WEIGHTS);
}

/**
 * Calculate median of a numeric array for outlier-resistant aggregations
 */
function calculateMedian(arr) {
  if (!arr || arr.length === 0) return 0;
  const sorted = [...arr].filter(n => typeof n === 'number' && !isNaN(n)).sort((a, b) => a - b);
  if (sorted.length === 0) return 0;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Outlier capping (Winsorization)
 * Edge Case 15: Extreme outlier capping to prevent single 200h task skewing small datasets
 */
function capOutliers(values, maxMultiplier = 2.5) {
  if (!values || values.length <= 2) return values;
  const median = calculateMedian(values);
  if (median <= 0) return values;
  const capThreshold = median * maxMultiplier;
  return values.map(v => Math.min(v, capThreshold));
}

/**
 * Helper to safely parse skills from Array, JSON string, or comma-separated string
 */
function parseSkillsArray(skills) {
  if (!skills) return [];
  if (Array.isArray(skills)) return skills.filter(Boolean);
  if (typeof skills === 'string') {
    try {
      const parsed = JSON.parse(skills);
      if (Array.isArray(parsed)) return parsed.filter(Boolean);
    } catch (e) {}
    return skills.split(',').map(s => s.trim()).filter(Boolean);
  }
  return [];
}

/**
 * Edge Case 4 & 5: Compute skill matching score
 */
function computeSkillScore(requiredSkills, candidateSkills, taskId = null) {
  const reqSkills = parseSkillsArray(requiredSkills);
  const candSkills = parseSkillsArray(candidateSkills);

  // Edge Case 4: Task has NO required_skills defined (legacy task)
  if (reqSkills.length === 0) {
    console.warn(`[CandidateEngine] Task ${taskId || 'unspecified'} has no required_skills defined. Defaulting skill_score to 0.5 (legacy task backfill required).`);
    return 0.5; // neutral default score
  }

  // Edge Case 5: Candidate has NO skills array populated on profile at all
  if (candSkills.length === 0) {
    return 0.0; // 0 score, divide-by-zero protection, visibly lowers match %
  }

  const normalizedRequired = reqSkills.map(s => String(s).trim().toLowerCase());
  const normalizedCandidate = candSkills.map(s => String(s).trim().toLowerCase());

  let matchCount = 0;
  for (const reqSkill of normalizedRequired) {
    if (
      normalizedCandidate.includes(reqSkill) ||
      normalizedCandidate.some(cSkill => cSkill.includes(reqSkill) || reqSkill.includes(cSkill))
    ) {
      matchCount++;
    }
  }

  return Math.min(1.0, matchCount / normalizedRequired.length);
}

/**
 * Edge Case 8: Compute availability score
 * Unavailable person scores 0 and can NEVER be auto-highlighted
 */
function computeAvailabilityScore(candidate) {
  if (
    !candidate ||
    candidate.available === false ||
    candidate.on_leave === true ||
    candidate.status === 'on_leave' ||
    candidate.status === 'on leave' ||
    candidate.availability === 0
  ) {
    return 0.0;
  }
  return 1.0;
}

/**
 * Edge Case 3 & 15: Compute past performance score with confidence discount and outlier protection
 */
function computePastPerformanceScore(candidateHistory = []) {
  if (!candidateHistory || candidateHistory.length === 0) {
    return 0.0; // Strictly monotonic: 0 completed tasks = 0 past performance confidence score
  }

  const completedCount = candidateHistory.length;

  // Extract logged and estimated hours
  const actuals = candidateHistory.map(h => parseFloat(h.loggedHours || h.logged_hours || h.estimatedHours || h.estimated_hours || 8.0));
  const estimates = candidateHistory.map(h => parseFloat(h.estimatedHours || h.estimated_hours || 8.0));

  // Edge Case 15: Outlier capping for small sample sizes
  const cappedActuals = capOutliers(actuals, 2.5);

  let totalAccuracy = 0;
  for (let i = 0; i < completedCount; i++) {
    const act = cappedActuals[i];
    const est = estimates[i] || 8.0;
    const error = est > 0 ? Math.abs(act - est) / est : 0;
    const acc = Math.max(0, Math.min(1.0, 1.0 - error));
    totalAccuracy += acc;
  }

  const rawPerformanceScore = totalAccuracy / completedCount;

  // Edge Case 3: Candidate has fewer than 5 completed tasks total (new hire discount)
  // Confidence discount scales linearly from 0.2 (1 task) to 1.0 (5+ tasks)
  const confidenceDiscount = completedCount < 5 ? (completedCount / 5.0) : 1.0;

  return Number((rawPerformanceScore * confidenceDiscount).toFixed(4));
}


/**
 * Compute workload score (lower current workload -> higher score)
 */
function computeWorkloadScore(candidate) {
  const load = Math.max(0, Math.min(100, parseInt(candidate.workload, 10) || 0));
  return Number(((100 - load) / 100.0).toFixed(4));
}

/**
 * Helper to safely extract logged or estimated hours without replacing 0 with fallback
 */
function extractHours(h, fallback = 0) {
  if (h.loggedHours !== undefined && h.loggedHours !== null && !isNaN(h.loggedHours)) return parseFloat(h.loggedHours);
  if (h.logged_hours !== undefined && h.logged_hours !== null && !isNaN(h.logged_hours)) return parseFloat(h.logged_hours);
  if (h.estimatedHours !== undefined && h.estimatedHours !== null && !isNaN(h.estimatedHours)) return parseFloat(h.estimatedHours);
  if (h.estimated_hours !== undefined && h.estimated_hours !== null && !isNaN(h.estimated_hours)) return parseFloat(h.estimated_hours);
  return fallback;
}

/**
 * Predict candidate hours with fallbacks for Edge Cases 1, 2, 15, 16
 */
function predictCandidateEstimatedHours(candidate, task, history = []) {
  const taskType = task.taskType || task.task_type || 'Backend';
  const baselineEstimates = { Low: 8.0, Medium: 20.0, High: 50.0 };
  const manualHours = parseFloat(task.estimatedHours ?? task.estimated_hours ?? 0);
  const fallbackHour = manualHours > 0 ? manualHours : (baselineEstimates[task.complexity] || 8.0);

  // Filter tasks completed by candidate of this task_type
  const candidateTasks = history.filter(h => 
    (h.assigneeId === candidate.id || h.assignee_id === candidate.id) &&
    (h.taskType === taskType || h.task_type === taskType) &&
    (h.status === 'Completed' || (h.loggedHours !== undefined && h.loggedHours > 0) || (h.logged_hours !== undefined && h.logged_hours > 0))
  );

  // Edge Case 1: Candidate has ZERO completed tasks of this task_type
  if (candidateTasks.length === 0) {
    // Falls back to team-wide average for that task_type
    const teamTasks = history.filter(h => 
      (h.taskType === taskType || h.task_type === taskType) &&
      (h.status === 'Completed' || (h.loggedHours !== undefined && h.loggedHours > 0) || (h.logged_hours !== undefined && h.logged_hours > 0))
    );

    // Edge Case 2: task_type has NEVER been completed by ANYONE on the team
    if (teamTasks.length === 0) {
      return {
        predicted_hours: Math.max(1.0, fallbackHour),
        predictedHours: Math.max(1.0, fallbackHour),
        confidence_level: 'insufficient_data',
        confidenceLevel: 'insufficient_data',
        confidence_label: 'insufficient data — first time estimate',
        confidenceLabel: 'insufficient data — first time estimate',
        status: 'insufficient_data',
        is_insufficient_data: true,
        isInsufficientData: true,
        is_low_confidence: false,
        isLowConfidence: false,
        based_on: 0
      };
    }

    // Team average exists: compute team median/mean with outlier resistance
    const teamHours = teamTasks.map(t => extractHours(t, fallbackHour));
    const cappedTeamHours = capOutliers(teamHours, 2.5);
    const avg = cappedTeamHours.reduce((sum, h) => sum + h, 0) / cappedTeamHours.length;
    let predictedHours = Number(avg.toFixed(1));

    // Edge Case 16: Sanity-check floor
    if (predictedHours <= 0) {
      return {
        predicted_hours: Math.max(1.0, fallbackHour),
        predictedHours: Math.max(1.0, fallbackHour),
        confidence_level: 'insufficient_data',
        confidenceLevel: 'insufficient_data',
        confidence_label: 'insufficient data — first time estimate',
        confidenceLabel: 'insufficient data — first time estimate',
        status: 'insufficient_data',
        is_insufficient_data: true,
        isInsufficientData: true,
        is_low_confidence: false,
        isLowConfidence: false,
        based_on: 0
      };
    }

    return {
      predicted_hours: predictedHours,
      predictedHours: predictedHours,
      confidence_level: 'low',
      confidenceLevel: 'low',
      confidence_label: 'low confidence',
      confidenceLabel: 'low confidence',
      status: 'low_confidence',
      is_low_confidence: true,
      isLowConfidence: true,
      is_insufficient_data: false,
      isInsufficientData: false,
      based_on: teamTasks.length
    };
  }

  // Candidate has history: compute outlier-resistant estimate
  const candidateHours = candidateTasks.map(t => extractHours(t, fallbackHour));
  const cappedCandidateHours = capOutliers(candidateHours, 2.5);

  let candidateAvg;
  // If small sample (<= 10), prefer median to prevent outlier crisis task skewing
  if (candidateHours.length <= 10) {
    candidateAvg = calculateMedian(cappedCandidateHours);
  } else {
    candidateAvg = cappedCandidateHours.reduce((sum, h) => sum + h, 0) / cappedCandidateHours.length;
  }

  let predictedHours = Number(candidateAvg.toFixed(1));

  // Edge Case 16: Sanity check floor: any prediction returning <= 0 must be rejected
  if (predictedHours <= 0) {
    return {
      predicted_hours: Math.max(1.0, fallbackHour),
      predictedHours: Math.max(1.0, fallbackHour),
      confidence_level: 'insufficient_data',
      confidenceLevel: 'insufficient_data',
      confidence_label: 'insufficient data — first time estimate',
      confidenceLabel: 'insufficient data — first time estimate',
      status: 'insufficient_data',
      is_insufficient_data: true,
      isInsufficientData: true,
      is_low_confidence: false,
      isLowConfidence: false,
      based_on: candidateTasks.length
    };
  }

  const isConfident = candidateTasks.length >= 5;
  return {
    predicted_hours: predictedHours,
    predictedHours: predictedHours,
    confidence_level: isConfident ? 'high' : 'medium',
    confidenceLevel: isConfident ? 'high' : 'medium',
    confidence_label: isConfident ? 'high confidence' : 'medium confidence',
    confidenceLabel: isConfident ? 'high confidence' : 'medium confidence',
    status: 'confident',
    is_low_confidence: false,
    isLowConfidence: false,
    is_insufficient_data: false,
    isInsufficientData: false,
    based_on: candidateTasks.length
  };
}

/**
 * Edge Case 14: Model freshness & weekly retraining cadence verification
 */
function checkModelFreshness(lastRetrainedDate = null) {
  const now = new Date();
  const trainedDate = lastRetrainedDate ? new Date(lastRetrainedDate) : new Date(now.getTime() - (8 * 24 * 60 * 60 * 1000));
  const ageDays = Math.max(0, Math.floor((now - trainedDate) / (1000 * 60 * 60 * 24)));
  const isStale = ageDays > RETRAINING_CADENCE_DAYS;

  return {
    retraining_cadence_days: RETRAINING_CADENCE_DAYS,
    cadence_name: 'weekly',
    last_retrained: trainedDate.toISOString(),
    age_days: ageDays,
    is_stale: isStale,
    status: isStale ? 'retraining_recommended' : 'optimal'
  };
}

/**
 * Core Candidate Scoring & Ranking Function
 * Evaluates candidate pool against task requirements and returns ranked candidates.
 */
function scoreAndRankCandidates({ task, candidates = [], history = [], customWeights = null }) {
  // Edge Case 17: candidate_ids / candidates list sent with 0 candidates
  if (!candidates || !Array.isArray(candidates) || candidates.length === 0) {
    const err = new Error('candidate_ids must be a non-empty array of candidates');
    err.status = 400;
    throw err;
  }

  // Edge Case 19: Load weights dynamically (isolated per request)
  const weights = customWeights || getScoringWeights();

  // Edge Case 9: Skip deactivated or deleted candidates silently
  const validCandidates = candidates.filter(c => {
    if (!c || typeof c !== 'object') return false;
    if (
      c.status === 'deactivated' ||
      c.is_active === false ||
      c.active === false ||
      c.is_verified === false ||
      c.deactivated === true
    ) {
      return false;
    }
    return true;
  });

  const taskRequiredSkills = parseSkillsArray(task.required_skills || task.requiredSkills || task.tags || []);

  const scoredCandidates = validCandidates.map(candidate => {
    const candSkills = parseSkillsArray(candidate.skills);

    // 1. Skill Score
    const skillScore = computeSkillScore(taskRequiredSkills, candSkills, task.id);

    // 2. Availability Score
    const availabilityScore = computeAvailabilityScore(candidate);

    // 3. Past Performance Score
    const candidateHistory = history.filter(h => 
      (h.assigneeId === candidate.id || h.assignee_id === candidate.id) &&
      (h.status === 'Completed' || (h.loggedHours !== undefined && h.loggedHours > 0) || (h.logged_hours !== undefined && h.logged_hours > 0))
    );
    const performanceScore = computePastPerformanceScore(candidateHistory);

    // 4. Workload Score
    const workloadScore = computeWorkloadScore(candidate);

    // Weighted Match Score (0 - 100%)
    const rawMatch = (
      (skillScore * weights.skill) +
      (availabilityScore * weights.availability) +
      (performanceScore * weights.performance) +
      (workloadScore * weights.workload)
    );
    const matchScore = Math.max(0, Math.min(100, Math.round(rawMatch * 100)));

    // Predicted hours & confidence
    const prediction = predictCandidateEstimatedHours(candidate, task, history);

    // Edge Case 7 & 8: Auto-highlight threshold (Part 4 spec: 90%+ required)
    // Edge Case 8: An unavailable person can NEVER reach the auto-highlighted 'Suggested' state!
    const isAvailable = availabilityScore > 0 && candidate.available !== false && !candidate.on_leave && candidate.status !== 'on_leave';
    const isSuggested = Boolean(isAvailable && matchScore >= 90);

    return {
      candidate_id: candidate.id,
      userId: candidate.id,
      name: candidate.name,
      email: candidate.email,
      avatar: candidate.avatar,
      workload: parseInt(candidate.workload, 10) || 0,
      available: isAvailable,
      skills: candSkills,
      skill_score: Number(skillScore.toFixed(2)),
      availability_score: Number(availabilityScore.toFixed(2)),
      past_performance_score: Number(performanceScore.toFixed(2)),
      workload_score: Number(workloadScore.toFixed(2)),
      match_score: matchScore,
      matchScore: matchScore,
      score: matchScore,
      match_percentage: `${matchScore}%`,
      is_suggested: isSuggested,
      isSuggested: isSuggested,
      predicted_hours: prediction.predicted_hours,
      predictedHours: prediction.predicted_hours,
      confidence_level: prediction.confidence_level,
      confidenceLevel: prediction.confidence_level,
      confidence_label: prediction.confidence_label,
      confidenceLabel: prediction.confidence_label,
      confidence_status: prediction.status,
      is_low_confidence: Boolean(prediction.is_low_confidence),
      isLowConfidence: Boolean(prediction.is_low_confidence),
      is_insufficient_data: Boolean(prediction.is_insufficient_data),
      isInsufficientData: Boolean(prediction.is_insufficient_data),
      based_on_count: prediction.based_on
    };
  });

  // Edge Case 6: Deterministic Tiebreaker Rule
  // 1. Higher match_score wins
  // 2. Lowest current workload wins the tie
  // 3. Deterministic alphabetical fallback by candidate name/id
  scoredCandidates.sort((a, b) => {
    if (b.match_score !== a.match_score) {
      return b.match_score - a.match_score;
    }
    // Tiebreaker: lowest current workload wins
    const loadA = parseInt(a.workload, 10) || 0;
    const loadB = parseInt(b.workload, 10) || 0;
    if (loadA !== loadB) {
      return loadA - loadB;
    }
    // Secondary tiebreaker: stable alphabetical
    const nameA = a.name || a.candidate_id || '';
    const nameB = b.name || b.candidate_id || '';
    return nameA.localeCompare(nameB);
  });

  return scoredCandidates;
}

module.exports = {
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
  calculateMedian,
  capOutliers,
  parseSkillsArray,
  DEFAULT_WEIGHTS,
  RETRAINING_CADENCE_DAYS
};

