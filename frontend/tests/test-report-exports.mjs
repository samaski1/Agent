import assert from 'node:assert/strict';
import { reportExportRows } from '../src/pages/reportExportRows.js';
import { downloadCSV, downloadWord, downloadPDF, safeCsvCell } from '../src/utils/exportUtils.js';

const state = {
  activeWorkspaceId: 'w1',
  workspaces: [{ id: 'w1', created_by: 'u1', members: [{ workspace_id: 'w1', user_id: 'u2', status: 'active' }] }],
  workspaceMembers: [{ workspace_id: 'w2', user_id: 'u3', status: 'active' }, { workspace_id: 'w1', user_id: 'u4', status: 'inactive' }],
  users: [{ id: 'u1' }, { id: 'u2' }, { id: 'u3' }, { id: 'u4' }],
  projects: [{ id: 'p1', workspace_id: 'w1' }, { id: 'p2', workspace_id: 'w2' }],
  tasks: [{ id: 't1', projectId: 'p1' }, { id: 't2', projectId: 'p2' }],
  risks: [{ id: 'r1', projectId: 'p1' }, { id: 'r2', projectId: 'p2' }]
};
const scoped = reportExportRows(state);
assert.deepEqual(scoped.projects.map(row => row.id), ['p1']);
assert.deepEqual(scoped.resources.map(row => row.id), ['u1', 'u2']);
assert.deepEqual(scoped.tasks.map(row => row.id), ['t1']);
assert.deepEqual(scoped.risks.map(row => row.id), ['r1']);
assert.deepEqual(reportExportRows({ ...state, activeWorkspaceId: null }).resources, []);
assert.equal(safeCsvCell(-5), '-5');
assert.equal(safeCsvCell('  =HYPERLINK("x")'), '"\'  =HYPERLINK(""x"")"');
assert.equal(safeCsvCell('\t@SUM(1)'), "'\t@SUM(1)");

const blobs = [];
const pdfWrites = [];
const originalDocument = globalThis.document;
const originalCreateObjectURL = URL.createObjectURL;
const originalSetTimeout = globalThis.setTimeout;
globalThis.document = {
  body: { appendChild() {}, removeChild() {} },
  createElement(tag) {
    if (tag === 'iframe') return { style: {}, contentWindow: { document: { write(value) { pdfWrites.push(value); }, close() {} }, focus() {}, print() {} } };
    return { style: {}, setAttribute() {}, click() {} };
  }
};
URL.createObjectURL = blob => { blobs.push(blob); return 'blob:test'; };
globalThis.setTimeout = () => 1;
try {
  const malicious = '<img src=x onerror=alert(1)>&';
  downloadCSV('test', ['value'], [{ value: '=1+1' }]);
  assert.equal(await blobs.at(-1).text(), "VALUE\n'=1+1");
  downloadWord('test', malicious, ['value'], [{ value: malicious }], malicious);
  const word = await blobs.at(-1).text();
  assert.ok(word.includes('&lt;img src=x onerror=alert(1)&gt;&amp;'));
  assert.ok(!word.includes('<img src=x onerror=alert(1)>'));
  downloadPDF(malicious, ['value'], [{ value: malicious }], malicious);
  assert.ok(pdfWrites[0].includes('&lt;img src=x onerror=alert(1)&gt;&amp;'));
  assert.ok(!pdfWrites[0].includes('<img src=x onerror=alert(1)>'));
} finally {
  globalThis.document = originalDocument;
  URL.createObjectURL = originalCreateObjectURL;
  globalThis.setTimeout = originalSetTimeout;
}
console.log('PASS: report export workspace scope, CSV formula protection, and HTML escaping');
