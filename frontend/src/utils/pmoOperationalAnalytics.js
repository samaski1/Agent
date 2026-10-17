const countBy = (items, key) => items.reduce((counts, item) => {
  const value = item[key] || 'UNKNOWN';
  counts[value] = (counts[value] || 0) + 1;
  return counts;
}, {});

export function summarizePmoOperations(snapshot) {
  const projects = snapshot?.projectsStatus || [];
  const tasks = snapshot?.overdueAndSilentFailures || [];
  const people = snapshot?.workloadHeatmap?.people || [];
  const weeks = snapshot?.workloadHeatmap?.weeks || [];
  const team = snapshot?.teamPerformance || [];
  const escalations = (snapshot?.escalations || []).filter(item => !['Resolved', 'Closed', 'Completed'].includes(item.status));
  const roots = snapshot?.bottlenecks?.roots || [];
  const projectNames = new Map(projects.map(project => [project.id, project.name]));
  const blockedTaskNames = new Map(tasks.map(task => [task.taskId, task.assigneeName]));
  const rootTasks = [...roots].sort((a, b) => (b.downstreamBlocked || 0) - (a.downstreamBlocked || 0) || (b.directBlocked || 0) - (a.directBlocked || 0));

  const throughputWeeks = team[0]?.weeklyThroughput || [];
  const throughput = throughputWeeks.map((week, index) => ({
    weekStart: week.weekStart,
    completed: team.reduce((sum, person) => sum + (Number(person.weeklyThroughput?.[index]?.completed) || 0), 0)
  }));
  const capacity = weeks.map((week, index) => {
    const totals = people.reduce((sum, person) => {
      const current = person.weeks?.[index];
      sum.available += Number(current?.availableHours) || 0;
      sum.allocated += Number(current?.allocatedHours) || 0;
      sum.missingEffort += Number(current?.missingEffortTasks) || 0;
      return sum;
    }, { available: 0, allocated: 0, missingEffort: 0 });
    return { weekStart: typeof week === 'string' ? week : week.weekStart, ...totals,
      utilization: totals.available > 0 ? Math.round(totals.allocated / totals.available * 100) : null };
  });
  const overdue = tasks.filter(item => item.daysOverdue > 0);
  const delayed = projects.filter(item => item.deliveryStatus === 'DELAYED').length;
  const atRisk = projects.filter(item => item.deliveryStatus === 'AT_RISK').length;
  const onTrack = projects.filter(item => item.deliveryStatus === 'ON_TRACK').length;

  return {
    delivery: { onTrack, atRisk, delayed, total: projects.length },
    throughput, capacity,
    overdueAge: [
      { label: '1–3 days', count: overdue.filter(item => item.daysOverdue <= 3).length },
      { label: '4–7 days', count: overdue.filter(item => item.daysOverdue >= 4 && item.daysOverdue <= 7).length },
      { label: '8+ days', count: overdue.filter(item => item.daysOverdue >= 8).length }
    ],
    silentCount: overdue.filter(item => item.silentFailure).length,
    bottlenecks: {
      rootCount: roots.filter(item => item.downstreamBlocked >= 2).length,
      affectedTasks: new Set(roots.flatMap(item => item.downstreamTaskIds || [])).size,
      affectedMilestones: new Set(roots.flatMap(item => (item.milestoneImpact || []).map(milestone => milestone.id))).size,
      circularTaskCount: snapshot?.bottlenecks?.circularTaskIds?.length || 0,
      roots: rootTasks.slice(0, 8).map(item => ({ ...item, projectName: projectNames.get(item.projectId) || 'Unknown project', assigneeName: blockedTaskNames.get(item.taskId) || null }))
    },
    escalationStages: countBy(escalations, 'stage'),
    activeEscalations: escalations.length,
    priorityProjects: [...projects].filter(item => item.deliveryStatus !== 'ON_TRACK')
      .sort((a, b) => (b.deliveryStatus === 'DELAYED') - (a.deliveryStatus === 'DELAYED') || b.riskScore - a.riskScore).slice(0, 8),
    priorityTasks: [...overdue].sort((a, b) => (b.downstreamBlocked || 0) - (a.downstreamBlocked || 0) || b.daysOverdue - a.daysOverdue).slice(0, 8),
    team: [...team].sort((a, b) => (b.utilization ?? -1) - (a.utilization ?? -1)),
    peopleWithCapacity: people.length
  };
}
