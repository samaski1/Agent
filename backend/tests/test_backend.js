process.env.NODE_ENV = 'test';
const bcrypt = require('bcrypt');
const { 
  sequelize, 
  User, 
  Project, 
  Milestone, 
  Task, 
  Dependency, 
  Risk, 
  Escalation, 
  BudgetAllocation, 
  TaskCompletionHistory, 
  Notification, 
  ActivityFeed, 
  AuditLog, 
  KnowledgeArticle, 
  Vendor, 
  ChangeRequest, 
  Meeting,
  DailyPlanItem,
  ActivityRequest,
  Document,
  DocumentVersion,
  Program,
  Assumption,
  Issue,
  Benefit,
  Contract
} = require('../models/index');

// Import Route Handlers for direct unit testing
const tasksRouter = require('../routes/tasks');
const authRouter = require('../routes/auth');
const changeRequestsRouter = require('../routes/change-requests');
const documentsRouter = require('../routes/documents');

// Seed mock data for verification
const seedUsers = [
  { id: 'u1', name: 'Thrishin Anchan', role: 'PMO', avatar: 'TA', email: 'thrishin.anchan@gmail.com', skills: ['Portfolio Management', 'Risk Auditing'], workload: 72, available: true, department: 'PMO' },
  { id: 'u2', name: 'Pratik Deshmukh', role: 'Manager', avatar: 'PD', email: 'pratik.deshmukh@gmail.com', skills: ['Backend Architecture', 'Node.js'], workload: 85, available: true, department: 'Engineering' },
  { id: 'u3', name: 'Sachin Maski', role: 'Team Member', avatar: 'SM', email: 'sachin.maski@gmail.com', skills: ['React', 'TypeScript'], workload: 60, available: true, department: 'Engineering' }
];

const seedProjects = [
  { id: 'p1', name: 'Sun Dharma Commercial Credit Line', code: 'IND-SUD', status: 'In Progress', budget: 15000000, spent: 6200000, managerId: 'u2', pmoId: 'u1' }
];

const seedTasks = [
  { id: 't1', projectId: 'p1', title: 'Integrate CIBIL scoring API in Sun Dharma', description: 'API scorecards lookup', status: 'To Do', priority: 'High', assigneeId: 'u3', deadline: '2026-05-18', progress: 0, estimatedHours: 80, loggedHours: 0, tags: ['API'], complexity: 'High', taskType: 'API', progressNotes: [] }
];

