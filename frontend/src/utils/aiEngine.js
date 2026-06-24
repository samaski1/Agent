// Local AI Analytics Calculations for PMO OS

export function getProjectHealthScore(project, projectTasks = []) {
  if (!project) return 100;
  
  // Calculate average health from task states, delays and blockages
  const totalTasks = projectTasks.length;
  if (totalTasks === 0) return 90; // Default startup health
  
  const blockedTasks = projectTasks.filter(t => t.status === 'Blocked').length;
  const completedTasks = projectTasks.filter(t => t.status === 'Completed').length;
  const overdueTasks = projectTasks.filter(t => {
    return t.status !== 'Completed' && new Date(t.deadline) < new Date('2026-06-20');
  }).length;

  let score = 100;
  
  // Deduct for blocked tasks
  score -= (blockedTasks / totalTasks) * 50;
  // Deduct for overdue tasks
  score -= (overdueTasks / totalTasks) * 35;
  // Account for low progress relative to timeline
  const today = new Date('2026-06-20');
  const start = new Date(project.startDate);
  const end = new Date(project.endDate);
  
  if (today > start && end > start) {
    const elapsedRatio = Math.min((today - start) / (end - start), 1);
    const progressDiff = (elapsedRatio * 100) - project.progress;
    if (progressDiff > 15) {
      score -= Math.min(progressDiff * 0.8, 25);
    }
  }

  return Math.max(Math.round(score), 10);
}

export function predictProjectDelay(project, projectTasks = []) {
  if (!project) return 0;
  
  const score = getProjectHealthScore(project, projectTasks);
  // Delay probability is roughly inverse to health score
  let probability = 100 - score;
  
  // Adjust based on hard counts
  const blockedCount = projectTasks.filter(t => t.status === 'Blocked').length;
  if (blockedCount > 0) probability += 10;
  
  return Math.min(Math.max(Math.round(probability), 5), 95);
}

export function recommendResource(task, users = []) {
  if (!task || !users.length) return [];
  
  const candidates = users.filter(u => u.available && u.role !== 'Leadership');
  
  const ranked = candidates.map(user => {
    let score = 0;
    
    // Skill matches
    const skillMatches = user.skills.filter(skill => {
      const lowerSkill = skill.toLowerCase();
      const titleMatch = task.title.toLowerCase().includes(lowerSkill);
      const tagMatch = task.tags?.some(t => t.toLowerCase().includes(lowerSkill));
      const descMatch = task.description.toLowerCase().includes(lowerSkill);
      return titleMatch || tagMatch || descMatch;
    }).length;
    
    score += skillMatches * 30;
    
    // Workload penalty (lower workload is better)
    score += (100 - user.workload) * 0.5;
    
    return {
      user,
      score: Math.round(score),
      skillMatches
    };
  });
  
  // Return top 3 candidates sorted by score descending
  return ranked
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(item => ({
      ...item.user,
      matchScore: item.score,
      skillMatchesCount: item.skillMatches
    }));
}

export function generateAIInsights(projects = [], tasks = [], risks = [], escalations = [], users = []) {
  const insights = [];

  // Insight 1: Blocked critical task impacting LMS Modernization
  const lmsBlocked = tasks.find(t => t.projectId === 'p1' && t.status === 'Blocked' && t.priority === 'Critical');
  if (lmsBlocked) {
    insights.push({
      id: 'ins1',
      type: 'blocker',
      priority: 'Critical',
      title: 'Critical Blockage in IND-LMS',
      detail: `Task "${lmsBlocked.title}" is Blocked. This blocks CIBIL disbursal milestones and increases regulatory risk.`,
      action: 'Reassign JWT Gateway token review or adjust resource allocation.',
      projectId: 'p1',
      icon: 'AlertTriangle'
    });
  }

  // Insight 2: Resource overload detection
  const overloadedUser = users.find(u => u.workload >= 85);
  if (overloadedUser) {
    insights.push({
      id: 'ins2',
      type: 'resource',
      priority: 'High',
      title: `Resource Overload: ${overloadedUser.name}`,
      detail: `${overloadedUser.name} (${overloadedUser.role}) is loaded at ${overloadedUser.workload}% capacities. Risk of burnout and task delays.`,
      action: 'Offload non-critical tasks to Rahul Gupta or Sneha Patel.',
      projectId: null,
      icon: 'UserMinus'
    });
  }

  // Insight 3: Project delay forecast
  projects.forEach(p => {
    const projectTasks = tasks.filter(t => t.projectId === p.id);
    const delayProb = predictProjectDelay(p, projectTasks);
    if (delayProb > 60 && p.health !== 'Delayed') {
      insights.push({
        id: `ins_delay_${p.id}`,
        type: 'delay',
        priority: 'High',
        title: `High Delay Forecast for ${p.code}`,
        detail: `${p.name} has a ${delayProb}% probability of schedule slippage due to unresolved blockers.`,
        action: 'Review resource availability and expedite open escalations.',
        projectId: p.id,
        icon: 'TrendingUp'
      });
    }
  });

  // Insight 4: Active critical escalations
  const activeEsc = escalations.filter(e => e.status !== 'Resolved' && e.priority === 'Critical');
  if (activeEsc.length > 0) {
    insights.push({
      id: 'ins4',
      type: 'escalation',
      priority: 'Critical',
      title: `${activeEsc.length} Open Critical Escalation(s)`,
      detail: `Critical path issues require senior leadership approvals. Chennai customs or JVM memory leaks are pending review.`,
      action: 'Conduct quick sync with Karan Joshi / Priya Sharma to resolve.',
      projectId: null,
      icon: 'Zap'
    });
  }

  // Insight 5: Budget depletion warning
  projects.forEach(p => {
    if (p.spent / p.budget > 0.75) {
      insights.push({
        id: `ins_budget_${p.id}`,
        type: 'budget',
        priority: 'High',
        title: `Budget Threshold Alert: ${p.code}`,
        detail: `Actual spent is at ${Math.round((p.spent / p.budget) * 100)}% of total INR ${p.budget / 100000} Lakhs budget allocations.`,
        action: 'Perform audit log burn review to identify scope creeps.',
        projectId: p.id,
        icon: 'DollarSign'
      });
    }
  });

  return insights.slice(0, 6);
}

