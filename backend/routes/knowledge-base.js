const express = require('express');
const router = express.Router();
const { KnowledgeArticle, AuditLog } = require('../models/index');
const { verifyToken } = require('../middleware/auth');

const { workspaceEntityScope } = require('../services/workspaceScope');
router.use(verifyToken, workspaceEntityScope('KnowledgeArticle'));
router.get('/', verifyToken, async (req, res) => {
  try {
    const articles = await KnowledgeArticle.findAll({ where: req.workspaceWhere, order: [['createdAt', 'DESC']] });
    res.json(articles);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch knowledge articles.' });
  }
});

router.post('/', verifyToken, async (req, res) => {
  const { id, title, category, type, preview, content, author, tags } = req.body;
  const kbId = id || `kb_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
  const ipAddress = req.ip || req.connection.remoteAddress;

  try {
    const article = await KnowledgeArticle.create({
      workspace_id: req.body.workspace_id,
      id: kbId,
      title,
      category,
      type: type || 'Guide',
      preview,
      content,
      author: author || req.user.name,
      tags: tags || [],
      views: 0,
      createdDate: new Date().toISOString().substring(0, 10)
    });

    await AuditLog.create({
      id: `audit_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      userId: req.user.id,
      actionType: 'ADD_KNOWLEDGE',
      entity: `KnowledgeArticle (${kbId})`,
      detail: `Created knowledge base article: "${title}".`,
      ipAddress
    });

    res.status(201).json(article);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to create article.' });
  }
});

module.exports = router;
