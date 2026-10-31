// Disposable local UI preview. Uses in-memory SQLite and synthetic fixtures only.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = '';
delete process.env.PMO_TEST_DB_PATH;
const path = require('path');
const { randomUUID } = require('crypto');
const m = require('../models/index');
const { dateKey, addDays } = require('../services/pmoDates');
const { runWorkspaceCycle, createReport } = require('../services/pmoOperations');

async function main() {
  await m.sequelize.sync({ force: true });
  const today = dateKey();
  const users = [
    { id: 'u1', name: 'Thrishin Anchan', email: 'thrishin.anchan@gmail.com', avatar: 'TA', role: 'PMO', weeklyCapacityHours: 40 },
    { id: 'u2', name: 'Pratik Deshmukh', email: 'pratik.deshmukh@gmail.com', avatar: 'PD', role: 'Manager', weeklyCapacityHours: 40 },
    { id: 'u3', name: 'Sachin Maski', email: 'sachin.maski@gmail.com', avatar: 'SM', role: 'Team Member', weeklyCapacityHours: 32 },
    { id: 'u5', name: 'Pritish Naik', email: 'pritish.naik@gmail.com', avatar: 'PN', role: 'Leadership', weeklyCapacityHours: 0 }
  ];
  const demoPasswordHash = await require('bcrypt').hash('LocalDemo!2026', 4);
  await m.User.bulkCreate(users.map(user => ({ ...user, password_hash: demoPasswordHash, is_verified: true })));
  const ws = await m.Workspace.create({ id: randomUUID(), name: 'Isolated PMO Preview', workspace_code: 'DEMO-TEST', created_by: users[0].id });
  await m.WorkspaceMember.bulkCreate(users.map(user => ({ workspace_id: ws.id, user_id: user.id, status: 'active' })));
  await m.Project.create({ id: 'preview-project', name: 'Customer Portal Delivery', code: 'CPD', workspace_id: ws.id, status: 'Active', managerId: users[1].id, teamIds: users.map(user => user.id), startDate: addDays(today, -10), endDate: addDays(today, 20), budget: 100000, spent: 20000 });
  await m.BudgetAllocation.create({ id: 'preview-budget', projectId: 'preview-project', total: 100000, spent: 20000 });
  await m.Task.bulkCreate([
    { id: 'preview-blocked', title: 'Confirm acceptance criteria', projectId: 'preview-project', status: 'Blocked', assigneeId: users[2].id, deadline: addDays(today, -2), estimatedHours: 16, progress: 25, loggedHours: 4 },
    { id: 'preview-delivery', title: 'Build release candidate', projectId: 'preview-project', status: 'To Do', assigneeId: users[2].id, deadline: addDays(today, 10), estimatedHours: 24 },
    { id: 'preview-done', title: 'Review delivery scope', projectId: 'preview-project', status: 'Completed', assigneeId: users[0].id, deadline: today, estimatedHours: 4, loggedHours: 5, progress: 100, completedAt: new Date().toISOString() }
  ]);
  await m.Milestone.create({ id: 'preview-milestone', title: 'Release readiness', projectId: 'preview-project', dueDate: addDays(today, 12), status: 'Planned', taskIds: ['preview-delivery'] });
  await m.Risk.create({ id: 'preview-risk', projectId: 'preview-project', title: 'Acceptance environment unavailable', probability: 0.8, impact: 0.9, score: 7.2, severity: 'High', status: 'Open', ownerId: users[0].id, mitigation: 'Reserve a test environment before release.', reviewDate: today });
  await runWorkspaceCycle(ws.id);
  await createReport(ws.id, users[0].id);
  const { app, mountRoutes } = require('../server');
  // Quick access exists only on this loopback server with synthetic accounts.
  // Page loads never create, replace or switch the selected user's session.
  app.post('/api/auth/login', async (req, res, next) => {
    const user = users.find(user => user.email === String(req.body.email || '').trim().toLowerCase());
    if (!user) return res.status(401).json({ error: 'This account is not part of the local demo.' });
    if (req.body.password) {
      const valid = await require('bcrypt').compare(req.body.password, demoPasswordHash);
      if (!valid) return res.status(401).json({ error: 'Invalid password.' });
    }
    const token = require('jsonwebtoken').sign({ id: user.id }, require('../middleware/auth').JWT_SECRET, { expiresIn: '7d' });
    res.cookie('pmo_token', token, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 7 * 86400000 });
    return res.json({ success: true, user });
  });
  app.get('/_preview', (req, res) => res.redirect('/login'));
  // Use the same API routes as the real server so preview workflows can write
  // and read their changes, including workspace creation and membership.
  mountRoutes();
  app.use('/api', (req, res) => res.status(404).json({ error: 'API endpoint not found.' }));
  const dist = path.resolve(__dirname, '../../frontend/dist');
  app.use(require('express').static(dist));
  app.get('*', (req, res) => res.sendFile(path.join(dist, 'index.html')));
  const server = app.listen(Number(process.env.PMO_PREVIEW_PORT || 5099), '127.0.0.1', () => console.log('Isolated preview: http://127.0.0.1:' + server.address().port + '/login'));
  process.on('SIGINT', () => server.close(async () => { await m.sequelize.close(); process.exit(); }));
}
main().catch(err => { console.error(err); process.exitCode = 1; });
