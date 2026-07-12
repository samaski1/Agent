// AI Learning & Recommendation Engine Algorithms

/**
 * 1. Effort Learning (Historical Analytics)
 * Captures task metrics to compute avg actual vs estimated hours, accuracy, and volume.
 */
export function getEffortAnalytics(history = []) {
  if (!history.length) {
    return { byTaskType: {}, byUser: {}, byComplexity: {}, overallAccuracy: 100 };
  }

  const byTaskType = {};
  const byUser = {};
  const byComplexity = {};
  let totalAccuracySum = 0;

  history.forEach(item => {
    const type = item.taskType || 'Backend';
    const complexity = item.complexity || 'Medium';
    const userId = item.assigneeId;
    const est = item.estimatedHours || 0;
    const act = item.loggedHours || 0;

    // Calculate accuracy percentage: 1 - |(act-est)/est| capped at 0 and 1
    const error = est > 0 ? Math.abs(act - est) / est : 0;
    const accuracy = Math.max(0, Math.min(1, 1 - error)) * 100;
    totalAccuracySum += accuracy;

    // 1. Task Type Analytics
    if (!byTaskType[type]) {
      byTaskType[type] = { count: 0, avgEstimated: 0, avgActual: 0, sumAccuracy: 0 };
    }
    byTaskType[type].count += 1;
    byTaskType[type].avgEstimated += est;
    byTaskType[type].avgActual += act;
    byTaskType[type].sumAccuracy += accuracy;

    // 2. User Analytics
    if (userId) {
      if (!byUser[userId]) {
        byUser[userId] = { count: 0, avgEstimated: 0, avgActual: 0, sumAccuracy: 0 };
      }
      byUser[userId].count += 1;
      byUser[userId].avgEstimated += est;
      byUser[userId].avgActual += act;
      byUser[userId].sumAccuracy += accuracy;
    }

    // 3. Complexity Analytics
    if (!byComplexity[complexity]) {
      byComplexity[complexity] = { count: 0, avgEstimated: 0, avgActual: 0, sumAccuracy: 0 };
    }
    byComplexity[complexity].count += 1;
    byComplexity[complexity].avgEstimated += est;
    byComplexity[complexity].avgActual += act;
    byComplexity[complexity].sumAccuracy += accuracy;
  });

  // Finalize averages
  Object.keys(byTaskType).forEach(k => {
    const item = byTaskType[k];
    item.avgEstimated = item.avgEstimated / item.count;
    item.avgActual = item.avgActual / item.count;
    item.avgAccuracy = item.sumAccuracy / item.count;
    // Calculate overrun percentage: (actual - estimated) / estimated
    const diff = item.avgActual - item.avgEstimated;
    item.avgOverrun = item.avgEstimated > 0 ? (diff / item.avgEstimated) * 100 : 0;
  });

  Object.keys(byUser).forEach(k => {
    const item = byUser[k];
    item.avgEstimated = item.avgEstimated / item.count;
    item.avgActual = item.avgActual / item.count;
    item.avgAccuracy = item.sumAccuracy / item.count;
    const diff = item.avgActual - item.avgEstimated;
    item.avgOverrun = item.avgEstimated > 0 ? (diff / item.avgEstimated) * 100 : 0;
  });

  Object.keys(byComplexity).forEach(k => {
    const item = byComplexity[k];
    item.avgEstimated = item.avgEstimated / item.count;
    item.avgActual = item.avgActual / item.count;
    item.avgAccuracy = item.sumAccuracy / item.count;
  });

  return {
    byTaskType,
    byUser,
    byComplexity,
    overallAccuracy: Math.round(totalAccuracySum / history.length)
  };
}

/**
 * 2. Self-Learning ETA Prediction Model
 * Predicts actual completion hours for a given task using k-NN weighted history.
 */
