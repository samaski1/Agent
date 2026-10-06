// AI Silent Task Failure Monitor — Detection Engine
// Scans active tasks using 5 behavioral signals from within the PMO system itself.
// No external tools (GitHub/Jira) required.


const daysBetween = (dateA, dateB) => {
  const diff = dateB - dateA;
  return Math.floor(diff / (1000 * 60 * 60 * 24));
};

/**
 * Finds the last recorded activity date for a given task.
 * Checks: activityFeed entries → task.lastActivityAt → task.startedAt
 */
const getLastActivityDate = (task, activityFeed) => {
  const titleSnippet = task.title.toLowerCase().substring(0, 25);
  const entries = activityFeed.filter(act =>
    act.taskId === task.id ||
    (act.target && act.target.toLowerCase().includes(titleSnippet)) ||
    (act.detail && act.detail.toLowerCase().includes(titleSnippet))
  );

  if (entries.length > 0) {
    const sorted = [...entries].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    return new Date(sorted[0].timestamp);
  }

  if (task.lastUpdated) return new Date(task.lastUpdated);
  if (task.updatedAt) return new Date(task.updatedAt);
  if (task.lastActivityAt) return new Date(task.lastActivityAt);
  if (task.startedAt) return new Date(task.startedAt);
  return null;
};

/**
 * Main scanner. Analyzes all In Progress + Blocked tasks using 5 behavioral signals.
 * Returns an array of flagged task objects sorted by risk score (highest first).
 *
 * @param {Array} tasks - All tasks from state
 * @param {Array} activityFeed - Activity feed entries from state
 * @param {Array} users - Users list from state
 * @returns {Array} Flagged task alerts with scores, classification, reasons, and actions
 */
export function scanForSilentFailures(tasks = [], activityFeed = [], users = [], scanDate = new Date()) {
  const now = new Date(scanDate);
  const flagged = [];

  const activeTasks = tasks.filter(t =>
    t.status === 'In Progress' || t.status === 'Blocked'
  );

  for (const task of activeTasks) {
    let score = 0;
    const reasons = [];
    const suggestedActions = [];

    const assignee = users.find(u => u.id === task.assigneeId);

    // ─── Signal 1: Activity Feed Silence ─────────────────────────────────────
    const lastActivityDate = getLastActivityDate(task, activityFeed);
    const daysSinceActivity = lastActivityDate ? Math.max(0, daysBetween(lastActivityDate, now)) : 0;

    if (daysSinceActivity >= 10) {
      score += 55;
      reasons.push(`No activity for ${daysSinceActivity} days — well past critical silence threshold`);
      suggestedActions.push(`Immediate check-in with ${assignee?.name || 'the assignee'} required`);
      suggestedActions.push('Consider emergency reassignment if no response within 24h');
    } else if (daysSinceActivity >= 5) {
      score += 35;
      reasons.push(`No activity updates for ${daysSinceActivity} days`);
      suggestedActions.push(`Schedule an urgent progress sync with ${assignee?.name || 'the assignee'}`);
    } else if (daysSinceActivity >= 3) {
      score += 20;
      reasons.push(`Task has been silent for ${daysSinceActivity} days`);
      suggestedActions.push(`Send a check-in reminder to ${assignee?.name || 'the assignee'}`);
    }

    // ─── Signal 2: Deadline Breach ────────────────────────────────────────────
    if (task.deadline) {
      const deadline = new Date(task.deadline);
      const daysOverdue = daysBetween(deadline, now);
      if (daysOverdue > 0) {
        score += Math.min(30, 10 + daysOverdue * 3);
        reasons.push(`Overdue by ${daysOverdue} day${daysOverdue !== 1 ? 's' : ''} (deadline: ${task.deadline})`);
        suggestedActions.push('Raise a formal escalation to the project manager');
      }
    }

    // ─── Signal 3: Effort Overrun ─────────────────────────────────────────────
    if (task.estimatedHours > 0 && task.loggedHours > 0) {
      const overrunPct = ((task.loggedHours - task.estimatedHours) / task.estimatedHours) * 100;
      if (overrunPct > 30) {
        score += 15;
        const hrs = `${task.loggedHours}h logged vs ${task.estimatedHours}h estimated`;
        reasons.push(`Hours overrun: ${hrs} (${Math.round(overrunPct)}% over budget)`);
        suggestedActions.push('Re-scope the task or distribute remaining work to another developer');
      }
    }

    // ─── Signal 4: Repeated Reassignments ────────────────────────────────────
    if (task.reassignmentCount > 0) {
      const pts = task.reassignmentCount * 5;
      score += pts;
      reasons.push(`Task has been reassigned ${task.reassignmentCount} time${task.reassignmentCount !== 1 ? 's' : ''} — signals ownership instability`);
    }

    // ─── Signal 5: Zero-Progress Despite Being Started ───────────────────────
    if (task.startedAt && task.progress < 15) {
      const daysSinceStart = daysBetween(new Date(task.startedAt), now);
      if (daysSinceStart > 7) {
        score += 20;
        reasons.push(`Task started ${daysSinceStart} days ago but only ${task.progress}% complete`);
        suggestedActions.push('Review whether the task scope is feasible or if blockers are undisclosed');
      }
    }

    // Cap at 100
    score = Math.min(100, score);

    // Only flag if score meets threshold
    if (score >= 30) {
      let classification;
      if (score >= 85) classification = 'Critical Stall';
      else if (score >= 60) classification = 'Silent Failure';
      else classification = 'At Risk';

      const deadline = task.deadline ? new Date(task.deadline) : null;
      const daysOverdue = deadline ? Math.max(0, daysBetween(deadline, now)) : 0;

      flagged.push({
        task,
        assignee,
        riskScore: score,
        classification,
        daysSinceActivity,
        daysOverdue,
        reasons,
        suggestedActions,
        scannedAt: now.toISOString()
      });
    }
  }

  // Sort by risk score descending
  return flagged.sort((a, b) => b.riskScore - a.riskScore);
}

/**
 * Returns aggregate summary stats from a set of flagged alerts.
 * @param {Array} flagged - Output from scanForSilentFailures
 */
export function getMonitorSummary(flagged = []) {
  return {
    total: flagged.length,
    criticalStalls: flagged.filter(f => f.classification === 'Critical Stall').length,
    silentFailures: flagged.filter(f => f.classification === 'Silent Failure').length,
    atRisk: flagged.filter(f => f.classification === 'At Risk').length,
    avgRiskScore: flagged.length > 0
      ? Math.round(flagged.reduce((sum, f) => sum + f.riskScore, 0) / flagged.length)
      : 0
  };
}
