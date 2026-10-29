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
  Assumption,
  Issue,
  Program,
  Benefit,
  Document,
  DocumentVersion,
  Contract,
  Workspace,
  WorkspaceMember
} = require('../models/index');

// Static Initial Seed Data derived from frontend/src/data/mockData.js
const seedUsers = [
  { id: 'u_access_admin', name: 'Access Admin', role: 'access_admin', status: 'active', is_access_approver: true, avatar: 'AA', email: 'access.admin@deloitte.test', skills: ['Access Governance'], workload: 0, available: true, department: 'Access Administration' },
  { id: 'u1', name: 'Thrishin Anchan', role: 'pmo', status: 'active', is_access_approver: false, avatar: 'TA', email: 'thrishin.anchan@gmail.com', skills: ['Portfolio Management', 'Risk Auditing', 'Budget Optimization'], workload: 72, available: true, department: 'PMO' },
  { id: 'u2', name: 'Pratik Deshmukh', role: 'manager', status: 'active', is_access_approver: false, avatar: 'PD', email: 'pratik.deshmukh@gmail.com', skills: ['Backend Architecture', 'Node.js', 'Core Banking Systems'], workload: 85, available: true, department: 'Engineering' },
  { id: 'u3', name: 'Sachin Maski', role: 'user', status: 'active', is_access_approver: false, avatar: 'SM', email: 'sachin.maski@gmail.com', skills: ['React', 'TypeScript', 'Tailwind', 'REST APIs'], workload: 60, available: true, department: 'Engineering' },
  { id: 'u4', name: 'Sneha Patel', role: 'user', status: 'active', is_access_approver: false, avatar: 'SP', email: 'sneha.patel@gmail.com', skills: ['Automated QA', 'Selenium', 'Security Testing'], workload: 40, available: true, department: 'QA' },
  { id: 'u5', name: 'Pritish Naik', role: 'leadership', status: 'active', is_access_approver: false, avatar: 'PN', email: 'pritish.naik@gmail.com', skills: ['Strategy', 'Capital Allocations', 'Risk Acceptance'], workload: 30, available: true, department: 'C-Suite' },
  { id: 'u6', name: 'Ananya Roy', role: 'user', status: 'active', is_access_approver: false, avatar: 'AR', email: 'ananya.roy@gmail.com', skills: ['UX Research', 'Figma', 'Prototyping'], workload: 55, available: true, department: 'Design' },
  { id: 'u7', name: 'Karan Joshi', role: 'manager', status: 'active', is_access_approver: false, avatar: 'KJ', email: 'karan.joshi@gmail.com', skills: ['DevOps', 'AWS Cloud', 'Kubernetes Orchestration'], workload: 90, available: false, department: 'Infrastructure' },
  { id: 'u8', name: 'Divya Nair', role: 'user', status: 'active', is_access_approver: false, avatar: 'DN', email: 'divya.nair@gmail.com', skills: ['Data Analysis', 'Python', 'MLOps', 'Credit Scoring Models'], workload: 65, available: true, department: 'AI/ML' },
  // Development seed test accounts:
  // 1. One pending user with requested_role = manager and a note
  { id: 'u_pending_requested', name: 'Dev Pending Requester', role: null, status: 'pending', requested_role: 'manager', request_note: 'Requesting manager privileges for engineering oversight.', requested_at: new Date(), is_access_approver: false, avatar: 'PR', email: 'pending.requested@gmail.com', skills: ['Delivery'], workload: 0, available: true, department: 'Engineering' },
  // 2. One pending user with no request
  { id: 'u_pending_dev', name: 'Dev Pending User', role: null, status: 'pending', requested_role: null, request_note: null, requested_at: null, is_access_approver: false, avatar: 'DP', email: 'pending.dev@gmail.com', skills: ['Full Stack'], workload: 0, available: true, department: 'Engineering' },
  // 3. One declined user
  { id: 'u_declined_dev', name: 'Dev Declined User', role: null, status: 'declined', requested_role: 'user', is_access_approver: false, avatar: 'DD', email: 'declined.dev@gmail.com', skills: ['QA Testing'], workload: 0, available: false, department: 'QA', access_requested_at: new Date(Date.now() - 86400000), decided_at: new Date(), decided_by: 'u_access_admin', decision_reason: 'Missing department credentials during initial verification.' },
  // 4. One unlinked pending sign-up with a company email and requested_role = manager
  { id: 'u_unlinked_signup_seed', name: 'Seed Unlinked Candidate', role: null, status: 'pending', requested_role: 'manager', request_note: 'Dev seed unlinked sign-up', requested_at: new Date(), entra_oid: null, is_access_approver: false, avatar: 'UC', email: 'unlinked.candidate@deloitte.com', skills: ['Delivery'], workload: 0, available: true, department: 'Engineering' }
];


const seedProjects = [
  {
    id: 'p1',
    name: 'Sun Dharma Commercial Credit Line',
    code: 'IND-SUD',
    description: 'Deploying a centralized commercial credit lending and risk assessment system to automate business loans evaluations, reduce underwriting cycles, and comply with updated RBI audit mandates.',
    status: 'In Progress',
    health: 'On Track',
    priority: 'High',
    progress: 48,
    budget: 15000000,
    spent: 6200000,
    startDate: '2026-03-01',
    endDate: '2026-10-31',
    managerId: 'u2',
    pmoId: 'u1',
    clientName: 'IndusBank Retail Assets division',
    tags: ['Credit Line', 'Risk Assessment', 'Underwriting'],
    teamIds: ['u2', 'u3', 'u8'],
    programId: 'pr1',
    milestones: [
      { id: 'm1_1', title: 'Architecture Scoping Signoff', dueDate: '2026-04-10', status: 'Completed' },
      { id: 'm1_2', title: 'Bureau Scoring Integration', dueDate: '2026-07-15', status: 'In Progress' },
      { id: 'm1_3', title: 'UAT Pilot Release', dueDate: '2026-09-30', status: 'Planning' }
    ]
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
    budget: 28000000,
    spent: 18500000,
    startDate: '2026-01-15',
    endDate: '2026-08-30',
    managerId: 'u2',
    pmoId: 'u1',
    clientName: 'IndusBank Payments Group',
    tags: ['UPI Payments', 'Database Clusters', 'Failover API'],
    teamIds: ['u2', 'u3', 'u7', 'u4'],
    programId: 'pr1',
    milestones: [
      { id: 'm2_1', title: 'VPC Provisioning Chennai', dueDate: '2026-02-28', status: 'Completed' },
      { id: 'm2_2', title: 'Reconciliation Engine Beta', dueDate: '2026-05-20', status: 'Completed' },
      { id: 'm2_3', title: 'High-Concurrency Load Testing', dueDate: '2026-07-10', status: 'In Progress' }
    ]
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
    budget: 9000000,
    spent: 7800000,
    startDate: '2025-11-01',
    endDate: '2026-08-15',
    managerId: 'u7',
    pmoId: 'u1',
    clientName: 'IndusBank Wealth Operations',
    tags: ['UI/UX', 'Mutual Funds', 'Corporate Payouts'],
    teamIds: ['u7', 'u6', 'u3'],
    programId: 'pr2',
    milestones: [
      { id: 'm3_1', title: 'Customer UX Focus Group', dueDate: '2025-12-15', status: 'Completed' },
      { id: 'm3_2', title: 'Figma High-Fi Mockups', dueDate: '2026-02-28', status: 'Completed' },
      { id: 'm3_3', title: 'Frontend Component Assembly', dueDate: '2026-06-15', status: 'In Progress' }
    ]
  }
];

