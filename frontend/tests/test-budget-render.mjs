import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';

const fixtures = { projects: [{ id: 'funded', code: 'F', name: 'Funded', managerId: 'manager', workspace_id: 'ws-1', budget: 10000000, spent: 2500000, progress: 50 }], activeWorkspaceId: 'ws-1', budgetData: {}, currentUser: { id: 'manager', role: 'Manager' } };
const server = await createServer({ cacheDir: 'node_modules/.vite-tests/budget', server: { middlewareMode: true }, plugins: [{
  name: 'budget-render-fixtures', enforce: 'pre',
  resolveId(source, importer) {
    if (!importer?.replaceAll('\\', '/').match(/\/(pages\/Budget|components\/EditProjectModal)\.jsx$/)) return;
    if (source === '../context/AppContext') return '\0budget-test-context';
  },
  load(id) { if (id === '\0budget-test-context') return `const fixture = ${JSON.stringify(fixtures)}; export const useApp = () => ({state: {...fixture, currentUser: {...fixture.currentUser, role: globalThis.__budgetTestRole || 'Manager'}}, dispatch: async () => ({success: true})});`; }
}] });
try {
  const { default: Budget } = await server.ssrLoadModule('/src/pages/Budget.jsx');
  const html = renderToString(createElement(MemoryRouter, null, createElement(Budget)));
  assert.ok(html.includes('Budget overview'));
  assert.ok(html.includes('Check 80% alerts'), 'Manager can trigger a utilization check');
  assert.ok(html.includes('Loading project finances'), 'A loading state appears before the portfolio request completes');
  assert.ok(!html.includes('Total Allocated') && !html.includes('No projects are available'), 'Portfolio figures and the empty state wait for a successful response');
  assert.ok(!html.includes('Budget Outlay') && !html.includes('OUTLAY BY CATEGORY'));
  assert.ok(!html.includes('NaN') && !html.includes('Infinity'));
  globalThis.__budgetTestRole = 'Leadership';
  const leadershipHtml = renderToString(createElement(MemoryRouter, null, createElement(Budget)));
  assert.ok(leadershipHtml.includes('Budget overview'));
  assert.ok(leadershipHtml.includes('Check 80% alerts'), 'Leadership can trigger a utilization check');
  assert.ok(!leadershipHtml.includes('Rate approvals'));
  globalThis.__budgetTestRole = 'Manager';
  const { default: EditProjectModal } = await server.ssrLoadModule('/src/components/EditProjectModal.jsx');
  const modal = renderToString(createElement(EditProjectModal, { isOpen: true, project: fixtures.projects[0], onClose() {} }));
  assert.ok(!modal.includes('Spent (₹)'), 'Manual spend editing is retired');
  assert.ok(modal.includes('Project Progress (%)') && modal.includes('max="100"'));
  console.log('Budget rendering passed: loading state and retired manual spend editing.');
} finally { delete globalThis.__budgetTestRole; await server.close(); }
