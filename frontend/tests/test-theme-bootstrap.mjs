import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const headScript = html.match(/<script id="theme-bootstrap">([\s\S]*?)<\/script>/)?.[1];
const bodyScript = html.match(/<script id="theme-body-bootstrap">([\s\S]*?)<\/script>/)?.[1];
assert.ok(headScript && bodyScript);
assert.ok(html.indexOf('id="theme-bootstrap"') < html.indexOf('href="https://fonts.googleapis.com'));
assert.ok(html.indexOf('id="theme-body-bootstrap"') < html.indexOf('id="root"'));

function boot(saved, throws = false) {
  const rootClasses = new Set();
  const bodyClasses = new Set();
  const classList = values => ({
    add(name) { values.add(name); },
    toggle(name, enabled) { if (enabled) values.add(name); else values.delete(name); }
  });
  const document = {
    documentElement: { dataset: {}, classList: classList(rootClasses) },
    body: { classList: classList(bodyClasses) }
  };
  const localStorage = { getItem() { if (throws) throw new Error('Storage unavailable'); return saved; } };
  runInNewContext(headScript, { document, localStorage });
  runInNewContext(bodyScript, { document });
  return { document, rootClasses, bodyClasses };
}

const light = boot('{"theme":"light"}');
assert.equal(light.document.documentElement.dataset.theme, 'light');
assert.ok(light.rootClasses.has('light') && light.bodyClasses.has('light-theme'));
assert.ok(!light.rootClasses.has('dark'));

for (const saved of ['{"theme":"dark"}', '{broken']) {
  const dark = boot(saved);
  assert.equal(dark.document.documentElement.dataset.theme, 'dark');
  assert.ok(dark.rootClasses.has('dark') && !dark.bodyClasses.has('light-theme'));
}
assert.equal(boot(null, true).document.documentElement.dataset.theme, 'dark');
console.log('PASS: theme is set before the app renders for light, dark, and unavailable storage');
