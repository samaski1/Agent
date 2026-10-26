const express = require('express');
const router = express.Router();
const { ActivityFeed, Project, WorkspaceMember, User, sequelize } = require('../models/index');
const { verifyToken } = require('../middleware/auth');
const { domainScope } = require('../services/workspaceScope');
const { notifyWorkflow } = require('../services/workflowNotifications');
const { Op } = require('sequelize');
router.use(verifyToken, domainScope('ActivityFeed'));

router.get('/', verifyToken, async (req, res) => {
  try {
    const feed = await ActivityFeed.findAll({ where: req.scopeWhere, order: [['createdAt', 'DESC']] });
    res.json(feed);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch activity feed.' });
  }
});

router.post('/', verifyToken, async (req, res) => {
  const { action, target, detail, projectId } = req.body;
  const actId = `act_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;

  try {
    if (typeof detail !== 'string' || !detail.trim() || detail.length > 4000) return res.status(400).json({ error: 'Enter an update of at most 4000 characters.' });
    const act = await sequelize.transaction(async transaction => {
      const record = await ActivityFeed.create({
      id: actId,
      userId: req.user.id,
      userName: req.user.name,
      action,
      target,
      detail,
      projectId,
      timestamp: new Date().toISOString()
      }, { transaction });
      if (detail.includes('@')) {
        const project = await Project.findByPk(projectId, { attributes: ['workspace_id'], transaction });
        const members = project && await WorkspaceMember.findAll({ where: { workspace_id: project.workspace_id, status: 'active' }, attributes: ['user_id'], transaction });
        const people = members?.length ? await User.findAll({ where: { id: { [Op.in]: members.map(item => item.user_id) }, status: 'active' }, attributes: ['id', 'name'], transaction }) : [];
        const names = new Map();
        for (const person of people) names.set(person.name.toLowerCase(), (names.get(person.name.toLowerCase()) || 0) + 1);
        const content = detail.toLowerCase();
        const mentioned = people.filter(person => {
          const name = person.name.toLowerCase();
          if (names.get(name) !== 1) return false;
          const end = content.indexOf('@' + name);
          return end >= 0 && (end + name.length + 1 === content.length || ' \n\t,.;!?'.includes(content[end + name.length + 1]));
        }).map(person => person.id);
        if (mentioned.length) await notifyWorkflow({ eventKey: `mention:${actId}`, type: 'collaboration', category: 'update',
          title: `${req.user.name} mentioned you`, message: detail.slice(0, 180), projectId, workspaceId: project.workspace_id,
          recipientIds: mentioned, sender: req.user, entityType: 'activity', entityId: actId,
          navigateTo: `/collaboration?projectId=${encodeURIComponent(projectId)}`, transaction });
      }
      return record;
    });
    res.status(201).json(act);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to create activity feed entry.' });
  }
});

module.exports = router;
