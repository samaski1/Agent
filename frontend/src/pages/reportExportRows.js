export function reportExportRows(state) {
  const workspaceId = state.activeWorkspaceId;
  if (!workspaceId) return { projects: [], resources: [], tasks: [], risks: [] };

  const projects = (state.projects || []).filter(project => project.workspace_id === workspaceId);
  const projectIds = new Set(projects.map(project => String(project.id)));
  const currentWorkspace = (state.workspaces || []).find(workspace => workspace.id === workspaceId);
  const memberIds = new Set();
  const addMembers = members => (members || []).forEach(member => {
    if (!member || (member.status && member.status !== 'active')) return;
    if (member.workspace_id && member.workspace_id !== workspaceId) return;
    const id = member.user_id || member.userId || member.user?.id || (typeof member === 'string' ? member : null);
    if (id) memberIds.add(String(id));
  });
  addMembers(state.workspaceMembers);
  addMembers(currentWorkspace?.members);
  if (currentWorkspace?.created_by) memberIds.add(String(currentWorkspace.created_by));

  return {
    projects,
    resources: (state.users || []).filter(user => memberIds.has(String(user.id))),
    tasks: (state.tasks || []).filter(task => projectIds.has(String(task.projectId))),
    risks: (state.risks || []).filter(risk => projectIds.has(String(risk.projectId)))
  };
}
