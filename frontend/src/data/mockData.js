// Mock Database for Nexus PMO - Realigned to Sun Dharma, UPK, and Rallip

export const users = [
  { id: 'u1', name: 'Thrishin Anchan', role: 'PMO', avatar: 'TA', email: 'thrishin.anchan@gmail.com', skills: ['Portfolio Management', 'Risk Auditing', 'Budget Optimization'], workload: 72, available: true, department: 'PMO' },
  { id: 'u2', name: 'Pratik Deshmukh', role: 'Manager', avatar: 'PD', email: 'pratik.deshmukh@gmail.com', skills: ['Backend Architecture', 'Node.js', 'Core Banking Systems'], workload: 85, available: true, department: 'Engineering' },
  { id: 'u3', name: 'Sachin Maski', role: 'Team Member', avatar: 'SM', email: 'sachin.maski@gmail.com', skills: ['React', 'TypeScript', 'Tailwind', 'REST APIs'], workload: 60, available: true, department: 'Engineering' },
  { id: 'u4', name: 'Sneha Patel', role: 'Team Member', avatar: 'SP', email: 'sneha.patel@gmail.com', skills: ['Automated QA', 'Selenium', 'Security Testing'], workload: 40, available: true, department: 'QA' },
  { id: 'u5', name: 'Pritish Naik', role: 'Leadership', avatar: 'PN', email: 'pritish.naik@gmail.com', skills: ['Strategy', 'Capital Allocations', 'Risk Acceptance'], workload: 30, available: true, department: 'C-Suite' },
  { id: 'u6', name: 'Ananya Roy', role: 'Team Member', avatar: 'AR', email: 'ananya.roy@gmail.com', skills: ['UX Research', 'Figma', 'Prototyping'], workload: 55, available: true, department: 'Design' },
  { id: 'u7', name: 'Karan Joshi', role: 'Manager', avatar: 'KJ', email: 'karan.joshi@gmail.com', skills: ['DevOps', 'AWS Cloud', 'Kubernetes Orchestration'], workload: 90, available: false, department: 'Infrastructure' },
  { id: 'u8', name: 'Divya Nair', role: 'Team Member', avatar: 'DN', email: 'divya.nair@gmail.com', skills: ['Data Analysis', 'Python', 'MLOps', 'Credit Scoring Models'], workload: 65, available: true, department: 'AI/ML' },
];

export const projects = [
  {
    id: 'p1',
    name: 'Sun Dharma Commercial Credit Line',
    code: 'IND-SUD',
    description: 'Deploying a centralized commercial credit lending and risk assessment system to automate business loans evaluations, reduce underwriting cycles, and comply with updated RBI audit mandates.',
    status: 'In Progress',
    health: 'On Track',
    priority: 'High',
    progress: 48,
    budget: 15000000, // INR 1.5 Crores
    spent: 6200000,
    startDate: '2026-03-01',
    endDate: '2026-10-31',
    managerId: 'u2',
    pmoId: 'u1',
    clientName: 'IndusBank Retail Assets division',
    tags: ['Credit Line', 'Risk Assessment', 'Underwriting'],
    milestones: [
      { id: 'm1_1', title: 'Architecture Scoping Signoff', dueDate: '2026-04-10', status: 'Completed' },
      { id: 'm1_2', title: 'Bureau Scoring Integration', dueDate: '2026-07-15', status: 'In Progress' },
      { id: 'm1_3', title: 'UAT Pilot Release', dueDate: '2026-09-30', status: 'Planning' },
    ],
    teamIds: ['u2', 'u3', 'u8']
  },
  {
    id: 'p2',
    name: 'Unified Payment Kernel (UPK)',
    code: 'IND-UPK',
    description: 'Modernizing core payment routing APIs to support high-throughput UPI transactions, optimize database read gates, and configure disaster failover loops across Chennai and Mumbai databases.',
    status: 'In Progress',
    health: 'At Risk',
    priority: 'Critical',
    progress: 62,
    budget: 28000000, // INR 2.8 Crores
    spent: 18500000,
    startDate: '2026-01-15',
    endDate: '2026-08-30',
    managerId: 'u2',
    pmoId: 'u1',
    clientName: 'IndusBank Payments Group',
    tags: ['UPI Payments', 'Database Clusters', 'Failover API'],
    milestones: [
      { id: 'm2_1', title: 'VPC Provisioning Chennai', dueDate: '2026-02-28', status: 'Completed' },
      { id: 'm2_2', title: 'Reconciliation Engine Beta', dueDate: '2026-05-20', status: 'Completed' },
      { id: 'm2_3', title: 'High-Concurrency Load Testing', dueDate: '2026-07-10', status: 'In Progress' },
    ],
    teamIds: ['u2', 'u3', 'u7', 'u4']
  },
  {
    id: 'p3',
    name: 'Rallip Customer Wealth Portal',
    code: 'IND-RLP',
    description: 'Consolidating mutual funds, equity trades, and savings accounts into a single-pane client portal, incorporating Batched Tax reporting and automated regional payouts.',
    status: 'Planning',
    health: 'Delayed',
    priority: 'Medium',
    progress: 28,
    budget: 9000000, // INR 90 Lakhs
    spent: 7800000,
    startDate: '2025-11-01',
    endDate: '2026-08-15',
    managerId: 'u7',
    pmoId: 'u1',
    clientName: 'IndusBank Wealth Operations',
    tags: ['UI/UX', 'Mutual Funds', 'Corporate Payouts'],
    milestones: [
      { id: 'm3_1', title: 'Customer UX Focus Group', dueDate: '2025-12-15', status: 'Completed' },
      { id: 'm3_2', title: 'Figma High-Fi Mockups', dueDate: '2026-02-28', status: 'Completed' },
      { id: 'm3_3', title: 'Frontend Component Assembly', dueDate: '2026-06-15', status: 'In Progress' },
    ],
    teamIds: ['u7', 'u6', 'u3']
  }
];