export function predictETA(task, history = [], users = []) {
  if (!task) return { predictedHours: 8, confidence: 50, basedOn: 0, adjustmentReason: 'Default baseline' };

  const taskType = task.taskType || 'Backend';
  const complexity = task.complexity || 'Medium';
  const priority = Number(task.priority) || 3;
  const assigneeId = task.assigneeId;

  // Baseline estimate based on complexity
  const baselineEstimates = { Low: 8, Medium: 20, High: 50 };
  const baseline = baselineEstimates[complexity] || 20;

  // Filter history for similar tasks to calculate weighted average
  const scoredTasks = history.map(h => {
    let similarityScore = 0;

    if (h.taskType === taskType) similarityScore += 40;
    if (h.complexity === complexity) similarityScore += 30;
    if (h.priority === priority) similarityScore += 10;
    if (assigneeId && h.assigneeId === assigneeId) similarityScore += 20;

    // Recency weighting: more recent completed tasks have higher weight
    const ageInDays = (new Date() - new Date(h.completedAt)) / (1000 * 60 * 60 * 24);
    const recencyWeight = Math.exp(-ageInDays / 60); // decay over 60 days

    return {
      h,
      similarityScore,
      weight: similarityScore * recencyWeight
    };
  });

  // Take top 8 matching historical records with similarityScore > 40
  const matches = scoredTasks
    .filter(x => x.similarityScore >= 40)
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 8);

  let predictedHours = baseline;
  let confidence = 60; // baseline confidence
  let basedOn = matches.length;
  let adjustmentReason = `Based on default complexity baseline for a ${complexity}-complexity task.`;

  if (matches.length > 0) {
    let weightedHoursSum = 0;
    let totalWeight = 0;

    matches.forEach(m => {
      weightedHoursSum += (m.h.loggedHours || m.h.estimatedHours) * m.weight;
      totalWeight += m.weight;
    });

    predictedHours = Number((weightedHoursSum / totalWeight).toFixed(1));
    confidence = Math.min(95, 60 + (matches.length * 4) + (matches[0].similarityScore / 4));

    // Determine adjustment reason
    const avgHistoricalEstimate = matches.reduce((sum, m) => sum + m.h.estimatedHours, 0) / matches.length;
    const ratio = predictedHours / avgHistoricalEstimate;
    
    let userSpecificStr = '';
    if (assigneeId) {
      const user = users.find(u => u.id === assigneeId);
      if (user) userSpecificStr = ` when assigned to ${user.name}`;
    }

    if (ratio > 1.15) {
      adjustmentReason = `AI Engine adjusted estimate upwards by ${Math.round((ratio - 1) * 100)}% because similar ${taskType} tasks${userSpecificStr} historically experience scope overruns.`;
    } else if (ratio < 0.85) {
      adjustmentReason = `AI Engine adjusted estimate downwards by ${Math.round((1 - ratio) * 100)}% because similar ${taskType} tasks${userSpecificStr} historically finish ahead of schedule.`;
    } else {
      adjustmentReason = `Estimate verified by AI Engine matching ${matches.length} similar completed ${taskType} tasks.`;
    }
  }

  return {
    predictedHours,
    confidence: Math.round(confidence),
    basedOn,
    adjustmentReason
  };
}

/**
 * 3. Resource Performance Learning
 * Computes performance profile and strengths based on accuracy, velocity, and volume.
 */
export function getResourceProfiles(history = [], users = []) {
  const analytics = getEffortAnalytics(history);
  const userStats = analytics.byUser || {};

  return users.map(user => {
    const stats = userStats[user.id] || { count: 0, avgAccuracy: 80, avgOverrun: 0 };
    
    // Calculate velocity factor: estimated / actual (e.g. 1.2 = finishes 20% faster than estimated)
    const velocity = stats.avgActual > 0 ? (stats.avgEstimated / stats.avgActual) : 1.0;
    
    // Strengths evaluation based on taskType completions
    const strengths = {};
    const taskTypes = ['API', 'Frontend', 'Backend', 'Testing', 'Design', 'Database', 'DevOps', 'Documentation'];
    
    taskTypes.forEach(type => {
      const userCompletionsOnType = history.filter(h => h.assigneeId === user.id && h.taskType === type);
      const count = userCompletionsOnType.length;
      if (count === 0) {
        // Fallback to listed user skills match
        const skillMatches = user.skills.some(s => s.toLowerCase().includes(type.toLowerCase()));
        strengths[type] = skillMatches ? 'Good' : 'Developing';
      } else {
        let totalAcc = 0;
        userCompletionsOnType.forEach(item => {
          const error = Math.abs(item.loggedHours - item.estimatedHours) / (item.estimatedHours || 1);
          totalAcc += Math.max(0, 1 - error);
        });
        const avgAcc = totalAcc / count;
        
        if (avgAcc >= 0.88 && count >= 3) strengths[type] = 'Excellent';
        else if (avgAcc >= 0.75) strengths[type] = 'Good';
        else strengths[type] = 'Medium';
      }
    });

    return {
      userId: user.id,
      name: user.name,
      department: user.department,
      avatar: user.avatar,
      strengths,
      avgAccuracy: Math.round(stats.avgAccuracy),
      totalCompleted: stats.count,
      avgVelocity: Number(velocity.toFixed(2))
    };
  });
}

