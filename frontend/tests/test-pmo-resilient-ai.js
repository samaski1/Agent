// Automated Verification Suite for Enterprise Resilient AI & PMO Knowledge Engine
import assert from 'assert';
import { runEnterpriseHeuristicEngine } from '../src/services/pmoKnowledgeEngine.js';
import { callGeminiAgent } from '../src/services/geminiService.js';
import { generateAIInsights } from '../src/utils/aiEngine.js';

console.log('================================================================');
console.log('   STARTING PMO ENTERPRISE RESILIENT AI VERIFICATION SUITE       ');
console.log('================================================================\n');

// Mock application state simulating real enterprise workspace
const mockState = {
  projects: [
    {
      id: 'p1',
      code: 'IND-LMS',
      name: 'LMS Modernization & CIBIL Gateway',
      health: 'At Risk',
      progress: 68,
      startDate: '2026-01-10',
      endDate: '2026-08-30',
      budget: 15000000, // 150 Lakhs
      spent: 12000000,  // 120 Lakhs
      managerId: 'u1'
    },
    {
      id: 'p2',
      code: 'IND-PAY',
      name: 'High-Throughput UPI Switch',
      health: 'On Track',
      progress: 85,
      startDate: '2026-02-01',
      endDate: '2026-10-15',
      budget: 20000000,
      spent: 14000000,
      managerId: 'u2'
    }
  ],
  tasks: [
    {
      id: 't1',
      projectId: 'p1',
      title: 'Integrate CIBIL scoring API in Sun Dharma',
      status: 'Completed',
      priority: 'High',
      assigneeId: 'u3',
      deadline: '2026-05-18',
      progress: 100,
      taskType: 'API',
      complexity: 'High'
    },
    {
      id: 't2',
      projectId: 'p1',
      title: 'Fix reconciliations heap memory leak',
      status: 'Blocked',
      priority: 'Critical',
      assigneeId: 'u2',
      deadline: '2026-06-10',
      progress: 40,
      taskType: 'Backend',
      complexity: 'High'
    },
    {
      id: 't3',
      projectId: 'p2',
      title: 'UPI Gateway Performance Tuning',
      status: 'In Progress',
      priority: 'High',
      assigneeId: 'u1',
      deadline: '2026-09-30',
      progress: 60,
      taskType: 'DevOps',
      complexity: 'Medium'
    }
  ],
  users: [
    { id: 'u1', name: 'Karan Joshi', role: 'PMO', workload: 88, skills: ['Cloud', 'DevOps'], available: true, department: 'PMO' },
    { id: 'u2', name: 'Pratik Deshmukh', role: 'Manager', workload: 92, skills: ['Java', 'Backend'], available: true, department: 'Engineering' },
    { id: 'u3', name: 'Sachin Maski', role: 'Lead', workload: 45, skills: ['API', 'React', 'Node'], available: true, department: 'Engineering' },
    { id: 'u4', name: 'Sneha Patel', role: 'QA Lead', workload: 35, skills: ['Testing', 'QA'], available: true, department: 'QA' }
  ],
  risks: [
    { id: 'r1', projectId: 'p1', title: 'Regulatory CIBIL Scorecard API Rate Limits', category: 'Compliance', score: 8.5, status: 'Open', owner: 'Karan Joshi', mitigation: 'Engage vendor for enterprise quota increase' }
  ],
  escalations: [
    { id: 'esc1', projectId: 'p1', title: 'JVM heap exhaustion during peak batch', level: 'PMO', priority: 'Critical', status: 'Open', raisedBy: 'Pratik Deshmukh', assignedTo: 'Karan Joshi' }
  ],
  budgetData: {
    p1: { total: 15000000, spent: 12000000, monthlyBurn: 2000000, monthsRemaining: 3, categories: { development: 8000000, qa: 3000000, infrastructure: 4000000 } }
  },
  taskCompletionHistory: [
    { id: 'h1', taskType: 'API', complexity: 'High', priority: 'High', estimatedHours: 40, loggedHours: 44, assigneeId: 'u3' },
    { id: 'h2', taskType: 'Backend', complexity: 'High', priority: 'Critical', estimatedHours: 60, loggedHours: 65, assigneeId: 'u2' }
  ],
  currentUser: { id: 'u1', name: 'Karan Joshi', role: 'PMO' }
};

// Mock tool handlers tracking actions
let lastUpdatedTask = null;
let lastCreatedTask = null;

let lastReassignedTask = null;
let lastScheduledMeeting = null;
let lastNavigatedPath = null;
let lastCreatedProject = null;
let lastCreatedRisk = null;
let calendarSyncCalled = false;