export const tasks = [
  { id: 't1', projectId: 'p1', title: 'Integrate CIBIL scoring API in Sun Dharma', description: 'Configure endpoints to pull retail scorecards for credit assessments.', status: 'Completed', priority: 'High', assigneeId: 'u8', deadline: '2026-05-18', progress: 100, estimatedHours: 80, loggedHours: 85, tags: ['API', 'Sun Dharma'], complexity: 'High', taskType: 'API', startedAt: '2026-03-15T09:00:00Z', completedAt: '2026-05-16T17:30:00Z', delayReason: null, reassignmentCount: 0 },
  { id: 't2', projectId: 'p2', title: 'Fix reconciliations heap memory leak', description: 'Investigate JVM crashes under concurrent transaction simulations.', status: 'Blocked', priority: 'Critical', assigneeId: 'u2', deadline: '2026-06-25', progress: 40, estimatedHours: 50, loggedHours: 65, tags: ['UPI', 'JVM'], dependsOn: ['t3'], complexity: 'High', taskType: 'Backend', startedAt: '2026-05-20T10:00:00Z', completedAt: null, delayReason: 'Dependency blocked', reassignmentCount: 1, lastActivityAt: '2026-07-02T09:00:00Z' },
  { id: 't3', projectId: 'p2', title: 'Implement UPK JWT token resets', description: 'Verify gateway timeouts during active banking sessions.', status: 'In Progress', priority: 'High', assigneeId: 'u3', deadline: '2026-06-22', progress: 75, estimatedHours: 35, loggedHours: 30, tags: ['Security', 'UPK'], complexity: 'Medium', taskType: 'Backend', startedAt: '2026-05-28T09:00:00Z', completedAt: null, delayReason: null, reassignmentCount: 0, lastActivityAt: '2026-07-08T09:00:00Z' },
  { id: 't4', projectId: 'p1', title: 'Write interest calculators unit test coverage', description: 'Ensure test coverage is greater than 90% for credit line calculations.', status: 'To Do', priority: 'Medium', assigneeId: 'u4', deadline: '2026-07-10', progress: 0, estimatedHours: 40, loggedHours: 0, tags: ['Testing', 'Sun Dharma'], complexity: 'Medium', taskType: 'Testing', startedAt: null, completedAt: null, delayReason: null, reassignmentCount: 0 },

  { id: 't5', projectId: 'p2', title: 'Build live payment route statistics view', description: 'React charts showing route latency stats by payment processor.', status: 'In Progress', priority: 'Medium', assigneeId: 'u3', deadline: '2026-06-28', progress: 65, estimatedHours: 45, loggedHours: 38, tags: ['Frontend', 'Reconciliations'], complexity: 'Medium', taskType: 'Frontend', startedAt: '2026-06-01T09:00:00Z', completedAt: null, delayReason: null, reassignmentCount: 0, lastActivityAt: '2026-07-10T09:00:00Z' },
  { id: 't6', projectId: 'p2', title: 'Deploy read-replica nodes for transaction DB', description: 'Prevent batch analysis operations from blocking real-time payments.', status: 'Completed', priority: 'High', assigneeId: 'u2', deadline: '2026-05-30', progress: 100, estimatedHours: 30, loggedHours: 28, tags: ['Database', 'UPI'], complexity: 'Medium', taskType: 'Database', startedAt: '2026-05-01T09:00:00Z', completedAt: '2026-05-28T16:00:00Z', delayReason: null, reassignmentCount: 0 },

  { id: 't7', projectId: 'p3', title: 'Figma wealth dashboard responsive views', description: 'Mobile-friendly dashboard designs for clients trading equities.', status: 'Review', priority: 'Low', assigneeId: 'u6', deadline: '2026-06-24', progress: 95, estimatedHours: 24, loggedHours: 22, tags: ['Figma', 'Rallip'], complexity: 'Low', taskType: 'Design', startedAt: '2026-06-05T09:00:00Z', completedAt: null, delayReason: null, reassignmentCount: 0 },
  { id: 't8', projectId: 'p3', title: 'Bulk tax layout component integration', description: 'Develop CSV file parsing capabilities for mutual fund tax layouts.', status: 'Blocked', priority: 'High', assigneeId: 'u3', deadline: '2026-07-15', progress: 15, estimatedHours: 90, loggedHours: 25, tags: ['Rallip', 'Tax Integration'], dependsOn: ['t7'], complexity: 'High', taskType: 'Frontend', startedAt: '2026-06-10T09:00:00Z', completedAt: null, delayReason: 'Dependency blocked', reassignmentCount: 1, lastActivityAt: '2026-07-04T09:00:00Z' },
  { id: 't9', projectId: 'p1', title: 'Design database schema for commercial lending', description: 'Design table structures, keys and audit trails for lending database.', status: 'In Progress', priority: 'High', assigneeId: 'u3', deadline: '2026-06-25', progress: 60, estimatedHours: 40, loggedHours: 32, tags: ['Database', 'Sun Dharma'], complexity: 'High', taskType: 'Database', startedAt: '2026-05-15T09:00:00Z', completedAt: null, delayReason: null, reassignmentCount: 0, lastActivityAt: '2026-07-07T09:00:00Z' },
  { id: 't10', projectId: 'p1', title: 'Implement backend API endpoints for commercial lending', description: 'Develop endpoints for business loans evaluation processes.', status: 'Blocked', priority: 'Critical', assigneeId: 'u8', deadline: '2026-07-05', progress: 10, estimatedHours: 60, loggedHours: 6, tags: ['API', 'Sun Dharma'], dependsOn: ['t9'], complexity: 'High', taskType: 'API', startedAt: '2026-06-15T09:00:00Z', completedAt: null, delayReason: 'Dependency blocked', reassignmentCount: 0, lastActivityAt: '2026-07-05T09:00:00Z' },
  { id: 't11', projectId: 'p1', title: 'Develop React frontend forms for commercial lending', description: 'Create responsive forms for loan applicants and management views.', status: 'Blocked', priority: 'High', assigneeId: 'u4', deadline: '2026-07-15', progress: 0, estimatedHours: 45, loggedHours: 0, tags: ['Frontend', 'Sun Dharma'], dependsOn: ['t10'], complexity: 'Medium', taskType: 'Frontend', startedAt: null, completedAt: null, delayReason: 'Dependency blocked', reassignmentCount: 0 },
  { id: 't12', projectId: 'p2', title: 'UPI Gateway Performance Tuning', description: 'Optimize request routing and connection pooling for the payments gateway.', status: 'To Do', priority: 'High', assigneeId: 'u3', deadline: '2026-06-23', progress: 0, estimatedHours: 30, loggedHours: 15, tags: ['UPI', 'UPK'], complexity: 'High', taskType: 'DevOps', startedAt: null, completedAt: null, delayReason: null, reassignmentCount: 0 },
  { id: 't13', projectId: 'p2', title: 'Verify PMO Audit Lending Compliance', description: 'Verify payments routing complies with PMO audit lending rules.', status: 'Blocked', priority: 'Critical', assigneeId: 'u1', deadline: '2026-07-08', progress: 0, estimatedHours: 20, loggedHours: 0, tags: ['Compliance', 'Audit'], dependsOn: ['t12'], complexity: 'Low', taskType: 'Documentation', startedAt: null, completedAt: null, delayReason: 'Dependency blocked', reassignmentCount: 0, lastActivityAt: '2026-07-03T09:00:00Z' }
];

