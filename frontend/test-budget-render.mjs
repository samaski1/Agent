import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';

const fixtures = { projects: [
  { id: 'funded', code: 'F', name: 'Funded', budget: 10000000, spent: 2500000, progress: 50 },
  { id: 'zero', code: 'Z', name: 'Zero budget', budget: 0, spent: 0, progress: 0 },
  { id: 'legacy', code: 'L', name: 'Missing ledger', budget: 5000000, spent: 0, progress: 0 }
], budgetData: {
  funded: { total: '10000000', spent: '2500000', monthlyBurn: '100000', categories: null },
  zero: { total: 0, spent: 0, monthlyBurn: 0, categories: {} },
  totalBudget: 15000000, totalSpent: 2500000, variance: 12500000
}, users: [], currentUser: { id: 'pmo', role: 'PMO' } };
const server = await createServer({ cacheDir: 'node_modules/.vite-tests/budget', server: { middlewareMode: true }, plugins: [{
  name: 'budget-render-fixtures', enforce: 'pre',
  resolveId(source, importer) {
    if (!importer?.replaceAll('\\', '/').match(/\/(pages\/Budget|components\/EditProjectModal)\.jsx$/)) return;
    if (source === '../context/AppContext') return '\0budget-test-context';
  },
  load(id) { if (id === '\0budget-test-context') return `export const useApp = () => ({state: ${JSON.stringify(fixtures)}, dispatch: async () => ({success: true})});`; }
}] });
try {
  const { default: Budget } = await server.ssrLoadModule('/src/pages/Budget.jsx');
  const html = renderToString(createElement(Budget));
  assert.ok(html.includes('₹1.50 crore'), 'Only project ledgers contribute to totals, including legacy project fallback');
  assert.ok(html.includes('₹0.25 crore'), 'Numeric strings sum as numbers');
  assert.ok(html.includes('Missing ledger') && html.includes('Zero budget'));
  assert.ok(!html.includes('NaN') && !html.includes('Infinity'));
  const { default: EditProjectModal } = await server.ssrLoadModule('/src/components/EditProjectModal.jsx');
  const modal = renderToString(createElement(EditProjectModal, { isOpen: true, project: fixtures.projects[0], onClose() {} }));
  assert.ok(modal.includes('Spent (₹)'), 'Project edit exposes recorded spend');
  assert.ok(modal.includes('Project Progress (%)') && modal.includes('max="100"'), 'Project edit exposes bounded manual progress');
  console.log('Budget rendering passed: summary metadata, numeric strings, zero budget, missing ledger, null categories, spent field.');
} finally { await server.close(); }