const mockToolHandlers = {
  get_project_status: async ({ projectId }) => {
    const proj = mockState.projects.find(p => p.id === projectId || p.code === projectId) || mockState.projects[0];
    return {
      project: {
        id: proj.id,
        code: proj.code,
        name: proj.name,
        health: proj.health,
        progress: `${proj.progress}%`,
        budget: `INR ${proj.budget / 100000} Lakhs`,
        spent: `INR ${proj.spent / 100000} Lakhs`,
        healthScore: 68,
        delayProbability: '35%'
      },
      taskBreakdown: { total: 2, completed: 1, blocked: 1, inProgress: 0, todo: 0 }
    };
  },
  list_tasks: async ({ status }) => {
    let filtered = mockState.tasks;
    if (status) filtered = filtered.filter(t => t.status.toLowerCase() === status.toLowerCase());
    return filtered.map(t => ({ id: t.id, title: t.title, status: t.status, priority: t.priority }));
  },
  get_overdue_tasks: async () => {
    return [
      { id: 't2', title: 'Fix reconciliations heap memory leak', projectCode: 'IND-LMS', deadline: '2026-06-10', delayDays: 14 }
    ];
  },
  list_risks: async () => mockState.risks,
  list_escalations: async () => mockState.escalations,
  recommend_resource_for_task: async ({ taskId }) => ({
    task: { id: taskId, title: 'Sample Task' },
    recommendations: [
      { id: 'u3', name: 'Sachin Maski', role: 'Lead', workload: '45%', matchScore: 95, skills: ['API', 'Node'] }
    ]
  }),
  get_portfolio_health: async () => ({
    overallHealthScore: '78/100',
    activeProjects: 2,
    projectsAtRisk: 1,
    openEscalationsCount: 1,
    highUnresolvedRisksCount: 1,
    overloadedResourcesCount: 2,
    portfolioBudgetUtilization: '74%',
    overdueTasksCount: 1,
    blockedTasksCount: 1
  }),
  generate_status_summary: async () => ({
    summary: 'Portfolio status summary: 1 task in flight, 1 blocker registered.',
    noDiscussion: ['IND-PAY: UPI Gateway is 60% complete.'],
    atRisk: ['IND-LMS (LMS Modernization): Currently marked At Risk with 1 blocked task.'],
    needsDiscussion: [
      { type: 'Blocked Task', title: 'IND-LMS: Fix reconciliations heap memory leak', detail: 'Critical blockage' }
    ]
  }),
  generate_standup_briefing: async () => ({
    summary: 'Portfolio status summary: 1 task in flight, 1 blocker registered.',
    noDiscussion: ['IND-PAY: UPI Gateway is 60% complete.'],
    atRisk: ['IND-LMS (LMS Modernization): Currently marked At Risk with 1 blocked task.'],
    needsDiscussion: [
      { type: 'Blocked Task', title: 'IND-LMS: Fix reconciliations heap memory leak', detail: 'Critical blockage' }
    ]
  }),
  run_portfolio_risk_scan: async () => {
    const insights = generateAIInsights(mockState.projects, mockState.tasks, mockState.risks, mockState.escalations, mockState.users);
    return {
      criticalThreatsCount: insights.filter(i => i.priority === 'Critical').length,
      highThreatsCount: insights.filter(i => i.priority === 'High').length,
      flaggedInsights: insights.map(ins => ({
        id: ins.id,
        priority: ins.priority,
        title: ins.title,
        detail: ins.detail,
        suggestedAction: ins.action,
        actionType: ins.actionType,
        taskId: ins.taskId,
        projectId: ins.projectId,
        riskId: ins.riskId
      }))
    };
  },
  get_budget_status: async () => ({
    allocated: 'INR 150 Lakhs',
    spent: 'INR 120 Lakhs',
    utilization: '80%'
  }),
  update_task_status: async ({ taskId, status }) => {
    lastUpdatedTask = { taskId, status };
    return { success: true, message: `Task ${taskId} status updated to ${status}` };
  },
  create_task: async (args) => {
    lastCreatedTask = args;
    return { success: true, task: { id: 't_mock_99', ...args } };
  },
  resolve_escalation: async ({ escalationId }) => {
    return { success: true, message: `Escalation ${escalationId} resolved` };
  },
  reassign_task: async ({ taskId, assigneeId }) => {
    lastReassignedTask = { taskId, assigneeId };
    return { success: true, message: `Task ${taskId} reassigned to ${assigneeId}` };
  },
  sync_external_calendar: async () => {
    calendarSyncCalled = true;
    return { success: true, message: 'Calendars synchronized' };
  },
  schedule_meeting: async (args) => {
    lastScheduledMeeting = args;
    return { success: true, meeting: { id: 'm_mock_1', ...args } };
  },
  get_ai_estimation: async (_args) => ({
    success: true,
    prediction: { estimatedHours: 24, confidence: '88%', basedOnSimilarTasks: 2, adjustmentReason: 'Calibrated based on past velocity' },
    suggestedResource: { name: 'Sachin Maski', userId: 'u3', accuracy: 94 }
  }),
  navigate_to_page: async ({ path }) => {
    lastNavigatedPath = path;
    return { success: true, path };
  },
  create_project: async (args) => {
    lastCreatedProject = args;
    return { success: true, project: { id: 'p_new', ...args } };
  },
  create_risk: async (args) => {
    lastCreatedRisk = args;
    return { success: true, risk: { id: 'r_new', ...args } };
  },
  get_daily_plan: async ({ userId }) => ({
    userId,
    focusTasks: [mockState.tasks[0]],
    standupNotes: 'Focus on CIBIL integration'
  })
};

