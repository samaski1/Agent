const { QueryTypes } = require('sequelize');
const { Skill, TaskSkill, User } = require('../models/index');

const VERSION = '20261013_master_data_skills';
const SKILLS = [
  { id: 'bd29ecab-4e4d-4b52-8d6a-7ad2c182ef5d', name: 'master data governance' },
  { id: 'e87c7d2a-06be-4b47-960b-4a45d724aa02', name: 'master data management' }
];

async function up(db, transaction = null) {
  for (const skill of SKILLS) {
    await Skill.findOrCreate({ where: { name: skill.name }, defaults: skill, transaction });
  }
  if (db.getDialect() === 'postgres') {
    await db.query('INSERT INTO public.pmo_schema_migrations (version, applied_at) VALUES (:version, NOW()) ON CONFLICT (version) DO NOTHING', { replacements: { version: VERSION }, transaction });
  }
}

async function down(db, transaction = null) {
  const users = await User.findAll({ attributes: ['skills'], transaction });
  for (const skill of SKILLS) {
    const usedByUser = users.some(user => (Array.isArray(user.skills) ? user.skills : String(user.skills || '').split(','))
      .some(value => String(value).trim().toLowerCase() === skill.name));
    const usedByTask = await TaskSkill.count({ where: { skill_id: skill.id }, transaction });
    if (!usedByUser && !usedByTask) await Skill.destroy({ where: skill, transaction });
  }
  if (db.getDialect() === 'postgres') {
    await db.query('DELETE FROM public.pmo_schema_migrations WHERE version = :version', { replacements: { version: VERSION }, type: QueryTypes.DELETE, transaction });
  }
}

module.exports = { VERSION, SKILLS, up, down };