const seedTasks = [
  { id: 't1', projectId: 'p1', title: 'Integrate CIBIL scoring API in Sun Dharma', description: 'Configure endpoints to pull retail scorecards for credit assessments.', status: 'Completed', priority: 'High', assigneeId: 'u8', deadline: '2026-05-18', progress: 100, estimatedHours: 80, loggedHours: 85, tags: ['API', 'Sun Dharma'], complexity: 'High', taskType: 'API', startedAt: '2026-03-15T09:00:00Z', completedAt: '2026-05-16T17:30:00Z', delayReason: null, reassignmentCount: 0 },
  { id: 't2', projectId: 'p2', title: 'Fix reconciliations heap memory leak', description: 'Investigate JVM crashes under concurrent transaction simulations.', status: 'Blocked', priority: 'Critical', assigneeId: 'u2', deadline: '2026-06-25', progress: 40, estimatedHours: 50, loggedHours: 65, tags: ['UPI', 'JVM'], dependsOn: ['t3'], complexity: 'High', taskType: 'Backend', startedAt: '2026-05-20T10:00:00Z', completedAt: null, delayReason: 'Dependency blocked', reassignmentCount: 1, lastActivityAt: '2026-07-02T09:00:00Z' },
  { id: 't3', projectId: 'p2', title: 'Implement UPK JWT token resets', description: 'Verify gateway timeouts during active banking banking sessions.', status: 'In Progress', priority: 'High', assigneeId: 'u3', deadline: '2026-06-22', progress: 75, estimatedHours: 35, loggedHours: 30, tags: ['Security', 'UPK'], complexity: 'Medium', taskType: 'Backend', startedAt: '2026-05-28T09:00:00Z', completedAt: null, delayReason: null, reassignmentCount: 0, lastActivityAt: '2026-07-08T09:00:00Z' },
  { id: 't4', projectId: 'p1', title: 'Write interest calculators unit test coverage', description: 'Ensure test coverage is greater than 90% for credit line calculations.', status: 'To Do', priority: 'Medium', assigneeId: 'u4', deadline: '2026-07-10', progress: 0, estimatedHours: 40, loggedHours: 0, tags: ['Testing', 'Sun Dharma'], complexity: 'Medium', taskType: 'Testing', startedAt: null, completedAt: null, delayReason: null, reassignmentCount: 0 },
  { id: 't5', projectId: 'p2', title: 'Build live payment route statistics view', description: 'React charts showing route latency stats by payment processor.', status: 'In Progress', priority: 'Medium', assigneeId: 'u3', deadline: '2026-06-28', progress: 65, estimatedHours: 45, loggedHours: 38, tags: ['Frontend', 'Reconciliations'], complexity: 'Medium', taskType: 'Frontend', startedAt: '2026-06-01T09:00:00Z', completedAt: null, delayReason: null, reassignmentCount: 0, lastActivityAt: '2026-07-10T09:00:00Z' },
  { id: 't6', projectId: 'p2', title: 'Deploy read-replica nodes for transaction DB', description: 'Prevent batch analysis operations from blocking real-time payments.', status: 'Completed', priority: 'High', assigneeId: 'u2', deadline: '2026-05-30', progress: 100, estimatedHours: 30, loggedHours: 28, tags: ['Database', 'UPI'], complexity: 'Medium', taskType: 'Database', startedAt: '2026-05-01T09:00:00Z', completedAt: '2026-05-28T16:00:00Z', delayReason: null, reassignmentCount: 0 },
  { id: 't7', projectId: 'p3', title: 'Figma wealth dashboard responsive views', description: 'Mobile-friendly dashboard designs for clients trading equities.', status: 'Review', priority: 'Low', assigneeId: 'u6', deadline: '2026-06-24', progress: 95, estimatedHours: 24, loggedHours: 22, tags: ['Figma', 'Rallip'], complexity: 'Low', taskType: 'Design', startedAt: '2026-06-05T09:00:00Z', completedAt: null, delayReason: null, reassignmentCount: 0 },
  { id: 't8', projectId: 'p3', title: 'Bulk tax layout component integration', description: 'Develop CSV file parsing capabilities for mutual fund tax layouts.', status: 'Blocked', priority: 'High', assigneeId: 'u3', deadline: '2026-07-15', progress: 15, estimatedHours: 90, loggedHours: 25, tags: ['Rallip', 'Tax Integration'], dependsOn: ['t7'], complexity: 'High', taskType: 'Frontend', startedAt: '2026-06-10T09:00:00Z', completedAt: null, delayReason: 'Dependency blocked', reassignmentCount: 1, lastActivityAt: '2026-07-04T09:00:00Z' },
  { id: 't9', projectId: 'p1', title: 'Design database schema for commercial lending', description: 'Design table structures, keys and audit trails for lending database.', status: 'In Progress', priority: 'High', assigneeId: 'u3', deadline: '2026-06-25', progress: 60, estimatedHours: 40, loggedHours: 32, tags: ['Database', 'Sun Dharma'], complexity: 'High', taskType: 'Database', startedAt: '2026-05-15T09:00:00Z', completedAt: null, delayReason: null, reassignmentCount: 0, lastActivityAt: '2026-07-07T09:00:00Z' },
  { id: 't10', projectId: 'p1', title: 'Implement backend API endpoints for commercial lending', description: 'Develop endpoints for business loans evaluation processes.', status: 'Blocked', priority: 'Critical', assigneeId: 'u8', deadline: '2026-07-05', progress: 10, estimatedHours: 60, loggedHours: 6, tags: ['API', 'Sun Dharma'], dependsOn: ['t9'], complexity: 'High', taskType: 'API', startedAt: '2026-06-15T09:00:00Z', completedAt: null, delayReason: 'Dependency blocked', reassignmentCount: 0, lastActivityAt: '2026-07-05T09:00:00Z' },
  { id: 't11', projectId: 'p1', title: 'Develop React frontend forms for commercial lending', description: 'Create responsive forms for loan applicants and management views.', status: 'Blocked', priority: 'High', assigneeId: 'u4', deadline: '2026-07-15', progress: 0, estimatedHours: 45, loggedHours: 0, tags: ['Frontend', 'Sun Dharma'], dependsOn: ['t10'], complexity: 'Medium', taskType: 'Frontend', startedAt: null, completedAt: null, delayReason: 'Dependency blocked', reassignmentCount: 0 },
  { id: 't12', projectId: 'p2', title: 'UPI Gateway Performance Tuning', description: 'Optimize request routing and connection pooling for the payments gateway.', status: 'To Do', priority: 'High', assigneeId: 'u3', deadline: '2026-06-23', progress: 0, estimatedHours: 30, loggedHours: 15, tags: ['UPI', 'UPK'], complexity: 'High', taskType: 'DevOps', startedAt: null, completedAt: null, delayReason: null, reassignmentCount: 0 },
  { id: 't13', projectId: 'p2', title: 'Verify PMO Audit Lending Compliance', description: 'Verify payments routing complies with PMO audit lending rules.', status: 'Blocked', priority: 'Critical', assigneeId: 'u1', deadline: '2026-07-08', progress: 0, estimatedHours: 20, loggedHours: 0, tags: ['Compliance', 'Audit'], dependsOn: ['t12'], complexity: 'Low', taskType: 'Documentation', startedAt: null, completedAt: null, delayReason: 'Dependency blocked', reassignmentCount: 0, lastActivityAt: '2026-07-03T09:00:00Z' },
  { id: 't14', projectId: 'p3', title: 'Audit wealth advisory risk parameters', description: 'Review high net worth profiles against modern regulatory compliance guides.', status: 'In Progress', priority: 'High', assigneeId: 'u5', deadline: '2026-07-28', progress: 50, estimatedHours: 30, loggedHours: 15, tags: ['Compliance', 'Risk'], complexity: 'Medium', taskType: 'Documentation', startedAt: '2026-07-01T09:00:00Z', completedAt: null, delayReason: null, reassignmentCount: 0 },
  { id: 't15', projectId: 'p3', title: 'Optimize portfolio allocation API calculations', description: 'Address latency bottleneck in heavy portfolio risk scenarios.', status: 'To Do', priority: 'High', assigneeId: 'u7', deadline: '2026-07-25', progress: 0, estimatedHours: 40, loggedHours: 0, tags: ['API', 'Wealth'], complexity: 'High', taskType: 'API', startedAt: null, completedAt: null, delayReason: null, reassignmentCount: 0 }
];

