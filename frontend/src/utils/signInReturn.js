export const signInReturnKey = 'pmo-task-email-return';

const workspacePath = /^\/workspaces\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function signInReturnPath(pathname, search) {
  const params = new URLSearchParams(search);
  if (workspacePath.test(pathname) && pathname.startsWith('/workspaces/') && params.get('tab') === 'onedrive') {
    return `${pathname}?tab=onedrive`;
  }
  const itemKey = pathname === '/tasks' ? 'taskId' : pathname === '/reports' ? 'reportId' : null;
  if (!itemKey) return null;
  const itemId = params.get(itemKey);
  const workspaceId = params.get('workspaceId');
  if (!itemId || !workspaceId || itemId.length > 256 || workspaceId.length > 256) return null;
  return `${pathname}?${itemKey}=${encodeURIComponent(itemId)}&workspaceId=${encodeURIComponent(workspaceId)}`;
}

export function consumeSignInReturnPath(storage) {
  const saved = storage.getItem(signInReturnKey);
  if (!saved) return null;
  storage.removeItem(signInReturnKey);
  const queryStart = saved.indexOf('?');
  if (queryStart === -1) return null;
  return signInReturnPath(saved.slice(0, queryStart), saved.slice(queryStart)) === saved ? saved : null;
}
