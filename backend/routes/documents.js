const router = require('express').Router();
const { Document, DocumentVersion } = require('../models/index');
const { verifyToken } = require('../middleware/auth');
const { domainScope } = require('../services/workspaceScope');
const { saveDocument, deleteDocument } = require('../services/documentOperations');
router.use(verifyToken, domainScope('Document'));
const handle = fn => async (req, res) => {
  try { await fn(req, res); }
  catch (error) { res.status(error.status || 500).json({ error: error.status ? error.message : 'Document operation failed; no changes were saved.' }); }
};
router.get('/', handle(async (req, res) => res.json(await Document.findAll({ where: req.scopeWhere, include: [{ model: DocumentVersion, as: 'versions' }], order: [['createdAt','DESC']] }))));
router.post('/', handle(async (req, res) => res.status(201).json(await saveDocument(req.user, req.body))));
router.post('/:id/version', handle(async (req, res) => res.json(await saveDocument(req.user, req.body, req.params.id))));
router.delete('/:id', handle(async (req, res) => { await deleteDocument(req.params.id, req.user); res.json({ success: true }); }));
module.exports = router;