const seedTaskCompletionHistory = [
  { id: 'h1', projectId: 'p2', title: 'Build UPI transaction logger microservice', taskType: 'API', complexity: 'Medium', priority: 'High', assigneeId: 'u2', estimatedHours: 40, loggedHours: 34, startedAt: '2026-01-10T09:00:00Z', completedAt: '2026-01-22T17:00:00Z', delayReason: null, reassignmentCount: 0, tags: ['API', 'UPI'], status: 'Completed', progress: 100 },
  { id: 'h2', projectId: 'p2', title: 'Design VPC network topology diagrams', taskType: 'Design', complexity: 'Low', priority: 'Medium', assigneeId: 'u6', estimatedHours: 16, loggedHours: 14, startedAt: '2026-01-12T09:00:00Z', completedAt: '2026-01-16T16:00:00Z', delayReason: null, reassignmentCount: 0, tags: ['Design', 'Infrastructure'], status: 'Completed', progress: 100 },
  { id: 'h3', projectId: 'p2', title: 'Write integration tests for payment gateway', taskType: 'Testing', complexity: 'Medium', priority: 'High', assigneeId: 'u4', estimatedHours: 30, loggedHours: 32, startedAt: '2026-01-15T09:00:00Z', completedAt: '2026-01-28T15:00:00Z', delayReason: null, reassignmentCount: 0, tags: ['Testing', 'UPI'], status: 'Completed', progress: 100 },
  { id: 'h4', projectId: 'p2', title: 'Implement idempotency keys for UPI retries', taskType: 'API', complexity: 'High', priority: 'Critical', assigneeId: 'u3', estimatedHours: 50, loggedHours: 42, startedAt: '2026-02-01T09:00:00Z', completedAt: '2026-02-14T17:00:00Z', delayReason: null, reassignmentCount: 0, tags: ['API', 'UPI'], status: 'Completed', progress: 100 },
  { id: 'h5', projectId: 'p1', title: 'Create borrower onboarding React flow', taskType: 'Frontend', complexity: 'High', priority: 'High', assigneeId: 'u3', estimatedHours: 60, loggedHours: 78, startedAt: '2026-02-03T09:00:00Z', completedAt: '2026-02-25T18:00:00Z', delayReason: 'UI redesign mid-sprint', reassignmentCount: 1, tags: ['Frontend', 'Sun Dharma'], status: 'Completed', progress: 100 },
  { id: 'h6', projectId: 'p2', title: 'Setup Chennai VPC peering connections', taskType: 'DevOps', complexity: 'Medium', priority: 'High', assigneeId: 'u7', estimatedHours: 24, loggedHours: 28, startedAt: '2026-02-05T09:00:00Z', completedAt: '2026-02-12T16:00:00Z', delayReason: null, reassignmentCount: 0, tags: ['DevOps', 'Infrastructure'], status: 'Completed', progress: 100 },
  { id: 'h7', projectId: 'p1', title: 'Draft API specification for credit scoring', taskType: 'Documentation', complexity: 'Low', priority: 'Medium', assigneeId: 'u8', estimatedHours: 12, loggedHours: 10, startedAt: '2026-02-10T09:00:00Z', completedAt: '2026-02-13T14:00:00Z', delayReason: null, reassignmentCount: 0, tags: ['Documentation', 'API'], status: 'Completed', progress: 100 },
  { id: 'h8', projectId: 'p1', title: 'Build credit risk scoring backend engine', taskType: 'Backend', complexity: 'High', priority: 'Critical', assigneeId: 'u2', estimatedHours: 80, loggedHours: 92, startedAt: '2026-03-01T09:00:00Z', completedAt: '2026-03-28T18:00:00Z', delayReason: 'Regulatory requirement changes', reassignmentCount: 0, tags: ['Backend', 'Sun Dharma'], status: 'Completed', progress: 100 },
  { id: 'h9', projectId: 'p3', title: 'Design mutual fund portfolio cards UI', taskType: 'Design', complexity: 'Medium', priority: 'Medium', assigneeId: 'u6', estimatedHours: 20, loggedHours: 18, startedAt: '2026-03-05T09:00:00Z', completedAt: '2026-03-14T16:00:00Z', delayReason: null, reassignmentCount: 0, tags: ['Design', 'Rallip'], status: 'Completed', progress: 100 },
  { id: 'h10', projectId: 'p2', title: 'Implement transaction reconciliation API', taskType: 'API', complexity: 'High', priority: 'High', assigneeId: 'u2', estimatedHours: 55, loggedHours: 48, startedAt: '2026-03-10T09:00:00Z', completedAt: '2026-03-28T17:00:00Z', delayReason: null, reassignmentCount: 0, tags: ['API', 'UPI'], status: 'Completed', progress: 100 },
  { id: 'h11', projectId: 'p1', title: 'Write unit tests for credit risk engine', taskType: 'Testing', complexity: 'Medium', priority: 'High', assigneeId: 'u4', estimatedHours: 35, loggedHours: 36, startedAt: '2026-03-15T09:00:00Z', completedAt: '2026-03-30T15:00:00Z', delayReason: null, reassignmentCount: 0, tags: ['Testing', 'Sun Dharma'], status: 'Completed', progress: 100 },
  { id: 'h12', projectId: 'p3', title: 'Build wealth dashboard React components', taskType: 'Frontend', complexity: 'Medium', priority: 'Medium', assigneeId: 'u3', estimatedHours: 40, loggedHours: 52, startedAt: '2026-04-01T09:00:00Z', completedAt: '2026-04-20T18:00:00Z', delayReason: 'Scope expansion for mobile views', reassignmentCount: 0, tags: ['Frontend', 'Rallip'], status: 'Completed', progress: 100 },
  { id: 'h13', projectId: 'p2', title: 'Configure Mumbai disaster recovery failover', taskType: 'DevOps', complexity: 'High', priority: 'Critical', assigneeId: 'u7', estimatedHours: 45, loggedHours: 50, startedAt: '2026-04-02T09:00:00Z', completedAt: '2026-04-18T17:00:00Z', delayReason: null, reassignmentCount: 0, tags: ['DevOps', 'Infrastructure'], status: 'Completed', progress: 100 },
  { id: 'h14', projectId: 'p1', title: 'Create loan disbursement API endpoints', taskType: 'API', complexity: 'Medium', priority: 'High', assigneeId: 'u8', estimatedHours: 36, loggedHours: 30, startedAt: '2026-04-05T09:00:00Z', completedAt: '2026-04-16T16:00:00Z', delayReason: null, reassignmentCount: 0, tags: ['API', 'Sun Dharma'], status: 'Completed', progress: 100 },
  { id: 'h15', projectId: 'p1', title: 'Build applicant document upload frontend', taskType: 'Frontend', complexity: 'Low', priority: 'Medium', assigneeId: 'u3', estimatedHours: 20, loggedHours: 26, startedAt: '2026-04-10T09:00:00Z', completedAt: '2026-04-18T17:00:00Z', delayReason: null, reassignmentCount: 0, tags: ['Frontend', 'Sun Dharma'], status: 'Completed', progress: 100 },
  { id: 'h16', projectId: 'p2', title: 'Optimize database query plans for txn lookups', taskType: 'Database', complexity: 'High', priority: 'High', assigneeId: 'u2', estimatedHours: 30, loggedHours: 25, startedAt: '2026-05-01T09:00:00Z', completedAt: '2026-05-10T16:00:00Z', delayReason: null, reassignmentCount: 0, tags: ['Database', 'UPI'], status: 'Completed', progress: 100 },
  { id: 'h17', projectId: 'p3', title: 'Create equity trading history table schema', taskType: 'Database', complexity: 'Medium', priority: 'Medium', assigneeId: 'u3', estimatedHours: 18, loggedHours: 16, startedAt: '2026-05-03T09:00:00Z', completedAt: '2026-05-08T15:00:00Z', delayReason: null, reassignmentCount: 0, tags: ['Database', 'Rallip'], status: 'Completed', progress: 100 },
  { id: 'h18', projectId: 'p1', title: 'Run security penetration tests on credit API', taskType: 'Testing', complexity: 'High', priority: 'Critical', assigneeId: 'u4', estimatedHours: 45, loggedHours: 44, startedAt: '2026-05-05T09:00:00Z', completedAt: '2026-05-20T17:00:00Z', delayReason: null, reassignmentCount: 0, tags: ['Testing', 'Security'], status: 'Completed', progress: 100 },
  { id: 'h19', projectId: 'p2', title: 'Build merchant settlement dashboard', taskType: 'Frontend', complexity: 'High', priority: 'High', assigneeId: 'u3', estimatedHours: 55, loggedHours: 68, startedAt: '2026-05-08T09:00:00Z', completedAt: '2026-05-30T18:00:00Z', delayReason: 'Complex chart rendering issues', reassignmentCount: 0, tags: ['Frontend', 'UPI'], status: 'Completed', progress: 100 },
  { id: 'h20', projectId: 'p1', title: 'Write RBI compliance documentation', taskType: 'Documentation', complexity: 'Medium', priority: 'High', assigneeId: 'u1', estimatedHours: 25, loggedHours: 22, startedAt: '2026-05-10T09:00:00Z', completedAt: '2026-05-18T16:00:00Z', delayReason: null, reassignmentCount: 0, tags: ['Documentation', 'Compliance'], status: 'Completed', progress: 100 },
  { id: 'h21', projectId: 'p2', title: 'Implement webhook notification system', taskType: 'Backend', complexity: 'Medium', priority: 'Medium', assigneeId: 'u2', estimatedHours: 28, loggedHours: 24, startedAt: '2026-06-01T09:00:00Z', completedAt: '2026-06-10T16:00:00Z', delayReason: null, reassignmentCount: 0, tags: ['Backend', 'UPI'], status: 'Completed', progress: 100 },
  { id: 'h22', projectId: 'p3', title: 'Design savings account overview screens', taskType: 'Design', complexity: 'Low', priority: 'Low', assigneeId: 'u6', estimatedHours: 15, loggedHours: 13, startedAt: '2026-06-02T09:00:00Z', completedAt: '2026-06-06T15:00:00Z', delayReason: null, reassignmentCount: 0, tags: ['Design', 'Rallip'], status: 'Completed', progress: 100 },
  { id: 'h23', projectId: 'p1', title: 'Build batch loan processing backend service', taskType: 'Backend', complexity: 'High', priority: 'High', assigneeId: 'u8', estimatedHours: 65, loggedHours: 58, startedAt: '2026-06-03T09:00:00Z', completedAt: '2026-06-22T17:00:00Z', delayReason: null, reassignmentCount: 1, tags: ['Backend', 'Sun Dharma'], status: 'Completed', progress: 100 },
  { id: 'h24', projectId: 'p2', title: 'Setup CI/CD pipeline for payment services', taskType: 'DevOps', complexity: 'Medium', priority: 'High', assigneeId: 'u7', estimatedHours: 20, loggedHours: 22, startedAt: '2026-06-05T09:00:00Z', completedAt: '2026-06-12T16:00:00Z', delayReason: null, reassignmentCount: 0, tags: ['DevOps', 'UPK'], status: 'Completed', progress: 100 },
  { id: 'h25', projectId: 'p3', title: 'Build payout scheduling React module', taskType: 'Frontend', complexity: 'Medium', priority: 'Medium', assigneeId: 'u3', estimatedHours: 32, loggedHours: 40, startedAt: '2026-06-08T09:00:00Z', completedAt: '2026-06-24T18:00:00Z', delayReason: 'Date picker library migration', reassignmentCount: 2, tags: ['Frontend', 'Rallip'], status: 'Completed', progress: 100 }
];

