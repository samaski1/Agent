const express = require('express');
const billing = require('../services/billing');
const allocations = require('../services/billingAllocations');
const budgetAlerts = require('../services/budgetAlerts');
const { verifyToken } = require('../middleware/auth');
const router = express.Router();
router.use(verifyToken);

const run = handler => async (req, res) => {
  try { res.json(await handler(req)); }
  catch (error) {
    if (!error.status) console.error('[Billing]', error);
    res.status(error.status || 500).json({ error: error.status ? error.message : 'Billing could not be completed.' });
  }
};
router.get('/my-allocations', run(req => allocations.listMine(req.user, req.query.workspaceId, req.query.month)));
router.get('/portfolio', run(req => billing.portfolio(req.user, req.query.workspaceId, req.query.month)));
router.post('/budget-alerts/check', run(req => budgetAlerts.check(req.user, req.body?.workspaceId, req.body?.month)));
router.get('/projects/:projectId', run(req => billing.summary(req.user, req.params.projectId, req.query.month)));
router.get('/projects/:projectId/expenditure', run(req => billing.expenditure(req.user, req.params.projectId, req.query.month)));
router.post('/projects/:projectId/expenditure', run(req => billing.postExpenditure(req.user, req.params.projectId, req.body)));
router.post('/projects/:projectId/expenditure/:id/reverse', run(req => billing.reverseExpenditure(req.user, req.params.projectId, req.params.id, req.body.reason)));
router.post('/projects/:projectId/documents/:id/finalize', run(req => billing.finalizeDocument(req.user, req.params.projectId, req.params.id, req.body)));
router.post('/projects/:projectId/documents/:id/payments', run(req => billing.recordPayment(req.user, req.params.projectId, req.params.id, req.body)));
router.post('/projects/:projectId/payments/:id/reverse', run(req => billing.reversePayment(req.user, req.params.projectId, req.params.id, req.body.reason)));
router.get('/projects/:projectId/allocations', run(req => allocations.list(req.user, req.params.projectId, req.query.month)));
router.put('/projects/:projectId/allocations/:userId', run(req => allocations.save(req.user, req.params.projectId, req.body.month, req.params.userId, req.body)));
router.post('/projects/:projectId/allocations/:userId/confirm', run(req => allocations.confirm(req.user, req.params.projectId, req.body.month, req.params.userId)));
router.post('/projects/:projectId/allocations/:userId/reopen', run(req => allocations.reopen(req.user, req.params.projectId, req.body.month, req.params.userId)));
router.delete('/projects/:projectId/allocations/:userId', run(req => allocations.remove(req.user, req.params.projectId, req.body?.month, req.params.userId)));
router.post('/projects/:projectId/terms', run(req => billing.saveTerms(req.user, req.params.projectId, req.body)));
router.post('/projects/:projectId/time/:entryId/approve', run(req => billing.approveTime(req.user, req.params.projectId, req.params.entryId)));
router.post('/projects/:projectId/time/:entryId/reopen', run(req => billing.revokeTime(req.user, req.params.projectId, req.params.entryId)));
router.post('/projects/:projectId/documents', run(req => billing.createDraft(req.user, req.params.projectId, req.body)));
module.exports = router;
