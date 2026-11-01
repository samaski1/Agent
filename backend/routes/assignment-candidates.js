const router = require('express').Router();
const { Op } = require('sequelize');
const { verifyToken } = require('../middleware/auth');
const { User, WorkspaceMember } = require('../models/index');
const { requireWorkspace, normRole } = require('../services/workspaceScope');

// Assignment identities are deliberately separate from the general directory.
router.get('/:workspaceId/assignment-candidates', verifyToken, async (req, res) => {
  try {
    const role = normRole(req.user.role);
    if (!['pmo', 'manager'].includes(role) || req.user.status !== 'active') {
      return res.status(404).json({ error: 'Workspace not found.' });
    }
    await requireWorkspace(req.user, req.params.workspaceId, true);
    const memberships = await WorkspaceMember.findAll({
      where: { workspace_id: req.params.workspaceId, status: 'active' }, attributes: ['user_id']
    });
    const users = await User.findAll({
      where: {
        id: { [Op.in]: memberships.map(member => member.user_id) },
        status: 'active', deleted_at: null, role: { [Op.in]: ['user', 'manager', 'pmo'] }
      },
      attributes: ['id', 'name', 'role', 'email', 'employee_id']
    });
    return res.json(users.map(user => ({
      id: user.id, name: user.name, role: user.role,
      email: user.email, employee_id: user.employee_id
    })).sort((a, b) => a.name.localeCompare(b.name) || String(a.employee_id || '').localeCompare(String(b.employee_id || '')) || a.id.localeCompare(b.id)));
  } catch (error) {
    return res.status(error.status === 403 ? 404 : error.status || 500).json({
      error: error.status ? 'Workspace not found.' : 'Unable to load assignment candidates.'
    });
  }
});

module.exports = router;
