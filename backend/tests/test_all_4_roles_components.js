// Configure test environment
process.env.NODE_ENV = 'test';

const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { 
  sequelize, 
  User, Project, Milestone, Task, Dependency, Risk, Escalation, 
  BudgetAllocation, TaskCompletionHistory, Notification, ActivityFeed, 
  AuditLog, KnowledgeArticle, Vendor, ChangeRequest, Meeting, 
  DailyPlanItem, ActivityRequest, Assumption, Issue, Program, Benefit, 
  Document, DocumentVersion, Contract, Workspace, WorkspaceMember,
  WorkspaceAccessRequest, WorkspaceActivity, WorkspaceInvite
} = require('../models/index');

const { JWT_SECRET } = require('../middleware/auth');

// Import all routers
const authRouter = require('../routes/auth');
const usersRouter = require('../routes/users');
const projectsRouter = require('../routes/projects');
const tasksRouter = require('../routes/tasks');
const dependenciesRouter = require('../routes/dependencies');
const risksRouter = require('../routes/risks');
const escalationsRouter = require('../routes/escalations');
const notificationsRouter = require('../routes/notifications');
const budgetRouter = require('../routes/budget');
const auditLogsRouter = require('../routes/audit-logs');
const knowledgeBaseRouter = require('../routes/knowledge-base');
const vendorsRouter = require('../routes/vendors');
const changeRequestsRouter = require('../routes/change-requests');
const meetingsRouter = require('../routes/meetings');
const dailyPlanRouter = require('../routes/daily-plan');
const activityFeedRouter = require('../routes/activity-feed');
const activityRequestsRouter = require('../routes/activity-requests');
const taskHistoryRouter = require('../routes/task-history');
const assumptionsRouter = require('../routes/assumptions');
const issuesRouter = require('../routes/issues');
const programsRouter = require('../routes/programs');
const benefitsRouter = require('../routes/benefits');
const documentsRouter = require('../routes/documents');
const contractsRouter = require('../routes/contracts');
const workspacesRouter = require('../routes/workspaces');

// Helper to look up express route handlers
function findRouteHandler(router, path, method) {
  const layer = router.stack.find(l => {
    if (!l.route) return false;
    const matchesPath = l.route.path === path;
    const matchesMethod = l.route.methods[method.toLowerCase()] === true;
    return matchesPath && matchesMethod;
  });
  if (!layer) throw new Error(`Route handler not found: ${method} ${path}`);
  return layer.route.stack[layer.route.stack.length - 1].handle;
}

// Request and Response mock helper
function mockReqRes(options = {}) {
  const req = {
    params: {},
    query: {},
    body: {},
    headers: {},
    user: { id: 'u1', name: 'Thrishin Anchan', role: 'PMO', email: 'thrishin.anchan@gmail.com' },
    ip: '127.0.0.1',
    connection: { remoteAddress: '127.0.0.1' },
    ...options
  };
  const res = {
    statusCode: 200,
    cookies: {},
    cookie(name, value, options) {
      this.cookies[name] = { value, options };
      return this;
    },
    clearCookie(name) {
      delete this.cookies[name];
      return this;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    }
  };
  return { req, res };
}

