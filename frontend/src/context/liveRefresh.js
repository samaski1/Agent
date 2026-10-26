import { routeExtraEndpoint, routeExtraKeys } from './routeData.js';

// A write usually changes one collection. Keep the full snapshot path for
// resources whose side effects cannot be described here.
const RESOURCE_KEYS = {
  tasks: ['tasks', 'dependencies', 'taskCompletionHistory'],
  risks: ['risks'],
  escalations: ['escalations'],
  dependencies: ['dependencies'],
  assumptions: ['assumptions'],
  issues: ['issues'],
  'change-requests': ['changeRequests', 'projects', 'tasks'],
  'task-history': ['taskCompletionHistory'],
  'task-delay-reports': ['tasks', 'changeRequests'],
  'activity-feed': ['activityFeed'],
  'audit-logs': ['auditLog'],
  'knowledge-base': ['knowledgeBase'],
  vendors: ['vendors'],
  meetings: ['meetings'],
  'daily-plan': ['dailyPlanItems'],
  'activity-requests': ['activityRequests'],
  programs: ['programs'],
  benefits: ['benefits'],
  documents: ['documents'],
  contracts: ['contracts']
};

const CORE_ENDPOINTS = {
  projects: '/projects',
  tasks: '/tasks',
  risks: '/risks',
  escalations: '/escalations',
  dependencies: '/dependencies',
  changeRequests: '/change-requests',
  taskCompletionHistory: '/task-history',
  assumptions: '/assumptions',
  issues: '/issues'
};

export function canReadChangeRequests(role) {
  return ['manager', 'pmo', 'leadership'].includes(String(role || '').toLowerCase());
}

export function liveRefreshPlan(resources, path, workspaceId, role = 'user') {
  if (!resources.length || resources.some(resource => !Object.hasOwn(RESOURCE_KEYS, resource))) return null;
  const routeKeys = new Set(routeExtraKeys(path));
  const keys = new Set(resources.flatMap(resource => RESOURCE_KEYS[resource]));
  if (routeKeys.has('auditLog')) keys.add('auditLog');
  return [...keys].filter(key => (key !== 'changeRequests' || canReadChangeRequests(role)) && (Object.hasOwn(CORE_ENDPOINTS, key) || routeKeys.has(key))).map(key => ({
    key,
    endpoint: Object.hasOwn(CORE_ENDPOINTS, key)
      ? `${CORE_ENDPOINTS[key]}${workspaceId ? `?workspaceId=${encodeURIComponent(workspaceId)}` : ''}`
      : routeExtraEndpoint(key, workspaceId)
  }));
}
