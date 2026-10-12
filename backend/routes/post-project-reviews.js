const express = require('express');
const rateLimit = require('express-rate-limit');
const { randomUUID } = require('crypto');
const { transaction: withTransaction } = require('../services/transactions');
const { verifyToken, isAllowedRequestOrigin } = require('../middleware/auth');
const { Workspace, WorkspaceMember, Project, ProjectReview, ReviewRecommendation,
  RecommendationStatusLog, User } = require('../models/index');
const { analyzePostProjectReview } = require('../services/postProjectReview');
const { loadReviewInputs, generateDraft, serializeReview } = require('../services/postProjectReviewStore');
const { recordAudit } = require('../services/audit');

const router = express.Router();
router.use(verifyToken);
const error = (status, message) => Object.assign(new Error(message), { status });
const respond = handler => async (req, res) => {
  try { await handler(req, res); }
  catch (err) { if (!err.status) console.error('[Post-project review]', err); res.status(err.status || 500).json({ error: err.status ? err.message : 'Review could not be loaded.' }); }
};
const writeOrigin = (req, res, next) => isAllowedRequestOrigin(req.headers.origin) ? next() : res.status(403).json({ error: 'Forbidden: Invalid request origin.' });
const generateLimit = rateLimit({ windowMs: 3600000, limit: 5, standardHeaders: true, legacyHeaders: false,
  keyGenerator: req => `${req.params.wid}:${req.params.pid}` });
const cleanText = (value, min, max) => typeof value === 'string' && value.trim().length >= min && value.trim().length <= max &&
  !/[<>\x00-\x08\x0b\x0c\x0e-\x1f]/.test(value);
const dateOnly = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const currentDate = () => new Date().toISOString().slice(0, 10);

async function context(req, { write = false, projectId = req.params.pid } = {}) {
  const workspace = await Workspace.findByPk(req.params.wid);
  const project = projectId ? await Project.findByPk(projectId, { attributes: ['id','workspace_id','status','managerId',
    'startDate','baseline_end_date','completed_at','cancelled_at'] }) : null;
  if (!workspace || (projectId && (!project || project.workspace_id !== workspace.id))) throw error(404, 'Review not found.');
  const member = await WorkspaceMember.findOne({ where: { workspace_id: workspace.id, user_id: req.user.id, status: 'active' } });
  if (!member) throw error(404, 'Review not found.');
  const role = req.user.role;
  if (!['pmo','manager','leadership'].includes(role)) throw error(403, 'Review access is unavailable for this role.');
  if (workspace.status === 'archived') {
    if (role !== 'pmo') throw error(403, 'Archived reviews are available to PMO only.');
    if (write) throw error(403, 'Archived reviews are read-only.');
  }
  if (write && role === 'leadership') throw error(403, 'Leadership has read-only review access.');
  if (project && role === 'manager' && project.managerId !== req.user.id) throw error(403, 'Only the owning manager may access this review.');
  return { workspace, project, role };
}

async function versionReview(project, version, transaction = null) {
  const review = await ProjectReview.findOne({ where: { project_id: project.id, version: Number(version) }, transaction });
  if (!review) throw error(404, 'Review version not found.');
  return review;
}

async function changed(project, review) {
  const inputs = await loadReviewInputs(project);
  return analyzePostProjectReview(inputs).inputs_hash !== review.inputs_hash;
}

router.get('/:wid/reviews/owners', respond(async (req, res) => {
  const { role } = await context(req, { projectId: null });
  if (role === 'leadership') throw error(403, 'Only PMO and managers can choose owners.');
  const memberships = await WorkspaceMember.findAll({ where: { workspace_id: req.params.wid, status: 'active' }, attributes: ['user_id'] });
  const ids = memberships.map(member => member.user_id);
  const owners = ids.length ? await User.findAll({ where: { id: ids, status: 'active', role: ['manager','pmo'] }, attributes: ['id','name','role'], order: [['name','ASC']] }) : [];
  res.json(owners);
}));

