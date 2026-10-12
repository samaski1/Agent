const { QueryTypes } = require('sequelize');
const { Skill, TaskSkill, User } = require('../models/index');
const catalog = require('../../shared/master-data-skills.json');

const VERSION = '20261014_master_data_capabilities';
const SKILLS = [...catalog.governance, ...catalog.management];
const BROAD_LABELS = ['master data governance', 'master data management'];

const userHasSkill = (users, name) => users.some(user =>
  (Array.isArray(user.skills) ? user.skills : String(user.skills || '').split(','))
    .some(value => String(value).trim().toLowerCase() === name)
);

async function removeUnused(name, users, transaction) {
  const skill = await Skill.findOne({ where: { name }, transaction });
  if (!skill || userHasSkill(users, name)) return;
  if (await TaskSkill.count({ where: { skill_id: skill.id }, transaction })) return;
  await skill.destroy({ transaction });
}

async function up(db, transaction = null) {
  for (const name of SKILLS) await Skill.findOrCreate({ where: { name }, defaults: { name }, transaction });
  const users = await User.findAll({ attributes: ['skills'], transaction });
  for (const name of BROAD_LABELS) await removeUnused(name, users, transaction);
  if (db.getDialect() === 'postgres') {
    await db.query('INSERT INTO public.pmo_schema_migrations (version, applied_at) VALUES (:version, NOW()) ON CONFLICT (version) DO NOTHING', { replacements: { version: VERSION }, transaction });
  }
}

async function down(db, transaction = null) {
  for (const name of BROAD_LABELS) await Skill.findOrCreate({ where: { name }, defaults: { name }, transaction });
  const users = await User.findAll({ attributes: ['skills'], transaction });
  for (const name of SKILLS) await removeUnused(name, users, transaction);
  if (db.getDialect() === 'postgres') {
    await db.query('DELETE FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: VERSION }, type: QueryTypes.DELETE, transaction });
  }
}

module.exports = { VERSION, SKILLS, up, down };
