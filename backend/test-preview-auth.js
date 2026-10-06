// Cookie-based integration checks against the actual disposable preview server.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');
const child = spawn(process.execPath, [path.join(__dirname, 'test-pmo-preview.js')], {
  env: { ...process.env, PMO_PREVIEW_PORT: '0' }, stdio: ['ignore', 'pipe', 'pipe']
});
let checks = 0;
const check = (condition, message) => { assert.ok(condition, message); checks++; };
async function main() {
  const base = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Preview did not start.')), 20000);
    child.stdout.on('data', data => {
      const match = String(data).match(/Isolated preview: (http:\/\/127\.0\.0\.1:\d+)/);
      if (match) { clearTimeout(timeout); resolve(match[1]); }
    });
    child.once('exit', () => { clearTimeout(timeout); reject(new Error('Preview exited before startup.')); });
  });
  let cookie = '';
  async function request(route, method = 'GET', body) {
    const res = await fetch(base + route, { method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) }, body: body && JSON.stringify(body), redirect: 'manual' });
    const setCookie = res.headers.getSetCookie();
    if (setCookie.some(value => value.startsWith('pmo_token='))) cookie = setCookie.find(value => value.startsWith('pmo_token=')).split(';')[0];
    const data = res.headers.get('content-type')?.includes('application/json') ? await res.json() : await res.text();
    return { status: res.status, data, setCookie };
  }
  check((await request('/resources')).setCookie.length === 0, 'Opening pages never signs in as a manager');
  check((await request('/api/auth/me')).status === 401, 'Fresh browser has no synthetic session');
  for (const [id, email, role] of [
    ['u1', 'thrishin.anchan@gmail.com', 'PMO'],
    ['u2', 'pratik.deshmukh@gmail.com', 'Manager'],
    ['u3', 'sachin.maski@gmail.com', 'Team Member'],
    ['u5', 'pritish.naik@gmail.com', 'Leadership']
  ]) {
    const login = await request('/api/auth/login', 'POST', { email });
    check(login.status === 200 && login.data.user.id === id, 'Quick login selects ' + id);
    for (const page of ['/resources', '/workspaces', '/daily-plan', '/_preview']) {
      check((await request(page)).setCookie.length === 0, 'Navigation does not overwrite session: ' + page);
      const me = await request('/api/auth/me');
      check(me.status === 200 && me.data.id === id && me.data.role === role, 'Refresh preserves ' + id);
    }
    const workspaces = await request('/api/workspaces');
    check(workspaces.status === 200 && workspaces.data.length > 0, 'Workspace loads for ' + id);
    const actions = await request('/api/pmo/workspaces/' + workspaces.data[0].id + '/actions');
    check(actions.status === 200, 'PMO actions load for ' + id);
    const creation = await request('/api/workspaces', 'POST', { name: 'Role check ' + id, template: 'Blank Workspace' });
    check(creation.status === (['PMO', 'Manager'].includes(role) ? 201 : 403), 'Workspace creation respects role ' + role);
  }
  await request('/api/auth/logout', 'POST', {});
  await request('/resources');
  check((await request('/api/auth/me')).status === 401, 'Logout stays logged out after refreshing');
  check((await request('/api/auth/login', 'POST', { email: 'unknown@example.test' })).status === 401, 'Unknown accounts cannot become a fallback user');
  const passwordLogin = await request('/api/auth/login', 'POST', { email: 'sachin.maski@gmail.com', password: 'LocalDemo!2026' });
  check(passwordLogin.status === 200 && passwordLogin.data.user.id === 'u3', 'Password login selects the actual account');
  check((await request('/api/auth/me')).data.id === 'u3', 'Password session survives refresh');
  console.log('PASS: ' + checks + ' preview login, refresh, switching, logout and workspace assertions.');
}
main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => child.kill());