// Historical task completion records for AI Learning Engine training data
// Spans last 6 months with realistic estimation patterns:
// - API tasks tend to finish early (actual < estimated)
// - Frontend/UI tasks tend to take longer (actual > estimated)
// - Testing tasks are generally accurate
// - Different users have different accuracy patterns
export const taskCompletionHistory = [
  // January 2026
  { id: 'h1', projectId: 'p2', title: 'Build UPI transaction logger microservice', taskType: 'API', complexity: 'Medium', priority: 'High', assigneeId: 'u2', estimatedHours: 40, loggedHours: 34, startedAt: '2026-01-10T09:00:00Z', completedAt: '2026-01-22T17:00:00Z', delayReason: null, reassignmentCount: 0, tags: ['API', 'UPI'], status: 'Completed', progress: 100 },
  { id: 'h2', projectId: 'p2', title: 'Design VPC network topology diagrams', taskType: 'Design', complexity: 'Low', priority: 'Medium', assigneeId: 'u6', estimatedHours: 16, loggedHours: 14, startedAt: '2026-01-12T09:00:00Z', completedAt: '2026-01-16T16:00:00Z', delayReason: null, reassignmentCount: 0, tags: ['Design', 'Infrastructure'], status: 'Completed', progress: 100 },
  { id: 'h3', projectId: 'p2', title: 'Write integration tests for payment gateway', taskType: 'Testing', complexity: 'Medium', priority: 'High', assigneeId: 'u4', estimatedHours: 30, loggedHours: 32, startedAt: '2026-01-15T09:00:00Z', completedAt: '2026-01-28T15:00:00Z', delayReason: null, reassignmentCount: 0, tags: ['Testing', 'UPI'], status: 'Completed', progress: 100 },

  // February 2026
  { id: 'h4', projectId: 'p2', title: 'Implement idempotency keys for UPI retries', taskType: 'API', complexity: 'High', priority: 'Critical', assigneeId: 'u3', estimatedHours: 50, loggedHours: 42, startedAt: '2026-02-01T09:00:00Z', completedAt: '2026-02-14T17:00:00Z', delayReason: null, reassignmentCount: 0, tags: ['API', 'UPI'], status: 'Completed', progress: 100 },
  { id: 'h5', projectId: 'p1', title: 'Create borrower onboarding React flow', taskType: 'Frontend', complexity: 'High', priority: 'High', assigneeId: 'u3', estimatedHours: 60, loggedHours: 78, startedAt: '2026-02-03T09:00:00Z', completedAt: '2026-02-25T18:00:00Z', delayReason: 'UI redesign mid-sprint', reassignmentCount: 1, tags: ['Frontend', 'Sun Dharma'], status: 'Completed', progress: 100 },
  { id: 'h6', projectId: 'p2', title: 'Setup Chennai VPC peering connections', taskType: 'DevOps', complexity: 'Medium', priority: 'High', assigneeId: 'u7', estimatedHours: 24, loggedHours: 28, startedAt: '2026-02-05T09:00:00Z', completedAt: '2026-02-12T16:00:00Z', delayReason: null, reassignmentCount: 0, tags: ['DevOps', 'Infrastructure'], status: 'Completed', progress: 100 },
  { id: 'h7', projectId: 'p1', title: 'Draft API specification for credit scoring', taskType: 'Documentation', complexity: 'Low', priority: 'Medium', assigneeId: 'u8', estimatedHours: 12, loggedHours: 10, startedAt: '2026-02-10T09:00:00Z', completedAt: '2026-02-13T14:00:00Z', delayReason: null, reassignmentCount: 0, tags: ['Documentation', 'API'], status: 'Completed', progress: 100 },

  // March 2026
  { id: 'h8', projectId: 'p1', title: 'Build credit risk scoring backend engine', taskType: 'Backend', complexity: 'High', priority: 'Critical', assigneeId: 'u2', estimatedHours: 80, loggedHours: 92, startedAt: '2026-03-01T09:00:00Z', completedAt: '2026-03-28T18:00:00Z', delayReason: 'Regulatory requirement changes', reassignmentCount: 0, tags: ['Backend', 'Sun Dharma'], status: 'Completed', progress: 100 },
  { id: 'h9', projectId: 'p3', title: 'Design mutual fund portfolio cards UI', taskType: 'Design', complexity: 'Medium', priority: 'Medium', assigneeId: 'u6', estimatedHours: 20, loggedHours: 18, startedAt: '2026-03-05T09:00:00Z', completedAt: '2026-03-14T16:00:00Z', delayReason: null, reassignmentCount: 0, tags: ['Design', 'Rallip'], status: 'Completed', progress: 100 },
  { id: 'h10', projectId: 'p2', title: 'Implement transaction reconciliation API', taskType: 'API', complexity: 'High', priority: 'High', assigneeId: 'u2', estimatedHours: 55, loggedHours: 48, startedAt: '2026-03-10T09:00:00Z', completedAt: '2026-03-28T17:00:00Z', delayReason: null, reassignmentCount: 0, tags: ['API', 'UPI'], status: 'Completed', progress: 100 },
  { id: 'h11', projectId: 'p1', title: 'Write unit tests for credit risk engine', taskType: 'Testing', complexity: 'Medium', priority: 'High', assigneeId: 'u4', estimatedHours: 35, loggedHours: 36, startedAt: '2026-03-15T09:00:00Z', completedAt: '2026-03-30T15:00:00Z', delayReason: null, reassignmentCount: 0, tags: ['Testing', 'Sun Dharma'], status: 'Completed', progress: 100 },

  // April 2026
  { id: 'h12', projectId: 'p3', title: 'Build wealth dashboard React components', taskType: 'Frontend', complexity: 'Medium', priority: 'Medium', assigneeId: 'u3', estimatedHours: 40, loggedHours: 52, startedAt: '2026-04-01T09:00:00Z', completedAt: '2026-04-20T18:00:00Z', delayReason: 'Scope expansion for mobile views', reassignmentCount: 0, tags: ['Frontend', 'Rallip'], status: 'Completed', progress: 100 },
  { id: 'h13', projectId: 'p2', title: 'Configure Mumbai disaster recovery failover', taskType: 'DevOps', complexity: 'High', priority: 'Critical', assigneeId: 'u7', estimatedHours: 45, loggedHours: 50, startedAt: '2026-04-02T09:00:00Z', completedAt: '2026-04-18T17:00:00Z', delayReason: null, reassignmentCount: 0, tags: ['DevOps', 'Infrastructure'], status: 'Completed', progress: 100 },
  { id: 'h14', projectId: 'p1', title: 'Create loan disbursement API endpoints', taskType: 'API', complexity: 'Medium', priority: 'High', assigneeId: 'u8', estimatedHours: 36, loggedHours: 30, startedAt: '2026-04-05T09:00:00Z', completedAt: '2026-04-16T16:00:00Z', delayReason: null, reassignmentCount: 0, tags: ['API', 'Sun Dharma'], status: 'Completed', progress: 100 },
  { id: 'h15', projectId: 'p1', title: 'Build applicant document upload frontend', taskType: 'Frontend', complexity: 'Low', priority: 'Medium', assigneeId: 'u3', estimatedHours: 20, loggedHours: 26, startedAt: '2026-04-10T09:00:00Z', completedAt: '2026-04-18T17:00:00Z', delayReason: null, reassignmentCount: 0, tags: ['Frontend', 'Sun Dharma'], status: 'Completed', progress: 100 },

  // May 2026
  { id: 'h16', projectId: 'p2', title: 'Optimize database query plans for txn lookups', taskType: 'Database', complexity: 'High', priority: 'High', assigneeId: 'u2', estimatedHours: 30, loggedHours: 25, startedAt: '2026-05-01T09:00:00Z', completedAt: '2026-05-10T16:00:00Z', delayReason: null, reassignmentCount: 0, tags: ['Database', 'UPI'], status: 'Completed', progress: 100 },
  { id: 'h17', projectId: 'p3', title: 'Create equity trading history table schema', taskType: 'Database', complexity: 'Medium', priority: 'Medium', assigneeId: 'u3', estimatedHours: 18, loggedHours: 16, startedAt: '2026-05-03T09:00:00Z', completedAt: '2026-05-08T15:00:00Z', delayReason: null, reassignmentCount: 0, tags: ['Database', 'Rallip'], status: 'Completed', progress: 100 },
  { id: 'h18', projectId: 'p1', title: 'Run security penetration tests on credit API', taskType: 'Testing', complexity: 'High', priority: 'Critical', assigneeId: 'u4', estimatedHours: 45, loggedHours: 44, startedAt: '2026-05-05T09:00:00Z', completedAt: '2026-05-20T17:00:00Z', delayReason: null, reassignmentCount: 0, tags: ['Testing', 'Security'], status: 'Completed', progress: 100 },
  { id: 'h19', projectId: 'p2', title: 'Build merchant settlement dashboard', taskType: 'Frontend', complexity: 'High', priority: 'High', assigneeId: 'u3', estimatedHours: 55, loggedHours: 68, startedAt: '2026-05-08T09:00:00Z', completedAt: '2026-05-30T18:00:00Z', delayReason: 'Complex chart rendering issues', reassignmentCount: 0, tags: ['Frontend', 'UPI'], status: 'Completed', progress: 100 },
  { id: 'h20', projectId: 'p1', title: 'Write RBI compliance documentation', taskType: 'Documentation', complexity: 'Medium', priority: 'High', assigneeId: 'u1', estimatedHours: 25, loggedHours: 22, startedAt: '2026-05-10T09:00:00Z', completedAt: '2026-05-18T16:00:00Z', delayReason: null, reassignmentCount: 0, tags: ['Documentation', 'Compliance'], status: 'Completed', progress: 100 },

  // June 2026
  { id: 'h21', projectId: 'p2', title: 'Implement webhook notification system', taskType: 'Backend', complexity: 'Medium', priority: 'Medium', assigneeId: 'u2', estimatedHours: 28, loggedHours: 24, startedAt: '2026-06-01T09:00:00Z', completedAt: '2026-06-10T16:00:00Z', delayReason: null, reassignmentCount: 0, tags: ['Backend', 'UPI'], status: 'Completed', progress: 100 },
  { id: 'h22', projectId: 'p3', title: 'Design savings account overview screens', taskType: 'Design', complexity: 'Low', priority: 'Low', assigneeId: 'u6', estimatedHours: 15, loggedHours: 13, startedAt: '2026-06-02T09:00:00Z', completedAt: '2026-06-06T15:00:00Z', delayReason: null, reassignmentCount: 0, tags: ['Design', 'Rallip'], status: 'Completed', progress: 100 },
  { id: 'h23', projectId: 'p1', title: 'Build batch loan processing backend service', taskType: 'Backend', complexity: 'High', priority: 'High', assigneeId: 'u8', estimatedHours: 65, loggedHours: 58, startedAt: '2026-06-03T09:00:00Z', completedAt: '2026-06-22T17:00:00Z', delayReason: null, reassignmentCount: 1, tags: ['Backend', 'Sun Dharma'], status: 'Completed', progress: 100 },
  { id: 'h24', projectId: 'p2', title: 'Setup CI/CD pipeline for payment services', taskType: 'DevOps', complexity: 'Medium', priority: 'High', assigneeId: 'u7', estimatedHours: 20, loggedHours: 22, startedAt: '2026-06-05T09:00:00Z', completedAt: '2026-06-12T16:00:00Z', delayReason: null, reassignmentCount: 0, tags: ['DevOps', 'UPK'], status: 'Completed', progress: 100 },
  { id: 'h25', projectId: 'p3', title: 'Build payout scheduling React module', taskType: 'Frontend', complexity: 'Medium', priority: 'Medium', assigneeId: 'u3', estimatedHours: 32, loggedHours: 40, startedAt: '2026-06-08T09:00:00Z', completedAt: '2026-06-24T18:00:00Z', delayReason: 'Date picker library migration', reassignmentCount: 2, tags: ['Frontend', 'Rallip'], status: 'Completed', progress: 100 },
];

