import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';

// Reproduce PMO accessing an empty workspace where they are not an enrolled member.
const currentUser = { id: 'pmo', name: 'PMO Account', role: 'PMO' };
const state = { currentUser, users: [], projects: [], tasks: [], escalations: [], dailyPlanItems: [], activityRequests: [], meetings: [], integrations: {} };
const server = await createServer({ cacheDir: 'node_modules/.vite-tests/daily-plan', server: { middlewareMode: true }, plugins: [{
  name: 'daily-plan-fixtures', enforce: 'pre',
  resolveId(source, importer) {
    if (!importer?.replaceAll('\\', '/').endsWith('/pages/DailyPlan.jsx')) return;
    if (source === '../context/AppContext') return '\0daily-plan-context';
    if (source === '../components/Toast') return '\0daily-plan-toast';
  },
  load(id) {
    if (id === '\0daily-plan-context') return `export const useApp = () => ({state: ${JSON.stringify(state)}, rawState: ${JSON.stringify(state)}, dispatch: async () => ({success: true})});`;
    if (id === '\0daily-plan-toast') return 'export const useToast = () => ({showToast() {}});';
  }
}] });
try {
  const { default: DailyPlan } = await server.ssrLoadModule('/src/pages/DailyPlan.jsx');
  const html = renderToString(createElement(MemoryRouter, null, createElement(DailyPlan)));
  assert.ok(html.includes('Smart Daily Plan'));
  assert.ok(html.includes('PMO Account'));
  assert.ok(!html.includes('NaN'));
  console.log('PASS: Daily Plan opens for a PMO user absent from an empty workspace member list.');
} finally { await server.close(); }