const seedRisks = [
  { id: 'r1', projectId: 'p1', title: 'RBI lending rule changes', category: 'Regulatory', probability: 0.6, impact: 0.8, score: 9.6, status: 'Open', mitigation: 'Coordinate calculations with audit teams.', ownerId: 'u1' },
  { id: 'r2', projectId: 'p2', title: 'Transaction VPC latency bottleneck', category: 'Infrastructure', probability: 0.5, impact: 0.9, score: 9.0, status: 'Open', mitigation: 'Route transactions via local edge links.', ownerId: 'u7' },
  { id: 'r3', projectId: 'p3', title: 'Wealth portal feed delays', category: 'Scope', probability: 0.7, impact: 0.6, score: 8.4, status: 'Open', mitigation: 'Provide weekly reports using mock parameters.', ownerId: 'u6' }
];

const seedEscalations = [
  { id: 'esc1', projectId: 'p2', title: 'JVM leaks blocking concurrency tests', detail: 'The payment kernel crashes during high-throughput tests. Needs engineering reviews.', level: 'PMO', status: 'Open', raisedById: 'u2', assignedToId: 'u1', priority: 'Critical', raisedDate: '2026-06-15', dueDate: '2026-06-22', taskId: 't2' },
  { id: 'esc2', projectId: 'p3', title: 'Rallip UI layouts pending feedback', detail: 'Bulk tax layouts blocked by design reviews. Requesting fast-track signoffs.', level: 'Manager', status: 'Open', raisedById: 'u3', assignedToId: 'u7', priority: 'High', raisedDate: '2026-06-18', dueDate: '2026-06-25', taskId: 't8' },
  { id: 'esc3', projectId: 'p1', title: 'Commercial Lending API Gateway Block', detail: 'Task "Implement backend API endpoints for commercial lending" is Blocked pending schema signoff.', level: 'PMO', status: 'Open', raisedById: 'u8', assignedToId: 'u1', priority: 'Critical', raisedDate: '2026-06-15', dueDate: '2026-06-28', taskId: 't10' },
  { id: 'esc4', projectId: 'p2', title: 'PMO Lending Audit Compliance Block', detail: 'Task "Verify PMO Audit Lending Compliance" is Blocked pending gateway performance tuning.', level: 'PMO', status: 'Open', raisedById: 'u1', assignedToId: 'u2', priority: 'Critical', raisedDate: '2026-06-20', dueDate: '2026-07-02', taskId: 't13' },
  { id: 'esc5', projectId: 'p1', title: 'Commercial Lending Frontend UI Forms Block', detail: 'Task "Develop React frontend forms for commercial lending" is Blocked pending backend API completion.', level: 'Manager', status: 'Open', raisedById: 'u4', assignedToId: 'u2', priority: 'High', raisedDate: '2026-06-16', dueDate: '2026-07-01', taskId: 't11' }
];

