// Local AI Analytics Calculations for PMO OS

export function getProjectHealthScore(project, projectTasks = []) {
  if (!project) return 100;
  
  // Calculate average health from task states, delays and blockages
  const totalTasks = projectTasks.length;
  if (totalTasks === 0) return 90; // Default startup health
  
  const blockedTasks = projectTasks.filter(t => t.status === 'Blocked').length;
  const completedTasks = projectTasks.filter(t => t.status === 'Completed').length;
  const overdueTasks = projectTasks.filter(t => {
    return t.status !== 'Completed' && new Date(t.deadline) < new Date();
  }).length;

  let score = 100;
  
  // Deduct for blocked tasks
  score -= (blockedTasks / totalTasks) * 50;
  // Deduct for overdue tasks
  score -= (overdueTasks / totalTasks) * 35;
  // Account for low progress relative to timeline
  const today = new Date();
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

import { ENABLE_FINANCIAL_METRICS } from '../config/features.js';

export function generateAIInsights(projects = [], tasks = [], risks = [], escalations = [], users = []) {
  const insights = [];

  // Insight 1: Blocked critical & high tasks across all projects
  const blockedTasks = tasks.filter(t => t.status === 'Blocked');
  const criticalBlocked = blockedTasks.filter(t => t.priority === 'Critical' || t.severity === 'Critical');
  
  criticalBlocked.forEach(blockedTask => {
    const proj = projects.find(p => p.id === blockedTask.projectId);
    const projCode = proj ? proj.code : (blockedTask.projectId === 'p1' ? 'IND-LMS' : 'IND');
    insights.push({
      id: `ins_blocker_${blockedTask.id}`,
      type: 'blocker',
      priority: 'Critical',
      title: `Critical Blockage in ${projCode}`,
      detail: `Task "${blockedTask.title}" is Blocked. This blocks delivery milestones and increases regulatory and schedule risk.`,
      action: `Reassign ${blockedTask.title} or adjust resource allocation.`,
      actionType: 'reassign_task',
      projectId: blockedTask.projectId,
      taskId: blockedTask.id,
      taskTitle: blockedTask.title,
      assigneeId: blockedTask.assigneeId,
      icon: 'AlertTriangle'
    });
  });

  // High priority blockers (if no critical blockers or in addition)
  const highBlocked = blockedTasks.filter(t => t.priority === 'High' && !criticalBlocked.some(cb => cb.id === t.id));
  highBlocked.slice(0, 2).forEach(blockedTask => {
    const proj = projects.find(p => p.id === blockedTask.projectId);
    insights.push({
      id: `ins_blocker_${blockedTask.id}`,
      type: 'blocker',
      priority: 'High',
      title: `High-Priority Blocker in ${proj ? proj.code : 'IND'}`,
      detail: `Task "${blockedTask.title}" is Blocked. Pending dependency resolution.`,
      action: `Expedite dependency clearance for ${blockedTask.title}.`,
      actionType: 'reassign_task',
      projectId: blockedTask.projectId,
      taskId: blockedTask.id,
      taskTitle: blockedTask.title,
      assigneeId: blockedTask.assigneeId,
      icon: 'AlertTriangle'
    });
  });

  // Insight 2: High-impact risks from Risk Register
  const highImpactRisks = (risks || []).filter(r => (r.score >= 8.5 || r.priority === 'Critical' || r.severity === 'Critical') && r.status === 'Open');
  highImpactRisks.slice(0, 2).forEach(r => {
    const proj = projects.find(p => p.id === r.projectId);
    insights.push({
      id: `ins_risk_${r.id}`,
      type: 'risk',
      priority: r.score >= 9.0 ? 'Critical' : 'High',
      title: `High-Impact Risk: ${r.title}`,
      detail: `${r.category || 'Portfolio'} risk scored at ${r.score}/10. ${r.mitigation ? `Mitigation: ${r.mitigation}` : ''}`,
      action: r.mitigation || 'Implement proactive risk control strategy.',
      actionType: 'mitigate_risk',
      projectId: r.projectId,
      riskId: r.id,
      icon: 'ShieldAlert'
    });
  });

  // Insight 3: Resource overload detection
  const overloadedUser = users.find(u => u.workload >= 85);
  if (overloadedUser) {
    insights.push({
      id: 'ins2',
      type: 'resource',
      priority: 'High',
      title: `Resource Overload: ${overloadedUser.name}`,
      detail: `${overloadedUser.name} (${overloadedUser.role}) is loaded at ${overloadedUser.workload}% capacity. Risk of burnout and task delays.`,
      action: 'Offload non-critical tasks to Sachin Maski or Sneha Patel.',
      actionType: 'offload_resource',
      userId: overloadedUser.id,
      userName: overloadedUser.name,
      projectId: null,
      icon: 'UserMinus'
    });
  }

  // Insight 4: Project delay forecast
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
        actionType: 'review_delay',
        projectId: p.id,
        icon: 'TrendingUp'
      });
    }
  });

  // Insight 5: Active critical escalations
  const activeEsc = escalations.filter(e => e.status !== 'Resolved' && e.priority === 'Critical');
  if (activeEsc.length > 0) {
    insights.push({
      id: 'ins4',
      type: 'escalation',
      priority: 'Critical',
      title: `${activeEsc.length} Open Critical Escalation(s)`,
      detail: `Critical path issues require senior leadership approvals: ${activeEsc.map(e => e.title).slice(0, 2).join(', ')}.`,
      action: 'Expedite open critical escalations with project managers.',
      actionType: 'expedite_escalation',
      escalationId: activeEsc[0].id,
      projectId: activeEsc[0].projectId,
      icon: 'Zap'
    });
  }

  // Insight 6: Budget depletion warning (Only when financial metrics are enabled)
  if (ENABLE_FINANCIAL_METRICS) {
    projects.forEach(p => {
      if (p.spent && p.budget && (p.spent / p.budget > 0.75)) {
        insights.push({
          id: `ins_budget_${p.id}`,
          type: 'budget',
          priority: 'High',
          title: `Budget Threshold Alert: ${p.code}`,
          detail: `Actual spent is at ${Math.round((p.spent / p.budget) * 100)}% of total INR ${p.budget / 100000} Lakhs budget allocations.`,
          action: 'Perform audit log burn review to identify scope creeps.',
          actionType: 'review_budget',
          projectId: p.id,
          icon: 'DollarSign'
        });
      }
    });
  }

  return insights.slice(0, 6);
}

