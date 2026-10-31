/**
 * Edge Case Test Suite for PMO Global Search Engine
 * Verifies matching logic, null safety, special characters, and robustness.
 */

const assert = require('assert');

// Mock data representing database state with potential legacy or edge-case rows
const mockProjects = [
  { id: 'p1', name: 'Project Sun Dharma (Core Banking)', code: 'IND-SUN', clientName: 'State Bank' },
  { id: 'p2', name: 'Payments Reconciliations Engine', code: 'IND-REC', clientName: null }, // Null client
  { id: 'p3', name: null, code: 'IND-NUL', clientName: 'Test Client' }, // Null name
  { id: 'p4', name: 'Legacy Project', code: undefined, clientName: undefined }, // Undefined fields
];

const mockTasks = [
  { id: 't1', title: 'Integrate CIBIL scoring API in Sun Dharma', description: 'Handle API payloads & timeouts', status: 'Completed', priority: 'High' },
  { id: 't2', title: 'Fix heap memory leak in reconciliation queue', description: null, status: 'Blocked', priority: 'Critical' }, // Null description
  { id: 't3', title: null, description: 'Task with null title', status: 'In Progress', priority: 'Low' }, // Null title
  { id: 't4', title: 'Test regex: special characters [a-z]* (.*) + ?', description: 'Testing regex chars', status: 'To Do', priority: 'Medium' },
];

const mockUsers = [
  { id: 'u1', name: 'Thrishin Anchan', role: 'PMO', department: 'Governance', email: 'thrishin@test.com', skills: ['Portfolio Management', 'Audit'] },
  { id: 'u2', name: 'Pratik Deshmukh', role: 'Manager', department: 'Engineering', email: 'pratik@test.com', skills: null }, // Null skills
  { id: 'u3', name: null, role: 'Team Member', department: null, email: 'unknown@test.com', skills: ['React'] }, // Null name & dept
];

const mockKnowledgeBase = [
  { id: 'kb1', title: 'PMO Governance Framework 2026', category: 'Compliance', tags: ['audit', 'policy', 'standards'] },
  { id: 'kb2', title: null, category: null, tags: null }, // Completely null article
  { id: 'kb3', title: 'Security Gates: OAuth & JWT Standard', category: 'Security', tags: ['jwt', 'oauth'] },
];

// Replicate the defensive search algorithm from TopBar.jsx
function executeSearch(query, { projects = mockProjects, tasks = mockTasks, users = mockUsers, knowledgeBase = mockKnowledgeBase } = {}) {
  const q = String(query || '').trim().toLowerCase();

  if (!q) {
    return { projects: [], tasks: [], users: [], articles: [], total: 0 };
  }

  const matchedProjects = (projects || []).filter(p => {
    if (!p) return false;
    const name = String(p.name || '').toLowerCase();
    const code = String(p.code || '').toLowerCase();
    const client = String(p.clientName || '').toLowerCase();
    return name.includes(q) || code.includes(q) || client.includes(q);
  });

  const matchedTasks = (tasks || []).filter(t => {
    if (!t) return false;
    const title = String(t.title || '').toLowerCase();
    const desc = String(t.description || '').toLowerCase();
    const id = String(t.id || '').toLowerCase();
    return title.includes(q) || desc.includes(q) || id.includes(q);
  });

  const matchedUsers = (users || []).filter(u => {
    if (!u) return false;
    const name = String(u.name || '').toLowerCase();
    const role = String(u.role || '').toLowerCase();
    const dept = String(u.department || '').toLowerCase();
    const email = String(u.email || '').toLowerCase();
    const skillsMatch = Array.isArray(u.skills) && u.skills.some(s => String(s || '').toLowerCase().includes(q));
    return name.includes(q) || role.includes(q) || dept.includes(q) || email.includes(q) || skillsMatch;
  });

  const matchedArticles = (knowledgeBase || []).filter(kb => {
    if (!kb) return false;
    const title = String(kb.title || '').toLowerCase();
    const cat = String(kb.category || '').toLowerCase();
    const tagsMatch = Array.isArray(kb.tags) && kb.tags.some(tag => String(tag || '').toLowerCase().includes(q));
    return title.includes(q) || cat.includes(q) || tagsMatch;
  });

  const total = matchedProjects.length + matchedTasks.length + matchedUsers.length + matchedArticles.length;
  return { projects: matchedProjects, tasks: matchedTasks, users: matchedUsers, articles: matchedArticles, total };
}

