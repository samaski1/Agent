// Verify two tabs on the same browser host keep independent server sessions.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = '';
delete process.env.PMO_TEST_DB_PATH;

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const bcrypt = require('bcrypt');
const { sequelize, User } = require('../models/index');
const { app, mountRoutes } = require('../server');

async function main() {
  await sequelize.sync({ force: true });
  const password_hash = await bcrypt.hash('TabTest!2026', 4);
  await User.bulkCreate([
    { id: 'tab-manager', name: 'Manager', email: 'manager-tab@example.test', role: 'manager', status: 'active', password_hash },
    { id: 'tab-user', name: 'User', email: 'user-tab@example.test', role: 'user', status: 'active', password_hash }
  ]);
  mountRoutes();
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const managerTab = randomUUID();
  const userTab = randomUUID();
  const cookies = new Map();

  async function request(path, tabId, method = 'GET', body) {
    const response = await fetch(base + path, {
      method,
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-PMO-Tab-Id': tabId,
        Cookie: [...cookies.values()].join('; ')
      },
      body: body && JSON.stringify(body)
    });
    for (const value of response.headers.getSetCookie()) {
      const pair = value.split(';')[0];
      const name = pair.split('=')[0];
      if (value.toLowerCase().includes('max-age=0')) cookies.delete(name);
      else cookies.set(name, pair);
    }
    return { status: response.status, body: await response.json() };
  }

  try {
    assert.equal((await request('/api/auth/login', managerTab, 'POST', {
      email: 'manager-tab@example.test', password: 'TabTest!2026'
    })).status, 200);
    assert.equal((await request('/api/auth/me', managerTab)).body.role, 'manager');
    assert.equal((await request('/api/auth/me', userTab)).status, 401);

    assert.equal((await request('/api/auth/login', userTab, 'POST', {
      email: 'user-tab@example.test', password: 'TabTest!2026'
    })).status, 200);
    assert.equal((await request('/api/auth/me', userTab)).body.role, 'user');
    assert.equal((await request('/api/auth/me', managerTab)).body.role, 'manager');

    const oauthManager = await fetch(`${base}/auth/microsoft?tabId=${managerTab}`, { redirect: 'manual' });
    const oauthUser = await fetch(`${base}/auth/microsoft?tabId=${userTab}`, { redirect: 'manual' });
    assert.equal(oauthManager.status, 302);
    assert.equal(oauthUser.status, 302);
    const managerLoginCookie = oauthManager.headers.getSetCookie().find(value => value.startsWith(`__Host-login_${managerTab}=`));
    const userLoginCookie = oauthUser.headers.getSetCookie().find(value => value.startsWith(`__Host-login_${userTab}=`));
    assert.ok(managerLoginCookie && userLoginCookie, 'Microsoft sign-in transactions have separate tab cookies');
    assert.notEqual(managerLoginCookie.split(';')[0], userLoginCookie.split(';')[0]);
    const managerState = new URL(oauthManager.headers.get('location')).searchParams.get('state');
    const userState = new URL(oauthUser.headers.get('location')).searchParams.get('state');
    assert.ok(managerState.endsWith(`.${managerTab}`));
    assert.ok(userState.endsWith(`.${userTab}`));

    assert.equal((await request('/api/auth/logout', userTab, 'POST', {})).status, 200);
    assert.equal((await request('/api/auth/me', userTab)).status, 401);
    assert.equal((await request('/api/auth/me', managerTab)).body.role, 'manager');
    console.log('PASS: tab sessions stay independent across login, refresh, and logout.');
  } finally {
    await new Promise(resolve => server.close(resolve));
    await sequelize.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
