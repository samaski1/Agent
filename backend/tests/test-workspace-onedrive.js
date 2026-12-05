const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = '';
process.env.USE_LOCAL_DB = 'true';
process.env.PMO_TEST_DB_PATH = ':memory:';

const jwt = require('jsonwebtoken');
const { sequelize, User, Workspace, WorkspaceMember, WorkspaceOneDriveLink } = require('../models/index');
const { JWT_SECRET } = require('../middleware/auth');
const migration = require('../migrations/20261201_workspace_onedrive_links');
const { migrate } = require('../scripts/migrate');
const { app, mountRoutes } = require('../server');

async function main() {
  await sequelize.sync();
  await migration.down(sequelize);
  const roles = { pmo: 'pmo', manager: 'manager', user: 'user', leader: 'leadership', admin: 'access_admin', outsider: 'pmo' };
  await User.bulkCreate(Object.entries(roles).map(([id, role]) => ({ id, name: id, role, email: `${id}@example.test`, status: 'active' })));
  const first = await Workspace.create({ name: 'First', workspace_code: 'LINK-FIRST', created_by: 'pmo' });
  const second = await Workspace.create({ name: 'Second', workspace_code: 'LINK-SECOND', created_by: 'manager' });
  await WorkspaceMember.bulkCreate([
    ...['pmo', 'manager', 'user', 'leader', 'admin'].map(user_id => ({ workspace_id: first.id, user_id })),
    { workspace_id: second.id, user_id: 'manager' }
  ]);
  await migrate();
  const [migrationRows] = await sequelize.query('SELECT version FROM pmo_schema_migrations WHERE version = :version', {
    replacements: { version: migration.VERSION }
  });
  assert.equal(migrationRows.length, 1);
  assert.equal(await Workspace.count(), 2, 'Migration preserves existing workspaces');

  mountRoutes();
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const route = workspace => `/api/workspaces/${workspace.id}/onedrive-links`;
  async function call(path, userId, method = 'GET', body, headers = {}) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method, headers: {
      'Content-Type': 'application/json', ...(userId ? { Authorization: `Bearer ${jwt.sign({ id: userId }, JWT_SECRET)}` } : {}), ...headers
    }, body: body ? JSON.stringify(body) : undefined });
    const data = response.status === 204 ? null : await response.json();
    return { status: response.status, cache: response.headers.get('cache-control'), data };
  }
  try {
    const firstPath = route(first);
    const secondPath = route(second);
    assert.equal((await call(firstPath)).status, 401);
    for (const id of ['outsider', 'admin']) assert.equal((await call(firstPath, id)).status, 403);
    const empty = await call(firstPath, 'pmo');
    assert.deepEqual(empty, { status: 200, cache: 'no-store', data: { canManage: true, links: [] } });
    const shortUrl = 'https://1drv.ms/f/s!example?e=a%2Bb%3D';
    const created = await call(firstPath, 'pmo', 'POST', { title: '  Shared plans  ', url: shortUrl, workspace_id: second.id });
    assert.equal(created.status, 201);
    const link = created.data;
    assert.deepEqual(link, { id: link.id, title: 'Shared plans', url: shortUrl });
    assert.deepEqual((await call(secondPath, 'manager')).data.links, []);
    const workUrl = 'https://contoso-my.sharepoint.com/:x:/g/personal/member/Eexample?e=A%2FB';
    const edit = await call(`${firstPath}/${link.id}`, 'manager', 'PATCH', { title: 'Work plans', url: workUrl });
    assert.deepEqual(edit.data, { id: link.id, title: 'Work plans', url: workUrl });
    const other = await call(secondPath, 'manager', 'POST', { title: 'Personal file', url: 'https://onedrive.live.com/?id=ABC&cid=123' });
    assert.equal(other.status, 201);
    assert.equal((await call(firstPath, 'manager')).data.links.length, 1);
    for (const role of ['user', 'leader']) {
      const list = await call(firstPath, role);
      assert.deepEqual(list.data, { canManage: false, links: [edit.data] });
      assert.equal((await call(firstPath, role, 'POST', edit.data)).status, 403);
      assert.equal((await call(`${firstPath}/${link.id}`, role, 'PATCH', edit.data)).status, 403);
      assert.equal((await call(`${firstPath}/${link.id}`, role, 'DELETE')).status, 403);
    }
    for (const url of ['http://onedrive.live.com/', 'https://example.test/', 'https://1drv.ms.example.test/',
      'https://sharepoint.com.example.test/', 'https://name@example.sharepoint.com/', 'https://1drv.ms:8000/', 'https://1drv.ms/a\nb']) {
      assert.equal((await call(firstPath, 'pmo', 'POST', { title: 'Invalid address', url })).status, 400);
    }
    assert.equal((await call(firstPath, 'pmo', 'POST', { title: ' ', url: shortUrl })).status, 400);
    assert.equal((await call(firstPath, 'pmo', 'POST', { title: 'URL', url: shortUrl }, { Origin: 'https://untrusted.example.test' })).status, 403);
    assert.equal((await call(`${secondPath}/${link.id}`, 'manager', 'PATCH', edit.data)).status, 404);
    assert.equal((await call(`${secondPath}/${link.id}`, 'manager', 'DELETE')).status, 404);
    assert.equal((await call(`${firstPath}/invalid-id`, 'manager', 'DELETE')).status, 404);
    assert.equal((await call(`${firstPath}/${link.id}`, 'manager', 'DELETE')).status, 204);
    assert.deepEqual((await call(firstPath, 'leader')).data.links, []);
    await WorkspaceMember.update({ status: 'removed' }, { where: { workspace_id: first.id, user_id: 'user' } });
    assert.equal((await call(firstPath, 'user')).status, 403);
    await second.update({ status: 'archived' });
    assert.equal((await call(secondPath, 'manager')).status, 404);
    assert.equal((await call(`${secondPath}/${other.data.id}`, 'manager', 'DELETE')).status, 404);
    await second.destroy();
    assert.equal(await WorkspaceOneDriveLink.count(), 0, 'Deleting a workspace removes its saved links');
    console.log('Workspace OneDrive links: migration, sharing URLs, role permissions and workspace isolation passed.');
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => sequelize.close());
