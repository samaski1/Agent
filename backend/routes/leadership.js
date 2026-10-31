const router = require('express').Router();
const { verifyToken, requireRole } = require('../middleware/auth');
const { getBriefing } = require('../services/leadershipBriefing');

router.get('/briefing', verifyToken, requireRole('Leadership'), async (req, res) => {
  try { res.json(await getBriefing(req.user, req.query.workspaceId, req.query.month)); }
  catch (error) {
    if (!error.status || error.status >= 500) console.error('[Leadership briefing]', error);
    res.status(error.status || 500).json({ error: error.status ? error.message : 'Leadership briefing could not be loaded.' });
  }
});

module.exports = router;
