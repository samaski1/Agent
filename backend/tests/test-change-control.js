// Isolated Change Control integration tests. Never opens the working SQLite file.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = '';
const assert = require('node:assert/strict');
const express = require('express');
const jwt = require('jsonwebtoken');
const m = require('../models/index');
const { JWT_SECRET } = require('../middleware/auth');

async function main() {
  await m.sequelize.sync({ force: true });
  await m.User.bulkCreate([
    ['manager', 'manager'], ['manager2', 'manager'], ['pmo', 'pmo'], ['pmo2', 'pmo'],
    ['leader', 'leadership'], ['member', 'user'], ['outsider', 'manager']
  ].map(([id, role]) => ({ id, name: id, email: id + '@example.test', password_hash: 'test-only', role })));
  await m.Workspace.bulkCreate([
    { id: 'w1', name: 'Delivery', workspace_code: 'CC-ONE', status: 'active', created_by: 'pmo' },
    { id: 'w2', name: 'Private', workspace_code: 'CC-TWO', status: 'active', created_by: 'outsider' }
  ]);
  await m.WorkspaceMember.bulkCreate(
    ['manager', 'manager2', 'pmo', 'pmo2', 'leader', 'member'].map(user_id => ({ workspace_id: 'w1', user_id, status: 'active' }))
      .concat([{ workspace_id: 'w2', user_id: 'outsider', status: 'active' }])
  );
  await m.Project.bulkCreate([
    { id: 'p1', name: 'Delivery', code: 'CC1', workspace_id: 'w1', status: 'Active',
      managerId: 'manager', pmoId: 'pmo', budget: 1000000, startDate: '2026-10-01',
      endDate: '2026-12-01', baselineEndDate: '2026-12-01', baselineCapturedAt: new Date() },
    { id: 'p2', name: 'Private', code: 'CC2', workspace_id: 'w2', status: 'Active',
      managerId: 'outsider', budget: 1000000 }
  ]);
  const app = express();
  app.use(express.json());
  app.use('/api/change-requests', require('../routes/change-requests'));
  app.use('/api/notifications', require('../routes/notifications'));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = 'http://127.0.0.1:' + server.address().port + '/api/change-requests';
  const request = async (user, route = '', method = 'GET', body) => {
    const response = await fetch(base + route, {
      method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + jwt.sign({ id: user }, JWT_SECRET) },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    return { status: response.status, data: await response.json() };
  };
  const inbox = async user => {
    const response = await fetch('http://127.0.0.1:' + server.address().port + '/api/notifications', {
      headers: { Authorization: 'Bearer ' + jwt.sign({ id: user }, JWT_SECRET) }
    });
    return response.json();
  };
  const proposal = (title, costImpact = 0) => ({
    projectId: 'p1', title, description: 'Delivery scope requires a formal decision.',
    impactAnalysis: 'Schedule and cost were assessed.', costImpact, proposedEndDate: '2026-12-10'
  });
  try {
    assert.equal((await request('member', '', 'POST', proposal('No contributor submission'))).status, 403);
    assert.equal((await request('leader', '', 'POST', proposal('No leadership submission'))).status, 403);
    assert.equal((await request('outsider', '', 'POST', proposal('Private scope'))).status, 403);
    assert.equal((await request('member')).status, 403);
    assert.equal((await request('pmo', '', 'POST', { ...proposal('Missing impact'), impactAnalysis: '' })).status, 400);
    assert.equal((await request('pmo', '', 'POST', { ...proposal('Impossible schedule'), proposedEndDate: '2026-09-30' })).status, 400);

    const selfRequest = await request('manager', '', 'POST', proposal('Manager proposal'));
    assert.equal(selfRequest.status, 201, JSON.stringify(selfRequest.data));
    assert.equal(selfRequest.data.submittedById, 'manager');
    assert.equal(selfRequest.data.reviewerId, 'pmo');
    assert.equal(await m.Notification.count({ where: { recipientId: 'pmo', type: 'change_request', title: 'Change request needs your review' } }), 1);
    assert.ok((await inbox('pmo')).some(item => item.title === 'Change request needs your review' && item.navigateTo.includes(selfRequest.data.id)));
    assert.equal((await request('manager', '/' + selfRequest.data.id + '/decision', 'POST',
      { decision: 'approve', rationale: 'Cannot approve my own request.' })).status, 403);
    assert.equal((await request('pmo', '/' + selfRequest.data.id + '/decision', 'POST',
      { decision: 'hold', rationale: '' })).status, 400);
    const held = await request('pmo', '/' + selfRequest.data.id + '/decision', 'POST',
      { decision: 'hold', rationale: 'Confirm the recovery schedule.' });
    assert.equal(held.status, 200);
    assert.equal(held.data.status, 'On Hold');
    assert.equal(await m.Notification.count({ where: { recipientId: 'manager', type: 'change_request', title: 'Change request put on hold' } }), 1);
    assert.equal(Number((await m.Project.findByPk('p1')).budget), 1000000);
    assert.equal((await request('pmo', '/' + selfRequest.data.id + '/decision', 'POST',
      { decision: 'approve', rationale: 'Skip hold.' })).status, 409);
    assert.equal((await request('manager', '/' + selfRequest.data.id + '/decision', 'POST',
      { decision: 'resume', rationale: 'Schedule confirmed.' })).status, 200);
    assert.equal((await request('pmo', '/' + selfRequest.data.id + '/decision', 'POST',
      { decision: 'approve', rationale: 'Impact accepted.' })).status, 200);
    assert.equal((await m.Project.findByPk('p1')).endDate, '2026-12-10');
    assert.equal((await m.Project.findByPk('p1')).baselineEndDate, '2026-12-01');
    assert.equal(await m.Notification.count({ where: { recipientId: 'manager', type: 'change_request', title: 'Change request approved' } }), 1);
    assert.ok((await inbox('manager')).some(item => item.title === 'Change request approved' && item.navigateTo.includes(selfRequest.data.id)));
    assert.ok(!(await inbox('outsider')).some(item => item.navigateTo?.includes(selfRequest.data.id)));
    assert.equal((await request('pmo', '/' + selfRequest.data.id + '/decision', 'POST',
      { decision: 'approve', rationale: 'Duplicate.' })).status, 409);

    const staged = await request('pmo', '', 'POST', proposal('Material cost change', 600000));
    assert.equal(staged.status, 201, JSON.stringify(staged.data));
    assert.equal(staged.data.reviewerId, 'manager');
    assert.equal(staged.data.approvalChain.length, 2);
    assert.equal(staged.data.approvalChain[1].userId, 'pmo2');
    assert.equal((await request('pmo2', '/' + staged.data.id + '/decision', 'POST',
      { decision: 'approve', rationale: 'Too early.' })).status, 403);
    const forwarded = await request('manager', '/' + staged.data.id + '/decision', 'POST',
      { decision: 'approve', rationale: 'Manager assessment complete.' });
    assert.equal(forwarded.status, 200);
    assert.equal(forwarded.data.status, 'Pending Review');
    assert.equal(forwarded.data.reviewerId, 'pmo2');
    assert.equal(Number((await m.Project.findByPk('p1')).budget), 1000000);
    assert.equal((await request('manager', '/' + staged.data.id + '/decision', 'POST',
      { decision: 'approve', rationale: 'Wrong final reviewer.' })).status, 403);
    assert.equal((await request('pmo2', '/' + staged.data.id + '/decision', 'POST',
      { decision: 'approve', rationale: 'Cost and impact approved.' })).status, 200);
    assert.equal(Number((await m.Project.findByPk('p1')).budget), 1600000);
    assert.equal((await m.ChangeRequest.findByPk(staged.data.id)).reviewHistory.at(-1).type, 'approved');

    const executive = await request('pmo', '', 'POST', proposal('Executive cost decision', 3000000));
    assert.equal(executive.status, 201);
    assert.equal(executive.data.reviewerId, 'manager');
    assert.equal(executive.data.approvalChain[1].userId, 'leader');
    assert.equal((await request('manager', '/' + executive.data.id + '/decision', 'POST',
      { decision: 'approve', rationale: 'Delivery impact reviewed.' })).status, 200);
    assert.equal(Number((await m.Project.findByPk('p1')).budget), 1600000);
    assert.equal((await request('leader', '/' + executive.data.id + '/decision', 'POST',
      { decision: 'hold', rationale: 'Need sponsor confirmation.' })).status, 200);
    assert.equal((await m.ChangeRequest.findByPk(executive.data.id)).status, 'On Hold');
    assert.equal((await request('pmo', '/' + executive.data.id + '/decision', 'POST',
      { decision: 'resume', rationale: 'Sponsor confirmation received.' })).status, 200);
    assert.equal((await request('leader', '/' + executive.data.id + '/decision', 'POST',
      { decision: 'approve', rationale: 'Sponsor confirmed the change.' })).status, 200);
    assert.equal(Number((await m.Project.findByPk('p1')).budget), 4600000);

    const stale = await request('pmo', '', 'POST', proposal('Stale date proposal'));
    assert.equal(stale.status, 201);
    await m.Project.update({ endDate: '2026-12-15' }, { where: { id: 'p1' } });
    assert.equal((await request('manager', '/' + stale.data.id + '/decision', 'POST',
      { decision: 'approve', rationale: 'Cannot apply against a changed plan.' })).status, 409);
    assert.equal((await m.ChangeRequest.findByPk(stale.data.id)).status, 'Pending Review');
    assert.equal(Number((await m.Project.findByPk('p1')).budget), 4600000);

    const rejected = await request('pmo', '', 'POST', proposal('Rejected change'));
    assert.equal(rejected.status, 201);
    assert.equal((await request('manager', '/' + rejected.data.id + '/decision', 'POST',
      { decision: 'reject', rationale: 'Scope not justified.' })).status, 200);
    assert.equal((await m.ChangeRequest.findByPk(rejected.data.id)).status, 'Rejected');
    assert.equal(Number((await m.Project.findByPk('p1')).budget), 4600000);
    assert.equal((await request('manager', '/' + rejected.data.id, 'PUT', { title: 'Tampered' })).status, 409);

    await m.ChangeRequest.create({ id: 'legacy-change', projectId: 'p1', title: 'Older pending request',
      description: 'Older proposal retained for migration.', impactAnalysis: 'Older impact assessment.',
      status: 'Pending Review', costImpact: 0, approvalChain: [{ role: 'Manager', approved: false }] });
    await m.AuditLog.create({ id: 'legacy-submission', timestamp: new Date().toISOString(),
      userId: 'pmo', actionType: 'ADD_CHANGE_REQUEST', entity: 'ChangeRequest (legacy-change)', detail: 'Submitted for review.' });
    assert.equal((await request('manager', '/legacy-change', 'PUT', { title: 'Unauthorized edit' })).status, 403);
    const legacy = (await request('pmo', '?workspaceId=w1')).data.find(change => change.id === 'legacy-change');
    assert.equal(legacy.reviewerId, 'manager');
    assert.equal((await request('manager', '/legacy-change/decision', 'POST',
      { decision: 'hold', rationale: 'Need documentation.' })).status, 200);
    assert.equal((await request('manager', '/legacy-change/decision', 'POST',
      { decision: 'resume', rationale: 'Documentation received.' })).status, 200);
    assert.equal((await request('manager', '/legacy-change/decision', 'POST',
      { decision: 'approve', rationale: 'Older proposal reviewed.' })).status, 200);
    assert.equal((await m.ChangeRequest.findByPk('legacy-change')).submittedById, 'pmo');
    assert.ok(await m.Notification.findOne({ where: { recipientId: 'pmo', type: 'change_request', title: 'Change request approved' } }));

    const rerouted = await request('pmo', '', 'POST', proposal('Reviewer transfer'));
    assert.equal(rerouted.status, 201);
    await m.WorkspaceMember.destroy({ where: { workspace_id: 'w1', user_id: 'manager' } });
    await m.Project.update({ managerId: 'manager2' }, { where: { id: 'p1' } });
    const unavailable = (await request('pmo', '?workspaceId=w1')).data.find(change => change.id === rerouted.data.id);
    assert.equal(unavailable.needsAssignment, true);
    assert.equal((await request('member', '/' + rerouted.data.id + '/reassign', 'POST', {})).status, 403);
    const reassigned = await request('pmo', '/' + rerouted.data.id + '/reassign', 'POST', {});
    assert.equal(reassigned.status, 200);
    assert.equal(reassigned.data.reviewerId, 'manager2');
    assert.equal((await request('manager2', '/' + rerouted.data.id + '/decision', 'POST',
      { decision: 'reject', rationale: 'Reviewed by the new manager.' })).status, 200);

    assert.equal((await request('pmo', '?workspaceId=w1')).data.length, 7);
    assert.equal((await request('manager', '?workspaceId=w2')).status, 403);
    assert.ok(await m.Notification.count({ where: { recipientId: 'manager', type: 'change_request' } }) >= 2);
    const routedNotification = await m.Notification.findOne({ where: { recipientId: 'manager2', type: 'change_request' } });
    assert.ok(routedNotification.navigateTo.includes('changeRequestId=' + rerouted.data.id));
    console.log('Change Control review, hold, authority, baseline and scope tests passed.');
  } finally {
    await new Promise(resolve => server.close(resolve));
    await m.sequelize.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
