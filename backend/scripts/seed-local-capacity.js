// Fill missing weekly hours in the local demo snapshot. Preview by default.
// Existing capacity, availability, and leave values are never overwritten.
const { sequelize, Workspace, WorkspaceMember, User, AuditLog } = require('../models/index');
const { transaction } = require('../services/transactions');
const { randomUUID } = require('crypto');

const WORKSPACE_ID = '484cb5f0-3546-4e17-99d1-d47a25aadbe2';
const sampleHours = {
  u1: 20,  // PMO
  u2: 32,  // Manager
  u3: 40,
  u4: 40,
  u5: 8,   // Leadership
  u6: 40,
  u7: 32,  // Manager; existing unavailable flag remains in effect
  u8: 40,
  u_1790252099243_48p3: 40
};

async function seed({ apply = false } = {}) {
  if (process.env.USE_LOCAL_DB !== 'true' || sequelize.getDialect() !== 'sqlite') {
    throw new Error('This sample may only be added to the explicitly enabled local SQLite database.');
  }
  await sequelize.authenticate();
  const workspace = await Workspace.findByPk(WORKSPACE_ID);
  if (!workspace || workspace.name !== 'Deloitte PMO Workspace' || workspace.status !== 'active') {
    throw new Error('The target Deloitte PMO Workspace was not found.');
  }
  const members = await WorkspaceMember.findAll({ where: { workspace_id: WORKSPACE_ID, status: 'active' } });
  const memberIds = new Set(members.map(member => member.user_id));
  const users = await User.findAll({ where: { id: Object.keys(sampleHours) } });
  const updates = users.filter(user => memberIds.has(user.id) && user.weeklyCapacityHours == null)
    .map(user => ({ id: user.id, name: user.name, hours: sampleHours[user.id], available: user.available !== false }));
  const result = { workspace: workspace.name, missingCapacity: updates, applied: false };
  if (!apply || !updates.length) return result;

  await transaction(async tx => {
    for (const item of updates) {
      await User.update({ weeklyCapacityHours: item.hours }, {
        where: { id: item.id, weeklyCapacityHours: null }, transaction: tx
      });
    }
    await AuditLog.create({
      id: 'audit_' + randomUUID(), timestamp: new Date().toISOString(), userId: 'pmo-sample-seed',
      actionType: 'SAMPLE_CAPACITY_SEEDED', entity: `Workspace (${WORKSPACE_ID})`,
      detail: 'Filled missing global weekly capacity for local demo members: ' +
        updates.map(item => `${item.id}=${item.hours}h`).join(', ')
    }, { transaction: tx });
  });
  return { ...result, applied: true };
}

if (require.main === module) seed({ apply: process.argv.includes('--apply') })
  .then(result => console.log(JSON.stringify(result)))
  .catch(error => { console.error(error.name, error.message); process.exitCode = 1; })
  .finally(() => sequelize.close());

module.exports = { seed };
