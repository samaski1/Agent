// Idempotent local demo data. Preview by default; pass --apply to write it.
const {
  sequelize, Workspace, WorkspaceMember, User, Project, Task, Milestone,
  BudgetAllocation, TaskCompletionHistory, TaskReviewEvent, KnowledgeArticle,
  ProjectReview, AuditLog
} = require('../models/index');
const { transaction } = require('../services/transactions');
const { generateDraft } = require('../services/postProjectReviewStore');

const WORKSPACE_ID = '484cb5f0-3546-4e17-99d1-d47a25aadbe2';
const PROJECT_ID = 'sample_completed_payments_pilot_2026';
const ARTICLE_ID = 'kb_sample_completed_payments_pilot_2026';
const PROJECT_CODE = 'DEMO-PAY-01';
const completedAt = date => `${date}T16:00:00.000Z`;
const projectDescription = [
  'ILLUSTRATIVE COMPLETED PROJECT (demo data).',
  'Functional points: payment initiation and status tracking; merchant transaction dashboard; settlement reconciliation and business sign-off.',
  'Technical points: versioned API contract; idempotent gateway retries and status webhooks; audit events, failure-path tests, and rollback runbook.',
  'Future insight: allow more integration time, test reconciliation early, agree client inputs at kickoff, and rehearse rollback. See Knowledge Base: Sample payments pilot lessons for future projects.'
].join('\n');
const tasks = [
  ['Discovery and payment flow mapping', 'Other', 20, 22, '2026-06-03', '2026-06-11', 'u2'],
  ['API contract and sandbox setup', 'Integration', 32, 36, '2026-06-10', '2026-06-20', 'u3'],
  ['Gateway adapter and idempotent retries', 'Integration', 64, 88, '2026-06-19', '2026-07-24', 'u3'],
  ['Webhook and payment status callbacks', 'Integration', 36, 49, '2026-07-08', '2026-07-31', 'u3'],
  ['Reconciliation feed integration', 'Integration', 56, 76, '2026-07-22', '2026-08-19', 'u3'],
  ['Security controls and audit events', 'Backend API', 32, 38, '2026-07-20', '2026-08-10', 'u2'],
  ['Merchant status dashboard', 'Frontend UI', 40, 42, '2026-07-27', '2026-08-20', 'u3'],
  ['Failure path and regression testing', 'QA Testing', 48, 58, '2026-08-05', '2026-08-27', 'u3'],
  ['Business UAT and sign-off', 'QA Testing', 36, 43, '2026-08-19', '2026-09-01', 'u2'],
  ['Runbook, rollback rehearsal and handover', 'Documentation', 24, 26, '2026-08-27', '2026-09-04', 'u2']
];
const milestones = [
  ['API contract agreed', '2026-06-20', '2026-06-20'],
  ['Integration and reconciliation tested', '2026-08-19', '2026-08-22'],
  ['UAT and handover complete', '2026-08-28', '2026-09-04']
];
const articleContent = [
  'ILLUSTRATIVE SAMPLE — these figures are demo data, not a real client outcome.',
  '',
  'Reference project: DEMO-PAY-01, Sample: Digital Payments API Pilot.',
  'Completed: 4 September 2026, seven days after the sample baseline of 28 August.',
  'The ten sample tasks recorded 388 estimated hours and 478 actual hours (+23%).',
  '',
  'FUNCTIONAL SCOPE IN THE SAMPLE',
  '- Initiate a payment and show the customer its current status.',
  '- Let merchants see successful, pending, and failed transactions in a status dashboard.',
  '- Reconcile internal payment records with the provider settlement feed.',
  '- Complete business UAT and give operations a handover runbook.',
  '',
  'TECHNICAL IMPLEMENTATION POINTS',
  '- Agree a versioned API contract and test credentials before building the gateway adapter.',
  '- Use idempotency keys and bounded retries so duplicate requests do not create duplicate payments.',
  '- Verify webhook authenticity and map provider status callbacks to internal payment states.',
  '- Keep traceable audit events and correlation IDs for payment and reconciliation investigations.',
  '- Automate failure-path tests, settlement checks, monitoring, and a rollback rehearsal.',
  '',
  'What to do on the next similar project:',
  '1. Agree API contracts, error codes, and test credentials with the payment provider at kickoff.',
  '2. Add roughly 30–35% contingency to integration estimates until real team history is available; review the estimate after the first integration sprint.',
  '3. Test duplicate requests, retries, webhooks, and reconciliation with realistic failure cases before business UAT.',
  '4. Agree client input and approval dates early, and track them as dependencies with named owners.',
  '5. Keep at least one week of schedule buffer between integration completion and final handover.',
  '6. Rehearse rollback, monitoring, and reconciliation runbooks before launch.',
  '',
  'These are planning prompts derived from illustrative task records. Replace them with measured lessons from actual completed projects.'
].join('\n');