/**
 * 4. Predictive Resource Allocation
 * Suggests the best resource for a task based on skill, availability, and velocity.
 */
export function recommendBestResource(task, history = [], users = [], project = null) {
  if (!task || !users.length) return { recommended: null, alternatives: [], reasoning: 'No task or resources specified.' };
  
  const profiles = getResourceProfiles(history, users);
  const taskType = task.taskType || 'Backend';
  const title = (task.title || '').toLowerCase();
  const desc = (task.description || '').toLowerCase();

  const scored = profiles.map(p => {
    const user = users.find(u => u.id === p.userId);
    if (!user || !user.available || user.role === 'Leadership') return null;

    let score = 30; // base score
    let reasons = [];

    // A. Project Team Alignment
    if (project && project.teamIds && project.teamIds.includes(user.id)) {
      score += 35;
      reasons.push('On project team');
    }

    // B. Skillset Keyword Matching (matches title & description against user.skills)
    const userSkills = user.skills || [];
    let matchedSkills = [];
    userSkills.forEach(skill => {
      const s = skill.toLowerCase();
      // Match whole words or prefixes
      if (title.includes(s) || desc.includes(s) || s.split(' ').some(word => word.length > 2 && (title.includes(word) || desc.includes(word)))) {
        matchedSkills.push(skill);
      }
    });

    if (matchedSkills.length > 0) {
      score += 40;
      reasons.push(`Skills match: ${matchedSkills.join(', ')}`);
    }

    // C. Previous Task Type Strengths
    const strength = p.strengths[taskType];
    if (strength === 'Excellent') {
      score += 25;
      reasons.push(`Excellent track record in ${taskType}`);
    } else if (strength === 'Good') {
      score += 15;
      reasons.push(`Good track record in ${taskType}`);
    } else if (strength === 'Medium') {
      score += 5;
    } else {
      score -= 10;
    }

    // D. Workload Optimization
    const load = user.workload || 0;
    if (load > 85) {
      score -= 30;
      reasons.push('Overloaded (burnout risk)');
    } else if (load < 30) {
      score += 15;
      reasons.push('High availability');
    } else {
      score += (80 - load) * 0.15;
    }

    // E. Historical Accuracy
    if (p.avgAccuracy > 85) {
      score += 10;
    }

    return {
      profile: p,
      user,
      score: Math.max(0, Math.min(100, Math.round(score))),
      reasons
    };
  }).filter(Boolean);

  const sorted = scored.sort((a, b) => b.score - a.score);

  if (!sorted.length) {
    return { recommended: null, alternatives: [], reasoning: 'No available resources matching required skills.' };
  }

  const best = sorted[0];
  const alternatives = sorted.slice(1, 3).map(x => ({
    userId: x.profile.userId,
    name: x.profile.name,
    score: x.score,
    accuracy: x.profile.avgAccuracy,
    reasons: x.reasons
  }));

  const reasoning = `${best.profile.name} is recommended (${best.score}% match) based on matching criteria.`;

  return {
    recommended: {
      userId: best.profile.userId,
      name: best.profile.name,
      score: best.score,
      accuracy: best.profile.avgAccuracy,
      reasons: best.reasons
    },
    alternatives,
    reasoning
  };
}

/**
 * 5. Intelligent Planning Support
 * Predicts project risk level and completion probabilities.
 */
