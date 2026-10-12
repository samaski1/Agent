const { Op } = require('sequelize');
const { randomUUID } = require('crypto');
const { transaction: withTransaction } = require('./transactions');
const { analyzePostProjectReview } = require('./postProjectReview');
const { Project, Task, TaskReviewEvent, TimeEntry, Escalation, ChangeRequest, Dependency,
  ProjectReview, ReviewRecommendation, RecommendationStatusLog } = require('../models/index');
const { recordAudit } = require('./audit');

const plain = rows => rows.map(row => row.get ? row.get({ plain: true }) : row);
const currentTime = () => new Date();

async function comparisonRows(project, at, transaction) {
  const peers = await Project.findAll({ where: { workspace_id: project.workspace_id, id: { [Op.ne]: project.id }, status: 'Completed' },
    attributes: ['id', 'startDate', 'baseline_end_date', 'completed_at'], transaction });
  if (!peers.length) return [];
  const ids = peers.map(peer => peer.id);
  const tasks = await Task.findAll({ where: { projectId: ids }, attributes: ['id','projectId','startedAt','completedAt'], transaction });
  const events = await TaskReviewEvent.findAll({ where: { project_id: ids, occurred_at: { [Op.lte]: at } },
    attributes: ['project_id','task_id','event_type','to_status','occurred_at'], order: [['occurred_at','ASC']], transaction });
  const byProject = new Map();
  for (const task of tasks) {
    if (!byProject.has(task.projectId)) byProject.set(task.projectId, []);
    byProject.get(task.projectId).push(task);
  }
  const eventMap = new Map();
  for (const event of events) {
    if (!eventMap.has(event.project_id)) eventMap.set(event.project_id, []);
    eventMap.get(event.project_id).push(event);
  }
  return peers.map(peer => {
    const start = new Map();
    let blockedDays = 0;
    for (const event of eventMap.get(peer.id) || []) {
      if (event.event_type !== 'status') continue;
      if (event.to_status === 'Blocked') start.set(event.task_id, new Date(event.occurred_at).getTime());
      else if (start.has(event.task_id)) {
        blockedDays += Math.max(0, (new Date(event.occurred_at).getTime() - start.get(event.task_id)) / 86400000);
        start.delete(event.task_id);
      }
    }
    const peerTasks = byProject.get(peer.id) || [];
    let taskDays = 0;
    for (const task of peerTasks) {
      const from = task.startedAt && new Date(task.startedAt).getTime();
      const to = task.completedAt && new Date(task.completedAt).getTime();
      if (Number.isFinite(from) && Number.isFinite(to)) taskDays += Math.max(0, (to - from) / 86400000);
      if (start.has(task.id)) blockedDays += Math.max(0, ((Number.isFinite(to) ? Math.min(to, at.getTime()) : at.getTime()) - start.get(task.id)) / 86400000);
    }
    const baseline = peer.baseline_end_date && new Date(peer.baseline_end_date).getTime();
    const completed = peer.completed_at && new Date(peer.completed_at).getTime();
    return { scheduleDays: Number.isFinite(baseline) && Number.isFinite(completed) ? Math.round((completed - baseline) / 86400000) : null,
      blockedShare: taskDays > 0 && (eventMap.get(peer.id) || []).length ? blockedDays / taskDays : null };
  });
}

async function loadReviewInputs(project, at = currentTime(), transaction = null) {
  const taskRows = await Task.findAll({ where: { projectId: project.id }, attributes: ['id','status','task_type','taskType','estimatedHours','loggedHours',
    'createdAt','startedAt','completedAt','deadline','due_date','plannedStart','start_date'], transaction });
  const tasks = plain(taskRows);
  const ids = tasks.map(task => task.id);
  const [events, entries, escalations, changes, dependencies, comparisons] = await Promise.all([
    TaskReviewEvent.findAll({ where: { project_id: project.id, occurred_at: { [Op.lte]: at } },
      attributes: ['task_id','event_type','from_status','to_status','blocked_cause','occurred_at'], transaction }),
    ids.length ? TimeEntry.findAll({ where: { task_id: ids, created_at: { [Op.lte]: at } }, attributes: ['task_id','entry_date','hours','created_at'], transaction }) : [],
    Escalation.findAll({ where: { projectId: project.id }, attributes: ['id','level','raisedDate','resolvedAt','createdAt'], transaction }),
    ChangeRequest.findAll({ where: { projectId: project.id }, attributes: ['id','raisedDate','decisionDate','status','createdAt'], transaction }),
    ids.length ? Dependency.findAll({ where: { fromTaskId: ids }, attributes: ['fromTaskId','toTaskId','createdAt'], transaction }) : [],
    comparisonRows(project, at, transaction)
  ]);
  const deletedCount = new Set(plain(events).filter(event => event.event_type === 'deleted').map(event => event.task_id)).size;
  return { project: project.get ? project.get({ plain: true }) : project, tasks, deletedCount, statusHistory: plain(events), timeEntries: plain(entries),
    escalations: plain(escalations), changeRequests: plain(changes), dependencies: plain(dependencies), comparisons, at };
}

