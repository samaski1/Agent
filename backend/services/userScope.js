const { Op } = require('sequelize');
const { WorkspaceMember } = require('../models/index');
const { accessibleWorkspaceIds } = require('./workspaceScope');
async function visibleUserIds(user) {
  if (user.role === 'pmo') return null;
  const members = await WorkspaceMember.findAll({ where: { workspace_id: { [Op.in]: await accessibleWorkspaceIds(user) }, status: 'active' }, attributes: ['user_id'] });
  return [...new Set([user.id, ...members.map(member => member.user_id)])];
}
module.exports = { visibleUserIds };