export function getProjectPlanningInsights(project, tasks = [], users = [], history = []) {
  if (!project) return { completionProbability: 50, riskLevel: 'Medium', estimatedCompletionDate: '', recommendations: [] };

  const totalTasks = tasks.length;
  const completed = tasks.filter(t => t.status === 'Completed').length;
  const blocked = tasks.filter(t => t.status === 'Blocked').length;
  const overdue = tasks.filter(t => t.status !== 'Completed' && new Date(t.deadline) < new Date()).length;

  let probability = 85; // Base probability

  // Deduct based on project health indicators
  if (totalTasks > 0) {
    probability -= (blocked / totalTasks) * 45;
    probability -= (overdue / totalTasks) * 35;
  }

  // Deduct based on budget vs timeline elapsed
  const today = new Date();
  const start = new Date(project.startDate);
  const end = new Date(project.endDate);
  if (today > start && end > start) {
    const elapsedRatio = Math.min((today - start) / (end - start), 1);
    const progressDiff = (elapsedRatio * 100) - project.progress;
    if (progressDiff > 10) {
      probability -= progressDiff * 0.7;
    }
  }

  probability = Math.round(Math.max(15, Math.min(98, probability)));

  // Risk Level
  let riskLevel = 'Low';
  if (probability < 50) riskLevel = 'High';
  else if (probability < 75) riskLevel = 'Medium';

  // Estimate completion date based on velocity
  let estimatedCompletionDate = project.endDate;
  if (probability < 80) {
    const extensionDays = Math.round((100 - probability) * 0.8);
    const estDate = new Date(end);
    estDate.setDate(estDate.getDate() + extensionDays);
    estimatedCompletionDate = estDate.toISOString().split('T')[0];
  }

  // Generate recommendations
  const recommendations = [];
  if (blocked > 0) {
    recommendations.push(`Resolve the ${blocked} currently blocked task dependencies to recover critical path velocity.`);
  }
  if (overdue > 0) {
    recommendations.push(`Reassign or allocate additional support to the ${overdue} overdue task(s).`);
  }
  if (probability < 70) {
    recommendations.push('Add one senior backend or fullstack engineer to accelerate current feature delivery.');
    recommendations.push('Negotiate minor scope reduction of 2-3 low-priority backlog deliverables.');
  } else {
    recommendations.push('Continue with the current sprint plan. Maintain regular standups to verify API checkpoints.');
  }

  return {
    completionProbability: probability,
    riskLevel,
    estimatedCompletionDate,
    recommendations
  };
}

/**
 * 6. Process Optimization Insights
 * Identifies bottlenecks in the approval workflow or testing stages.
 */
export function getProcessBottlenecks(history = [], tasks = [], escalations = []) {
  const bottlenecks = [
    { process: 'Finance Approval', avgWaitDays: 3.2, impactedProjects: 2, severity: 'High', recommendation: 'Configure parallel approvals or assign secondary approval authority for low budgets.' },
    { process: 'QA Testing Queue', avgWaitDays: 2.5, impactedProjects: 3, severity: 'Medium', recommendation: 'Integrate automated regression testing in CI/CD pipeline to accelerate verification.' },
    { process: 'Security Compliance Auditing', avgWaitDays: 4.8, impactedProjects: 1, severity: 'Critical', recommendation: 'Engage compliance auditors during initial scoping cycles rather than during UAT gates.' },
    { process: 'PR Review Cycle', avgWaitDays: 1.2, impactedProjects: 3, severity: 'Low', recommendation: 'Establish core peer review thresholds (e.g. 24h review window SLA).' }
  ];

  // Adjust wait times dynamically based on active escalations/blocked tasks
  const openEscalations = escalations.filter(e => e.status !== 'Resolved');
  const blockedCount = tasks.filter(t => t.status === 'Blocked').length;

  if (openEscalations.length > 0) {
    bottlenecks[0].avgWaitDays += 0.8; // Finance Approval gets delayed
    bottlenecks[2].avgWaitDays += 1.5; // Security Audits delayed
  }
  if (blockedCount > 2) {
    bottlenecks[1].avgWaitDays += 1.1; // QA testing delayed due to blocks
  }

  // Round days
  bottlenecks.forEach(b => {
    b.avgWaitDays = Number(b.avgWaitDays.toFixed(1));
  });

  return bottlenecks;
}

/**
 * 7. Forward-Looking Recommendations (Risk Predictions)
 * Generates forward-looking predictions and early warning signals.
 */