async function runAllTests() {
  let passed = 0;
  let total = 0;

  async function asyncTest(name, fn) {
    total++;
    try {
      await fn();
      console.log(`✔ [Test ${total}] ${name}: PASSED`);
      passed++;
    } catch (e) {
      console.error(`✘ [Test ${total}] ${name}: FAILED\n  Error: ${e.message}\n  Stack: ${e.stack}`);
    }
  }

  // 1. Test Continuous Async Status Summary (Standup Elimination Applied)
  await asyncTest('Heuristic Engine produces structured Async Status Summary', async () => {
    const history = [{ sender: 'user', text: 'Generate a real-time async status summary.' }];
    const res = await runEnterpriseHeuristicEngine(history, mockState, mockToolHandlers);
    assert(res.mode === 'heuristic', 'Expected mode to be heuristic');
    assert(res.isOffline === true, 'Expected isOffline to be true');
    assert(res.text.includes('Continuous Async Status Summary'), 'Expected status summary title in markdown');
    assert(res.text.includes('Green Path'), 'Expected green path in markdown');
    assert(res.text.includes('Critical Blockers') || res.text.includes('NeedsDiscussion'), 'Expected blockers section');
    assert(res.toolLogs.some(l => l.toolName === 'generate_status_summary' || l.toolName === 'generate_standup_briefing'), 'Expected tool log for status summary');

    // Also verify legacy prompt phrase triggers the exact same async status summary
    const legacyHistory = [{ sender: 'user', text: 'Generate the daily standup briefing.' }];
    const legacyRes = await runEnterpriseHeuristicEngine(legacyHistory, mockState, mockToolHandlers);
    assert(legacyRes.text.includes('Continuous Async Status Summary'), 'Legacy phrase should trigger async status summary');
  });

  // 2. Test Portfolio Risk Scan
  await asyncTest('Heuristic Engine produces Portfolio Risk Scan & Mitigator', async () => {
    const history = [{ sender: 'user', text: 'Run a portfolio risk scan and list flagged insights.' }];
    const res = await runEnterpriseHeuristicEngine(history, mockState, mockToolHandlers);
    assert(res.text.includes('Portfolio Risk Audit'), 'Expected risk audit title');
    assert(res.text.includes('CRITICAL') || res.text.includes('Threat'), 'Expected threat mentions');
    assert(res.toolLogs.some(l => l.toolName === 'run_portfolio_risk_scan'), 'Expected risk scan tool log');
  });

  // 3. Test Portfolio Health Index
  await asyncTest('Heuristic Engine produces Portfolio Health Scorecard', async () => {
    const history = [{ sender: 'user', text: 'Show me the portfolio health metrics.' }];
    const res = await runEnterpriseHeuristicEngine(history, mockState, mockToolHandlers);
    assert(res.text.includes('Portfolio Health & Performance Dashboard'), 'Expected health dashboard');
    assert(res.text.includes('78/100'), 'Expected health score');
    assert(res.toolLogs.some(l => l.toolName === 'get_portfolio_health'), 'Expected portfolio health tool log');
  });

  // 4. Test Overdue Tasks
  await asyncTest('Heuristic Engine lists Overdue Tasks & Slippage', async () => {
    const history = [{ sender: 'user', text: 'List all overdue tasks in the portfolio.' }];
    const res = await runEnterpriseHeuristicEngine(history, mockState, mockToolHandlers);
    assert(res.text.includes('Overdue Tasks'), 'Expected overdue tasks title');
    assert(res.text.includes('Fix reconciliations heap memory leak'), 'Expected overdue task title');
    assert(res.toolLogs.some(l => l.toolName === 'get_overdue_tasks'), 'Expected overdue tasks tool log');
  });

  // 5. Test Specific Project Status
  await asyncTest('Heuristic Engine produces specific Project Status Report', async () => {
    const history = [{ sender: 'user', text: 'What is the status of IND-LMS?' }];
    const res = await runEnterpriseHeuristicEngine(history, mockState, mockToolHandlers);
    assert(res.text.includes('IND-LMS'), 'Expected IND-LMS project code');
    assert(res.text.includes('LMS Modernization'), 'Expected project name');
    assert(res.toolLogs.some(l => l.toolName === 'get_project_status'), 'Expected project status tool log');
  });

  // 6. Test Resource Allocation & Capacity
  await asyncTest('Heuristic Engine provides Resource & Capacity Forecast', async () => {
    const history = [{ sender: 'user', text: 'Provide a resource capacity forecast.' }];
    const res = await runEnterpriseHeuristicEngine(history, mockState, mockToolHandlers);
    assert(res.text.includes('Capacity & Workload Forecast'), 'Expected capacity title');
    assert(res.text.includes('Overloaded'), 'Expected overload flag');
  });

  // 7. Test Task Mutation: Update Task Status
  await asyncTest('Heuristic Engine executes Task Status Update mutation', async () => {
    const history = [{ sender: 'user', text: 'Update task t2 status to Completed' }];
    const res = await runEnterpriseHeuristicEngine(history, mockState, mockToolHandlers);
    assert(lastUpdatedTask !== null, 'Expected update_task_status to be called');
    assert(lastUpdatedTask.taskId === 't2', 'Expected taskId to be t2');
    assert(lastUpdatedTask.status === 'Completed', 'Expected status to be Completed');
    assert(res.text.includes('Task Status Updated Successfully'), 'Expected confirmation message');
  });

  // 8. Test Task Creation Mutation
  await asyncTest('Heuristic Engine provisions new Task in backlog', async () => {
    const history = [{ sender: 'user', text: 'Create task Deploy CIBIL failover cluster for IND-LMS' }];
    const res = await runEnterpriseHeuristicEngine(history, mockState, mockToolHandlers);
    assert(lastCreatedTask !== null, 'Expected create_task to be called');
    assert(res.text.includes('New Task Provisioned'), 'Expected task creation confirmation');
  });

  // 9. Test Calendar Sync Action
  await asyncTest('Heuristic Engine triggers Calendar Sync', async () => {
    const history = [{ sender: 'user', text: 'Sync my Outlook and Teams calendars.' }];
    const res = await runEnterpriseHeuristicEngine(history, mockState, mockToolHandlers);
    assert(calendarSyncCalled === true, 'Expected sync_external_calendar to be executed');
    assert(res.text.includes('Calendar Synchronized'), 'Expected sync confirmation');
  });

  // 10. Test AI Estimation & Task Optimization
  await asyncTest('Heuristic Engine predicts ETA & optimizes task allocation', async () => {
    const history = [{ sender: 'user', text: 'Predict ETA and optimize effort for CIBIL API development' }];
    const res = await runEnterpriseHeuristicEngine(history, mockState, mockToolHandlers);
    assert(res.text.includes('ETA & Task Optimization Model'), 'Expected estimation header');
    assert(res.text.includes('Hours'), 'Expected hours estimation');
    assert(res.toolLogs.some(l => l.toolName === 'get_ai_estimation'), 'Expected get_ai_estimation tool log');
  });

  // 11. Test Document / Attachment Parsing
  await asyncTest('Heuristic Engine handles uploaded Document Attachment', async () => {
    const history = [{
      sender: 'user',
      text: 'Analyze the uploaded project specification',
      attachment: {
        name: 'IndusBank_LMS_Phase2_Spec.pdf',
        size: 1048576,
        fileType: 'application/pdf',
        parsedText: 'Phase 2 LMS Scope: Deploy zero-trust gateway, migrate Oracle DB to PostgreSQL, configure failover.'
      }
    }];
    const res = await runEnterpriseHeuristicEngine(history, mockState, mockToolHandlers);
    assert(res.text.includes('Document Analysis & Plan Extraction'), 'Expected document analysis title');
    assert(res.text.includes('IndusBank_LMS_Phase2_Spec.pdf'), 'Expected file name');
  });

  // 13. Test Budget Status
  await asyncTest('Heuristic Engine produces Budget Comptroller audit', async () => {
    const history = [{ sender: 'user', text: 'What is our portfolio budget status and burn rate?' }];
    const res = await runEnterpriseHeuristicEngine(history, mockState, mockToolHandlers);
    assert(res.text.includes('Budget Comptroller'), 'Expected budget comptroller title');
    assert(/₹[\d,.]+ lakh/.test(res.text), 'Expected formatted budget figures in lakh');
    assert(res.toolLogs.some(l => l.toolName === 'get_budget_status'), 'Expected budget tool log');
  });

  // 14. Test Open Escalations
  await asyncTest('Heuristic Engine produces Escalations & SLA matrix', async () => {
    const history = [{ sender: 'user', text: 'Fetch open escalations and status' }];
    const res = await runEnterpriseHeuristicEngine(history, mockState, mockToolHandlers);
    assert(res.text.includes('Escalations & SLA Management Matrix'), 'Expected escalation matrix title');
    assert(res.text.includes('JVM heap exhaustion'), 'Expected escalation title');
    assert(res.toolLogs.some(l => l.toolName === 'list_escalations'), 'Expected list_escalations tool log');
  });

  // 15. Test Blocked Tasks Filter
  await asyncTest('Heuristic Engine filters Blocked Tasks', async () => {
    const history = [{ sender: 'user', text: 'Show all blocked tasks' }];
    const res = await runEnterpriseHeuristicEngine(history, mockState, mockToolHandlers);
    assert(res.text.includes('Task Delivery Ledger'), 'Expected task ledger title');
    assert(res.toolLogs.some(l => l.toolName === 'list_tasks'), 'Expected list_tasks tool log');
  });

  // 16. Test Empty/Minimal State Resilience
  await asyncTest('Heuristic Engine handles empty/minimal application state without crashing', async () => {
    const emptyState = { projects: [], tasks: [], users: [], risks: [], escalations: [], budgetData: {} };
    const history = [{ sender: 'user', text: 'Show me the portfolio health metrics.' }];
    const res = await runEnterpriseHeuristicEngine(history, emptyState, mockToolHandlers);
    assert(res.mode === 'heuristic', 'Must return heuristic mode on empty state');
    assert(res.text.length > 50, 'Must produce meaningful response even with empty state');
  });

  // 17. Test simple greeting and explicit capabilities request
  await asyncTest('Heuristic Engine gives a short answer when asked what it can do', async () => {
    const history = [{ sender: 'user', text: 'Hello, what can you do?' }];
    const res = await runEnterpriseHeuristicEngine(history, mockState, mockToolHandlers);
    assert(res.text.includes('project status'), 'Expected a short capabilities answer');
    assert(!res.text.includes('AI gateway'), 'A greeting must not show a gateway warning');
  });

  await asyncTest('Copilot sends greetings through NVIDIA instead of answering locally', async () => {
    const originalFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = async (url, options) => {
      calls++;
      assert.strictEqual(url, '/api/ai/chat');
      const messages = JSON.parse(options.body).messages;
      assert.strictEqual(messages.at(-1).content, 'Hi');
      assert.strictEqual(messages.filter(message => message.role === 'system').length, 1, 'NVIDIA receives one combined system message');
      return { ok: true, json: async () => ({ choices: [{ message: { role: 'assistant', content: 'Hello from NVIDIA' } }] }) };
    };
    try {
      const res = await callGeminiAgent([{ sender: 'user', text: 'Hi' }], mockState, mockToolHandlers);
      assert.strictEqual(res.text, 'Hello from NVIDIA');
      assert.strictEqual(res.mode, 'live');
      assert.strictEqual(calls, 1);
    } finally { globalThis.fetch = originalFetch; }
  });

  await asyncTest('Heuristic Engine answers the current date instead of returning its introduction', async () => {
    const before = new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    const res = await runEnterpriseHeuristicEngine([{ sender: 'user', text: 'what is todays date?' }], mockState, mockToolHandlers);
    const after = new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    assert([`Today is **${before}**.`, `Today is **${after}**.`].includes(res.text), 'Expected the current local date');
    assert(!res.text.includes('Master PMO Orchestrator'), 'Date question must not return the generic introduction');
  });

  await asyncTest('Heuristic Engine explains unsupported questions instead of returning its introduction', async () => {
    const res = await runEnterpriseHeuristicEngine([{ sender: 'user', text: 'Explain quantum entanglement' }], mockState, mockToolHandlers);
    assert(res.text.includes('could not answer that question'), 'Expected a clear limitation');
    assert(!res.text.includes('Master PMO Orchestrator'), 'Unsupported question must not return the generic introduction');
  });

  // 18. Test Page Navigation Intent with Absolute Path Schema
  await asyncTest('Heuristic Engine executes Page Navigation tool with correct path format', async () => {
    lastNavigatedPath = null;
    const history = [{ sender: 'user', text: 'Navigate to analytics page' }];
    const res = await runEnterpriseHeuristicEngine(history, mockState, mockToolHandlers);
    assert(lastNavigatedPath === '/analytics', `Path must be /analytics, received: ${lastNavigatedPath}`);
    assert(res.text.includes('Workspace View Navigated'), 'Expected navigation confirmation');
    assert(res.toolLogs.some(l => l.toolName === 'navigate_to_page'), 'Expected navigate_to_page tool log');
  });

  // 19. Test Schedule Meeting with Complete Schema
  await asyncTest('Heuristic Engine schedules Teams Meeting with startTime, endTime, attendees schema', async () => {
    lastScheduledMeeting = null;
    const history = [{ sender: 'user', text: 'Schedule a sync meeting with the team' }];
    const res = await runEnterpriseHeuristicEngine(history, mockState, mockToolHandlers);
    assert(lastScheduledMeeting !== null, 'schedule_meeting must be invoked');
    assert(lastScheduledMeeting.startTime === '10:00 AM', 'Must provide startTime');
    assert(lastScheduledMeeting.endTime === '10:30 AM', 'Must provide endTime');
    assert(Array.isArray(lastScheduledMeeting.attendees) && lastScheduledMeeting.attendees.length > 0, 'Must provide attendees');
    assert(res.text.includes('Microsoft Teams Meeting Scheduled'), 'Expected meeting confirmation');
  });

  // 20. Test Reassign Task Mutation
  await asyncTest('Heuristic Engine executes Task Reassignment mutation', async () => {
    lastReassignedTask = null;
    const history = [{ sender: 'user', text: 'Reassign task t2 to Sachin Maski' }];
    const res = await runEnterpriseHeuristicEngine(history, mockState, mockToolHandlers);
    assert(lastReassignedTask !== null, 'reassign_task must be invoked');
    assert(lastReassignedTask.taskId === 't2', 'Must reassign task t2');
    assert(lastReassignedTask.assigneeId === 'u3', 'Must reassign to user u3');
    assert(res.text.includes('Task Successfully Reallocated'), 'Expected reallocation message');
  });

  // 21. Test Create Project Mutation
  await asyncTest('Heuristic Engine provisions new Project in portfolio', async () => {
    lastCreatedProject = null;
    const history = [{ sender: 'user', text: 'Create project Commercial Lending Automation' }];
    const res = await runEnterpriseHeuristicEngine(history, mockState, mockToolHandlers);
    assert(lastCreatedProject !== null, 'create_project must be invoked');
    assert(lastCreatedProject.name.includes('Commercial Lending Automation'), 'Project name must match');
    assert(res.text.includes('New Project Provisioned in Portfolio'), 'Expected project creation message');
  });

  // 22. Test Create Risk Mutation
  await asyncTest('Heuristic Engine registers new Risk in register', async () => {
    lastCreatedRisk = null;
    const history = [{ sender: 'user', text: 'Create risk Core Banking API Failover Delay' }];
    const res = await runEnterpriseHeuristicEngine(history, mockState, mockToolHandlers);
    assert(lastCreatedRisk !== null, 'create_risk must be invoked');
    assert(lastCreatedRisk.title.includes('Core Banking API Failover Delay'), 'Risk title must match');
    assert(res.text.includes('Risk Successfully Registered'), 'Expected risk registration message');
  });

  // 23. Test Daily Plan Synthesis
  await asyncTest('Heuristic Engine synthesizes Daily Plan for user', async () => {
    const history = [{ sender: 'user', text: 'What is my daily plan for today?' }];
    const res = await runEnterpriseHeuristicEngine(history, mockState, mockToolHandlers);
    assert(res.text.includes('Daily Focus Plan'), 'Expected daily plan title');
    assert(res.toolLogs.some(l => l.toolName === 'get_daily_plan'), 'Expected get_daily_plan tool log');
  });

  // 24. Test Close Task
  await asyncTest('Heuristic Engine executes close task command', async () => {
    lastUpdatedTask = null;
    const history = [{ sender: 'user', text: 'Close task t3' }];
    await runEnterpriseHeuristicEngine(history, mockState, mockToolHandlers);
    assert(lastUpdatedTask !== null, 'update_task_status must be invoked');
    assert(lastUpdatedTask.taskId === 't3', 'Must close task t3');
    assert(lastUpdatedTask.status === 'Completed', 'Must set status to Completed');
  });

  // 25. Test Task Not Found
  await asyncTest('Heuristic Engine returns clean warning when task ID does not exist', async () => {
    const history = [{ sender: 'user', text: 'Update task t999 status to Completed' }];
    const res = await runEnterpriseHeuristicEngine(history, mockState, mockToolHandlers);
    assert(res.text.includes('Task Not Found') || res.text.includes('t999'), 'Expected task not found message');
  });

  // 26. Test Corrupted / Null State Safety
  await asyncTest('Heuristic Engine safely handles null chat history and undefined state fields', async () => {
    const corruptedState = { projects: null, tasks: undefined, users: null, risks: undefined, escalations: null };
    const res1 = await runEnterpriseHeuristicEngine(null, corruptedState, mockToolHandlers);
    assert(res1.mode === 'heuristic', 'Must return heuristic mode');
    assert(res1.text.length > 30, 'Must return safe response');

    const res2 = await runEnterpriseHeuristicEngine([], {}, mockToolHandlers);
    assert(res2.mode === 'heuristic', 'Must handle empty state');
  });

  // 27. NVIDIA errors must remain visible; no local answer is substituted.
  await asyncTest('callGeminiAgent reports NVIDIA network failure without local fallback', async () => {
    const history = [{ sender: 'user', text: 'Run a portfolio risk scan and list flagged insights.' }];
    const res = await callGeminiAgent(history, mockState, mockToolHandlers);
    assert(res.mode === 'error', 'Must report NVIDIA failure');
    assert(res.isOffline === false, 'Must not claim an offline reply');
    assert(res.text.includes('NVIDIA AI is unavailable'), 'Must name the unavailable provider');
    assert(!res.text.includes('Portfolio Risk Audit'), 'Must not synthesize a local answer');
  });

  await asyncTest('callGeminiAgent does not answer a date question locally when NVIDIA fails', async () => {
    const res = await callGeminiAgent([{ sender: 'user', text: "What is today's date?" }], mockState, mockToolHandlers);
    assert(res.mode === 'error');
    assert(!res.text.startsWith('Today is **'), 'Must not use a local date answer');
  });

  // 28. A failed second NVIDIA call must preserve completed action logs.
  await asyncTest('callGeminiAgent preserves executed mutations on mid-session NVIDIA failure', async () => {
    const originalFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = async () => {
      if (calls++ === 0) return { ok: true, json: async () => ({ choices: [{ message: { role: 'assistant', tool_calls: [{ id: 'call-1', function: { name: 'update_task_status', arguments: '{"taskId":"t2","status":"Completed"}' } }] } }] }) };
      throw new Error('NVIDIA disconnected');
    };
    const history = [{ sender: 'user', text: 'Update task t2 status to Completed' }];
    try {
      const res = await callGeminiAgent(history, mockState, { update_task_status: async () => ({ success: true }) });
      assert(res.mode === 'error', 'Must report the NVIDIA error');
      assert(res.toolLogs[0].status === 'success', 'Completed action remains recorded');
      assert(res.text.includes('Actions attempted before the error'), 'Must disclose the completed action');
      assert.strictEqual(calls, 2, 'Must use the same NVIDIA route for both calls');
    } finally { globalThis.fetch = originalFetch; }
  });

  // 29. Test Issue 2: Unified Risk Alignment between Overview Advisory and Copilot Risk Scan
  await asyncTest('Issue 2: Critical blocker appears identically in Overview Advisory and Copilot Risk Scan', async () => {
    // 1. Overview Active Agent Advisory calculation
    const overviewInsights = generateAIInsights(mockState.projects, mockState.tasks, mockState.risks, mockState.escalations, mockState.users);
    const criticalInsight = overviewInsights.find(i => i.priority === 'Critical' && i.taskId === 't2');
    assert(criticalInsight !== undefined, 'Overview advisory must surface critical blocked task t2');
    assert(criticalInsight.actionType === 'reassign_task', 'Must specify reassign_task actionType');

    // 2. Copilot run_portfolio_risk_scan tool
    const scanResult = await mockToolHandlers.run_portfolio_risk_scan();
    assert(scanResult.criticalThreatsCount >= 1, 'Copilot risk scan must count at least 1 critical threat');
    const scannedThreat = scanResult.flaggedInsights.find(i => i.priority === 'Critical' && i.taskId === 't2');
    assert(scannedThreat !== undefined, 'Copilot risk scan flaggedInsights must include critical blocked task t2');
    assert.strictEqual(criticalInsight.title, scannedThreat.title, 'Insight titles must match identically');
    assert.strictEqual(criticalInsight.detail, scannedThreat.detail, 'Insight details must match identically');

    // 3. Copilot natural language risk audit generation
    const history = [{ sender: 'user', text: 'Run a portfolio risk scan' }];
    const res = await runEnterpriseHeuristicEngine(history, mockState, mockToolHandlers);
    assert(res.text.includes('CRITICAL'), 'Copilot chat must report CRITICAL threat');
    assert(res.text.includes(criticalInsight.title), 'Copilot chat output must contain the exact critical blockage title');
    assert(!res.text.includes('No critical systemic threats detected'), 'Must NOT contradict overview by saying no critical threats');
  });

  // 30. Test Issue 2 Requirement: Create a task with Critical severity flag and confirm BOTH Overview and Copilot reflect it consistently
  await asyncTest('Issue 2: Newly created task with Critical severity flag reflects identically in Overview Advisory and Copilot Risk Scan', async () => {
    const dynamicCriticalTask = {
      id: 'task_dyn_crit_99',
      title: 'Payment Switchboard Memory Fault',
      projectId: 'p2',
      status: 'Blocked',
      severity: 'Critical',
      priority: 'Critical',
      assigneeId: 'u2',
      deadline: '2026-07-20',
      progress: 30
    };

    const dynamicState = {
      ...mockState,
      tasks: [...mockState.tasks, dynamicCriticalTask]
    };

    // Dynamic tool handler simulating run_portfolio_risk_scan over dynamic state
    const dynamicToolHandlers = {
      ...mockToolHandlers,
      run_portfolio_risk_scan: async () => {
        const insights = generateAIInsights(dynamicState.projects, dynamicState.tasks, dynamicState.risks, dynamicState.escalations, dynamicState.users);
        return {
          criticalThreatsCount: insights.filter(i => i.priority === 'Critical').length,
          highThreatsCount: insights.filter(i => i.priority === 'High').length,
          flaggedInsights: insights.map(ins => ({
            id: ins.id,
            priority: ins.priority,
            title: ins.title,
            detail: ins.detail,
            suggestedAction: ins.action,
            actionType: ins.actionType,
            taskId: ins.taskId,
            projectId: ins.projectId
          }))
        };
      }
    };

    // 1. Check Overview advisory
    const overviewInsights = generateAIInsights(dynamicState.projects, dynamicState.tasks, dynamicState.risks, dynamicState.escalations, dynamicState.users);
    const dynamicInsight = overviewInsights.find(i => i.taskId === dynamicCriticalTask.id);
    assert(dynamicInsight !== undefined, 'Overview advisory must detect newly created critical task');
    assert.strictEqual(dynamicInsight.priority, 'Critical', 'Overview advisory priority must be Critical');

    // 2. Check Copilot risk scan
    const scanResult = await dynamicToolHandlers.run_portfolio_risk_scan();
    const dynamicThreat = scanResult.flaggedInsights.find(i => i.taskId === dynamicCriticalTask.id);
    assert(dynamicThreat !== undefined, 'Copilot risk scan must detect newly created critical task');
    assert.strictEqual(dynamicThreat.priority, 'Critical', 'Copilot risk scan priority must be Critical');
    assert.strictEqual(dynamicInsight.title, dynamicThreat.title, 'Insight titles must match identically');
    assert.strictEqual(dynamicInsight.detail, dynamicThreat.detail, 'Insight details must match identically');

    // 3. Check natural language heuristic generation
    const history = [{ sender: 'user', text: 'Run a portfolio risk scan' }];
    const res = await runEnterpriseHeuristicEngine(history, dynamicState, dynamicToolHandlers);
    assert(res.text.includes(dynamicInsight.title), 'Copilot chat must output the new critical blockage title');
    assert(res.text.includes('CRITICAL'), 'Copilot chat must output CRITICAL status badge');
  });

  console.log('\n================================================================');
  console.log(`   TEST RUN RESULTS: ${passed}/${total} TESTS PASSED               `);
  console.log('================================================================');

  if (passed !== total) {
    process.exit(1);
  }
}

runAllTests().catch(err => {
  console.error('Test suite uncaught error:', err);
  process.exit(1);
});