export function generateStandupBriefing(projects = [], tasks = [], escalations = []) {
  const activeTasks = tasks.filter(t => t.status === 'In Progress' || t.status === 'Review');
  const blockedTasks = tasks.filter(t => t.status === 'Blocked');
  const activeEsc = escalations.filter(e => e.status !== 'Resolved');
  
  const atRiskProjects = projects.filter(p => p.health === 'At Risk' || p.health === 'Delayed');

  // Summary counts
  const summary = `Portfolio standup: ${activeTasks.length} tasks actively in flight across ${projects.length} banking divisions. ${blockedTasks.length} blockages registered.`;

  // Tasks that require zero discussion (On track, progressing)
  const noDiscussion = activeTasks
    .filter(t => t.status === 'In Progress' && t.progress > 50 && t.priority !== 'Critical')
    .map(t => {
      const proj = projects.find(p => p.id === t.projectId);
      return `${proj ? proj.code : 'IND'}: "${t.title}" is ${t.progress}% complete.`;
    });

  // At-risk projects list
  const atRisk = atRiskProjects.map(p => {
    const projBlocked = blockedTasks.filter(t => t.projectId === p.id).length;
    return `${p.code} (${p.name}): Currently marked ${p.health} with ${projBlocked} blocked task(s).`;
  });

  // Items requiring immediate standup discussion
  const needsDiscussion = [];
  
  blockedTasks.forEach(t => {
    const proj = projects.find(p => p.id === t.projectId);
    needsDiscussion.push({
      type: 'Blocked Task',
      title: `${proj ? proj.code : 'IND'}: ${t.title}`,
      detail: `Blocked. Priority: ${t.priority}. Assigned to: User ID ${t.assigneeId}. Needs dependency clearance.`
    });
  });

  activeEsc.forEach(esc => {
    const proj = projects.find(p => p.id === esc.projectId);
    needsDiscussion.push({
      type: 'Escalation',
      title: `${proj ? proj.code : 'IND'}: ${esc.title}`,
      detail: `Assigned to: User ID ${esc.assignedToId}. Status: ${esc.status}. Due Date: ${esc.dueDate}.`
    });
  });

  return {
    summary,
    noDiscussion,
    atRisk,
    needsDiscussion
  };
}

export function getPortfolioMetrics(projects = [], tasks = [], risks = [], escalations = [], users = []) {
  const totalProjects = projects.length;
  if (totalProjects === 0) {
    return { avgHealth: 0, atRisk: 0, openEsc: 0, highRisks: 0, overloaded: 0, budgetPct: 0, overdueTasks: 0, blockedTasks: 0, totalProjects: 0 };
  }

  let totalHealth = 0;
  projects.forEach(p => {
    const projectTasks = tasks.filter(t => t.projectId === p.id);
    totalHealth += getProjectHealthScore(p, projectTasks);
  });
  
  const avgHealth = Math.round(totalHealth / totalProjects);
  const atRisk = projects.filter(p => p.health === 'At Risk' || p.health === 'Delayed').length;
  const openEsc = escalations.filter(e => e.status !== 'Resolved').length;
  
  const highRisks = risks.filter(r => r.score >= 8.0 && r.status === 'Open').length;
  const overloaded = users.filter(u => u.workload >= 85).length;
  
  let totalAllocated = 0;
  let totalSpent = 0;
  projects.forEach(p => {
    totalAllocated += p.budget;
    totalSpent += p.spent;
  });
  
  const budgetPct = totalAllocated > 0 ? Math.round((totalSpent / totalAllocated) * 100) : 0;
  
  const overdueTasks = tasks.filter(t => {
    return t.status !== 'Completed' && new Date(t.deadline) < new Date('2026-06-20');
  }).length;
  
  const blockedTasks = tasks.filter(t => t.status === 'Blocked').length;

  return {
    avgHealth,
    atRisk,
    openEsc,
    highRisks,
    overloaded,
    budgetPct,
    overdueTasks,
    blockedTasks,
    totalProjects
  };
}
