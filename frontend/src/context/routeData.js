const EXTRA_ENDPOINTS = {
  activityFeed: ['/activity-feed', true],
  auditLog: ['/audit-logs', true],
  knowledgeBase: ['/knowledge-base', true],
  vendors: ['/vendors', true],
  meetings: ['/meetings', true],
  dailyPlanItems: ['/daily-plan', true],
  activityRequests: ['/activity-requests', true],
  programs: ['/programs', true],
  benefits: ['/benefits', true],
  documents: ['/documents', true],
  contracts: ['/contracts', true]
};

export function routeExtraKeys(path) {
  if (path.startsWith('/agent')) return Object.keys(EXTRA_ENDPOINTS);
  if (path.startsWith('/audit-log')) return ['auditLog'];
  if (path.startsWith('/knowledge-base')) return ['knowledgeBase'];
  if (path === '/daily-plan' || path === '/activity-requests') return ['meetings', 'dailyPlanItems', 'activityRequests'];
  if (path === '/calendar') return ['meetings'];
  return [];
}

export function routeExtraEndpoint(key, workspaceId) {
  const [path, scoped] = EXTRA_ENDPOINTS[key];
  return scoped && workspaceId ? `${path}?workspaceId=${encodeURIComponent(workspaceId)}` : path;
}