export function generateAsyncStatusSummary(projects = [], tasks = [], escalations = []) {
  const activeTasks = tasks.filter(t => t.status === 'In Progress' || t.status === 'Review');
  const blockedTasks = tasks.filter(t => t.status === 'Blocked');
  const activeEsc = escalations.filter(e => e.status !== 'Resolved');
  
  const atRiskProjects = projects.filter(p => p.health === 'At Risk' || p.health === 'Delayed');

  // Summary counts
  const summary = `Portfolio Async Status Pulse: ${activeTasks.length} tasks actively in flight across ${projects.length} banking divisions. ${blockedTasks.length} blockages registered.`;

  // Tasks that require zero immediate intervention (On track, progressing)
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

  // Items requiring immediate async clearance
  const needsDiscussion = [];
  
  blockedTasks.forEach(t => {
    const proj = projects.find(p => p.id === t.projectId);
    needsDiscussion.push({
      type: 'Blocked Task',
      title: `${proj ? proj.code : 'IND'}: ${t.title}`,
      detail: `Blocked. Priority: ${t.priority}. Assigned to: User ID ${t.assigneeId}. Needs async dependency clearance.`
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

// Backwards-compatible alias for existing callers
export const generateStandupBriefing = generateAsyncStatusSummary;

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
    return t.status !== 'Completed' && new Date(t.deadline) < new Date();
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
