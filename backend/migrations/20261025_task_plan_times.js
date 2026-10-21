const { DataTypes } = require('sequelize');

const VERSION = '20261025_task_plan_times';
const columns = {
  plannedStartTime: { type: DataTypes.STRING(5), allowNull: true },
  plannedEndTime: { type: DataTypes.STRING(5), allowNull: true },
  plannedTimeZone: { type: DataTypes.STRING(64), allowNull: true }
};

async function up(db, transaction = null) {
  const query = db.getQueryInterface();
  const present = await query.describeTable('tasks', { transaction });
  for (const [name, definition] of Object.entries(columns)) {
    if (!present[name]) await query.addColumn('tasks', name, definition, { transaction });
  }
}

async function down(db, transaction = null) {
  const query = db.getQueryInterface();
  const present = await query.describeTable('tasks', { transaction });
  for (const name of Object.keys(columns).reverse()) {
    if (present[name]) await query.removeColumn('tasks', name, { transaction });
  }
}

module.exports = { VERSION, up, down };