console.log('========================================================================');
console.log('             PMO GLOBAL SEARCH ENGINE - EDGE CASE VERIFICATION          ');
console.log('========================================================================\n');

let passCount = 0;
let totalTests = 0;

function runTest(testName, fn) {
  totalTests++;
  try {
    fn();
    console.log(`[PASS] ${testName}`);
    passCount++;
  } catch (err) {
    console.error(`[FAIL] ${testName}: ${err.message}`);
  }
}

// 1. Empty & Whitespace Queries
runTest('Edge Case 1: Empty string query returns 0 results without errors', () => {
  const res = executeSearch('');
  assert.strictEqual(res.total, 0);
});

runTest('Edge Case 2: Multi-space whitespace query returns 0 results', () => {
  const res = executeSearch('     ');
  assert.strictEqual(res.total, 0);
});

runTest('Edge Case 3: null query returns 0 results', () => {
  const res = executeSearch(null);
  assert.strictEqual(res.total, 0);
});

runTest('Edge Case 4: undefined query returns 0 results', () => {
  const res = executeSearch(undefined);
  assert.strictEqual(res.total, 0);
});

// 2. Defensive handling of corrupt/null data in DB
runTest('Edge Case 5: Null name in project does not crash search', () => {
  const res = executeSearch('IND-NUL');
  assert.strictEqual(res.projects.length, 1);
  assert.strictEqual(res.projects[0].id, 'p3');
});

runTest('Edge Case 6: Null description in task does not crash search', () => {
  const res = executeSearch('heap memory');
  assert.strictEqual(res.tasks.length, 1);
  assert.strictEqual(res.tasks[0].id, 't2');
});

runTest('Edge Case 7: Null skills on user profile does not crash search', () => {
  const res = executeSearch('Pratik');
  assert.strictEqual(res.users.length, 1);
  assert.strictEqual(res.users[0].id, 'u2');
});

runTest('Edge Case 8: Completely null KB article does not crash search', () => {
  const res = executeSearch('Compliance');
  assert.strictEqual(res.articles.length, 1);
  assert.strictEqual(res.articles[0].id, 'kb1');
});

// 3. Special Characters & Regex metacharacters
runTest('Edge Case 9: Special regex character bracket "[" does not throw SyntaxError', () => {
  const res = executeSearch('[');
  assert.ok(res.tasks.length > 0);
});

runTest('Edge Case 10: Special regex asterisk "*" does not throw SyntaxError', () => {
  const res = executeSearch('*');
  assert.ok(res.tasks.length > 0);
});

runTest('Edge Case 11: Parentheses and plus "(.*) +" does not throw SyntaxError', () => {
  const res = executeSearch('(.*) +');
  assert.ok(res.tasks.length > 0);
});

runTest('Edge Case 12: Backslash and escape characters "\\" execute cleanly', () => {
  const res = executeSearch('\\');
  assert.strictEqual(typeof res.total, 'number');
});

// 4. Case-Insensitive Matching
runTest('Edge Case 13: Uppercase query matches lowercase data', () => {
  const res = executeSearch('CIBIL');
  assert.strictEqual(res.tasks.length, 1);
  assert.strictEqual(res.tasks[0].id, 't1');
});

runTest('Edge Case 14: Mixed case query matches properly', () => {
  const res = executeSearch('sUn dHaRmA');
  assert.ok(res.projects.length > 0 || res.tasks.length > 0);
});

// 5. Cross-Category Match Aggregation
runTest('Edge Case 15: Cross-entity keyword "Governance" matches both users and articles', () => {
  const res = executeSearch('Governance');
  assert.ok(res.users.some(u => u.id === 'u1'));
  assert.ok(res.articles.some(a => a.id === 'kb1'));
});

// 6. Extreme Length Queries
runTest('Edge Case 16: Extremely long 2000-char query completes without timeout or crash', () => {
  const longQuery = 'a'.repeat(2000);
  const res = executeSearch(longQuery);
  assert.strictEqual(res.total, 0);
});

// 7. Non-ASCII & Unicode Queries
runTest('Edge Case 17: Unicode characters "₹", "⌘", "é" execute cleanly without crash', () => {
  const res = executeSearch('₹ ⌘ é');
  assert.strictEqual(typeof res.total, 'number');
});

console.log('\n========================================================================');
console.log(`RESULTS: ${passCount} / ${totalTests} PASSED (${((passCount / totalTests) * 100).toFixed(1)}%)`);
console.log('========================================================================');

if (passCount === totalTests) {
  process.exit(0);
} else {
  process.exit(1);
}
