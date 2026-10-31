import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = (await readFile(new URL('../src/services/api.js', import.meta.url), 'utf8'))
  .replaceAll('import.meta.env.VITE_API_URL', 'undefined');
const originalWindow = globalThis.window;
const originalFetch = globalThis.fetch;
const originalChannel = globalThis.BroadcastChannel;
const requests = [];
globalThis.BroadcastChannel = undefined; // Prove login is safe even if cross-tab messaging is unavailable.
globalThis.fetch = async (url, options) => {
  requests.push({ url, tabId: new Headers(options.headers).get('X-PMO-Tab-Id') });
  return { ok: true, status: 200, text: async () => '{}' };
};
const makeWindow = storage => ({
  crypto: globalThis.crypto,
  location: { origin: 'http://localhost:5173', pathname: '/' },
  sessionStorage: {
    getItem: key => storage.get(key) || null,
    setItem: (key, value) => storage.set(key, value)
  }
});

try {
  const firstStorage = new Map();
  globalThis.window = makeWindow(firstStorage);
  const firstTab = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}#first`);
  await firstTab.api.get('/auth/dev-login?role=pmo');
  const firstId = firstTab.getTabId();
  assert.ok(firstId);

  // Chrome can copy sessionStorage into a duplicated tab. Its login must
  // rotate the copied ID even when BroadcastChannel is unavailable.
  const secondStorage = new Map(firstStorage);
  globalThis.window = makeWindow(secondStorage);
  const secondTab = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}#second`);
  await secondTab.api.get('/auth/dev-login?role=user');
  const secondId = secondTab.getTabId();
  assert.notEqual(secondId, firstId);

  globalThis.window = makeWindow(firstStorage);
  await firstTab.api.get('/me');
  assert.equal(firstTab.getTabId(), firstId);
  assert.deepEqual(requests.map(request => request.tabId), [firstId, secondId, firstId]);
  globalThis.window.location.pathname = '/admin/account-requests';
  await firstTab.api.get('/auth/admin/me');
  await firstTab.api.get('/notifications');
  assert.deepEqual(requests.slice(-2).map(request => request.tabId), [null, null],
    'Admin profile and private inbox use the dedicated admin session');
  globalThis.window.location.pathname = '/tasks';
  await firstTab.api.get('/me');
  assert.equal(requests.at(-1).tabId, firstId, 'Work routes retain their tab session');
  console.log('PASS: duplicated tab login rotates its ID and preserves the first tab on refresh.');
} finally {
  globalThis.window = originalWindow;
  globalThis.fetch = originalFetch;
  globalThis.BroadcastChannel = originalChannel;
}
