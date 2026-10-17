const router = require('express').Router();
const multer = require('multer');
const { randomUUID } = require('crypto');
const { verifyToken } = require('../middleware/auth');
const { requireWorkspace } = require('../services/workspaceScope');
const { ExpensePolicy, ExpenseDelegation, User, WorkspaceMember } = require('../models/index');
const expenses = require('../services/expenses');

router.use(verifyToken);
const run = handler => async (req, res) => {
  try { await handler(req, res); }
  catch (error) {
    if (!error.status || error.status >= 500) console.error('[Expenses]', error);
    res.status(error.status || 500).json({ error: error.status ? error.message : 'Expense request failed.' });
  }
};
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 } }).single('file');

router.get('/eligible-projects', run(async (req, res) => res.json(await expenses.eligibleProjects(req.user))));
router.get('/my-claims', run(async (req, res) => res.json(await expenses.listClaims(req.user, false, req.query.workspaceId, req.query.page, req.query.status))));
router.get('/approval-queue', run(async (req, res) => res.json(await expenses.listClaims(req.user, true, req.query.workspaceId, req.query.page, req.query.status))));
router.get('/budget-summary', run(async (req, res) => res.json(await expenses.budgetSummary(req.user, req.query.workspaceId))));
router.get('/delegations/mine', run(async (req, res) => {
  if (String(req.user.role).toLowerCase() !== 'pmo') return res.json([]);
  const now = new Date();
  const rows = await ExpenseDelegation.findAll({ where: { delegateId: req.user.id, active: true } });
  res.json(rows.filter(row => row.startsAt <= now && row.endsAt >= now).map(row => ({ workspaceId: row.workspaceId, endsAt: row.endsAt })));
}));
router.get('/policy/:workspaceId', run(async (req, res) => {
  await requireWorkspace(req.user, req.params.workspaceId);
  res.json(await expenses.policyFor(req.params.workspaceId));
}));
router.put('/policy/:workspaceId', run(async (req, res) => {
  if (String(req.user.role).toLowerCase() !== 'pmo') return res.status(403).json({ error: 'Only PMO can set workspace expense policy.' });
  await requireWorkspace(req.user, req.params.workspaceId);
  const fields = ['categoryCapsPaise', 'receiptThresholdPaise', 'lateDays', 'reminderHours', 'escalationHours'];
  if (Object.keys(req.body).some(key => !fields.includes(key))) return res.status(400).json({ error: 'Unsupported policy field.' });
  const updates = {};
  for (const field of fields.filter(key => key !== 'categoryCapsPaise')) if (req.body[field] !== undefined) {
    if (!Number.isSafeInteger(Number(req.body[field])) || Number(req.body[field]) < 0) return res.status(400).json({ error: 'Policy values must be nonnegative integers.' });
    updates[field] = Number(req.body[field]);
  }
  if ((updates.reminderHours !== undefined && updates.reminderHours < 1) ||
      (updates.escalationHours !== undefined && updates.escalationHours < 1)) return res.status(400).json({ error: 'Reminder and escalation hours must be at least one.' });
  if (req.body.categoryCapsPaise !== undefined) {
    const caps = req.body.categoryCapsPaise;
    if (!caps || Array.isArray(caps) || typeof caps !== 'object' || Object.entries(caps).some(([key, value]) => !expenses.CATEGORIES.has(key) || !Number.isSafeInteger(Number(value)) || Number(value) < 0)) return res.status(400).json({ error: 'Invalid category caps.' });
    updates.categoryCapsPaise = caps;
  }
  const current = await ExpensePolicy.findByPk(req.params.workspaceId);
  if ((updates.escalationHours ?? current?.escalationHours ?? 96) <= (updates.reminderHours ?? current?.reminderHours ?? 48)) return res.status(400).json({ error: 'Escalation must happen after the reminder.' });
  const [policy] = await ExpensePolicy.findOrCreate({ where: { workspaceId: req.params.workspaceId }, defaults: updates });
  if (!policy.isNewRecord) await policy.update(updates);
  res.json(policy);
}));
router.put('/budget/:projectId', run(async (req, res) => res.json(await expenses.setBudget(req.params.projectId, req.user, req.body.limit))));
router.post('/delegations', run(async (req, res) => {
  if (String(req.user.role).toLowerCase() !== 'leadership') return res.status(403).json({ error: 'Only Leadership can delegate approval.' });
  await requireWorkspace(req.user, req.body.workspaceId);
  const delegate = await User.findByPk(req.body.delegateId);
  const member = delegate && await WorkspaceMember.findOne({ where: { workspace_id: req.body.workspaceId, user_id: delegate.id, status: 'active' } });
  if (!member || String(delegate.role).toLowerCase() !== 'pmo' || delegate.status !== 'active') return res.status(400).json({ error: 'Choose an active PMO member of this workspace.' });
  const startsAt = new Date(req.body.startsAt);
  const endsAt = new Date(req.body.endsAt);
  if (!Number.isFinite(startsAt.getTime()) || !Number.isFinite(endsAt.getTime()) || endsAt <= startsAt || endsAt <= new Date()) return res.status(400).json({ error: 'Choose a valid future delegation period.' });
  const record = await ExpenseDelegation.create({ id: randomUUID(), workspaceId: req.body.workspaceId,
    executiveId: req.user.id, delegateId: delegate.id, startsAt, endsAt, active: true });
  res.status(201).json(record);
}));
router.post('/', run(async (req, res) => res.status(201).json(await expenses.createDraft(req.user, req.body))));
router.get('/:id', run(async (req, res) => res.json(await expenses.detail(req.params.id, req.user))));
router.patch('/:id', run(async (req, res) => res.json(await expenses.editClaim(req.params.id, req.user, req.body))));
router.post('/:id/submit', run(async (req, res) => res.json(await expenses.submitClaim(req.params.id, req.user))));
router.patch('/:id/resubmit', run(async (req, res) => res.json(await expenses.submitClaim(req.params.id, req.user))));
router.post('/:id/receipt', (req, res, next) => upload(req, res, error => {
  if (error) return res.status(400).json({ error: error.code === 'LIMIT_FILE_SIZE' ? 'Receipt must be under 10 MB.' : 'Invalid receipt upload.' });
  next();
}), run(async (req, res) => res.status(201).json(await expenses.addReceipt(req.params.id, req.user, req.file))));
router.get('/:id/receipt', run(async (req, res) => {
  const receipt = await expenses.getReceipt(req.params.id, req.user);
  res.setHeader('Content-Disposition', `attachment; filename="${receipt.id}.${receipt.mimeType === 'application/pdf' ? 'pdf' : receipt.mimeType === 'image/png' ? 'png' : 'jpg'}"`);
  res.type(receipt.mimeType).send(receipt.content);
}));
for (const [path, action] of [['approve', 'approve'], ['reject', 'reject'], ['request-info', 'request-info'], ['verify', 'verify']]) {
  router.post(`/:id/${path}`, run(async (req, res) => {
    const result = await expenses.decide(req.params.id, req.user, action, req.body.version, req.body.comment);
    res.status(result.rerouted ? 409 : 200).json(result.rerouted
      ? { error: 'Claimant role or project ownership changed. Routed to Leadership.', claim: result.claim }
      : result.claim);
  }));
}

module.exports = router;