const seedNotifications = [
  { id: 'n1', type: 'escalation', title: 'JVM blocker raised in UPK', message: 'Pratik Deshmukh escalated a memory heap crash issue in Unified Payment Kernel.', projectId: 'p2', timestamp: '2026-06-19T14:30:00Z', priority: 'High', read: false, navigateTo: '/escalations' },
  { id: 'n2', type: 'deadline', title: 'Reconciliation leak fix overdue', message: 'Task "Fix reconciliations heap memory leak" is due in 5 days.', projectId: 'p2', timestamp: '2026-06-20T08:00:00Z', priority: 'Critical', read: false, navigateTo: '/tasks?taskId=t2' },
  { id: 'n3', type: 'budget', title: 'Rallip budget threshold warning', message: 'Rallip Customer Wealth Portal spending has crossed 85% of total allocations.', projectId: 'p3', timestamp: '2026-06-19T09:20:00Z', priority: 'High', read: false, navigateTo: '/budget' }
];

const seedDependencies = [
  { id: 'd1', fromTaskId: 't3', toTaskId: 't2', type: 'Finish-to-Start', impact: 'Critical', status: 'Active' },
  { id: 'd2', fromTaskId: 't7', toTaskId: 't8', type: 'Finish-to-Start', impact: 'High', status: 'Active' },
  { id: 'd3', fromTaskId: 't9', toTaskId: 't10', type: 'Finish-to-Start', impact: 'Critical', status: 'Active' },
  { id: 'd4', fromTaskId: 't10', toTaskId: 't11', type: 'Finish-to-Start', impact: 'High', status: 'Active' },
  { id: 'd5', fromTaskId: 't12', toTaskId: 't13', type: 'Finish-to-Start', impact: 'Critical', status: 'Active' }
];

const seedActivityFeed = [
  { id: 'act1', userId: 'u2', userName: 'Pratik Deshmukh', action: 'updated status', target: 'Fix reconciliations heap memory leak', detail: 'Moved task to Blocked pending JWT integrations.', projectId: 'p2', timestamp: '2026-06-20T11:45:00Z' },
  { id: 'act2', userId: 'u3', userName: 'Sachin Maski', action: 'updated status', target: 'UPK VPC setups', detail: 'Completed gateway VPC provision check.', projectId: 'p2', timestamp: '2026-06-08T18:15:00Z' }
];

const seedAuditLog = [
  { id: 'audit1', timestamp: '2026-06-20T11:45:00Z', userId: 'u2', actionType: 'UPDATE_TASK', entity: 'Task (t2)', detail: 'Status set to Blocked. Dependency on t3 flagged.', ipAddress: '192.168.10.45' },
  { id: 'audit2', timestamp: '2026-06-19T14:30:00Z', userId: 'u1', actionType: 'CREATE_ESCALATION', entity: 'Escalation (esc1)', detail: 'JVM memory leak issue escalated to PMO.', ipAddress: '192.168.10.12' }
];

const seedKnowledgeBase = [
  { id: 'kb1', title: 'UPI Latency Optimizations Guide', category: 'Technical', type: 'Guide', preview: 'Overview of tuning JVM heap allocations, queue sizes, and thread pools to handle 10k TPS.', content: 'UPK API requires concurrency throttling. Ensure that Route53 registers failovers to Mumbai RDS within 4 seconds of a disconnect.', author: 'Karan Joshi', tags: ['UPI', 'Latency', 'AWS'], views: 114, createdDate: '2026-03-12' },
  { id: 'kb2', title: 'Data Governance Audit Rules', category: 'PMO', type: 'Regulation', preview: 'Compliance guidelines for commercial credit line projects under RBI supervision.', content: 'Under RBI mandate 2026/F1, commercial credit allocations require real-time score auditing before disbursals. Project IND-SUD must implement direct audit validation.', author: 'Thrishin Anchan', tags: ['Compliance', 'RBI', 'Audit'], views: 98, createdDate: '2026-04-10' }
];