export const risks = [
  { id: 'r1', projectId: 'p1', title: 'RBI lending rule changes', category: 'Regulatory', probability: 0.6, impact: 0.8, score: 9.6, status: 'Open', mitigation: 'Coordinate calculations with audit teams.', ownerId: 'u1' },
  { id: 'r2', projectId: 'p2', title: 'Transaction VPC latency bottleneck', category: 'Infrastructure', probability: 0.5, impact: 0.9, score: 9.0, status: 'Open', mitigation: 'Route transactions via local edge links.', ownerId: 'u7' },
  { id: 'r3', projectId: 'p3', title: 'Wealth portal feed delays', category: 'Scope', probability: 0.7, impact: 0.6, score: 8.4, status: 'Open', mitigation: 'Provide weekly reports using mock parameters.', ownerId: 'u6' }
];

export const escalations = [
  { id: 'esc1', projectId: 'p2', title: 'JVM leaks blocking concurrency tests', detail: 'The payment kernel crashes during high-throughput tests. Needs engineering reviews.', level: 'PMO', status: 'Open', raisedById: 'u2', assignedToId: 'u1', priority: 'Critical', raisedDate: '2026-06-15', dueDate: '2026-06-22', taskId: 't2' },
  { id: 'esc2', projectId: 'p3', title: 'Rallip UI layouts pending feedback', detail: 'Bulk tax layouts blocked by design reviews. Requesting fast-track signoffs.', level: 'Manager', status: 'Open', raisedById: 'u3', assignedToId: 'u7', priority: 'High', raisedDate: '2026-06-18', dueDate: '2026-06-25', taskId: 't8' },
  { id: 'esc3', projectId: 'p1', title: 'Commercial Lending API Gateway Block', detail: 'Task "Implement backend API endpoints for commercial lending" is Blocked pending schema signoff.', level: 'PMO', status: 'Open', raisedById: 'u8', assignedToId: 'u1', priority: 'Critical', raisedDate: '2026-06-15', dueDate: '2026-06-28', taskId: 't10' },
  { id: 'esc4', projectId: 'p2', title: 'PMO Lending Audit Compliance Block', detail: 'Task "Verify PMO Audit Lending Compliance" is Blocked pending gateway performance tuning.', level: 'PMO', status: 'Open', raisedById: 'u1', assignedToId: 'u2', priority: 'Critical', raisedDate: '2026-06-20', dueDate: '2026-07-02', taskId: 't13' },
  { id: 'esc5', projectId: 'p1', title: 'Commercial Lending Frontend UI Forms Block', detail: 'Task "Develop React frontend forms for commercial lending" is Blocked pending backend API completion.', level: 'Manager', status: 'Open', raisedById: 'u4', assignedToId: 'u2', priority: 'High', raisedDate: '2026-06-16', dueDate: '2026-07-01', taskId: 't11' }
];

