const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const { Workspace, Project, ProjectReview, sequelize } = require('../models/index');
const { generateDraft } = require('../services/postProjectReviewStore');

async function main() {
  const args = process.argv.slice(2);
  const index = args.indexOf('--workspace');
  const workspaceId = index >= 0 ? args[index + 1] : null;
  if (!workspaceId || args.length !== 2) throw new Error('Usage: npm run generate-reviews -- --workspace <id>');
  const workspace = await Workspace.findByPk(workspaceId);
  if (!workspace) throw new Error('Workspace not found.');
  const projects = await Project.findAll({ where: { workspace_id: workspaceId, status: ['Completed','Cancelled'] }, attributes: ['id'] });
  let created = 0;
  let skipped = 0;
  let errors = 0;
  for (const project of projects) {
    if (await ProjectReview.count({ where: { project_id: project.id } })) { skipped++; continue; }
    try { if (await generateDraft(project.id, null, 'owner-cli')) created++; else skipped++; }
    catch { errors++; }
  }
  console.log(JSON.stringify({ created, skipped, errors }));
  if (errors) process.exitCode = 1;
}

main().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(() => sequelize.close());
