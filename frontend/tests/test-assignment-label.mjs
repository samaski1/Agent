import assert from 'node:assert/strict';
import { assignmentLabel } from '../src/utils/assignmentIdentity.js';
import { createServer } from 'vite';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';

const first = { id: 'u1', name: 'Sachin Maski', email: 'one@example.test', employee_id: '000123' };
const second = { id: 'u2', name: 'Sachin Maski', email: 'two@example.test', employee_id: '000124' };
const legacy = { id: 'u3', name: 'Sachin Maski', email: 'legacy@example.test', employee_id: null };
assert.equal(assignmentLabel(first), 'Sachin Maski · Employee ID 000123');
assert.equal(assignmentLabel(second), 'Sachin Maski · Employee ID 000124');
assert.equal(assignmentLabel(legacy), 'Sachin Maski · ID not verified · legacy@example.test');
assert.equal(assignmentLabel({ id: 'u3', name: 'Sachin Maski' }), 'Sachin Maski · ID unavailable');
const server = await createServer({ cacheDir: 'node_modules/.vite-tests/assignment-label', server: { middlewareMode: true } });
try {
  const { default: Picker } = await server.ssrLoadModule('/src/components/TaskAssignmentForecast.jsx');
  for (const person of [first, second, legacy]) {
    const html = renderToString(createElement(Picker, {
      workspaceId: 'w', draftKey: JSON.stringify({ project_id: 'p', task_type: 'mdm', primary_skill_id: 'skill' }),
      localMembers: [first, second, legacy], assignmentCandidates: [first, second, legacy],
      assignmentLoaded: true, assigneeId: person.id, onSelect() {}, onSuggestionChange() {}, onRetry() {}
    }));
    assert.ok(html.includes(assignmentLabel(person)), 'selected assignee remains distinguishable without a suggestion response');
  }
} finally { await server.close(); }

const taskState = {
  tasks: [{ id: 'task-1', projectId: 'project-1', title: 'Review data mapping', description: '', status: 'To Do', progress: 0, assigneeId: 'u1', deadline: '2099-01-01', loggedHours: 0 }],
  projects: [{ id: 'project-1', workspace_id: 'workspace-1', code: 'MDM', name: 'Master Data' }],
  workspaces: [{ id: 'workspace-1', timezone: 'Asia/Kolkata' }],
  users: [first, second, legacy], dependencies: [], taskCompletionHistory: [],
  currentUser: { id: 'pmo', name: 'PMO Lead', role: 'pmo' }
};
const detailServer = await createServer({ cacheDir: 'node_modules/.vite-tests/assignment-detail', server: { middlewareMode: true }, plugins: [{
  name: 'assignment-detail-context', enforce: 'pre',
  resolveId(source, importer) {
    if (!importer?.replaceAll('\\', '/').endsWith('/components/TaskDetailModal.jsx')) return;
    if (source === '../context/AppContext') return '\0assignment-detail-context';
    if (source === '../hooks/useAssignmentCandidates') return '\0assignment-detail-candidates';
  },
  load(id) {
    if (id === '\0assignment-detail-context') return `export const useApp = () => ({ state: ${JSON.stringify(taskState)}, dispatch() {} });`;
    if (id === '\0assignment-detail-candidates') return `export default () => ({ candidates: ${JSON.stringify([first, second, legacy])}, byId: new Map(${JSON.stringify([first, second, legacy].map(person => [person.id, person]))}), loaded: true });`;
  }
}] });
try {
  const { default: Detail } = await detailServer.ssrLoadModule('/src/components/TaskDetailModal.jsx');
  const html = renderToString(createElement(Detail, { isOpen: true, taskId: 'task-1', onClose() {} }));
  for (const person of [first, second, legacy]) {
    assert.ok(html.includes(assignmentLabel(person)), `reassignment shows the distinct identity for ${person.id}`);
  }
  assert.ok(html.includes('value="u1"') && html.includes('value="u2"'), 'reassignment uses internal user IDs');
} finally { await detailServer.close(); }
console.log('Assignment labels distinguish duplicate names and preserve leading zeroes.');