export const notifications = [
  { id: 'n1', type: 'escalation', title: 'JVM blocker raised in UPK', message: 'Pratik Deshmukh escalated a memory heap crash issue in Unified Payment Kernel.', projectId: 'p2', timestamp: '2026-06-19T14:30:00Z', priority: 'High', read: false, navigateTo: '/escalations' },
  { id: 'n2', type: 'deadline', title: 'Reconciliation leak fix overdue', message: 'Task "Fix reconciliations heap memory leak" is due in 5 days.', projectId: 'p2', timestamp: '2026-06-20T08:00:00Z', priority: 'Critical', read: false, navigateTo: '/tasks?taskId=t2' },
  { id: 'n3', type: 'budget', title: 'Rallip budget threshold warning', message: 'Rallip Customer Wealth Portal spending has crossed 85% of total allocations.', projectId: 'p3', timestamp: '2026-06-19T09:20:00Z', priority: 'High', read: false, navigateTo: '/budget' }
];

export const dependencies = [
  { id: 'd1', fromTaskId: 't3', toTaskId: 't2', type: 'Finish-to-Start', impact: 'Critical', status: 'Active' },
  { id: 'd2', fromTaskId: 't7', toTaskId: 't8', type: 'Finish-to-Start', impact: 'High', status: 'Active' },
  { id: 'd3', fromTaskId: 't9', toTaskId: 't10', type: 'Finish-to-Start', impact: 'Critical', status: 'Active' },
  { id: 'd4', fromTaskId: 't10', toTaskId: 't11', type: 'Finish-to-Start', impact: 'High', status: 'Active' },
  { id: 'd5', fromTaskId: 't12', toTaskId: 't13', type: 'Finish-to-Start', impact: 'Critical', status: 'Active' }
];

