const router = require('express').Router();
const { verifyToken } = require('../middleware/auth');
const leave = require('../services/leavePlanning');

router.use(verifyToken);
const run = handler => async (req, res) => {
  try { res.json(await handler(req)); }
  catch (error) {
    if (!error.status) console.error('[Leave Planning]', error);
    res.status(error.status || 500).json({ error: error.status ? error.message : 'Leave planning could not be completed.' });
  }
};

router.get('/', run(req => leave.monthPlan(req.user, req.query.workspaceId, req.query.month)));
router.get('/forecast', run(req => leave.forecast(req.user, req.query.workspaceId, req.query.month)));
router.get('/holidays', run(req => leave.listHolidays(req.user, req.query.workspaceId, req.query.month)));
router.post('/holidays', run(req => leave.saveHoliday(req.user, req.body.workspaceId, req.body.date, req.body.name)));
router.delete('/holidays/:id', run(req => leave.removeHoliday(req.user, req.query.workspaceId, req.params.id)));
router.post('/', run(req => leave.createRequest(req.user, req.body.workspaceId, req.body)));
router.post('/no-leave', run(req => leave.markNoLeave(req.user, req.body.workspaceId, req.body.month)));
router.patch('/:id', run(req => leave.updateRequest(req.user, req.body.workspaceId, req.params.id, req.body)));
router.post('/:id/decision', run(req => leave.decideRequest(req.user, req.body.workspaceId, req.params.id, req.body.decision, req.body.note)));
router.post('/:id/cancel', run(req => leave.cancelRequest(req.user, req.body.workspaceId, req.params.id)));

module.exports = router;
