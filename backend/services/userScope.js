const { Op } = require('sequelize');
const { WorkspaceMember } = require('../models/index');
const { accessibleWorkspaceIds, requireWorkspace, normRole } = require('./workspaceScope');
async function visibleUserIds(user, workspaceId = null) {
  if (workspaceId) await requireWorkspace(user, workspaceId);
  if (normRole(user.role) === 'pmo' && !workspaceId) return null;
  const workspaceIds = workspaceId ? [workspaceId] : await accessibleWorkspaceIds(user);
  const members = await WorkspaceMember.findAll({ where: { workspace_id: { [Op.in]: workspaceIds }, status: 'active' }, attributes: ['user_id'] });
  return [...new Set([user.id, ...members.map(member => member.user_id)])];
}
module.exports = { visibleUserIds };