export const activityFeed = [
  { id: 'act1', userId: 'u2', userName: 'Pratik Deshmukh', action: 'updated status', target: 'Fix reconciliations heap memory leak', detail: 'Moved task to Blocked pending JWT integrations.', projectId: 'p2', timestamp: '2026-06-20T11:45:00Z' },
  { id: 'act2', userId: 'u3', userName: 'Sachin Maski', action: 'updated status', target: 'UPK VPC setups', detail: 'Completed gateway VPC provision check.', projectId: 'p2', timestamp: '2026-06-08T18:15:00Z' }
];

export const auditLog = [
  { id: 'audit1', timestamp: '2026-06-20T11:45:00Z', userId: 'u2', actionType: 'UPDATE_TASK', entity: 'Task (t2)', detail: 'Status set to Blocked. Dependency on t3 flagged.', ipAddress: '192.168.10.45' },
  { id: 'audit2', timestamp: '2026-06-19T14:30:00Z', userId: 'u1', actionType: 'CREATE_ESCALATION', entity: 'Escalation (esc1)', detail: 'JVM memory leak issue escalated to PMO.', ipAddress: '192.168.10.12' }
];

export const knowledgeBase = [
  { id: 'kb1', title: 'UPI Latency Optimizations Guide', category: 'Technical', type: 'Guide', preview: 'Overview of tuning JVM heap allocations, queue sizes, and thread pools to handle 10k TPS.', content: 'UPK API requires concurrency throttling. Ensure that Route53 registers failovers to Mumbai RDS within 4 seconds of a disconnect.', author: 'Karan Joshi', tags: ['UPI', 'Latency', 'AWS'], views: 114, createdDate: '2026-03-12' },
  { id: 'kb2', title: 'Data Governance Audit Rules', category: 'PMO', type: 'Regulation', preview: 'Compliance guidelines for commercial credit line projects under RBI supervision.', content: 'Under RBI mandate 2026/F1, commercial credit allocations require real-time score auditing before disbursals. Project IND-SUD must implement direct audit validation.', author: 'Thrishin Anchan', tags: ['Compliance', 'RBI', 'Audit'], views: 98, createdDate: '2026-04-10' }
];

