import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Vite supplies import.meta.env in the browser. Replace only that expression
// so the same API module can run in Node for this request behavior test.
const source = (await readFile(new URL('../src/services/api.js', import.meta.url), 'utf8'))
  .replaceAll('import.meta.env.VITE_API_URL', 'undefined');
const { api } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const originalFetch = globalThis.fetch;
const originalWindow = globalThis.window;
const events = [];
const requests = [];
globalThis.window = { dispatchEvent: event => events.push(event.type) };
globalThis.fetch = async (url, options) => {
  requests.push({ url, options });
  return { ok: false, status: 401, json: async () => ({ error: 'Session expired' }) };
};

try {
  const form = new FormData();
  form.set('projectId', 'project-one');
  await assert.rejects(() => api.upload('/tasks/import/preview', form), error => error.status === 401);
  assert.deepEqual(events, ['pmo-session-expired']);
  assert.equal(requests[0].options.body, form);
  assert.equal(requests[0].options.credentials, 'include');
  assert.equal(requests[0].options.headers, undefined, 'Browser must set the multipart boundary');

  await assert.rejects(() => api.upload('/auth/upload', form), error => error.status === 401);
  assert.equal(events.length, 1, 'Authentication endpoints do not trigger session expiry');

  globalThis.fetch = async () => ({ ok: true, status: 200, text: async () => '{"rows":[]}' });
  assert.deepEqual(await api.upload('/tasks/import/preview', form), { rows: [] });
  assert.equal(events.length, 1, 'Successful uploads do not expire the session');
  console.log('Upload session expiry and multipart request checks passed.');
} finally {
  globalThis.fetch = originalFetch;
  globalThis.window = originalWindow;
}