async function seed({ apply = false } = {}) {
  if (process.env.USE_LOCAL_DB !== 'true' || sequelize.getDialect() !== 'sqlite') {
    throw new Error('This sample may only be added to the explicitly enabled local SQLite database.');
  }
  await sequelize.authenticate();
  const workspace = await Workspace.findByPk(WORKSPACE_ID);
  if (!workspace || workspace.name !== 'Deloitte PMO Workspace' || workspace.status !== 'active') {
    throw new Error('The target Deloitte PMO Workspace was not found.');
  }
  for (const id of ['u1', 'u2', 'u3']) {
    const [user, member] = await Promise.all([
      User.findByPk(id),
      WorkspaceMember.findOne({ where: { workspace_id: WORKSPACE_ID, user_id: id, status: 'active' } })
    ]);
    if (!user || !member) throw new Error(`Sample team member ${id} is unavailable in the workspace.`);
  }
  const existing = await Project.findByPk(PROJECT_ID);
  const codeOwner = await Project.findOne({ where: { code: PROJECT_CODE } });
  if ((existing && existing.workspace_id !== WORKSPACE_ID) || (codeOwner && codeOwner.id !== PROJECT_ID)) {
    throw new Error('The sample project ID or code is already used by another project.');
  }
  const preview = { workspace: workspace.name, project: PROJECT_CODE, existing: !!existing, tasks: tasks.length, milestones: milestones.length, knowledgeArticle: ARTICLE_ID };
  if (!apply) return { ...preview, applied: false };

  await transaction(async tx => {
    const [project] = await Project.findOrCreate({ where: { id: PROJECT_ID }, defaults: {
      name: 'Sample: Digital Payments API Pilot', code: PROJECT_CODE, workspace_id: WORKSPACE_ID,
      description: projectDescription,
      status: 'Completed', health: 'On Track', priority: 'Medium', progress: 100,
      budget: 2000000, spent: 2160000, startDate: '2026-06-01', endDate: '2026-09-04',
      baselineStartDate: '2026-06-01', baselineEndDate: '2026-08-28',
      baseline_end_date: '2026-08-28', baselineCapturedAt: new Date('2026-06-01T09:00:00Z'),
      completed_at: new Date(completedAt('2026-09-04')),
      managerId: 'u2', pmoId: 'u1', teamIds: ['u1', 'u2', 'u3'],
      clientName: 'Example client (sample)', tags: ['sample-data', 'payments', 'retrospective']
    }, transaction: tx });
    if (project.description !== projectDescription) await project.update({ description: projectDescription }, { transaction: tx });
    await BudgetAllocation.findOrCreate({ where: { projectId: PROJECT_ID }, defaults: {
      id: `b_${PROJECT_ID}`, total: 2000000, spent: 2160000, monthlyBurn: 720000,
      monthsRemaining: 0, categories: { design: 180000, development: 1220000, qa: 420000, infrastructure: 180000, management: 160000 }
    }, transaction: tx });

    for (const [index, [title, type, estimate, actual, start, finish, assigneeId]] of tasks.entries()) {
      const id = `${PROJECT_ID}_task_${index + 1}`;
      const startedAt = `${start}T09:00:00.000Z`;
      const endedAt = completedAt(finish);
      await Task.findOrCreate({ where: { id }, defaults: {
        projectId: PROJECT_ID, title, description: 'Illustrative completed task for the sample payments pilot.',
        status: 'Completed', priority: 'Medium', assigneeId, deadline: finish,
        plannedStart: start, startedAt, completedAt: endedAt, progress: 100,
        estimatedHours: estimate, loggedHours: actual, remainingHours: 0,
        taskType: type, tags: ['sample-data', 'payments'], dependsOn: [],
        createdAt: new Date('2026-05-27T09:00:00Z')
      }, transaction: tx });
      await TaskCompletionHistory.findOrCreate({ where: { id: `h_${id}` }, defaults: {
        projectId: PROJECT_ID, title, taskType: type, complexity: 'Medium', priority: 'Medium',
        assigneeId, estimatedHours: estimate, loggedHours: actual, startedAt, completedAt: endedAt,
        status: 'Completed', progress: 100, tags: ['sample-data', 'payments']
      }, transaction: tx });
      await TaskReviewEvent.findOrCreate({ where: { id: `c7e00100-0000-4000-8000-${String(index + 1).padStart(12, '0')}` }, defaults: {
        task_id: id, project_id: PROJECT_ID, event_type: 'status', from_status: 'In Progress',
        to_status: 'Completed', occurred_at: new Date(endedAt)
      }, transaction: tx });
    }
    for (const [index, [title, planned, actual]] of milestones.entries()) {
      await Milestone.findOrCreate({ where: { id: `${PROJECT_ID}_milestone_${index + 1}` }, defaults: {
        projectId: PROJECT_ID, title, dueDate: actual, baselineDueDate: planned,
        status: 'Completed', completedAt: new Date(completedAt(actual)),
        completionEvidence: 'Illustrative milestone in sample completed project.', taskIds: []
      }, transaction: tx });
    }
    const [article] = await KnowledgeArticle.findOrCreate({ where: { id: ARTICLE_ID }, defaults: {
      workspace_id: WORKSPACE_ID, title: 'Sample payments pilot lessons for future projects',
      category: 'Retrospective', type: 'Post-Mortem',
      preview: 'Functional scope, technical design, and next-time lessons from a completed sample payments pilot.',
      content: articleContent, author: 'PMO sample data', tags: ['sample-data', PROJECT_CODE, 'payments', 'lessons learned'],
      views: 0, createdDate: '2026-10-13'
    }, transaction: tx });
    if (article.content !== articleContent || article.preview !== 'Functional scope, technical design, and next-time lessons from a completed sample payments pilot.') {
      await article.update({
        content: articleContent,
        preview: 'Functional scope, technical design, and next-time lessons from a completed sample payments pilot.'
      }, { transaction: tx });
    }
    if (!existing) await AuditLog.create({ id: `audit_${PROJECT_ID}`, timestamp: new Date().toISOString(),
      userId: 'pmo-sample-seed', actionType: 'SAMPLE_PROJECT_CREATED', entity: `Project (${PROJECT_ID})`,
      detail: 'Added an explicitly labelled completed sample project and retrospective to Deloitte PMO Workspace.'
    }, { transaction: tx });
  });

  const review = await generateDraft(PROJECT_ID, null, 'pmo-sample-seed');
  if (review && !review.pmo_comment) await ProjectReview.update({
    pmo_comment: 'Illustrative sample data. For the next payments integration, confirm provider contracts and client inputs at kickoff, increase integration planning allowance based on actual team history, test retries and reconciliation before UAT, and rehearse rollback.'
  }, { where: { id: review.id } });
  return { ...preview, applied: true, reviewStatus: review?.status || null, reviewCoverage: review?.coverage_grade || null };
}

if (require.main === module) seed({ apply: process.argv.includes('--apply') })
  .then(result => console.log(JSON.stringify(result)))
  .catch(error => { console.error(error.name, error.message); process.exitCode = 1; })
  .finally(() => sequelize.close());

module.exports = { seed };