const seedBudgetData = {
  p1: { total: 15000000, spent: 6200000, monthlyBurn: 1500000, monthsRemaining: 5, categories: { design: 1500000, development: 9000000, qa: 2500000, infrastructure: 1000000, management: 1000000 } },
  p2: { total: 28000000, spent: 18500000, monthlyBurn: 3200000, monthsRemaining: 3, categories: { design: 2000000, development: 16000000, qa: 4000000, infrastructure: 4000000, management: 2000000 } },
  p3: { total: 9000000, spent: 7800000, monthlyBurn: 1200000, monthsRemaining: 1, categories: { design: 2500000, development: 4500000, qa: 1000000, infrastructure: 500000, management: 500000 } }
};

const seedVendors = [
  { id: 'v1', name: 'TCS Digital Assets', service: 'Contract Developer Provisioning', activeResources: 5, slaScore: 94, deliveryHistory: '94% on-time milestone delivery. Highly stable resource retention.', riskScore: 'Low', criticalDependency: 'Loan disbursal engine integrations.' },
  { id: 'v2', name: 'Cognizant Technology Solutions', service: 'Core Database Infrastructure', activeResources: 3, slaScore: 97, deliveryHistory: '97% SLA compliance on disaster recovery audits.', riskScore: 'Low', criticalDependency: 'Failover Payment kernel.' }
];

const seedChangeRequests = [
  { id: 'cr1', projectId: 'p2', title: 'Enable multi-factor merchant API gates', description: 'Mandatory addition of merchant validation tokens to UPK database nodes.', impactAnalysis: 'Addition of 1 security module. Cost: INR 2.5 Lakhs. Schedule: +1 week.', status: 'Pending Review', raisedDate: '2026-06-18', approvalChain: [{ role: 'PMO', approved: true, note: 'Approved compliance requirement.' }] }
];

const seedMeetings = [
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
    actionItems: [
      { id: 'ma1_1', title: 'Review API gateway routing constraints', assigneeId: 'u3', status: 'Pending' },
      { id: 'ma1_2', title: 'Update infrastructure credentials on development server', assigneeId: 'u4', status: 'Pending' }
    ]
  },
  {
    id: 'm2',
    subject: 'UPK Milestone Review',
    date: '2026-06-24',
    startTime: '02:00 PM',
    endTime: '03:00 PM',
    platform: 'Teams',
    organizer: 'Pratik Deshmukh',
    attendees: ['Thrishin Anchan', 'Sachin Maski', 'Ananya Roy'],
    description: 'Alignment session to review UX design layouts for the mobile client and merchant dashboards.',
    link: 'https://teams.microsoft.com/l/meetup-join/upk-milestone-review',
    synced: true,
    actionItems: [
      { id: 'ma2_1', title: 'Add dark mode toggle assets to Figma asset folder', assigneeId: 'u6', status: 'Pending' },
      { id: 'ma2_2', title: 'Optimize client state management selectors', assigneeId: 'u3', status: 'Pending' }
    ]
  },
  {
    id: 'm3',
    subject: 'Rallip Architecture Board Review',
    date: '2026-06-25',
    startTime: '11:00 AM',
    endTime: '12:00 PM',
    platform: 'Outlook',
    organizer: 'Pritish Naik',
    attendees: ['Thrishin Anchan', 'Pratik Deshmukh', 'Sachin Maski'],
    description: 'Outlook Calendar sync event: Executive architecture steering committee alignment on data schema migration.',
    link: '',
    synced: true,
    actionItems: [
      { id: 'ma3_1', title: 'Draft technical architecture diagram', assigneeId: 'u2', status: 'Pending' }
    ],
    meetingType: 'Steering Committee',
    agenda: '1. Review project migration progress to PostgreSQL\n2. Align budget approvals\n3. Address critical API latency issue.',
    decisionsMade: [
      { id: 'dec1', decision: 'Proceed with Supabase online deployment', rationale: 'Minimizes local installation friction and enables multi-system team access.', approvedBy: 'u1' }
    ]
  }
];

const seedPrograms = [
  { id: 'pr1', name: 'Digital Banking Transformation', description: 'Transforming core systems into digital payment networks.', status: 'Active', ownerId: 'u2' },
  { id: 'pr2', name: 'Regulatory & Compliance', description: 'Ensuring audit compliance across regional bank mandates.', status: 'Active', ownerId: 'u1' }
];

const seedAssumptions = [
  { id: 'as1', projectId: 'p1', text: 'Assumed client sandbox environments will be provisioned by the client IT team in Week 2.', category: 'Infrastructure', status: 'Draft', ownerId: 'u2', targetValidationDate: '2026-04-15' },
  { id: 'as2', projectId: 'p2', text: 'Assumed core payments cluster handles high concurrency load testing up to 5000 tps.', category: 'Performance', status: 'Validated', ownerId: 'u3', targetValidationDate: '2026-05-10' }
];

const seedIssues = [
  { id: 'is1', projectId: 'p1', title: 'Bureau API integration latency exceeds SLA limits', detail: 'The CIBIL response time is averaging 1200ms, which is above the 500ms RBI recommendation.', status: 'Open', severity: 'Critical', raisedById: 'u3', assignedToId: 'u2', resolutionPlan: 'Implement secondary memcached caching layer.', dateRaised: '2026-05-02' },
  { id: 'is2', projectId: 'p2', title: 'Database schema locking issues during transaction testing', detail: 'Row locks detected on unified payment kernel schema.', status: 'Resolved', severity: 'High', raisedById: 'u2', assignedToId: 'u3', resolutionPlan: 'Optimize transactional isolation levels in Sequelize.', dateRaised: '2026-05-15', dateResolved: '2026-05-20' }
];

const seedBenefits = [
  { id: 'bf1', projectId: 'p1', metricName: 'Credit evaluation cycle time reduction', targetValue: 'Reduce from 5 days to under 2 hours', actualValue: '1.8 hours achieved', measurementDate: '2026-11-30', status: 'Achieved', ownerId: 'u1' },
  { id: 'bf2', projectId: 'p2', metricName: 'UPI transaction routing failure rate', targetValue: 'Under 0.01%', actualValue: null, measurementDate: '2026-09-15', status: 'Pending', ownerId: 'u2' }
];