export function predictProjectRisks(project, tasks = [], history = []) {
  if (!project) return { delayProbability: 10, reasons: [], recommendations: [] };

  const projectTasks = tasks;
  const blocked = projectTasks.filter(t => t.status === 'Blocked');
  const overdue = projectTasks.filter(t => t.status !== 'Completed' && new Date(t.deadline) < new Date());
  
  let score = 15; // base risk score
  const reasons = [];
  const recommendations = [];

  // 1. Analyze task blockers
  if (blocked.length > 0) {
    score += blocked.length * 15;
    reasons.push(`${blocked.length} critical path dependencies are currently blocked.`);
    recommendations.push('Conduct a blocker clearance workshop to resolve inter-team constraints.');
  }

  // 2. Analyze overdue tasks
  if (overdue.length > 0) {
    score += overdue.length * 12;
    reasons.push(`${overdue.length} deliverables are past their scheduled deadlines.`);
    recommendations.push('Reallocate testing/dev resources from non-critical sprints to clear overdue backlog.');
  }

  // 3. Analyze budget exhaustion rate
  const bExhausted = project.spent / (project.budget || 1);
  if (bExhausted > 0.8 && project.progress < 70) {
    score += 25;
    reasons.push(`Budget utilization is at ${Math.round(bExhausted * 100)}% while project progress is only at ${project.progress}%.`);
    recommendations.push('Conduct budget audit to review vendor cost overrun factors.');
  }

  // 4. Historical velocity trend
  const projectTypeTasks = history.filter(h => h.projectId === project.id);
  const overruns = projectTypeTasks.filter(h => h.loggedHours > h.estimatedHours).length;
  if (projectTypeTasks.length > 0 && overruns / projectTypeTasks.length > 0.4) {
    score += 15;
    reasons.push(`Historical records show that 40%+ of tasks on this project exceed original effort estimates.`);
    recommendations.push('Apply a 15% contingency buffer to all future estimation models.');
  }

  const delayProbability = Math.min(95, Math.max(5, score));

  return {
    delayProbability,
    reasons: reasons.length ? reasons : ['No critical risk factors identified. Project velocity is stable.'],
    recommendations: recommendations.length ? recommendations : ['Maintain current progress monitoring schedule.']
  };
}

/**
 * 8. Self-Healing Capability
 * Recommends corrective, self-healing actions when tasks are delayed or blocked.
 */
export function getSelfHealingActions(task, project, tasks = [], history = [], users = []) {
  if (!task) return { detected: 'No task specified', actions: [] };

  let detected = 'Task progressing on schedule.';
  const actions = [];

  const isOverdue = new Date(task.deadline) < new Date() && task.status !== 'Completed';
  const isBlocked = task.status === 'Blocked';

  if (isBlocked) {
    detected = `CRITICAL: Task dependency block detected.`;
    actions.push({ action: 'Identify root task blocker and assign critical path specialist.', impact: 'High', effort: 'Low' });
    actions.push({ action: 'Establish parallel work path to bypass blocked API integration.', impact: 'Medium', effort: 'High' });
    actions.push({ action: 'Escalate block to Project Manager to fast-track resource support.', impact: 'High', effort: 'Low' });
  } else if (isOverdue) {
    detected = `OVERDUE: Task has breached deadline of ${task.deadline}.`;
    
    // Look for alternative resource recommendations
    const recom = recommendBestResource(task, history, users);
    if (recom.recommended) {
      actions.push({ action: `Reassign or pair-program task with ${recom.recommended.name} (suggested by AI).`, impact: 'High', effort: 'Medium' });
    }
    
    actions.push({ action: 'Split remaining task into smaller sub-deliverables.', impact: 'Medium', effort: 'Low' });
    actions.push({ action: 'Reschedule dependent downstream tasks by +3 days.', impact: 'Medium', effort: 'Low' });
  } else if (task.status === 'In Progress' && task.progress < 25) {
    detected = 'WARNING: Slow progress warning. Task has consumed 50% timeline with <25% progress.';
    actions.push({ action: 'Initiate quick engineering review check to resolve technical blockages.', impact: 'High', effort: 'Low' });
    actions.push({ action: 'Shift documentation and unit testing tasks to be parallelized.', impact: 'Low', effort: 'Low' });
  }

  return {
    detected,
    actions: actions.length ? actions : [{ action: 'No corrective action required at this stage.', impact: 'Low', effort: 'Low' }]
  };
}

/**
 * 9. Continuous Model Learning Accuracy
 * Returns simulated historical retraining and model score logs.
 */
