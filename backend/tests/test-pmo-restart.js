// Only invoked with an isolated temporary SQLite path by test-pmo-operations.js.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = '';
const assert = require('assert/strict');
const { randomUUID } = require('crypto');
const m = require('../models/index');
const { runWorkspaceCycle } = require('../services/pmoOperations');
async function main() {
  if (!process.env.PMO_TEST_DB_PATH) throw new Error('An isolated database path is required.');
  await m.sequelize.sync();
  const now = new Date('2026-10-05T06:00:00Z');
  if (process.argv[2] === 'seed') {
    await m.User.create({ id: 'owner', name: 'Owner', email: 'owner@restart.test', password_hash: 'test', role: 'Manager' });
    const workspace = await m.Workspace.create({ id: randomUUID(), name: 'Restart fixture', workspace_code: 'RSTT-AAAA', created_by: 'owner', status: 'active' });
    await m.WorkspaceMember.create({ workspace_id: workspace.id, user_id: 'owner', status: 'active' });
    await m.Project.create({ id: 'p', name: 'Project', code: 'RST', status: 'Active', workspace_id: workspace.id, managerId: 'owner' });
    await m.Task.create({ id: 't', projectId: 'p', title: 'Overdue', status: 'To Do', deadline: '2026-10-01', assigneeId: 'owner' });
    await runWorkspaceCycle(workspace.id, now);
    assert.equal(await m.PmoAction.count(), 1); assert.equal(await m.Notification.count(), 1);
  } else {
    const workspace = await m.Workspace.findOne();
    await runWorkspaceCycle(workspace.id, now);
    assert.equal(await m.PmoAction.count(), 1); assert.equal(await m.Notification.count(), 1);
    assert.equal((await m.PmoAction.findOne()).reminderCount, 1);
    assert.ok(await m.PmoActionEvent.count() >= 2);
  }
  await m.sequelize.close();
}
main().catch(err => { console.error(err); process.exitCode = 1; });