const seedDocuments = [
  { id: 'doc1', projectId: 'p1', name: 'Sun Dharma Technical Specifications.pdf', filePath: '/uploads/p1/Sun_Dharma_Tech_Specs.pdf', version: 2, status: 'Approved', uploadedBy: 'u2' },
  { id: 'doc2', projectId: 'p2', name: 'Disaster Recovery Failover Plan.docx', filePath: '/uploads/p2/DR_Failover_Plan_v1.docx', version: 1, status: 'Under Review', uploadedBy: 'u3' }
];

const seedDocumentVersions = [
  { id: 'ver1_1', documentId: 'doc1', version: 1, filePath: '/uploads/p1/v1_Sun_Dharma_Tech_Specs.pdf', uploadedBy: 'u2', changeNote: 'Initial draft' },
  { id: 'ver1_2', documentId: 'doc1', version: 2, filePath: '/uploads/p1/Sun_Dharma_Tech_Specs.pdf', uploadedBy: 'u2', changeNote: 'Incorporated security audit adjustments' },
  { id: 'ver2_1', documentId: 'doc2', version: 1, filePath: '/uploads/p2/DR_Failover_Plan_v1.docx', uploadedBy: 'u3', changeNote: 'Initial SOW upload' }
];

const seedContracts = [
  { id: 'ct1', vendorId: 'v1', projectId: 'p1', title: 'TCS Staff Aug SOW - Credits', value: 1500000, startDate: '2026-03-01', endDate: '2026-10-31', status: 'Active', renewalDeadline: '2026-09-30', actualSpend: 600000 },
  { id: 'ct2', vendorId: 'v2', projectId: 'p2', title: 'Cognizant Database Architecture Consulting', value: 3000000, startDate: '2026-01-15', endDate: '2026-08-30', status: 'Active', renewalDeadline: '2026-07-31', actualSpend: 1200000 }
];

const seedDailyPlanItems = [
  // u1 Thrishin
  { id: 'dp_u1_1', userId: 'u1', title: 'Review compliance documents for Sun Dharma', completed: true, priority: 'High' },
  { id: 'dp_u1_2', userId: 'u1', title: 'Prepare PMO audit review slides', completed: false, priority: 'Medium' },
  { id: 'dp_u1_3', userId: 'u1', title: 'Sync with Pratik on UPI milestone blocks', completed: false, priority: 'High' },
  // u2 Pratik
  { id: 'dp_u2_1', userId: 'u2', title: 'Fix heap memory leak under high concurrency', completed: false, priority: 'High' },
  { id: 'dp_u2_2', userId: 'u2', title: 'Approve change requests for database migrations', completed: true, priority: 'Medium' },
  { id: 'dp_u2_3', userId: 'u2', title: 'Mentor Priyanshu on unit test setup', completed: false, priority: 'Low' },
  // u3 Sachin
  { id: 'dp_u3_1', userId: 'u3', title: 'Implement JWT token resets', completed: true, priority: 'High' },
  { id: 'dp_u3_2', userId: 'u3', title: 'Integrate mutual fund tax layout CSV parser', completed: false, priority: 'High' },
  { id: 'dp_u3_3', userId: 'u3', title: 'Update React components styling', completed: false, priority: 'Low' },
  // u4 Priyanshu
  { id: 'dp_u4_1', userId: 'u4', title: 'Write interest calculator unit tests', completed: false, priority: 'Medium' },
  { id: 'dp_u4_2', userId: 'u4', title: 'Refactor frontend loan application form', completed: true, priority: 'Medium' },
  // u5 Pritish
  { id: 'dp_u5_1', userId: 'u5', title: 'Review wealth advisory risk profiles', completed: false, priority: 'High' },
  { id: 'dp_u5_2', userId: 'u5', title: 'Approve Q3 technical budget roadmap', completed: true, priority: 'High' },
  // u6 Rohit
  { id: 'dp_u6_1', userId: 'u6', title: 'Design mobile views for wealth advisory dashboard', completed: true, priority: 'Medium' },
  { id: 'dp_u6_2', userId: 'u6', title: 'Refine icons and assets on Figma boards', completed: false, priority: 'Low' },
  // u7 Shreya
  { id: 'dp_u7_1', userId: 'u7', title: 'Optimize allocation API response latency', completed: false, priority: 'High' },
  { id: 'dp_u7_2', userId: 'u7', title: 'Conduct team performance reviews', completed: true, priority: 'Medium' },
  // u8 Amit
  { id: 'dp_u8_1', userId: 'u8', title: 'Integrate CIBIL scoring API endpoints', completed: true, priority: 'High' },
  { id: 'dp_u8_2', userId: 'u8', title: 'Design microservices communication architecture', completed: false, priority: 'High' }
];