async function generateDraft(projectId, actorId = null, auditActor = actorId || 'system') {
  return withTransaction(async transaction => {
    const project = await Project.findByPk(projectId, { attributes: ['id','workspace_id','status','startDate','baseline_end_date','completed_at','cancelled_at'],
      transaction, lock: transaction.LOCK.UPDATE });
    if (!project || !['Completed','Cancelled'].includes(project.status)) return null;
    const at = currentTime();
    const report = analyzePostProjectReview(await loadReviewInputs(project, at, transaction));
    const latest = await ProjectReview.findOne({ where: { project_id: projectId }, order: [['version','DESC']], transaction });
    const sameCompletion = (latest?.completion_key ? new Date(latest.completion_key).getTime() : null) ===
      (report.completion_key ? new Date(report.completion_key).getTime() : null);
    if (latest && latest.inputs_hash === report.inputs_hash && sameCompletion) return latest;
    const review = await ProjectReview.create({ id: randomUUID(), workspace_id: project.workspace_id, project_id: projectId,
      version: (latest?.version || 0) + 1, completion_key: report.completion_key || null, status: report.status,
      method_version: report.method_version, inputs_hash: report.inputs_hash, coverage_grade: report.coverage_grade,
      coverage_value: report.coverage_value, summary_lines: report.summary_lines, findings: report.findings,
      data_notes: report.data_notes, went_well: report.went_well, estimate_accuracy: report.estimate_accuracy,
      generated_at: at, generated_by: actorId }, { transaction });
    for (const item of report.recommendations) await ReviewRecommendation.create({ id: randomUUID(), review_id: review.id,
      ...item, removed_reason: null }, { transaction });
    await recordAudit({ actor: auditActor, user_id: actorId, event: 'project_review_generated',
      metadata: { project_id: projectId, version: review.version }, transaction, strict: true });
    return review;
  });
}

async function serializeReview(review, role, transaction = null) {
  const result = review.get ? review.get({ plain: true }) : { ...review };
  const recommendations = await ReviewRecommendation.findAll({ where: { review_id: result.id }, order: [['finding_code','ASC']], transaction });
  result.recommendations = await Promise.all(recommendations.map(async item => {
    const row = item.get({ plain: true });
    const latest = await RecommendationStatusLog.findOne({ where: { recommendation_id: row.id }, order: [['changed_at','DESC'],['id','DESC']], transaction });
    row.current_status = latest?.status || 'proposed';
    row.owner_id = latest?.owner_id || null;
    row.due_date = latest?.due_date || null;
    if (role === 'leadership') {
      delete row.evidence_task_ids;
      delete row.removed_reason;
      delete row.owner_id;
    } else {
      const tasks = row.evidence_task_ids?.length ? await Task.findAll({ where: { id: row.evidence_task_ids.slice(0, 20) }, attributes: ['id','title'], transaction }) : [];
      row.evidence_tasks = plain(tasks).map(task => ({ id: task.id, title: task.title }));
    }
    return row;
  }));
  if (role === 'leadership') {
    result.findings = (result.findings || []).map(({ evidence_task_ids, ...finding }) => finding);
    result.recommendations = result.recommendations.filter(item => !item.removed_reason);
    delete result.generated_by;
    delete result.published_by;
    delete result.pmo_comment;
  }
  return result;
}

module.exports = { loadReviewInputs, generateDraft, serializeReview };