async function runAllRolesComponentTests() {
  console.log('================================================================================');
  console.log('    NEXUS PMO FULL COMPONENT & 4-ROLE VERIFICATION & STRESS SUITE              ');
  console.log('================================================================================\n');

  try {
    // 1. Database sync
    await sequelize.sync({ force: true });
    console.log('✔ [1. Database] Clean schema synchronized successfully.');

    // 2. Seeding actors for all 4 roles
    const hashed = await bcrypt.hash('Password123!', 10);
    const actors = {
      pmo: { id: 'u1', name: 'Thrishin Anchan', role: 'PMO', email: 'thrishin.anchan@gmail.com', password_hash: hashed, department: 'PMO', is_verified: true },
      manager: { id: 'u2', name: 'Pratik Deshmukh', role: 'Manager', email: 'pratik.deshmukh@gmail.com', password_hash: hashed, department: 'Engineering', is_verified: true },
      teamMember: { id: 'u3', name: 'Sachin Maski', role: 'Team Member', email: 'sachin.maski@gmail.com', password_hash: hashed, department: 'Engineering', is_verified: true },
      leadership: { id: 'u5', name: 'Pritish Naik', role: 'Leadership', email: 'pritish.naik@gmail.com', password_hash: hashed, department: 'C-Suite', is_verified: true }
    };

    await User.bulkCreate(Object.values(actors));
    console.log('✔ [2. Seeder] 4 Role actors seeded (PMO, Manager, Team Member, Leadership).\n');

    // 3. AUTHENTICATION & LOGIN GATE TESTS FOR ALL 4 ROLES
    console.log('--- TEST MODULE 1: AUTHENTICATION & JWT FOR ALL 4 ROLES ---');
    const loginHandler = findRouteHandler(authRouter, '/login', 'POST');
    for (const [roleKey, actor] of Object.entries(actors)) {
      const { req, res } = mockReqRes({ body: { email: actor.email, password: 'Password123!' } });
      await loginHandler(req, res);
      if (res.statusCode !== 200 || !res.body.success || res.body.user.role !== actor.role) {
        throw new Error(`Login failed for ${actor.role} (${actor.email})`);
      }
      console.log(`✔ [Auth] Login verified for role: ${actor.role} (User: ${actor.name})`);
    }

    // Test weak password rejection
    const { req: weakReq, res: weakRes } = mockReqRes({ body: { email: actors.teamMember.email, password: '123' } });
    await loginHandler(weakReq, weakRes);
    if (weakRes.statusCode === 400 && weakRes.body.error.includes('Password must be at least 8 characters')) {
      console.log('✔ [Auth] Weak password format check enforced.');
    } else {
      throw new Error('Weak password was not rejected with 400 status');
    }

    // 4. WORKSPACES COMPONENT & ROLE ACCESS CONTROLS
    console.log('\n--- TEST MODULE 2: WORKSPACE MANAGEMENT ACROSS 4 ROLES ---');
    const createWsHandler = findRouteHandler(workspacesRouter, '/', 'POST');
    const requestWsHandler = findRouteHandler(workspacesRouter, '/request-by-code', 'POST');
    const approveWsHandler = findRouteHandler(workspacesRouter, '/:id/requests/:requestId/approve', 'POST');

    // 4a. PMO creates workspace
    const { req: wsPmoReq, res: wsPmoRes } = mockReqRes({
      user: actors.pmo,
      body: { name: 'Core Banking Modernization', description: 'Central enterprise transformation' }
    });
    await createWsHandler(wsPmoReq, wsPmoRes);
    if (wsPmoRes.statusCode !== 201) throw new Error('PMO workspace creation failed');
    const pmoWsId = wsPmoRes.body.id;
    const pmoWsCode = wsPmoRes.body.workspace_code;
    console.log(`✔ [Workspaces] PMO created workspace: ${wsPmoRes.body.name} (Code: ${pmoWsCode})`);

    // 4b. Manager creates workspace
    const { req: wsMgrReq, res: wsMgrRes } = mockReqRes({
      user: actors.manager,
      body: { name: 'Payment Kernel Team Workspace', description: 'UPI routes and failover clusters' }
    });
    await createWsHandler(wsMgrReq, wsMgrRes);
    if (wsMgrRes.statusCode !== 201) throw new Error('Manager workspace creation failed');
    const mgrWsId = wsMgrRes.body.id;
    const mgrWsCode = wsMgrRes.body.workspace_code;
    console.log(`✔ [Workspaces] Manager created workspace: ${wsMgrRes.body.name} (Code: ${mgrWsCode})`);

    // 4c. Team Member attempts workspace creation (Must be 403 Forbidden)
    const { req: wsTmReq, res: wsTmRes } = mockReqRes({
      user: actors.teamMember,
      body: { name: 'Unauthorized Workspace', description: 'Should fail' }
    });
    await createWsHandler(wsTmReq, wsTmRes);
    if (wsTmRes.statusCode !== 403) throw new Error('Team Member workspace creation was not blocked with 403');
    console.log('✔ [Workspaces] Team Member creation blocked with 403 Forbidden as required.');

    // 4d. Leadership attempts workspace creation (Must be 403 Forbidden)
    const { req: wsLdrReq, res: wsLdrRes } = mockReqRes({
      user: actors.leadership,
      body: { name: 'Leadership Workspace Attempt', description: 'Should fail' }
    });
    await createWsHandler(wsLdrReq, wsLdrRes);
    if (wsLdrRes.statusCode !== 403) throw new Error('Leadership workspace creation was not blocked with 403');
    console.log('✔ [Workspaces] Leadership creation blocked with 403 Forbidden as required.');

    // 4e. Team Member requests access to PMO workspace via code
    const { req: reqAccessReq, res: reqAccessRes } = mockReqRes({
      user: actors.teamMember,
      body: { workspace_code: pmoWsCode, reason: 'Frontend developer on payments team' }
    });
    await requestWsHandler(reqAccessReq, reqAccessRes);
    if (reqAccessRes.statusCode !== 201 || !reqAccessRes.body.id) throw new Error('Team member access request failed');
    const tmRequestId = reqAccessRes.body.id;
    console.log(`✔ [Workspaces] Team Member successfully submitted access request via code.`);

    // 4f. PMO approves Team Member access request
    const { req: appReq, res: appRes } = mockReqRes({
      user: actors.pmo,
      params: { id: pmoWsId, requestId: tmRequestId },
      body: { role: 'member' }
    });
    await approveWsHandler(appReq, appRes);
    if (appRes.statusCode !== 200) throw new Error('PMO request approval failed');
    console.log('✔ [Workspaces] PMO approved Team Member access request.');

    // 5. PROJECTS & MILESTONES COMPONENT
    console.log('\n--- TEST MODULE 3: PROJECTS & MILESTONES ---');
    const createProjectHandler = findRouteHandler(projectsRouter, '/', 'POST');

    const { req: p1Req, res: p1Res } = mockReqRes({
      user: actors.manager,
      body: {
        id: 'p1',
        name: 'Sun Dharma Commercial Credit Line',
        code: 'IND-SUD',
        description: 'Commercial credit scoring and disbursals',
        status: 'In Progress',
        health: 'On Track',
        priority: 'High',
        budget: 15000000,
        spent: 6000000,
        managerId: actors.manager.id,
        pmoId: actors.pmo.id,
        workspace_id: pmoWsId,
        teamIds: [actors.manager.id, actors.teamMember.id]
      }
    });
    await createProjectHandler(p1Req, p1Res);
    if (p1Res.statusCode !== 201) throw new Error('Project p1 creation failed');
    console.log('✔ [Projects] Project p1 created with manager and PMO linkage.');

    // 6. TASKS & SPRINT KANBAN COMPONENT (FULL LIFECYCLE & TRANSACTION ROLLBACK)
    console.log('\n--- TEST MODULE 4: TASKS ATOMIC LIFECYCLE & ROLLBACK GUARD ---');
    const createTaskHandler = findRouteHandler(tasksRouter, '/', 'POST');
    const startTaskHandler = findRouteHandler(tasksRouter, '/:id/start', 'POST');
    const pauseTaskHandler = findRouteHandler(tasksRouter, '/:id/pause', 'POST');
    const resumeTaskHandler = findRouteHandler(tasksRouter, '/:id/resume', 'POST');
    const progressTaskHandler = findRouteHandler(tasksRouter, '/:id/progress', 'POST');
    const completeTaskHandler = findRouteHandler(tasksRouter, '/:id/complete', 'POST');

    // 6a. Manager creates task
    const { req: tPostReq, res: tPostRes } = mockReqRes({
      user: actors.manager,
      body: {
        id: 't1',
        projectId: 'p1',
        title: 'UPI Concurrency Routing Gates',
        description: 'Configure thread pool locks',
        priority: 'High',
        assigneeId: actors.teamMember.id,
        deadline: '2026-10-31',
        estimatedHours: 40
      }
    });
    await createTaskHandler(tPostReq, tPostRes);
    if (tPostRes.statusCode !== 201) throw new Error('Task creation failed');
    const createdTaskId = tPostRes.body.id;
    console.log(`✔ [Tasks] Task created: "${tPostRes.body.title}" assigned to ${actors.teamMember.name}`);

    // 6b. Team member starts task
    const { req: tStartReq, res: tStartRes } = mockReqRes({
      user: actors.teamMember,
      params: { id: createdTaskId }
    });
    await startTaskHandler(tStartReq, tStartRes);
    if (tStartRes.statusCode !== 200 || tStartRes.body.status !== 'In Progress') throw new Error('START_TASK failed');
    console.log('✔ [Tasks] Team Member started task: status updated to In Progress.');

    // 6c. Team member pauses task
    const { req: tPauseReq, res: tPauseRes } = mockReqRes({
      user: actors.teamMember,
      params: { id: createdTaskId },
      body: { reason: 'Waiting for access to the test environment.' }
    });
    await pauseTaskHandler(tPauseReq, tPauseRes);
    if (tPauseRes.statusCode !== 200 || tPauseRes.body.status !== 'Paused') throw new Error('PAUSE_TASK failed');
    console.log('✔ [Tasks] Team Member paused task: status updated to Paused.');

    // 6d. Team member resumes task
    const { req: tResReq, res: tResRes } = mockReqRes({
      user: actors.teamMember,
      params: { id: createdTaskId }
    });
    await resumeTaskHandler(tResReq, tResRes);
    if (tResRes.statusCode !== 200 || tResRes.body.status !== 'In Progress') throw new Error('RESUME_TASK failed');
    console.log('✔ [Tasks] Team Member resumed task: status updated to In Progress.');

    // 6e. Team member logs progress with notes
    const { req: tProgReq, res: tProgRes } = mockReqRes({
      user: actors.teamMember,
      params: { id: createdTaskId },
      body: { progress: 75, note: 'Implemented connection pool limiter with 10k TPS load test.' }
    });
    await progressTaskHandler(tProgReq, tProgRes);
    if (tProgRes.statusCode !== 200 || tProgRes.body.progress !== 75) throw new Error('PROGRESS_TASK failed');
    console.log('✔ [Tasks] Team Member logged progress note: 75% complete.');

    // 6f. Test transaction rollback guard during simulated failure
    const { req: tRollReq, res: tRollRes } = mockReqRes({
      user: actors.teamMember,
      params: { id: createdTaskId },
      query: { simulate_failure: 'true' }
    });
    try {
      await completeTaskHandler(tRollReq, tRollRes);
    } catch (e) {}
    const dbTaskAfterRollback = await Task.findByPk(createdTaskId);
    const dbHistoryAfterRollback = await TaskCompletionHistory.count();
    if (dbTaskAfterRollback.status === 'In Progress' && dbHistoryAfterRollback === 0) {
      console.log('✔ [Tasks] TRANSACTION ROLLBACK GUARD on database write failure: Verified intact.');
    } else {
      throw new Error('Database transaction rollback failed during simulated failure');
    }

    // 6g. Complete task successfully
    const { req: tCompReq, res: tCompRes } = mockReqRes({
      user: actors.teamMember,
      params: { id: createdTaskId }
    });
    await completeTaskHandler(tCompReq, tCompRes);
    if (tCompRes.statusCode !== 200 || tCompRes.body.status !== 'Completed') throw new Error('COMPLETE_TASK failed');
    const finalHistoryCount = await TaskCompletionHistory.count();
    if (finalHistoryCount !== 1) throw new Error('Task completion history was not recorded in DB');
    console.log('✔ [Tasks] COMPLETE_TASK committed atomically with completion history and notification.');

    // 7. NOTIFICATIONS COMPONENT & ROLE-SPECIFIC READ ISOLATION
    console.log('\n--- TEST MODULE 5: NOTIFICATIONS SYSTEM & ROLE-BASED READ ISOLATION ---');
    const getNotifsHandler = findRouteHandler(notificationsRouter, '/', 'GET');
    const postNotifHandler = findRouteHandler(notificationsRouter, '/', 'POST');
    const readNotifHandler = findRouteHandler(notificationsRouter, '/:id/read', 'PUT');
    const readAllNotifsHandler = findRouteHandler(notificationsRouter, '/read-all', 'PUT');
    const deleteNotifHandler = findRouteHandler(notificationsRouter, '/:id', 'DELETE');

    // 7a. Create targeted notification for Team Member
    const { req: nTmPostReq, res: nTmPostRes } = mockReqRes({
      user: actors.manager,
      body: {
        id: 'notif_direct_tm',
        type: 'deadline',
        title: 'Complete Sprint Documentation',
        message: 'Please finalize API swagger documents today.',
        priority: 'High',
        recipientId: actors.teamMember.id,
        read: false
      }
    });
    await postNotifHandler(nTmPostReq, nTmPostRes);
    if (nTmPostRes.statusCode !== 201) throw new Error('Failed to post direct notification');
    console.log('✔ [Notifications] Manager created direct notification for Team Member.');

    // 7b. Create targeted notification for Manager
    const { req: nMgrPostReq, res: nMgrPostRes } = mockReqRes({
      user: actors.pmo,
      body: {
        id: 'notif_direct_mgr',
        type: 'task_update',
        title: 'Project Audit Scheduled',
        message: 'PMO scheduled compliance audit for Sun Dharma.',
        priority: 'Normal',
        recipientId: actors.manager.id,
        read: false
      }
    });
    await postNotifHandler(nMgrPostReq, nMgrPostRes);

    // 7c. Create broadcast notification (recipientId: null)
    const { req: nBcPostReq, res: nBcPostRes } = mockReqRes({
      user: actors.pmo,
      body: {
        id: 'notif_broadcast_sys',
        type: 'system',
        title: 'Global System Maintenance',
        message: 'System will undergo routine maintenance at midnight.',
        priority: 'Critical',
        recipientId: null,
        read: false
      }
    });
    await postNotifHandler(nBcPostReq, nBcPostRes);
    console.log('✔ [Notifications] PMO created broadcast notification.');

    // 7d. Verify Team Member GET /notifications (Only sees their direct + broadcast)
    const { req: nTmGetReq, res: nTmGetRes } = mockReqRes({ user: actors.teamMember });
    await getNotifsHandler(nTmGetReq, nTmGetRes);
    const tmNotifs = nTmGetRes.body;
    const tmHasOtherManagerNotif = tmNotifs.some(n => n.recipientId === actors.manager.id);
    if (tmHasOtherManagerNotif) {
      throw new Error('Team Member received notification targeted to Manager!');
    }
    const tmDirectFound = tmNotifs.some(n => n.id === 'notif_direct_tm');
    const tmBroadcastFound = tmNotifs.some(n => n.id === 'notif_broadcast_sys');
    if (!tmDirectFound || !tmBroadcastFound) {
      throw new Error('Team Member did not receive their direct or broadcast notification');
    }
    console.log('✔ [Notifications] Team Member receives strictly scoped notifications (Direct + Broadcast).');

    // 7e. Team Member marks their single notification as read
    const { req: nReadReq, res: nReadRes } = mockReqRes({
      user: actors.teamMember,
      params: { id: 'notif_direct_tm' }
    });
    await readNotifHandler(nReadReq, nReadRes);
    if (nReadRes.statusCode !== 200 || nReadRes.body.read !== true) {
      throw new Error('Failed to mark notification as read');
    }
    console.log('✔ [Notifications] Team Member marked single notification as read.');

    // 7f. Team Member marks all their notifications as read
    const { req: nReadAllReq, res: nReadAllRes } = mockReqRes({ user: actors.teamMember });
    await readAllNotifsHandler(nReadAllReq, nReadAllRes);
    if (nReadAllRes.statusCode !== 200) throw new Error('Failed to mark all as read');

    // Verify that PMO still sees broadcast notification as unread for PMO
    const { req: nPmoGetReq, res: nPmoGetRes } = mockReqRes({ user: actors.pmo });
    await getNotifsHandler(nPmoGetReq, nPmoGetRes);
    const pmoBroadcastNotif = nPmoGetRes.body.find(n => n.id === 'notif_broadcast_sys');
    if (!pmoBroadcastNotif || pmoBroadcastNotif.read === true) {
      throw new Error('Per-user read isolation failed: Team Member read-all marked PMO notification as read!');
    }
    console.log('✔ [Notifications] Multi-user read isolation verified: Read-all is strictly user-scoped.');

    // 7g. Delete notification
    const { req: nDelReq, res: nDelRes } = mockReqRes({
      user: actors.pmo,
      params: { id: 'notif_direct_mgr' }
    });
    await deleteNotifHandler(nDelReq, nDelRes);
    if (nDelRes.statusCode !== 200) throw new Error('Failed to delete notification');
    console.log('✔ [Notifications] Notification deletion verified.');

    // 8. DAILY PLAN & CUSTOM CHECKLIST COMPONENT
    console.log('\n--- TEST MODULE 6: DAILY PLAN & USER ISOLATION ---');
    const postPlanHandler = findRouteHandler(dailyPlanRouter, '/', 'POST');
    const getPlanHandler = findRouteHandler(dailyPlanRouter, '/', 'GET');
    const updatePlanHandler = findRouteHandler(dailyPlanRouter, '/:id', 'PUT');
    const deletePlanHandler = findRouteHandler(dailyPlanRouter, '/:id', 'DELETE');

    // 8a. Team Member adds custom daily plan item
    const { req: dpTmReq, res: dpTmRes } = mockReqRes({
      user: actors.teamMember,
      body: {
        id: 'plan_tm_1',
        title: 'Review PR #145 on Payment Kernel',
        priority: 'High',
        status: 'To Do'
      }
    });
    await postPlanHandler(dpTmReq, dpTmRes);
    if (dpTmRes.statusCode !== 201) throw new Error('Failed to create daily plan item');
    console.log('✔ [Daily Plan] Team Member created personal checklist item.');

    // 8b. Team Member toggles item to Completed
    const { req: dpUpReq, res: dpUpRes } = mockReqRes({
      user: actors.teamMember,
      params: { id: 'plan_tm_1' },
      body: { status: 'Completed', completed: true }
    });
    await updatePlanHandler(dpUpReq, dpUpRes);
    if (dpUpRes.statusCode !== 200 || dpUpRes.body.status !== 'Completed') throw new Error('Failed to update daily plan item');
    console.log('✔ [Daily Plan] Team Member marked item as Completed.');

    // 8c. Verify User Isolation in Daily Plan (Manager does not see Team Member personal items)
    const { req: dpMgrGetReq, res: dpMgrGetRes } = mockReqRes({ user: actors.manager });
    await getPlanHandler(dpMgrGetReq, dpMgrGetRes);
    const mgrItems = dpMgrGetRes.body;
    const hasTmItem = mgrItems.some(i => i.id === 'plan_tm_1');
    if (hasTmItem) throw new Error('Daily plan user isolation breached: Manager saw Team Member personal plan item');
    console.log('✔ [Daily Plan] User isolation verified: Users only receive their own daily plan items.');

    // 9. ACTIVITY REQUESTS COMPONENT (TEAM MEMBER WORKLOGS & MANAGER APPROVALS)
    console.log('\n--- TEST MODULE 7: ACTIVITY REQUESTS (SUBMIT, APPROVE, REJECT, HOLD) ---');
    const postArHandler = findRouteHandler(activityRequestsRouter, '/', 'POST');
    const getArHandler = findRouteHandler(activityRequestsRouter, '/', 'GET');
    const putArHandler = findRouteHandler(activityRequestsRouter, '/:id', 'PUT');

    // 9a. Team Member submits activity request
    const { req: arPostReq, res: arPostRes } = mockReqRes({
      user: actors.teamMember,
      body: {
        id: 'ar_test_1',
        title: 'Investigate Redis cache eviction during load peak',
        description: 'Observed 3% cache drop during UPI volume spike',
        category: 'Bug Fix',
        estimatedHours: 6,
        projectId: 'p1'
      }
    });
    await postArHandler(arPostReq, arPostRes);
    if (arPostRes.statusCode !== 201 || arPostRes.body.status !== 'Pending') throw new Error('Activity request submission failed');
    console.log('✔ [Activity Requests] Team Member submitted activity request.');

    // 9b. Manager approves activity request
    const { req: arAppReq, res: arAppRes } = mockReqRes({
      user: actors.manager,
      params: { id: 'ar_test_1' },
      body: { status: 'Approved', reviewedByName: actors.manager.name }
    });
    await putArHandler(arAppReq, arAppRes);
    if (arAppRes.statusCode !== 200 || arAppRes.body.status !== 'Approved') throw new Error('Activity request approval failed');
    console.log('✔ [Activity Requests] Manager approved request.');

    // 9c. Team Member submits second request and Manager rejects with reason
    const { req: arPost2Req, res: arPost2Res } = mockReqRes({
      user: actors.teamMember,
      body: {
        id: 'ar_test_2',
        title: 'Refactor legacy logging module',
        category: 'Refactoring',
        estimatedHours: 12,
        projectId: 'p1'
      }
    });
    await postArHandler(arPost2Req, arPost2Res);

    const { req: arRejReq, res: arRejRes } = mockReqRes({
      user: actors.manager,
      params: { id: 'ar_test_2' },
      body: { status: 'Rejected', rejectReason: 'Deferred to next quarter sprint.' }
    });
    await putArHandler(arRejReq, arRejRes);
    if (arRejRes.statusCode !== 200 || arRejRes.body.status !== 'Rejected' || !arRejRes.body.rejectReason) {
      throw new Error('Activity request rejection failed');
    }
    console.log('✔ [Activity Requests] Manager rejected request with recorded reason.');

    // 10. RISKS REGISTER COMPONENT
    console.log('\n--- TEST MODULE 8: RISKS REGISTER & THREAT MATRIX ---');
    const postRiskHandler = findRouteHandler(risksRouter, '/', 'POST');
    const getRiskHandler = findRouteHandler(risksRouter, '/', 'GET');

    const { req: rPostReq, res: rPostRes } = mockReqRes({
      user: actors.manager,
      body: {
        id: 'risk_test_1',
        projectId: 'p1',
        title: 'Third-party bureau API rate limiting',
        category: 'Technical',
        probability: 0.8,
        impact: 0.7,
        score: 11.2,
        status: 'Open',
        mitigation: 'Implement exponential backoff and secondary redis cache.'
      }
    });
    await postRiskHandler(rPostReq, rPostRes);
    if (rPostRes.statusCode !== 201) throw new Error('Risk creation failed');
    console.log('✔ [Risks] Registered threat with severity score 11.2.');

    // 11. BUDGET & CCB GOVERNANCE COMPONENT
    console.log('\n--- TEST MODULE 9: BUDGET & CCB GOVERNANCE ---');
    const putBudgetHandler = findRouteHandler(budgetRouter, '/:projectId', 'PUT');
    const { req: bUpReq, res: bUpRes } = mockReqRes({
      user: actors.pmo,
      params: { projectId: 'p1' },
      body: { total: 18000000, spent: 7500000, monthlyBurn: 2000000, monthsRemaining: 5 }
    });
    await putBudgetHandler(bUpReq, bUpRes);
    if (bUpRes.statusCode !== 200) throw new Error('Budget update failed');
    console.log('✔ [Budget] PMO updated project budget allocations and burn rate.');

    // 12. ESCALATIONS COMPONENT
    console.log('\n--- TEST MODULE 10: ESCALATIONS & RESOLUTION ---');
    const postEscHandler = findRouteHandler(escalationsRouter, '/', 'POST');
    const resolveEscHandler = findRouteHandler(escalationsRouter, '/:id/resolve', 'POST');

    const { req: escPostReq, res: escPostRes } = mockReqRes({
      user: actors.manager,
      body: {
        id: 'esc_test_1',
        projectId: 'p1',
        title: 'Database connection pool saturation',
        detail: 'DB thread limits reached during UAT test.',
        level: 'Leadership',
        status: 'Open',
        priority: 'Critical',
        raisedById: actors.manager.id,
        assignedToId: actors.pmo.id
      }
    });
    await postEscHandler(escPostReq, escPostRes);
    if (escPostRes.statusCode !== 201) throw new Error('Escalation creation failed');
    console.log('✔ [Escalations] Manager escalated critical blocker.');

    const { req: escResReq, res: escResRes } = mockReqRes({
      user: actors.pmo,
      params: { id: 'esc_test_1' }
    });
    await resolveEscHandler(escResReq, escResRes);
    if (escResRes.statusCode !== 200 || escResRes.body.status !== 'Resolved') throw new Error('Escalation resolution failed');
    console.log('✔ [Escalations] PMO resolved escalation.');

    // 13. DEPENDENCIES COMPONENT
    console.log('\n--- TEST MODULE 11: DEPENDENCIES MANAGEMENT ---');
    const postDepHandler = findRouteHandler(dependenciesRouter, '/', 'POST');
    const deleteDepHandler = findRouteHandler(dependenciesRouter, '/:id', 'DELETE');

    // Create second task t2 for dependency link
    const { req: t2Req, res: t2Res } = mockReqRes({
      user: actors.manager,
      body: {
        id: 't2',
        projectId: 'p1',
        title: 'UPI Gateway Failover Cluster',
        description: 'Configure secondary route',
        priority: 'Medium',
        assigneeId: actors.teamMember.id,
        deadline: '2026-11-15',
        estimatedHours: 25
      }
    });
    await createTaskHandler(t2Req, t2Res);

    const { req: depPostReq, res: depPostRes } = mockReqRes({
      user: actors.manager,
      body: {
        id: 'dep_test_1',
        fromTaskId: 't1',
        toTaskId: 't2',
        type: 'Finish-to-Start',
        impact: 'Critical',
        status: 'Active'
      }
    });
    await postDepHandler(depPostReq, depPostRes);
    if (depPostRes.statusCode !== 201) throw new Error('Dependency creation failed');
    console.log('✔ [Dependencies] Added Finish-to-Start task dependency.');

    // 14. ACTIVITY FEED & COLLABORATION COMMENTS
    console.log('\n--- TEST MODULE 12: ACTIVITY FEED & COLLABORATION ---');
    const postActHandler = findRouteHandler(activityFeedRouter, '/', 'POST');
    const getActHandler = findRouteHandler(activityFeedRouter, '/', 'GET');

    const { req: actPostReq, res: actPostRes } = mockReqRes({
      user: actors.teamMember,
      body: {
        id: 'act_test_1',
        userId: actors.teamMember.id,
        userName: actors.teamMember.name,
        action: 'posted comment',
        target: 'Payment Kernel Team Workspace',
        detail: 'Completed the UAT gateway integration checklist.',
        projectId: 'p1',
        timestamp: new Date().toISOString()
      }
    });
    await postActHandler(actPostReq, actPostRes);
    if (actPostRes.statusCode !== 201) throw new Error('Activity feed post failed');
    console.log('✔ [Collaboration] Team Member posted comment to Activity Feed.');

    // 15. AUDIT LOGS / IMMUTABLE LEDGER
    console.log('\n--- TEST MODULE 13: AUDIT LOG LEDGER ---');
    const getAuditHandler = findRouteHandler(auditLogsRouter, '/', 'GET');
    const { req: auditGetReq, res: auditGetRes } = mockReqRes({ user: actors.pmo });
    await getAuditHandler(auditGetReq, auditGetRes);
    if (auditGetRes.statusCode !== 200 || !Array.isArray(auditGetRes.body) || auditGetRes.body.length === 0) {
      throw new Error('Audit log verification failed: Empty or inaccessible ledger');
    }
    console.log(`✔ [Audit Trail] Ledger records verified: ${auditGetRes.body.length} immutable events logged.`);

    // 16. KNOWLEDGE BASE ARTICLES
    console.log('\n--- TEST MODULE 14: KNOWLEDGE BASE ARTICLES ---');
    const postKbHandler = findRouteHandler(knowledgeBaseRouter, '/', 'POST');
    const getKbHandler = findRouteHandler(knowledgeBaseRouter, '/', 'GET');

    const { req: kbPostReq, res: kbPostRes } = mockReqRes({
      user: actors.manager,
      body: {
        id: 'kb_test_1',
        title: 'UPI Core Routing Optimization Guide',
        category: 'Technical',
        type: 'Guide',
        preview: 'Guide to tuning connection pools for 10k TPS.',
        content: 'Configure keep-alive timeout and route DNS failover through Route53.',
        author: actors.manager.name,
        tags: ['UPI', 'Routing', 'Concurrency']
      }
    });
    await postKbHandler(kbPostReq, kbPostRes);
    if (kbPostRes.statusCode !== 201) throw new Error('Knowledge article creation failed');
    console.log('✔ [Knowledge Base] Technical guide created and indexed.');

    // 17. DOCUMENTS & VERSIONING
    console.log('\n--- TEST MODULE 15: DOCUMENTS & VERSION CONTROL ---');
    const postDocHandler = findRouteHandler(documentsRouter, '/', 'POST');
    const versionDocHandler = findRouteHandler(documentsRouter, '/:id/version', 'POST');

    const { req: docPostReq, res: docPostRes } = mockReqRes({
      user: actors.pmo,
      body: {
        id: 'doc_test_1',
        projectId: 'p1',
        name: 'Architecture_Blueprint_v1.pdf',
        filePath: '/uploads/Architecture_Blueprint_v1.pdf'
      }
    });
    await postDocHandler(docPostReq, docPostRes);
    if (docPostRes.statusCode !== 201) throw new Error('Document upload failed');

    const { req: docVerReq, res: docVerRes } = mockReqRes({
      user: actors.pmo,
      params: { id: 'doc_test_1' },
      body: {
        filePath: '/uploads/Architecture_Blueprint_v2.pdf',
        changeNote: 'Added disaster failover cluster topologies.'
      }
    });
    await versionDocHandler(docVerReq, docVerRes);
    if (docVerRes.statusCode !== 200 || docVerRes.body.version !== 2) throw new Error('Document versioning failed');
    console.log('✔ [Documents] Document version bumped to v2 with change note audit.');

    // 18. CONTRACTS & VENDORS
    console.log('\n--- TEST MODULE 16: VENDORS & CONTRACTS ---');
    const postVendorHandler = findRouteHandler(vendorsRouter, '/', 'POST');
    const postContractHandler = findRouteHandler(contractsRouter, '/', 'POST');

    const { req: vPostReq, res: vPostRes } = mockReqRes({
      user: actors.pmo,
      body: {
        id: 'ven_test_1',
        name: 'Tata Consultancy Services',
        service: 'Core Banking Integration Engineers',
        activeResources: 6,
        slaScore: 96,
        riskScore: 'Low'
      }
    });
    await postVendorHandler(vPostReq, vPostRes);
    if (vPostRes.statusCode !== 201) throw new Error('Vendor creation failed');

    const { req: ctPostReq, res: ctPostRes } = mockReqRes({
      user: actors.pmo,
      body: {
        id: 'con_test_1',
        vendorId: 'ven_test_1',
        projectId: 'p1',
        title: 'Q3 Enterprise Consulting SOW',
        value: 4500000
      }
    });
    await postContractHandler(ctPostReq, ctPostRes);
    if (ctPostRes.statusCode !== 201) throw new Error('Contract creation failed');
    console.log('✔ [Vendors & Contracts] Vendor and SOW contract tracked.');

    // 19. MEETINGS & CALENDAR
    console.log('\n--- TEST MODULE 17: MEETINGS & CALENDAR ---');
    const postMeetingHandler = findRouteHandler(meetingsRouter, '/', 'POST');
    const { req: mPostReq, res: mPostRes } = mockReqRes({
      user: actors.manager,
      body: {
        id: 'meet_test_1',
        subject: 'UPI Integration Architecture Sync',
        date: '2026-09-02',
        startTime: '10:00 AM',
        endTime: '10:30 AM',
        platform: 'Teams',
        organizer: actors.manager.name,
        attendees: [actors.manager.name, actors.teamMember.name],
        projectId: 'p1'
      }
    });
    await postMeetingHandler(mPostReq, mPostRes);
    if (mPostRes.statusCode !== 201) throw new Error('Meeting creation failed');
    console.log('✔ [Calendar] Scheduled Microsoft Teams sync meeting.');

    // 20. RAID LOGS (ASSUMPTIONS & ISSUES)
    console.log('\n--- TEST MODULE 18: RAID LOGS (ASSUMPTIONS & ISSUES) ---');
    const postAssumpHandler = findRouteHandler(assumptionsRouter, '/', 'POST');
    const postIssueHandler = findRouteHandler(issuesRouter, '/', 'POST');

    const { req: asPostReq, res: asPostRes } = mockReqRes({
      user: actors.manager,
      body: { projectId: 'p1', text: 'Assuming 99.99% cloud uptime from AWS Mumbai gateway.', category: 'Infrastructure' }
    });
    await postAssumpHandler(asPostReq, asPostRes);
    if (asPostRes.statusCode !== 201) throw new Error('Assumption creation failed');

    const { req: isPostReq, res: isPostRes } = mockReqRes({
      user: actors.teamMember,
      body: { projectId: 'p1', title: 'Redis latency spike on UAT server', severity: 'High' }
    });
    await postIssueHandler(isPostReq, isPostRes);
    if (isPostRes.statusCode !== 201) throw new Error('Issue creation failed');
    console.log('✔ [RAID Logs] Assumptions and Issues recorded.');

    // 21. PROGRAMS & BENEFITS
    console.log('\n--- TEST MODULE 19: PROGRAMS & BENEFITS ---');
    const postProgHandler = findRouteHandler(programsRouter, '/', 'POST');
    const postBenHandler = findRouteHandler(benefitsRouter, '/', 'POST');

    const { req: prgPostReq, res: prgPostRes } = mockReqRes({
      user: actors.leadership,
      body: { id: 'prg_test_1', name: 'Digital Lending Overhaul 2026', strategicObjective: 'Reduce loan underwriting time by 60%' }
    });
    await postProgHandler(prgPostReq, prgPostRes);
    if (prgPostRes.statusCode !== 201) throw new Error('Program creation failed');

    const { req: benPostReq, res: benPostRes } = mockReqRes({
      user: actors.leadership,
      body: { id: 'ben_test_1', projectId: 'p1', metricName: 'Annual Opex Reduction', targetValue: 'INR 15 Cr', status: 'Pending' }
    });
    await postBenHandler(benPostReq, benPostRes);
    if (benPostRes.statusCode !== 201) throw new Error('Benefit creation failed');
    console.log('✔ [Programs & Benefits] Strategic Program and ROI Benefit tracked.');

    console.log('\n================================================================================');
    console.log('  🎉 ALL 19 COMPONENT MODULES & 4-ROLE ACCESS CONTROLS VERIFIED & PASSED!      ');
    console.log('================================================================================\n');
    process.exit(0);

  } catch (err) {
    console.error('\n❌ TEST SUITE FAILURE:', err.message);
    console.error(err);
    process.exit(1);
  }
}

runAllRolesComponentTests();
