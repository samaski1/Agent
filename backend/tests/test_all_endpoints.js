// Configure test environment
process.env.NODE_ENV = 'test';

const bcrypt = require('bcrypt');
const { 
  sequelize, 
  User, Project, Milestone, Task, Dependency, Risk, Escalation, 
  BudgetAllocation, TaskCompletionHistory, Notification, ActivityFeed, 
  AuditLog, KnowledgeArticle, Vendor, ChangeRequest, Meeting, 
  DailyPlanItem, ActivityRequest, Assumption, Issue, Program, Benefit, 
  Document, DocumentVersion, Contract 
} = require('../models/index');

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
    user: { id: 'u2', name: 'Pratik Deshmukh', role: 'Manager', email: 'pratik.deshmukh@gmail.com' },
    ip: '127.0.0.1',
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

async function runExhaustiveTest() {
  console.log('================================================================');
  console.log('      NEXUS PMO EXHAUSTIVE BACKEND COMPONENT TEST SUITE         ');
  console.log('================================================================');

  try {
    // 1. Database sync
    await sequelize.sync({ force: true });
    console.log('✔ [Component: Database] Connection & Synced: OK');

    // 2. Seeding check
    console.log('[Component: Seeder] Running database population...');
    const hashed = await bcrypt.hash('Password123!', 10);
    
    await User.bulkCreate([
      { id: 'u1', name: 'Thrishin Anchan', role: 'PMO', email: 'thrishin.anchan@gmail.com', password_hash: hashed, department: 'PMO' },
      { id: 'u2', name: 'Pratik Deshmukh', role: 'Manager', email: 'pratik.deshmukh@gmail.com', password_hash: hashed, department: 'Engineering' },
      { id: 'u3', name: 'Sachin Maski', role: 'Team Member', email: 'sachin.maski@gmail.com', password_hash: hashed, department: 'Engineering' }
    ]);
    
    await Project.create({ id: 'p1', name: 'Sun Dharma Commercial Credit Line', code: 'IND-SUD', status: 'In Progress', managerId: 'u2', pmoId: 'u1' });
    await Task.create({ id: 't1', projectId: 'p1', title: 'Integrate Scoring API', status: 'To Do', priority: 'High', assigneeId: 'u3', estimatedHours: 80 });
    await Vendor.create({ id: 'v1', name: 'TCS Consulting', activeResources: 5, slaScore: 98 });
    await Program.create({ id: 'pr1', name: 'Digital Transformation', status: 'Active', ownerId: 'u2' });
    await Meeting.create({ id: 'meet1', subject: 'Architecture Board Review', date: '2026-07-19', meetingType: 'Steering Committee', actionItems: [], decisionsMade: [] });
    
    console.log('✔ [Component: Seeder] Data Seeding: OK');

    // 3. Test Users Component
    console.log('[Component: Users] Testing profiles and endpoints...');
    const getUsers = findRouteHandler(usersRouter, '/', 'GET');
    const { req: uReq, res: uRes } = mockReqRes();
    await getUsers(uReq, uRes);
    if (uRes.body.length === 3) console.log('✔ [Component: Users] Fetch All Users: OK');
    else throw new Error('Failed to fetch seeded users');

    const getProfiles = findRouteHandler(usersRouter, '/login-profiles', 'GET');
    const { req: pReq, res: pRes } = mockReqRes();
    await getProfiles(pReq, pRes);
    if (pRes.body.length === 3 && pRes.body[0].password_hash === undefined) console.log('✔ [Component: Users] Public Login Profiles (no hashes exposed): OK');
    else throw new Error('Public Login Profiles validation failed');

    // 4. Test Auth Component
    console.log('[Component: Auth] Testing rate limiting and login routing...');
    const loginHandler = findRouteHandler(authRouter, '/login', 'POST');
    
    // Test Login with correct credentials
    const { req: loginOkReq, res: loginOkRes } = mockReqRes({
      body: { email: 'sachin.maski@gmail.com', password: 'Password123!' }
    });
    await loginHandler(loginOkReq, loginOkRes);
    if (loginOkRes.statusCode === 200 && loginOkRes.body.user.name === 'Sachin Maski') {
      console.log('✔ [Component: Auth] Login successful with JWT: OK');
    } else {
      throw new Error(`Login failed with status ${loginOkRes.statusCode}`);
    }

    // Test Login with weak/invalid password (Password validation check)
    const { req: loginWeakReq, res: loginWeakRes } = mockReqRes({
      body: { email: 'sachin.maski@gmail.com', password: '123' } // Too short, fails check
    });
    await loginHandler(loginWeakReq, loginWeakRes);
    if (loginWeakRes.statusCode === 400 && loginWeakRes.body.error.includes('Password must be at least 8 characters')) {
      console.log('✔ [Component: Auth] Password strength validation guard: OK');
    } else {
      throw new Error('Weak password was not rejected correctly by the login gate');
    }

    // 5. Test Projects & Budget Components
    console.log('[Component: Projects & Budget] Testing projects CRUD & allocations...');
    const createProject = findRouteHandler(projectsRouter, '/', 'POST');
    const { req: prPostReq, res: prPostRes } = mockReqRes({
      body: { name: 'Unified Payment Kernel', code: 'IND-UPK', status: 'Planning', budget: 1000000 }
    });
    await createProject(prPostReq, prPostRes);
    if (prPostRes.statusCode === 201) console.log('✔ [Component: Projects] Create Project: OK');
    else throw new Error('Create project failed');

    const createdProjectId = prPostRes.body.id;

    const updateBudget = findRouteHandler(budgetRouter, '/:projectId', 'PUT');
    const { req: bgReq, res: bgRes } = mockReqRes({
      params: { projectId: createdProjectId },
      user: { id: 'u1', name: 'Thrishin Anchan', role: 'PMO', email: 'thrishin.anchan@gmail.com' },
      body: { total: 1200000, spent: 100000 }
    });
    await updateBudget(bgReq, bgRes);
    const dbBudget = await BudgetAllocation.findOne({ where: { projectId: createdProjectId } });
    if (dbBudget && parseInt(dbBudget.total) === 1200000) {
      console.log('✔ [Component: Budget] Cascade create & update project budgets: OK');
    } else {
      console.warn('[Debug] Budget update failed. Response Code:', bgRes.statusCode, 'Response Body:', bgRes.body);
      throw new Error('Project budget updates failed');
    }

    // 6. Test Tasks Component & Transaction Rollback Guard
    console.log('[Component: Tasks] Testing transaction atomic updates & rollback rules...');
    const startTask = findRouteHandler(tasksRouter, '/:id/start', 'POST');
    const { req: tStartReq, res: tStartRes } = mockReqRes({ params: { id: 't1' } });
    await startTask(tStartReq, tStartRes);
    const dbTask = await Task.findByPk('t1');
    if (dbTask.status === 'In Progress' && dbTask.startedAt !== null) console.log('✔ [Component: Tasks] START_TASK transaction: OK');
    else throw new Error('Start task transaction did not commit correctly');

    // Test Complete Task with simulate_failure
    const completeTask = findRouteHandler(tasksRouter, '/:id/complete', 'POST');
    const { req: tRollReq, res: tRollRes } = mockReqRes({
      params: { id: 't1' },
      query: { simulate_failure: 'true' }
    });
    try {
      await completeTask(tRollReq, tRollRes);
    } catch(e) {}
    const dbTaskRolled = await Task.findByPk('t1');
    const dbHistoryCount = await TaskCompletionHistory.count();
    if (dbTaskRolled.status === 'In Progress' && dbHistoryCount === 0) {
      console.log('✔ [Component: Tasks] TRANSACTION ROLLBACK GUARD on fail: OK');
    } else {
      throw new Error('Database updates were not rolled back during simulated failure!');
    }

    // 7. Test CCB Authority Gating Component
    console.log('[Component: CCB Gating] Testing cost-based authority approvals...');
    const createCR = findRouteHandler(changeRequestsRouter, '/', 'POST');
    const approveCR = findRouteHandler(changeRequestsRouter, '/:id/approve', 'POST');
    
    // Create CR requiring PMO approval (₹10L)
    const { req: crPostReq, res: crPostRes } = mockReqRes({
      body: { projectId: 'p1', title: 'Scope Increase', costImpact: 1000000 }
    });
    await createCR(crPostReq, crPostRes);
    const crId = crPostRes.body.id;
    if (crPostRes.body.authorityLevelRequired === 'PMO') console.log('✔ [Component: CCB] Gating Level calculated correctly (PMO): OK');
    
    // Attempt approval with Manager role (Should fail: PMO needed)
    const { req: crApproveFailReq, res: crApproveFailRes } = mockReqRes({
      params: { id: crId },
      user: { id: 'u2', role: 'Manager', name: 'Pratik' },
      body: { approved: true, rationale: 'Approved by Manager' }
    });
    await approveCR(crApproveFailReq, crApproveFailRes);
    if (crApproveFailRes.statusCode === 403) console.log('✔ [Component: CCB] Blocked lower-level approver: OK');
    else throw new Error('Lower-level approver was not blocked');

    // Attempt approval with PMO role (Should succeed)
    const { req: crApproveOkReq, res: crApproveOkRes } = mockReqRes({
      params: { id: crId },
      user: { id: 'u1', role: 'PMO', name: 'Thrishin' },
      body: { approved: true, rationale: 'Approved by PMO' }
    });
    await approveCR(crApproveOkReq, crApproveOkRes);
    const dbCR = await ChangeRequest.findByPk(crId);
    if (crApproveOkRes.statusCode === 200 && dbCR.status === 'Approved' && dbCR.rationale === 'Approved by PMO') {
      console.log('✔ [Component: CCB] Allowed higher-level approver & logged decision: OK');
    } else {
      throw new Error('CCB authorization flow failed');
    }

    // 8. Test Document Repository & Versioning Component
    console.log('[Component: Documents] Testing document versioning and storage logging...');
    const createDoc = findRouteHandler(documentsRouter, '/', 'POST');
    const versionDoc = findRouteHandler(documentsRouter, '/:id/version', 'POST');
    
    // Upload v1
    const { req: docPostReq, res: docPostRes } = mockReqRes({
      body: { projectId: 'p1', name: 'SOW_Contract.pdf', filePath: '/uploads/SOW_Contract.pdf' }
    });
    await createDoc(docPostReq, docPostRes);
    const docId = docPostRes.body.id;
    
    // Upload v2
    const { req: docVerReq, res: docVerRes } = mockReqRes({
      params: { id: docId },
      body: { filePath: '/uploads/SOW_Contract_v2.pdf', changeNote: 'Adjusted renewal clauses' }
    });
    await versionDoc(docVerReq, docVerRes);
    const dbDoc = await Document.findByPk(docId);
    const dbVersions = await DocumentVersion.findAll({ where: { documentId: docId } });
    if (dbDoc.version === 2 && dbDoc.filePath === '/uploads/SOW_Contract_v2.pdf' && dbVersions.length === 2) {
      console.log('✔ [Component: Documents] Document Versioning & History logging: OK');
    } else {
      throw new Error('Document versioning control failed');
    }

    // 9. Test Contracts Component
    console.log('[Component: Contracts] Testing contract lifecycle values...');
    const createContract = findRouteHandler(contractsRouter, '/', 'POST');
    const { req: ctReq, res: ctRes } = mockReqRes({
      body: { vendorId: 'v1', projectId: 'p1', title: 'Consulting Agreement', value: 5000000 }
    });
    await createContract(ctReq, ctRes);
    const dbContract = await Contract.findByPk(ctRes.body.id);
    if (dbContract && parseInt(dbContract.value) === 5000000) console.log('✔ [Component: Contracts] Contract values tracking: OK');
    else throw new Error('Contract creation failed');

    // 10. Test RAID Log (Assumptions & Issues) Components
    console.log('[Component: RAID Logs] Testing Assumptions and Issues CRUD...');
    const createAssumption = findRouteHandler(assumptionsRouter, '/', 'POST');
    const { req: asReq, res: asRes } = mockReqRes({
      body: { projectId: 'p1', text: 'Relying on corporate cloud gateways.', category: 'Security' }
    });
    await createAssumption(asReq, asRes);
    const dbAssumption = await Assumption.findByPk(asRes.body.id);
    if (dbAssumption && dbAssumption.status === 'Draft') console.log('✔ [Component: Assumptions] RAID Assumption logging: OK');
    else throw new Error('Assumption creation failed');

    const createIssue = findRouteHandler(issuesRouter, '/', 'POST');
    const { req: isReq, res: isRes } = mockReqRes({
      body: { projectId: 'p1', title: 'API Outage on testing gateway', severity: 'Critical' }
    });
    await createIssue(isReq, isRes);
    const dbIssue = await Issue.findByPk(isRes.body.id);
    if (dbIssue && dbIssue.status === 'Open') console.log('✔ [Component: Issues] RAID Issue logging: OK');
    else throw new Error('Issue creation failed');

    console.log('\n================================================================');
    console.log('   ALL COMPONENTS & REGULATORY GATE TESTS COMPLETED SUCCESSFULLY!  ');
    console.log('================================================================');
    process.exit(0);
  } catch (err) {
    console.error('\n❌ COMPONENT TEST FAILURE:', err.message);
    console.error(err);
    process.exit(1);
  }
}

runExhaustiveTest();
