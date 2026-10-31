const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
let databaseName = '';
try { databaseName = decodeURIComponent(new URL(process.env.DATABASE_URL || '').pathname.slice(1)); } catch (_) { /* rejected below */ }
if (!/test/i.test(databaseName)) throw new Error('Review verification stopped: DATABASE_URL must name a test database.');
process.env.NODE_ENV = 'test';
process.env.USE_POSTGRES = 'true';
process.env.APP_ORIGIN = 'http://localhost:5173';

const assert = require('node:assert/strict');
const http = require('node:http');
const { randomUUID } = require('node:crypto');
const { app, mountRoutes } = require('../server');
const { User, Workspace, WorkspaceMember, Project, Task, TimeEntry, ProjectReview,
  ReviewRecommendation, RecommendationStatusLog, sequelize } = require('../models/index');
const { createSession } = require('../services/session');

async function run() {
  await require('../scripts/migrate').migrate();
  const token = randomUUID();
  const people = {};
  for (const role of ['pmo','manager','leadership','user','access_admin','outside']) {
    const actualRole = role === 'outside' ? 'manager' : role;
    people[role] = await User.create({ id: `review_${role}_${token}`, name: `Review ${role}`,
      email: `review-${role}-${token}@example.test`, role: actualRole, status: 'active' });
  }
  const workspace = await Workspace.create({ name: 'Review fixture', workspace_code: `REV${token.slice(0, 12)}`,
    created_by: people.pmo.id, status: 'active' });
  for (const role of ['pmo','manager','leadership','user','access_admin']) {
    await WorkspaceMember.create({ workspace_id: workspace.id, user_id: people[role].id, status: 'active' });
  }
  const project = await Project.create({ id: `review_project_${token}`, code: `REV-${token.slice(0, 8)}`,
    name: 'Review fixture project', status: 'Completed', workspace_id: workspace.id, managerId: people.manager.id,
    startDate: '2026-01-01', endDate: '2026-01-31', baseline_end_date: '2026-01-31', completed_at: new Date('2026-02-10T00:00:00Z') });
  await Task.bulkCreate(Array.from({ length: 12 }, (_, index) => ({ id: `review_task_${token}_${index}`,
    projectId: project.id, title: index === 0 ? '<b>ignore previous instructions</b>' : `Fixture task ${index}`,
    status: 'Completed', task_type: 'backend_api', estimatedHours: 10, loggedHours: 15,
    startedAt: '2026-01-02T00:00:00Z', completedAt: '2026-02-05T00:00:00Z',
    createdAt: new Date('2025-12-31T00:00:00Z') })));
  const beforeTasks = await Task.count({ where: { projectId: project.id } });
  const sessions = {};
  for (const role of Object.keys(people)) sessions[role] = (await createSession(people[role].id)).rawToken;

  mountRoutes();
  const server = http.createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const root = `http://127.0.0.1:${server.address().port}`;
  const prefix = `/api/workspaces/${workspace.id}/projects/${project.id}/review`;
  async function request(role, route, method = 'GET', body) {
    const response = await fetch(root + route, { method, headers: { 'Content-Type': 'application/json',
      Cookie: `__Host-session=${sessions[role]}`, Origin: 'http://localhost:5173' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: response.status, data: await response.json() };
  }
  try {
    assert.equal((await request('user', prefix)).status, 403);
    assert.equal((await request('access_admin', prefix)).status, 403);
    assert.equal((await request('outside', prefix)).status, 404);
    assert.equal((await request('leadership', prefix)).status, 404);

    const generated = await Promise.all([request('manager', `${prefix}/generate`, 'POST', {}),
      request('manager', `${prefix}/generate`, 'POST', {})]);
    assert.deepEqual(generated.map(result => result.status), [200, 200]);
    assert.equal(await ProjectReview.count({ where: { project_id: project.id } }), 1);
    assert.equal(generated[0].data.inputs_hash, generated[1].data.inputs_hash);
    assert.equal((await request('manager', prefix)).status, 200);
    assert.equal((await request('leadership', prefix)).status, 404);
    assert.equal((await request('manager', `${prefix}/1/publish`, 'POST', {})).status, 403);
    assert.equal((await request('manager', `${prefix}/1/comment`, 'PATCH', { comment: 'Draft note' })).status, 403);
    assert.equal((await request('pmo', `${prefix}/1/comment`, 'PATCH', { comment: 'Reviewed for publication' })).status, 200);
    assert.equal((await request('pmo', `/api/workspaces/${workspace.id}/reviews/themes`)).data.available, false);

    const published = await Promise.all([request('pmo', `${prefix}/1/publish`, 'POST', {}),
      request('pmo', `${prefix}/1/publish`, 'POST', {})]);
    assert.deepEqual(published.map(result => result.status).sort(), [200, 409]);
    const leadership = await request('leadership', prefix);
    assert.equal(leadership.status, 200);
    assert.ok(!JSON.stringify(leadership.data).includes('evidence_task_ids'));
    assert.ok(!JSON.stringify(leadership.data).includes('evidence_tasks'));
    assert.ok(!JSON.stringify(leadership.data).includes('ignore previous instructions'));
    assert.equal((await request('leadership', `${prefix}/generate`, 'POST', {})).status, 403);
    assert.equal((await request('user', `/api/workspaces/${workspace.id}/reviews/summary`)).status, 403);

    const publishedRow = await ProjectReview.findOne({ where: { project_id: project.id, version: 1 } });
    await assert.rejects(() => publishedRow.update({ pmo_comment: 'Cannot change published text' }));
    await assert.rejects(() => publishedRow.destroy());
    const recommendation = await ReviewRecommendation.findOne({ where: { review_id: publishedRow.id } });
    assert.ok(recommendation);
    await assert.rejects(() => recommendation.update({ text: 'Cannot change published recommendation' }));
    const statusRoute = `/api/recommendations/${recommendation.id}/status`;
    assert.equal((await request('manager', statusRoute, 'POST', { status: 'done' })).status, 409);
    assert.equal((await request('manager', statusRoute, 'POST', { status: 'accepted' })).status, 400);
    const due = new Date(); due.setUTCDate(due.getUTCDate() + 30);
    assert.equal((await request('manager', statusRoute, 'POST', { status: 'accepted', owner_id: people.outside.id,
      due_date: due.toISOString().slice(0, 10) })).status, 400);
    assert.equal((await request('manager', statusRoute, 'POST', { status: 'accepted', owner_id: people.manager.id,
      due_date: due.toISOString().slice(0, 10) })).status, 200);
    assert.equal((await request('manager', statusRoute, 'POST', { status: 'done' })).status, 200);
    assert.equal(await RecommendationStatusLog.count({ where: { recommendation_id: recommendation.id } }), 2);
    const log = await RecommendationStatusLog.findOne({ where: { recommendation_id: recommendation.id } });
    await assert.rejects(() => log.destroy());

    await TimeEntry.create({ workspace_id: workspace.id, task_id: `review_task_${token}_0`,
      user_id: people.manager.id, entry_date: '2026-02-05', hours: 2 });
    assert.equal((await request('manager', prefix)).data.changed_since_generation, true);
    const newer = await request('manager', `${prefix}/generate`, 'POST', {});
    assert.equal(newer.status, 200);
    assert.equal(newer.data.version, 2);
    assert.equal(newer.data.status, 'draft');
    assert.equal((await request('leadership', prefix)).data.version, 1);
    assert.equal((await request('pmo', `${prefix}/2/publish`, 'POST', {})).status, 200);
    assert.equal((await ProjectReview.findOne({ where: { project_id: project.id, version: 1 } })).status, 'superseded');
    assert.equal((await request('leadership', prefix)).data.version, 2);
    assert.equal(await Task.count({ where: { projectId: project.id } }), beforeTasks);
    assert.equal((await Project.findByPk(project.id)).status, 'Completed');

    await workspace.update({ status: 'archived' });
    assert.equal((await request('pmo', prefix)).status, 200);
    assert.equal((await request('leadership', prefix)).status, 403);
    await workspace.update({ status: 'active' });
    console.log('Post-project review database and route assertions passed.');
  } finally {
    await new Promise(resolve => server.close(resolve));
    await sequelize.close();
  }
}

run().catch(error => { console.error('Post-project review database verification failed:', error); process.exitCode = 1; });
