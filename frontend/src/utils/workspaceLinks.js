export function withWorkspace(path, workspaceId) {
  if (!workspaceId) return path;
  return `${path}${path.includes('?') ? '&' : '?'}workspaceId=${encodeURIComponent(workspaceId)}`;
}