// Helper mock req/res builder
function mockReqRes(reqData = {}) {
  const req = {
    params: {},
    query: {},
    body: {},
    user: { id: 'u3', name: 'Sachin Maski', role: 'Team Member', email: 'sachin.maski@gmail.com' },
    ip: '127.0.0.1',
    ...reqData
  };
  
  const res = {
    statusCode: 200,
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

// Find route handler in the express router stack
function findRouteHandler(router, path, method) {
  const layer = router.stack.find(l => {
    if (!l.route) return false;
    const matchesPath = l.route.path === path;
    const matchesMethod = l.route.methods[method.toLowerCase()] === true;
    return matchesPath && matchesMethod;
  });
  if (!layer) throw new Error(`Route handler not found for: ${method} ${path}`);
  return layer.route.stack[layer.route.stack.length - 1].handle;
}

async function runTests() {
  console.log('====================================================');
  console.log('     NEXUS PMO BACKEND INTEGRATION TEST SUITE      ');
  console.log('====================================================');
  console.log('[Test Setup] Initializing SQLite in-memory database...');

  try {
    // 1. Sync SQLite tables
    await sequelize.sync({ force: true });
    console.log('✔ Database connection and schema synchronization: SUCCESS');

    // 2. Run Seeder Logic
    console.log('[Test Seeder] Inserting users, projects, budgets, and tasks...');
    const hashedUsers = await Promise.all(seedUsers.map(async (u) => {
      const password_hash = await bcrypt.hash('Password123!', 10);
      return { ...u, password_hash };
    }));
    await User.bulkCreate(hashedUsers);
    await Project.bulkCreate(seedProjects);
    await Task.bulkCreate(seedTasks);
    
    // Check record counts to verify seeder
    const userCount = await User.count();
    const projectCount = await Project.count();
    const taskCount = await Task.count();
    
    if (userCount === 3 && projectCount === 1 && taskCount === 1) {
      console.log('✔ Initial database seeding and bcrypt hashing: SUCCESS');
    } else {
      throw new Error(`Seeder record counts incorrect. Users: ${userCount}, Projects: ${projectCount}, Tasks: ${taskCount}`);
    }

    // 3. Test Task Starting API Logic
    console.log('[Test API] Testing START_TASK endpoint...');
    const startHandler = findRouteHandler(tasksRouter, '/:id/start', 'POST');
    const { req: startReq, res: startRes } = mockReqRes({ params: { id: 't1' } });
    
    await startHandler(startReq, startRes);
    
    if (startRes.statusCode !== 200) {
      throw new Error(`Start task route failed with status ${startRes.statusCode}`);
    }
    
    const dbTaskStart = await Task.findByPk('t1');
    const dbNotificationsStart = await Notification.findAll({ where: { taskId: 't1' } });
    const dbAuditLogsStart = await AuditLog.findAll({ where: { actionType: 'START_TASK' } });
    
    if (
      dbTaskStart.status === 'In Progress' &&
      dbTaskStart.startedAt !== null &&
      dbTaskStart.progressNotes.length === 1 &&
      dbNotificationsStart.length === 2 && // Notify PMO and Manager
      dbAuditLogsStart.length === 1
    ) {
      console.log('✔ START_TASK route verification: SUCCESS');
    } else {
      throw new Error(`START_TASK db updates incorrect. Status: ${dbTaskStart.status}, Notes: ${dbTaskStart.progressNotes.length}, Notifs: ${dbNotificationsStart.length}, Logs: ${dbAuditLogsStart.length}`);
    }

    // 4. Test Transaction Rollback Guard (THE TRANSACTION RULE)
    console.log('[Test API] Testing TRANSACTION ROLLBACK GUARD on complete task...');
    const completeHandler = findRouteHandler(tasksRouter, '/:id/complete', 'POST');
    const { req: rollbackReq, res: rollbackRes } = mockReqRes({
      params: { id: 't1' },
      query: { simulate_failure: 'true' } // Triggers forced error before transaction commits
    });
    
    try {
      await completeHandler(rollbackReq, rollbackRes);
    } catch (e) {
      // Direct call might propagate error, that's fine as long as transaction rolled back
    }
    
    // Verify DB state did not change
    const dbTaskAfterFailure = await Task.findByPk('t1');
    const dbHistoryAfterFailure = await TaskCompletionHistory.findAll({ where: { id: 'h_t1' } });
    const dbAuditLogsAfterFailure = await AuditLog.findAll({ where: { actionType: 'COMPLETE_TASK' } });
    const dbNotificationsAfterFailure = await Notification.findAll({ where: { title: 'Task Completed' } });
    
    if (
      dbTaskAfterFailure.status === 'In Progress' && // Must remain In Progress
      dbHistoryAfterFailure.length === 0 &&          // Must be empty
      dbAuditLogsAfterFailure.length === 0 &&        // Must be empty
      dbNotificationsAfterFailure.length === 0       // Must be empty
    ) {
      console.log('✔ Transaction Rollback Guard (Forced Failure Rollback): SUCCESS');
    } else {
      throw new Error(`Rollback failed! DB state modified during failed transaction. Status: ${dbTaskAfterFailure.status}, History: ${dbHistoryAfterFailure.length}, Logs: ${dbAuditLogsAfterFailure.length}, Notifs: ${dbNotificationsAfterFailure.length}`);
    }

    // 5. Test Successful Task Completion Transaction
    console.log('[Test API] Testing Successful COMPLETE_TASK transaction...');
    const { req: completeReq, res: completeRes } = mockReqRes({ params: { id: 't1' } });
    
    await completeHandler(completeReq, completeRes);
    
    if (completeRes.statusCode !== 200) {
      throw new Error(`Complete task route failed with status ${completeRes.statusCode}`);
    }
    
    const dbTaskEnd = await Task.findByPk('t1');
    const dbHistoryEnd = await TaskCompletionHistory.findAll();
    const dbAuditLogsEnd = await AuditLog.findAll({ where: { actionType: 'COMPLETE_TASK' } });
    const dbNotificationsEnd = await Notification.findAll({ where: { title: 'Task Completed' } });
    
    if (
      dbTaskEnd.status === 'Completed' &&
      dbTaskEnd.progress === 100 &&
      dbTaskEnd.completedAt !== null &&
      dbTaskEnd.progressNotes.length === 2 && // Start note + Complete note
      dbHistoryEnd.length === 1 &&
      dbAuditLogsEnd.length === 1 &&
      dbNotificationsEnd.length === 2
    ) {
      console.log('✔ COMPLETE_TASK successful transaction commit: SUCCESS');
    } else {
      throw new Error(`COMPLETE_TASK db updates incorrect. Status: ${dbTaskEnd.status}, Notes: ${dbTaskEnd.progressNotes.length}, History: ${dbHistoryEnd.length}, Logs: ${dbAuditLogsEnd.length}, Notifs: ${dbNotificationsEnd.length}`);
    }

    // 6. Test CCB Authority Gating
    console.log('[Test API] Testing CCB AUTHORITY GATING on Change Requests...');
    const createCRHandler = findRouteHandler(changeRequestsRouter, '/', 'POST');
    const approveCRHandler = findRouteHandler(changeRequestsRouter, '/:id/approve', 'POST');
    
    // Create change request > ₹25L (requires Leadership level approval)
    const { req: crPostReq, res: crPostRes } = mockReqRes({
      body: {
        projectId: 'p1',
        title: 'Emergency API Infrastructure Upgrade',
        description: 'Adding auto-scaling database nodes due to latency spikes.',
        costImpact: 3500000 // ₹35L -> Requires Leadership approval
      }
    });
    
    await createCRHandler(crPostReq, crPostRes);
    
    if (crPostRes.statusCode !== 201) {
      throw new Error(`Failed to create change request. Code: ${crPostRes.statusCode}`);
    }
    
    const crId = crPostRes.body.id;
    if (crPostRes.body.authorityLevelRequired !== 'Leadership') {
      throw new Error(`CCB authority calculation incorrect. Expected Leadership, got: ${crPostRes.body.authorityLevelRequired}`);
    }
    
    // Attempt approval as Manager (should be blocked)
    const { req: crApproveMgrReq, res: crApproveMgrRes } = mockReqRes({
      params: { id: crId },
      user: { id: 'u3', name: 'Sachin Maski', role: 'Manager' }, // Managers cannot approve Leadership level changes
      body: { approved: true, rationale: 'Looks good to me.' }
    });
    
    await approveCRHandler(crApproveMgrReq, crApproveMgrRes);
    if (crApproveMgrRes.statusCode !== 403) {
      throw new Error(`CCB Authority gate failed! Expected 403 Forbidden for Manager role on ₹35L change request, got: ${crApproveMgrRes.statusCode}`);
    }
    console.log('✔ CCB Authority Gate (Blocked insufficient role): SUCCESS');
    
    // Approve as Leadership (should succeed)
    const { req: crApproveLeadReq, res: crApproveLeadRes } = mockReqRes({
      params: { id: crId },
      user: { id: 'u1', name: 'Thrishin Anchan', role: 'Leadership' }, // Leadership can approve anything
      body: { approved: true, rationale: 'Approved in CCB meeting on 2026-07-19.' }
    });
    
    await approveCRHandler(crApproveLeadReq, crApproveLeadRes);
    if (crApproveLeadRes.statusCode !== 200) {
      throw new Error(`CCB approval failed for authorized role. Code: ${crApproveLeadRes.statusCode}`);
    }
    
    const dbCR = await ChangeRequest.findByPk(crId);
    if (dbCR.status === 'Approved' && dbCR.finalApproverId === 'u1' && dbCR.rationale === 'Approved in CCB meeting on 2026-07-19.') {
      console.log('✔ CCB Authority Gate (Allowed authorized role & logged decisions): SUCCESS');
    } else {
      throw new Error(`CCB DB state updates incorrect. Status: ${dbCR.status}, Approver: ${dbCR.finalApproverId}, Rationale: ${dbCR.rationale}`);
    }

    // 7. Test Document Repository and Version Control
    console.log('[Test API] Testing DOCUMENT VERSION CONTROL...');
    const createDocHandler = findRouteHandler(documentsRouter, '/', 'POST');
    const versionDocHandler = findRouteHandler(documentsRouter, '/:id/version', 'POST');
    
    // Create initial document (version 1)
    const { req: docReq, res: docRes } = mockReqRes({
      body: {
        projectId: 'p1',
        name: 'Technical_Spec_v1.pdf',
        filePath: '/uploads/p1/Technical_Spec_v1.pdf',
        changeNote: 'Initial SOW Upload'
      }
    });
    
    await createDocHandler(docReq, docRes);
    if (docRes.statusCode !== 201) {
      throw new Error(`Failed to create document. Code: ${docRes.statusCode}`);
    }
    
    const documentId = docRes.body.id;
    
    // Upload version 2
    const { req: docVerReq, res: docVerRes } = mockReqRes({
      params: { id: documentId },
      body: {
        filePath: '/uploads/p1/Technical_Spec_v2.pdf',
        changeNote: 'Updated schema diagrams'
      }
    });
    
    await versionDocHandler(docVerReq, docVerRes);
    if (docVerRes.statusCode !== 200) {
      throw new Error(`Failed to create document version. Code: ${docVerRes.statusCode}`);
    }
    
    const dbDoc = await Document.findByPk(documentId);
    const dbDocVersions = await DocumentVersion.findAll({ where: { documentId: documentId } });
    
    if (dbDoc.version === 2 && dbDoc.filePath === '/uploads/p1/Technical_Spec_v2.pdf' && dbDocVersions.length === 2) {
      console.log('✔ Document Version Control increments and history logs: SUCCESS');
    } else {
      throw new Error(`Document versioning updates incorrect. Document Version: ${dbDoc.version}, FilePath: ${dbDoc.filePath}, Version Records Count: ${dbDocVersions.length}`);
    }

    console.log('\n====================================================');
    console.log('   ALL BACKEND MIGRATION INTEGRATION TESTS PASSED   ');
    console.log('====================================================');
    process.exit(0);
  } catch (err) {
    console.error('\n❌ INTEGRATION TEST FAILURE:', err.message);
    console.error(err);
    process.exit(1);
  }
}

runTests();
