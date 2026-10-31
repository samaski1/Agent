const severityOrder = { critical: 0, high: 1, medium: 2, low: 3 };

export const watchSeverityRank = severity => severityOrder[String(severity || '').toLowerCase()] ?? 2;

export function groupWatchProjects(items = []) {
  const groups = new Map();
  for (const item of items) {
    const projectKey = item.projectId || item.projectName || item.key;
    if (!groups.has(projectKey)) groups.set(projectKey, {
      projectId: item.projectId,
      projectName: item.projectName,
      items: [],
    });
    groups.get(projectKey).items.push(item);
  }
  return [...groups.values()]
    .map(group => {
      group.items.sort((a, b) => watchSeverityRank(a.severity) - watchSeverityRank(b.severity));
      return { ...group, severity: group.items[0].severity, primary: group.items[0] };
    })
    .sort((a, b) => watchSeverityRank(a.severity) - watchSeverityRank(b.severity) || String(a.projectName || '').localeCompare(String(b.projectName || '')));
}
