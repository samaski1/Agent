const { Project } = require('../models/index');
const { stripFinancialFields } = require('./operationalSerialization');
const { normRole } = require('./workspaceScope');

async function visibleReport(report, user, workspaceId) {
  const value = report?.toJSON ? report.toJSON() : report;
  const role = normRole(user.role);
  if (role === 'leadership') return value;
  if (role !== 'manager') return stripFinancialFields(value);
  const owned = new Set((await Project.findAll({ where: { workspace_id: workspaceId, managerId: user.id }, attributes: ['id'] })).map(project => project.id));
  if (!value?.snapshot) return value;
  const projects = (value.snapshot.projects || []).map(project => owned.has(project.id) ? project : stripFinancialFields(project));
  const total = key => projects.filter(project => owned.has(project.id)).reduce((sum, project) => sum + Number(project[key] || 0), 0);
  return { ...value, snapshot: { ...value.snapshot, projects, totals: { ...value.snapshot.totals, budget: total('budget'), spent: total('spent') } } };
}

function reportForSenderAndRecipient(report, senderView, recipientView) {
  // The recipient may see no more than either party may see in the app.
  const senderProjects = new Map((senderView.snapshot?.projects || []).map(project => [project.id, project]));
  const projects = (recipientView.snapshot?.projects || []).map(project => {
    const senderProject = senderProjects.get(project.id);
    return senderProject && !Object.prototype.hasOwnProperty.call(senderProject, 'budget') ? stripFinancialFields(project) : project;
  });
  const senderHasTotals = Object.prototype.hasOwnProperty.call(senderView.snapshot?.totals || {}, 'budget');
  const totals = senderHasTotals ? recipientView.snapshot.totals : stripFinancialFields(recipientView.snapshot.totals);
  return { ...report, snapshot: { ...recipientView.snapshot, projects, totals } };
}

function renderReportPdf(report) {
  const PDFDocument = require('pdfkit');
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 48, size: 'A4', info: { Title: 'Weekly PMO Status' } });
    const chunks = [];
    doc.on('data', chunk => chunks.push(chunk));
    doc.on('error', reject);
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    const snapshot = report.snapshot || {};
    const line = (value, size = 10, color = '#243144') => {
      doc.fontSize(size).fillColor(color).text(String(value || ''), { paragraphGap: 5 });
    };
    const section = (title, items, format) => {
      doc.moveDown(0.6).font('Helvetica-Bold').fontSize(13).fillColor('#183153').text(title);
      doc.moveDown(0.3).font('Helvetica');
      if (!items?.length) return line('No items for this period.', 9, '#65758b');
      for (const item of items) line(format(item));
    };
    doc.font('Helvetica-Bold').fontSize(19).fillColor('#183153').text(`${snapshot.workspace?.name || 'Workspace'} | Weekly PMO Status`);
    doc.moveDown(0.3).font('Helvetica');
    line(`${report.periodStart} to ${report.periodEnd}  |  Approved ${report.signedOffAt ? new Date(report.signedOffAt).toISOString().slice(0, 10) : ''}`, 10, '#65758b');
    line(`${snapshot.totals?.projects || 0} projects  |  ${snapshot.totals?.overdueTasks || 0} overdue tasks  |  ${snapshot.totals?.openActions || 0} open actions`, 11);
    section('Projects', snapshot.projects, project => `${project.code || project.name}: ${project.health || 'Unrated'} | ${project.progress || 0}% complete | Forecast ${project.forecastFinish || 'not set'}`);
    section('Milestones', snapshot.milestones, item => `${item.title}: ${item.status || 'Open'} | Due ${item.dueDate || 'not set'}`);
    section('Risks', snapshot.risks, item => `${item.title}: ${item.mitigation || 'Mitigation pending'}`);
    section('Actions', snapshot.actions, item => `${item.title}: ${item.nextAction || 'Review required'}`);
    section('Decisions', snapshot.decisions, item => `${item.title}: ${item.status || 'Pending review'}`);
    if (report.reviewNote) { doc.moveDown(0.5); line(`Sign-off note: ${report.reviewNote}`); }
    doc.end();
  });
}

module.exports = { visibleReport, reportForSenderAndRecipient, renderReportPdf };