async function seedDatabase({ force = false } = {}) {
  try {
    console.log(`[Seeder] Starting database sync and seeding (force: ${force})...`);
    if (force) {
      await sequelize.sync({ force: true });
      console.log('[Seeder] Tables truncated and created successfully.');
    } else {
      await sequelize.sync();
      console.log('[Seeder] Database models synchronized.');
    }

    // 1. Seed Users
    const userCount = await User.count();
    if (force || userCount === 0) {
      console.log('[Seeder] Seeding Users...');
      const hashedUsers = await Promise.all(seedUsers.map(async (u) => {
        // Default password: Password123!
        const password_hash = u.role === 'access_admin' ? null : await bcrypt.hash('Password123!', 10);
        return {
          ...u,
          password_hash
        };
      }));
      await User.bulkCreate(hashedUsers);
    }

    // Seed Programs (Must run before Projects to resolve FK constraints)
    const programCount = await Program.count();
    if (force || programCount === 0) {
      console.log('[Seeder] Seeding Programs...');
      await Program.bulkCreate(seedPrograms);
    }

    // 2. Seed Projects & Milestones
    const projectCount = await Project.count();
    if (force || projectCount === 0) {
      console.log('[Seeder] Seeding Projects and Milestones...');
      for (const projData of seedProjects) {
        const { milestones, ...projFields } = projData;
        await Project.create(projFields);
        if (milestones && milestones.length > 0) {
          const milestonesWithProject = milestones.map(m => ({
            ...m,
            projectId: projFields.id
          }));
          await Milestone.bulkCreate(milestonesWithProject);
        }
      }
    }

    // 3. Seed Budget Allocations
    const budgetCount = await BudgetAllocation.count();
    if (force || budgetCount === 0) {
      console.log('[Seeder] Seeding Budget Allocations...');
      const budgetList = Object.entries(seedBudgetData).map(([projectId, budgetObj]) => ({
        id: `b_${projectId}`,
        projectId,
        ...budgetObj
      }));
      await BudgetAllocation.bulkCreate(budgetList);
    }

    // 4. Seed Tasks
    const taskCount = await Task.count();
    if (force || taskCount === 0) {
      console.log('[Seeder] Seeding Tasks...');
      await Task.bulkCreate(seedTasks);
    }

    // 5. Seed Dependencies
    const depCount = await Dependency.count();
    if (force || depCount === 0) {
      console.log('[Seeder] Seeding Dependencies...');
      await Dependency.bulkCreate(seedDependencies);
    }

    // 6. Seed Risks
    const riskCount = await Risk.count();
    if (force || riskCount === 0) {
      console.log('[Seeder] Seeding Risks...');
      await Risk.bulkCreate(seedRisks);
    }

    // 7. Seed Escalations
    const escCount = await Escalation.count();
    if (force || escCount === 0) {
      console.log('[Seeder] Seeding Escalations...');
      await Escalation.bulkCreate(seedEscalations);
    }

    // 8. Seed Notifications
    const notifCount = await Notification.count();
    if (force || notifCount === 0) {
      console.log('[Seeder] Seeding Notifications...');
      await Notification.bulkCreate(seedNotifications);
    }

    // 9. Seed Activity Feed
    const actCount = await ActivityFeed.count();
    if (force || actCount === 0) {
      console.log('[Seeder] Seeding Activity Feed...');
      await ActivityFeed.bulkCreate(seedActivityFeed);
    }

    // 10. Seed Audit Logs
    const auditCount = await AuditLog.count();
    if (force || auditCount === 0) {
      console.log('[Seeder] Seeding Audit Logs...');
      await AuditLog.bulkCreate(seedAuditLog);
    }

    // 11. Seed Knowledge Base Articles
    const kbCount = await KnowledgeArticle.count();
    if (force || kbCount === 0) {
      console.log('[Seeder] Seeding Knowledge Articles...');
      await KnowledgeArticle.bulkCreate(seedKnowledgeBase);
    }

    // 12. Seed Vendors
    const vendorCount = await Vendor.count();
    if (force || vendorCount === 0) {
      console.log('[Seeder] Seeding Vendors...');
      await Vendor.bulkCreate(seedVendors);
    }

    // 13. Seed Change Requests
    const crCount = await ChangeRequest.count();
    if (force || crCount === 0) {
      console.log('[Seeder] Seeding Change Requests...');
      await ChangeRequest.bulkCreate(seedChangeRequests);
    }

    // 14. Seed Meetings
    const meetingCount = await Meeting.count();
    if (force || meetingCount === 0) {
      console.log('[Seeder] Seeding Meetings...');
      await Meeting.bulkCreate(seedMeetings);
    }

    // 15. Seed Task Completion History
    const historyCount = await TaskCompletionHistory.count();
    if (force || historyCount === 0) {
      console.log('[Seeder] Seeding Task Completion History...');
      await TaskCompletionHistory.bulkCreate(seedTaskCompletionHistory);
    }

    // 17. Seed Assumptions
    const assumptionCount = await Assumption.count();
    if (force || assumptionCount === 0) {
      console.log('[Seeder] Seeding Assumptions...');
      await Assumption.bulkCreate(seedAssumptions);
    }

    // 18. Seed Issues
    const issueCount = await Issue.count();
    if (force || issueCount === 0) {
      console.log('[Seeder] Seeding Issues...');
      await Issue.bulkCreate(seedIssues);
    }

    // 19. Seed Benefits
    const benefitCount = await Benefit.count();
    if (force || benefitCount === 0) {
      console.log('[Seeder] Seeding Benefits...');
      await Benefit.bulkCreate(seedBenefits);
    }

    // 20. Seed Documents & Versions
    const docCount = await Document.count();
    if (force || docCount === 0) {
      console.log('[Seeder] Seeding Documents & Versions...');
      await Document.bulkCreate(seedDocuments);
      await DocumentVersion.bulkCreate(seedDocumentVersions);
    }

    // 21. Seed Contracts
    const contractCount = await Contract.count();
    if (force || contractCount === 0) {
      console.log('[Seeder] Seeding Contracts...');
      await Contract.bulkCreate(seedContracts);
    }

    // 22. Seed Daily Plan Items
    const dailyCount = await DailyPlanItem.count();
    if (force || dailyCount === 0) {
      console.log('[Seeder] Seeding Daily Plan Items...');
      await DailyPlanItem.bulkCreate(seedDailyPlanItems);
    }

    // 23. Seed Default Workspace and assign projects and users
    console.log('[Seeder] Ensuring default workspace and memberships...');
    let legacyWs = await Workspace.findOne({ where: { name: 'Deloitte PMO Workspace' } }) ||
                   await Workspace.findOne({ where: { name: 'Legacy PMO Workspace' } }) ||
                   await Workspace.findOne({ where: { workspace_code: 'PMO1-LEG8' } });
    if (!legacyWs) {
      const creatorUser = (await User.findByPk('u1')) ? 'u1' : ((await User.findOne())?.id || 'u1');
      legacyWs = await Workspace.create({
        name: 'Deloitte PMO Workspace',
        description: 'Default workspace for pre-existing system projects.',
        workspace_code: 'PMO1-LEG8',
        created_by: creatorUser,
        status: 'active'
      });
      console.log(`[Seeder] Created Deloitte PMO Workspace (${legacyWs.id})`);
    } else if (legacyWs.name === 'Legacy PMO Workspace') {
      legacyWs.name = 'Deloitte PMO Workspace';
      await legacyWs.save();
    }

    // Assign all projects without workspace_id
    const unassignedProjects = await Project.findAll({ where: { workspace_id: null } });
    for (const proj of unassignedProjects) {
      proj.workspace_id = legacyWs.id;
      await proj.save();
    }
    if (unassignedProjects.length > 0) {
      console.log(`[Seeder] Assigned ${unassignedProjects.length} projects to Legacy PMO Workspace`);
    }

    // Enroll all active users into the legacy workspace
    const allUsers = await User.findAll();
    for (const u of allUsers) {
      await WorkspaceMember.findOrCreate({
        where: { workspace_id: legacyWs.id, user_id: u.id },
        defaults: { status: 'active', joined_at: new Date() }
      });
    }
    console.log(`[Seeder] Enrolled ${allUsers.length} users into Legacy PMO Workspace`);

    console.log('[Seeder] Database seeding completed successfully!');
    return true;
  } catch (err) {
    console.error('[Seeder] Error during database seeding:', err);
    throw err;
  }
}

module.exports = {
  seedDatabase,
  seedUsers,
  seedProjects,
  seedTasks,
  seedTaskCompletionHistory,
  seedRisks,
  seedEscalations,
  seedNotifications,
  seedActivityFeed,
  seedAuditLog,
  seedKnowledgeBase,
  seedBudgetData,
  seedVendors,
  seedChangeRequests,
  seedMeetings,
  seedPrograms,
  seedAssumptions,
  seedIssues,
  seedBenefits,
  seedDocuments,
  seedDocumentVersions,
  seedContracts,
  seedDailyPlanItems
};

if (require.main === module) {
  seedDatabase({ force: true })
    .then(() => {
      process.exit(0);
    })
    .catch(() => {
      process.exit(1);
    });
}