export const budgetData = {
  p1: { total: 15000000, spent: 6200000, monthlyBurn: 1500000, monthsRemaining: 5, categories: { design: 1500000, development: 9000000, qa: 2500000, infrastructure: 1000000, management: 1000000 } },
  p2: { total: 28000000, spent: 18500000, monthlyBurn: 3200000, monthsRemaining: 3, categories: { design: 2000000, development: 16000000, qa: 4000000, infrastructure: 4000000, management: 2000000 } },
  p3: { total: 9000000, spent: 7800000, monthlyBurn: 1200000, monthsRemaining: 1, categories: { design: 2500000, development: 4500000, qa: 1000000, infrastructure: 500000, management: 500000 } }
};

export const vendors = [
  { id: 'v1', name: 'TCS Digital Assets', service: 'Contract Developer Provisioning', activeResources: 5, slaScore: 94, deliveryHistory: '94% on-time milestone delivery. Highly stable resource retention.', riskScore: 'Low', criticalDependency: 'Loan disbursal engine integrations.' }
];

export const changeRequests = [
  { id: 'cr1', projectId: 'p2', title: 'Enable multi-factor merchant API gates', description: 'Mandatory addition of merchant validation tokens to UPK database nodes.', impactAnalysis: 'Addition of 1 security module. Cost: INR 2.5 Lakhs. Schedule: +1 week.', status: 'Pending Review', raisedDate: '2026-06-18', approvalChain: [{ role: 'PMO', approved: true, note: 'Approved compliance requirement.' }] }
];

