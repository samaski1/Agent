const { DataTypes } = require('sequelize');

const VERSION = '20261023_raid_resolution';
const columns = {
  risks: {
    resolutionNote: { type: DataTypes.TEXT, allowNull: true },
    resolvedAt: { type: DataTypes.DATE, allowNull: true }
  },
  assumptions: {
    resolvedAt: { type: DataTypes.DATE, allowNull: true }
  },
  issues: {
    resolutionNote: { type: DataTypes.TEXT, allowNull: true }
  },
  dependencies: {
    ownerId: { type: DataTypes.STRING, allowNull: true },
    resolutionNote: { type: DataTypes.TEXT, allowNull: true },
    resolvedAt: { type: DataTypes.DATE, allowNull: true }
  }
};

async function up(db, transaction = null) {
  const query = db.getQueryInterface();
  for (const [table, fields] of Object.entries(columns)) {
    const present = await query.describeTable(table, { transaction });
    for (const [name, definition] of Object.entries(fields)) {
      if (!present[name]) await query.addColumn(table, name, definition, { transaction });
    }
  }
}

async function down(db, transaction = null) {
  const query = db.getQueryInterface();
  for (const [table, fields] of Object.entries(columns)) {
    const present = await query.describeTable(table, { transaction });
    for (const name of Object.keys(fields).reverse()) {
      if (present[name]) await query.removeColumn(table, name, { transaction });
    }
  }
}

module.exports = { VERSION, up, down };
