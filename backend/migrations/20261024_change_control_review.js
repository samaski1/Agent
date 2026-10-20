const { DataTypes } = require('sequelize');

const VERSION = '20261024_change_control_review';
const columns = {
  submittedById: { type: DataTypes.STRING, allowNull: true },
  reviewerId: { type: DataTypes.STRING, allowNull: true },
  reviewerRole: { type: DataTypes.STRING, allowNull: true },
  reviewHistory: { type: DataTypes.JSON, allowNull: false, defaultValue: [] },
  holdReason: { type: DataTypes.TEXT, allowNull: true },
  projectEndDateAtSubmission: { type: DataTypes.STRING, allowNull: true }
};

async function up(db, transaction = null) {
  const query = db.getQueryInterface();
  const present = await query.describeTable('change_requests', { transaction });
  for (const [name, definition] of Object.entries(columns)) {
    if (!present[name]) await query.addColumn('change_requests', name, definition, { transaction });
  }
}

async function down(db, transaction = null) {
  const query = db.getQueryInterface();
  const present = await query.describeTable('change_requests', { transaction });
  for (const name of Object.keys(columns).reverse()) {
    if (present[name]) await query.removeColumn('change_requests', name, { transaction });
  }
}

module.exports = { VERSION, up, down };
