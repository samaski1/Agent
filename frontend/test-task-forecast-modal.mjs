import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';

async function renderFor(role) {
  const state = {
    projects: [{ id: 'p', code: 'P', name: 'Project', workspace_id: 'w' }],
    workspaces: [{ id: 'w', created_by: 'viewer', timezone: 'Asia/Kolkata' }],
    users: [{ id: 'u', name: 'Member', role: 'user', status: 'active' }],
    workspaceMembers: [{ user_id: 'u', status: 'active' }],
    currentUser: { id: 'viewer', role, status: 'active' },
    activeWorkspaceId: 'w', tasks: [], taskCompletionHistory: []
  };
  const server = await createServer({ cacheDir: 'node_modules/.vite-tests/task-forecast', server: { middlewareMode: true }, plugins: [{
    name: 'task-forecast-context', enforce: 'pre',
    resolveId(source, importer) {
      if (importer?.replaceAll('\\', '/').endsWith('/components/CreateTaskModal.jsx') && source === '../context/AppContext') return '\0forecast-test-context';
    },
    load(id) { if (id === '\0forecast-test-context') return `export const useApp = () => ({ state: ${JSON.stringify(state)}, dispatch: async () => ({ success: true }) });`; }
  }] });
  try {
    const { default: Modal } = await server.ssrLoadModule('/src/components/CreateTaskModal.jsx');
    return { open: renderToString(createElement(Modal, { isOpen: true, onClose() {} })), closed: renderToString(createElement(Modal, { isOpen: false, onClose() {} })) };
  } finally { await server.close(); }
}

for (const role of ['user', 'leadership', 'manager', 'pmo']) {
  const { open, closed } = await renderFor(role);
  assert.equal(closed, '', `Closed modal for ${role} renders nothing`);
  assert.equal(open.includes('Forecast for this task'), ['manager', 'pmo'].includes(role), `Forecast visibility for ${role}`);
  assert.ok(open.includes('Start Date') && open.includes('Due Date'), `Task dates for ${role}`);
  assert.ok(open.includes('Task type') && open.includes('Primary skill'), `Task taxonomy fields for ${role}`);
}
console.log('Task forecast modal role rendering passed.');