router.get('/:wid/reviews/themes', respond(async (req, res) => {
  const { workspace, role } = await context(req, { projectId: null });
  const allowedProjects = role === 'manager' ? await Project.findAll({ where: { workspace_id: workspace.id, managerId: req.user.id }, attributes: ['id'] }) : null;
  const reviews = await ProjectReview.findAll({ where: { workspace_id: workspace.id, status: 'published',
    ...(allowedProjects ? { project_id: allowedProjects.map(project => project.id) } : {}) }, attributes: ['id','project_id'] });
  if (new Set(reviews.map(item => item.project_id)).size < 3) return res.json({ available: false });
  const byCategory = new Map();
  for (const review of reviews) {
    const recommendations = await ReviewRecommendation.findAll({ where: { review_id: review.id, removed_reason: null } });
    for (const item of recommendations) {
      const current = await RecommendationStatusLog.findOne({ where: { recommendation_id: item.id }, order: [['changed_at','DESC'],['id','DESC']] });
      if (!byCategory.has(item.category)) byCategory.set(item.category, { projects: new Set(), open_recommendations: 0, accepted_recommendations: 0 });
      const value = byCategory.get(item.category);
      value.projects.add(review.project_id);
      if (!current || current.status === 'proposed') value.open_recommendations++;
      if (current?.status === 'accepted') value.accepted_recommendations++;
    }
  }
  res.json({ available: true, categories: [...byCategory].sort(([a], [b]) => a.localeCompare(b)).map(([category, value]) => ({ category,
    projects_affected: value.projects.size, open_recommendations: value.open_recommendations, accepted_recommendations: value.accepted_recommendations })) });
}));

router.get('/:wid/reviews/summary', respond(async (req, res) => {
  const { workspace, role } = await context(req, { projectId: null });
  const projects = await Project.findAll({ where: { workspace_id: workspace.id, status: 'Completed',
    ...(role === 'manager' ? { managerId: req.user.id } : {}) }, attributes: ['id'] });
  const ids = projects.map(project => project.id);
  const reviews = ids.length ? await ProjectReview.findAll({ where: { project_id: ids,
    ...(role === 'leadership' ? { status: 'published' } : {}) }, attributes: ['project_id','status','version'],
    order: [['version','DESC']] }) : [];
  const latest = new Map();
  for (const review of reviews) if (!latest.has(review.project_id)) latest.set(review.project_id, review.status);
  res.json({ projects: ids.map(id => ({ project_id: id, status: latest.get(id) || null })) });
}));

router.get('/:wid/projects/:pid/review/versions', respond(async (req, res) => {
  const { project, role } = await context(req);
  const where = { project_id: project.id, ...(role === 'leadership' ? { status: 'published' } : {}) };
  const versions = await ProjectReview.findAll({ where, order: [['version','DESC']] });
  res.json(await Promise.all(versions.map(review => serializeReview(review, role))));
}));

router.get('/:wid/projects/:pid/review', respond(async (req, res) => {
  const { project, role } = await context(req);
  const review = await ProjectReview.findOne({ where: { project_id: project.id, ...(role === 'leadership' ? { status: 'published' } : {}) }, order: [['version','DESC']] });
  if (!review) throw error(404, 'Review not found.');
  const result = await serializeReview(review, role);
  result.changed_since_generation = await changed(project, review);
  res.json(result);
}));

router.post('/:wid/projects/:pid/review/generate', writeOrigin, generateLimit, respond(async (req, res) => {
  const { project, role } = await context(req, { write: true });
  if (!['pmo','manager'].includes(role)) throw error(403, 'Review generation is unavailable.');
  if (!['Completed','Cancelled'].includes(project.status)) throw error(409, 'Complete or cancel the project first.');
  const review = await generateDraft(project.id, req.user.id);
  if (!review) throw error(409, 'The project status changed.');
  res.json(await serializeReview(review, role));
}));

router.patch('/:wid/projects/:pid/review/:version/comment', writeOrigin, respond(async (req, res) => {
  const { project, role } = await context(req, { write: true });
  if (role !== 'pmo') throw error(403, 'PMO access required.');
  if (!cleanText(req.body.comment, 0, 1000)) throw error(400, 'Enter plain text of at most 1000 characters.');
  const review = await withTransaction(async transaction => {
    const current = await versionReview(project, req.params.version, transaction);
    if (!['draft','note'].includes(current.status)) throw error(409, 'Only a draft can be commented.');
    await current.update({ pmo_comment: req.body.comment.trim() || null }, { transaction });
    await recordAudit({ actor: req.user.id, user_id: req.user.id, event: 'project_review_comment',
      metadata: { review_id: current.id }, transaction, strict: true });
    return current;
  });
  res.json(await serializeReview(review, role));
}));

