import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';

const users = [
  { id: 'missing', name: 'Missing skills', role: 'Team Member' },
  { id: 'null', name: 'Null skills', role: 'Team Member', skills: null },
  { id: 'legacy', name: 'Legacy skills', role: 'Team Member', skills: 'Backend' },
  { id: 'valid', name: 'Recorded skills', role: 'Team Member', skills: ['Frontend'], workload: 30 }
];
const server = await createServer({
  cacheDir: 'node_modules/.vite-tests/resources',
  server: { middlewareMode: true },
  plugins: [{
    name: 'resource-render-fixtures',
    enforce: 'pre',
    resolveId(source, importer) {
      if (!importer?.replaceAll('\\', '/').endsWith('/pages/Resources.jsx')) return;
      if (source === '../context/AppContext') return '\0resource-test-context';
      if (source === '../components/Toast') return '\0resource-test-toast';
    },
    load(id) {
      if (id === '\0resource-test-context') return `export const useApp = () => ({state: ${JSON.stringify({ users, tasks: [], taskCompletionHistory: [], currentUser: { id: 'manager', role: 'Manager' } })}, dispatch: async () => ({success: true})});`;
      if (id === '\0resource-test-toast') return 'export const useToast = () => ({showToast() {}});';
    }
  }]
});
try {
  const { default: Resources } = await server.ssrLoadModule('/src/pages/Resources.jsx');
  const html = renderToString(createElement(Resources));
  for (const user of users) assert.ok(html.includes(user.name), `Resource ${user.id} renders`);
  assert.ok(html.includes('Skills not recorded'));
  assert.ok(html.includes('Frontend'));
  assert.ok(html.includes('Not recorded'));
  assert.ok(!html.includes('undefined%') && !html.includes('NaN%'));
  console.log('Resources render passed: missing, null, legacy and recorded skills.');
} finally {
  await server.close();
}
