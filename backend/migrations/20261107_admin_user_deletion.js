const { DataTypes } = require('sequelize');

const VERSION = '20261107_admin_user_deletion';

async function up(db, transaction = null) {
  const query = db.getQueryInterface();
  const columns = await query.describeTable('users', { transaction });
  if (!columns.deleted_at) {
    await query.addColumn('users', 'deleted_at', { type: DataTypes.DATE, allowNull: true }, { transaction });
  }
}

// Deleted accounts retain a tombstone for project history and verified ID non-reuse.
async function down() {}

module.exports = { VERSION, up, down };