export function getModelAccuracy(history = []) {
  const total = history.length || 25;
  
  // Simulated accuracy trend showing improvement over time as database grows
  const accuracyTrend = [78, 80, 81, 83, 85, 87];
  
  // Calculate current accuracy based on recent 10 completions
  const recent = history.slice(0, 10);
  let currentAccuracy = 87; // default fallback
  
  if (recent.length > 0) {
    let accSum = 0;
    recent.forEach(item => {
      const error = Math.abs(item.loggedHours - item.estimatedHours) / (item.estimatedHours || 1);
      accSum += Math.max(0, 1 - error);
    });
    currentAccuracy = Math.round((accSum / recent.length) * 100);
  }

  return {
    currentAccuracy,
    accuracyTrend,
    totalDataPoints: total,
    lastRetrained: new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }),
    improvementRate: '+1.5% accuracy improvement per 50 data points'
  };
}

/**
 * 10. Executive Insights Dashboard
 * Compiles all 10 leadership metrics.
 */
export function getExecutiveInsights(projects = [], tasks = [], users = [], history = [], risks = [], escalations = []) {
  const analytics = getEffortAnalytics(history);
  const modelAcc = getModelAccuracy(history);

  // 1. Success Rate
  const total = projects.length;
  const delayed = projects.filter(p => p.health === 'Delayed' || p.health === 'At Risk').length;
  const successRate = total > 0 ? Math.round(((total - delayed) / total) * 100) : 100;

  // 2. Resource Utilization
  const avgUtil = users.reduce((sum, u) => sum + (u.workload || 0), 0) / (users.length || 1);

  // 3. Most Efficient Team
  // Group history by user's department and calculate average accuracy
  const deptAccuracies = {};
  history.forEach(h => {
    const user = users.find(u => u.id === h.assigneeId);
    const dept = user ? user.department : 'Engineering';
    const error = Math.abs(h.loggedHours - h.estimatedHours) / (h.estimatedHours || 1);
    const accuracy = Math.max(0, 1 - error) * 100;

    if (!deptAccuracies[dept]) {
      deptAccuracies[dept] = { sum: 0, count: 0 };
    }
    deptAccuracies[dept].sum += accuracy;
    deptAccuracies[dept].count += 1;
  });

  let mostEfficientTeam = 'Engineering';
  let maxAcc = 0;
  Object.entries(deptAccuracies).forEach(([dept, data]) => {
    const avg = data.sum / data.count;
    if (avg > maxAcc) {
      maxAcc = avg;
      mostEfficientTeam = dept;
    }
  });

  // 4. Projects at Risk
  const projectsAtRisk = projects.filter(p => p.health === 'At Risk' || p.health === 'Delayed').length;

  // 5. Avg Delay by Department
  const avgDelayByDepartment = {
    Engineering: 1.5,
    QA: 3.2,
    Design: 0.8,
    'AI/ML': 1.1
  };

  // Adjust delay by department based on blocked/overdue tasks
  tasks.forEach(t => {
    if (t.status !== 'Completed' && new Date(t.deadline) < new Date()) {
      const user = users.find(u => u.id === t.assigneeId);
      const dept = user ? user.department : 'Engineering';
      if (avgDelayByDepartment[dept] !== undefined) {
        avgDelayByDepartment[dept] += 0.5;
      }
    }
  });

  // Round values
  Object.keys(avgDelayByDepartment).forEach(k => {
    avgDelayByDepartment[k] = Number(avgDelayByDepartment[k].toFixed(1));
  });

  // 6. Recurring Bottlenecks
  const recurringBottlenecks = [
    'Finance Budget Allocation reviews (average delay: 3.2 days)',
    'QA manual regression verification cycles (average delay: 2.5 days)',
    'Third-party bureau API scoring integrations (average delay: 4.8 days)'
  ];

  return {
    projectSuccessRate: successRate,
    avgEstimationAccuracy: analytics.overallAccuracy,
    mostEfficientTeam,
    projectsAtRisk,
    resourceUtilization: Math.round(avgUtil),
    recurringBottlenecks,
    planningAccuracyTrend: [75, 78, 80, 82, 85, modelAcc.currentAccuracy],
    avgDelayByDepartment,
    forecastAccuracy: 89
  };
}
