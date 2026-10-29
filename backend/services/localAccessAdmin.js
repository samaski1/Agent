const { User } = require('../models/index');

const LOCAL_ADMIN_ID = 'u_access_admin';
const LOCAL_ADMIN_EMAIL = 'access.admin@deloitte.test';

function localAdminEnabled() {
  return process.env.NODE_ENV === 'development' && process.env.USE_LOCAL_DB === 'true' &&
    (process.env.DEV_LOGIN_ENABLED === 'true' || process.env.ENABLE_LOCAL_QUICK_LOGIN === 'true');
}

async function ensureLocalAccessAdmin() {
  if (!localAdminEnabled()) return false;

  const current = await User.findOne({ where: { role: 'access_admin', status: 'active', is_access_approver: true } });
  if (current) return false;

  const seedAdmin = await User.findByPk(LOCAL_ADMIN_ID);
  if (seedAdmin) {
    if (seedAdmin.role !== 'access_admin' || seedAdmin.status !== 'active') {
      throw new Error('The local access administrator account requires an owner review.');
    }
    await seedAdmin.update({ is_access_approver: true });
    return true;
  }

  try {
    await User.create({
      id: LOCAL_ADMIN_ID,
      name: 'Access Admin',
      email: LOCAL_ADMIN_EMAIL,
      password_hash: null,
      role: 'access_admin',
      status: 'active',
      is_access_approver: true,
      department: 'Access Administration',
      avatar: 'AA'
    });
    return true;
  } catch (error) {
    // Another local instance can create the account during the same startup.
    const created = await User.findOne({ where: { role: 'access_admin', status: 'active', is_access_approver: true } });
    if (created) return false;
    throw error;
  }
}

module.exports = { ensureLocalAccessAdmin, localAdminEnabled };