router.post('/:wid/projects/:pid/review/:version/recommendations/:rid/remove', writeOrigin, respond(async (req, res) => {
  const { project, role } = await context(req, { write: true });
  if (role !== 'pmo') throw error(403, 'PMO access required.');
  if (!cleanText(req.body.reason, 5, 300)) throw error(400, 'Enter a plain-text reason of 5 to 300 characters.');
  const review = await withTransaction(async transaction => {
    const current = await versionReview(project, req.params.version, transaction);
    if (!['draft','note'].includes(current.status)) throw error(409, 'Only draft recommendations may be removed.');
    const item = await ReviewRecommendation.findOne({ where: { id: req.params.rid, review_id: current.id }, transaction });
    if (!item) throw error(404, 'Recommendation not found.');
    if (item.removed_reason) throw error(409, 'Recommendation already removed.');
    await item.update({ removed_reason: req.body.reason.trim() }, { transaction });
    await recordAudit({ actor: req.user.id, user_id: req.user.id, event: 'project_review_recommendation_removed',
      metadata: { review_id: current.id, recommendation_id: item.id }, transaction, strict: true });
    return current;
  });
  res.json(await serializeReview(review, role));
}));

router.post('/:wid/projects/:pid/review/:version/publish', writeOrigin, respond(async (req, res) => {
  const { project, role } = await context(req, { write: true });
  if (role !== 'pmo') throw error(403, 'PMO access required.');
  const review = await withTransaction(async transaction => {
    await Project.findByPk(project.id, { transaction, lock: transaction.LOCK.UPDATE });
    const current = await versionReview(project, req.params.version, transaction);
    if (!['draft','note'].includes(current.status)) throw error(409, 'This review has already been published or superseded.');
    const prior = await ProjectReview.findAll({ where: { project_id: project.id, status: 'published' }, transaction });
    for (const item of prior) await item.update({ status: 'superseded' }, { transaction });
    await current.update({ status: 'published', published_by: req.user.id, published_at: new Date() }, { transaction });
    await recordAudit({ actor: req.user.id, user_id: req.user.id, event: 'project_review_published', metadata: { review_id: current.id }, transaction, strict: true });
    return current;
  });
  res.json(await serializeReview(review, role));
}));

const statusRouter = express.Router();
statusRouter.use(verifyToken);
statusRouter.post('/:rid/status', writeOrigin, respond(async (req, res) => {
  const item = await ReviewRecommendation.findByPk(req.params.rid);
  if (!item) throw error(404, 'Recommendation not found.');
  const review = await ProjectReview.findByPk(item.review_id);
  if (!review) throw error(404, 'Recommendation not found.');
  req.params.wid = review.workspace_id;
  const { role } = await context(req, { projectId: review.project_id, write: true });
  if (!['pmo','manager'].includes(role)) throw error(403, 'Status updates are unavailable.');
  if (review.status !== 'published' || item.removed_reason) throw error(409, 'Only published recommendations can change status.');
  const status = req.body.status;
  if (!['accepted','declined','done'].includes(status)) throw error(400, 'Choose accepted, declined or done.');
  const current = await RecommendationStatusLog.findOne({ where: { recommendation_id: item.id }, order: [['changed_at','DESC'],['id','DESC']] });
  if (status === 'accepted') {
    const owner = await User.findByPk(req.body.owner_id);
    const membership = owner && await WorkspaceMember.findOne({ where: { workspace_id: review.workspace_id, user_id: owner.id, status: 'active' } });
    const today = currentDate();
    const max = new Date(`${today}T00:00:00Z`); max.setUTCDate(max.getUTCDate() + 365);
    if (!owner || owner.status !== 'active' || !['pmo','manager'].includes(owner.role) || !membership ||
      !dateOnly(req.body.due_date) || req.body.due_date < today || req.body.due_date > max.toISOString().slice(0, 10)) {
      throw error(400, 'Select an active PMO or manager member and a due date within 365 days.');
    }
  }
  if (status === 'declined' && !cleanText(req.body.note, 5, 300)) throw error(400, 'Enter a plain-text reason of 5 to 300 characters.');
  if (status === 'done' && current?.status !== 'accepted') throw error(409, 'Accept the recommendation before marking it done.');
  await withTransaction(async transaction => {
    await RecommendationStatusLog.create({ id: randomUUID(), recommendation_id: item.id, status,
      owner_id: status === 'accepted' ? req.body.owner_id : status === 'done' ? current.owner_id : null,
      due_date: status === 'accepted' ? req.body.due_date : status === 'done' ? current.due_date : null,
      note: status === 'declined' ? req.body.note.trim() : cleanText(req.body.note, 0, 300) ? req.body.note.trim() || null : null,
      changed_by: req.user.id, changed_at: new Date() }, { transaction });
    await recordAudit({ actor: req.user.id, user_id: req.user.id, event: 'project_review_recommendation_status',
      metadata: { recommendation_id: item.id, status }, transaction, strict: true });
  });
  res.json({ status });
}));

module.exports = { router, statusRouter };