export const meetings = [
  {
    id: 'm1',
    subject: 'Project Sun Dharma Technical Architecture Review',
    date: '2026-06-24',
    startTime: '10:00 AM',
    endTime: '10:30 AM',
    platform: 'Teams',
    organizer: 'Thrishin Anchan',
    attendees: ['Sachin Maski', 'Pratik Deshmukh', 'Sneha Patel'],
    description: 'Technical alignment and architecture review for Sun Dharma commercial credit line.',
    link: 'https://teams.microsoft.com/l/meetup-join/arch-review-sun-dharma',
    synced: true,
    budget: 15000000, // INR 1.5 Crores
    spent: 6200000,
    startDate: '2026-03-01',
    endDate: '2026-10-31',
    managerId: 'u2',
    pmoId: 'u1',
    clientName: 'IndusBank Retail Assets division',
    tags: ['Credit Line', 'Risk Assessment', 'Underwriting'],
    milestones: [
      { id: 'm1_1', title: 'Architecture Scoping Signoff', dueDate: '2026-04-10', status: 'Completed' },
      { id: 'm1_2', title: 'Bureau Scoring Integration', dueDate: '2026-07-15', status: 'In Progress' },
      { id: 'm1_3', title: 'UAT Pilot Release', dueDate: '2026-09-30', status: 'Planning' },
    ],
    teamIds: ['u2', 'u3', 'u8']
  },
  {
    id: 'p2',
    name: 'Unified Payment Kernel (UPK)',
    code: 'IND-UPK',
    description: 'Modernizing core payment routing APIs to support high-throughput UPI transactions, optimize database read gates, and configure disaster failover loops across Chennai and Mumbai databases.',
    status: 'In Progress',
    health: 'At Risk',
    priority: 'Critical',
    progress: 62,
    budget: 28000000, // INR 2.8 Crores
    spent: 18500000,
    startDate: '2026-01-15',
    endDate: '2026-08-30',
    managerId: 'u2',
    pmoId: 'u1',
    clientName: 'IndusBank Payments Group',
    tags: ['UPI Payments', 'Database Clusters', 'Failover API'],
    milestones: [
      { id: 'm2_1', title: 'VPC Provisioning Chennai', dueDate: '2026-02-28', status: 'Completed' },
      { id: 'm2_2', title: 'Reconciliation Engine Beta', dueDate: '2026-05-20', status: 'Completed' },
      { id: 'm2_3', title: 'High-Concurrency Load Testing', dueDate: '2026-07-10', status: 'In Progress' },
    ],
    teamIds: ['u2', 'u3', 'u7', 'u4']
  },
  {
    id: 'p3',
    name: 'Rallip Customer Wealth Portal',
    code: 'IND-RLP',
    description: 'Consolidating mutual funds, equity trades, and savings accounts into a single-pane client portal, incorporating Batched Tax reporting and automated regional payouts.',
    status: 'Planning',
    health: 'Delayed',
    priority: 'Medium',
    progress: 28,
    budget: 9000000, // INR 90 Lakhs
    spent: 7800000,
    startDate: '2025-11-01',
    endDate: '2026-08-15',
    managerId: 'u7',
    pmoId: 'u1',
    clientName: 'IndusBank Wealth Operations',
    tags: ['UI/UX', 'Mutual Funds', 'Corporate Payouts'],
    milestones: [
      { id: 'm3_1', title: 'Customer UX Focus Group', dueDate: '2025-12-15', status: 'Completed' },
      { id: 'm3_2', title: 'Figma High-Fi Mockups', dueDate: '2026-02-28', status: 'Completed' },
      { id: 'm3_3', title: 'Frontend Component Assembly', dueDate: '2026-06-15', status: 'In Progress' },
    ],
    teamIds: ['u7', 'u6', 'u3']
  }
];

export function generateDailyPlan(userId, tasksList = [], projectsList = [], escalationsList = [], usersList = []) {
  const userListToUse = (usersList && usersList.length > 0) ? usersList : users;
  const user = userListToUse.find(u => u.id === userId);
  if (!user) return null;

  const userTasks = (tasksList || []).filter(t => t.assigneeId === userId && t.status !== 'Completed');
  const userEscalations = (escalationsList || []).filter(esc => esc.assignedToId === userId && esc.status !== 'Resolved');

  const focusItems = userTasks.map(t => {
    const proj = (projectsList || []).find(p => p.id === t.projectId);
    let aiNote = 'On track to meet deadline.';
    if (t.status === 'Blocked') {
      aiNote = 'CRITICAL: Blocked by task dependencies. Resolve blockers to resume progress.';
    } else if (t.deadline && new Date(t.deadline) < new Date()) {
      aiNote = `OVERDUE: Priority resolution required. Past due since ${t.deadline}.`;
    } else if (t.priority === 'Critical') {
      aiNote = 'High-importance task impacting critical path milestones.';
    }

    return {
      id: t.id,
      title: t.title,
      projectCode: proj ? proj.code : 'IND',
      projectName: proj ? proj.name : 'Unknown',
      priority: t.priority,
      deadline: t.deadline,
      progress: t.progress,
      aiNote
    };
  });

  const blockedCount = userTasks.filter(t => t.status === 'Blocked').length;

  return {
    userId,
    userName: user.name,
    role: user.role,
    department: user.department,
    date: new Date().toISOString().substring(0, 10),
    summary: {
      focusCount: userTasks.length,
      blockedCount,
      escalationCount: userEscalations.length,
    },
    focusItems,
    escalations: userEscalations.map(esc => ({
      id: esc.id,
      title: esc.title,
      priority: esc.priority,
      status: esc.status,
      raisedBy: (userListToUse.find(u => u.id === esc.raisedById))?.name || 'Unknown',
      dueDate: esc.dueDate
    }))
  };
}
