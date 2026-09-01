const express = require('express');
const router = express.Router();
const { Document, DocumentVersion, AuditLog } = require('../models/index');
const { verifyToken } = require('../middleware/auth');

// GET all documents with their versions
router.get('/', verifyToken, async (req, res) => {
  try {
    const list = await Document.findAll({
      include: [{ model: DocumentVersion, as: 'versions' }],
      order: [['createdAt', 'DESC']]
    });
    res.json(list);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch documents.' });
  }
});

// POST create document and version 1
router.post('/', verifyToken, async (req, res) => {
  const { id, projectId, name, filePath, status, changeNote } = req.body;
  const docId = id || `doc_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
  const verId = `ver_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    // 1. Create Document
    const document = await Document.create({
      id: docId,
      projectId,
      name,
      filePath: filePath || `/uploads/${projectId}/${name}`,
      version: 1,
      status: status || 'Draft',
      uploadedBy: req.user.id
    });

    // 2. Create Document Version 1
    await DocumentVersion.create({
      id: verId,
      documentId: docId,
      version: 1,
      filePath: filePath || `/uploads/${projectId}/${name}`,
      uploadedBy: req.user.id,
      changeNote: changeNote || 'Initial Upload'
    });

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'ADD_DOCUMENT',
      entity: `Document (${docId})`,
      detail: `Uploaded document: "${name}" (v1) under project ${projectId}.`,
      ipAddress
    });

    // Fetch complete document with versions to return
    const completeDoc = await Document.findByPk(docId, {
      include: [{ model: DocumentVersion, as: 'versions' }]
    });

    res.status(201).json(completeDoc);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to upload document.' });
  }
});

// POST upload new version of a document
router.post('/:id/version', verifyToken, async (req, res) => {
  const docId = req.params.id;
  const { filePath, changeNote, status } = req.body;
  const verId = `ver_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const document = await Document.findByPk(docId);
    if (!document) return res.status(404).json({ error: 'Document not found.' });

    const newVersionNum = document.version + 1;

    // 1. Create the new DocumentVersion record
    await DocumentVersion.create({
      id: verId,
      documentId: docId,
      version: newVersionNum,
      filePath: filePath || `/uploads/${document.projectId}/v${newVersionNum}_${document.name}`,
      uploadedBy: req.user.id,
      changeNote: changeNote || `Updated to version ${newVersionNum}`
    });

    // 2. Update the main Document with the new active version details
    await document.update({
      version: newVersionNum,
      filePath: filePath || `/uploads/${document.projectId}/v${newVersionNum}_${document.name}`,
      status: status || document.status,
      uploadedBy: req.user.id
    });

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'ADD_DOCUMENT_VERSION',
      entity: `Document (${docId})`,
      detail: `Uploaded version ${newVersionNum} of document: "${document.name}".`,
      ipAddress
    });

    const completeDoc = await Document.findByPk(docId, {
      include: [{ model: DocumentVersion, as: 'versions' }]
    });

    res.json(completeDoc);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to upload new document version.' });
  }
});

// DELETE document and all versions
router.delete('/:id', verifyToken, async (req, res) => {
  const docId = req.params.id;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const document = await Document.findByPk(docId);
    if (!document) return res.status(404).json({ error: 'Document not found.' });

    const name = document.name;
    await document.destroy(); // Cascading delete will remove versions from DB due to index.js association rule

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'DELETE_DOCUMENT',
      entity: `Document (${docId})`,
      detail: `Deleted document: "${name}" and all of its version history.`,
      ipAddress
    });

    res.json({ success: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to delete document.' });
  }
});

module.exports = router;
