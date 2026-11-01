const { createHash } = require('crypto');
const { DataTypes, QueryTypes } = require('sequelize');
const VERSION = '20261104_outlook_intake_copies';

async function up(db, transaction = null) {
  const q = db.getQueryInterface();
  const tables = new Set((await q.showAllTables({ transaction })).map(value => String(value).replace(/^public\./, '')));
  if (!tables.has('outlook_intake_copies')) await q.createTable('outlook_intake_copies', {
    graphKey: { type: DataTypes.STRING(64), primaryKey: true },
    intakeId: { type: DataTypes.UUID, allowNull: false },
    mailbox: { type: DataTypes.STRING(255), allowNull: false },
    graphId: { type: DataTypes.TEXT, allowNull: false },
    active: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    createdAt: { type: DataTypes.DATE, allowNull: false },
    updatedAt: { type: DataTypes.DATE, allowNull: false }
  }, { transaction });
  await q.addIndex('outlook_intake_copies', ['intakeId', 'active'], { name: 'outlook_intake_copies_intake_idx', transaction })
    .catch(error => { if (!/already exists|duplicate/i.test(error.message)) throw error; });
  const rows = await db.query(`SELECT id, mailbox, ${q.quoteIdentifier('graphId')} FROM outlook_intake`, { type: QueryTypes.SELECT, transaction });
  for (const row of rows) {
    const graphKey = createHash('sha256').update(`${row.mailbox}\0${row.graphId}`).digest('hex');
    const found = await db.query(`SELECT ${q.quoteIdentifier('graphKey')} FROM outlook_intake_copies WHERE ${q.quoteIdentifier('graphKey')} = :graphKey`,
      { replacements: { graphKey }, type: QueryTypes.SELECT, transaction });
    if (!found.length) await q.bulkInsert('outlook_intake_copies', [{ graphKey, intakeId: row.id, mailbox: row.mailbox,
      graphId: row.graphId, active: true, createdAt: new Date(), updatedAt: new Date() }], { transaction });
  }
}

async function down(db, transaction = null) {
  await db.getQueryInterface().dropTable('outlook_intake_copies', { transaction });
}

module.exports = { VERSION, up, down };
