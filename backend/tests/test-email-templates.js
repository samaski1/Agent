const assert = require('node:assert/strict');
const { renderEmail } = require('../services/emailTemplates');
const { renderTaskAssignmentMessage } = require('../services/taskAssignmentEmail');
const { buildMime } = require('../services/outlookMime');
const { capturedMail } = require('./mailAssertions');
const { majorEvent, roleAllowsEvent } = require('../services/mailPolicy');

const email = renderEmail({ eyebrow: 'Status report ready', headline: 'Your status report is ready for review',
  name: 'Sachin <Maski>', intro: 'Review progress & risks.\nThen record your decision.',
  details: [{ label: 'Project', value: 'Data <Governance>' }, { label: 'Reporting period', value: '26 Oct – 1 Nov 2026' }],
  actionUrl: 'https://pmo.example.test/reports?workspaceId=w1', actionLabel: 'View status report' });
assert.match(email.html, /max-width:960px/);
assert.match(email.html, /max-width:640px/);
assert.match(email.html, /#86bc25/);
assert.match(email.html, /Sachin &lt;Maski&gt;/);
assert.match(email.html, /Data &lt;Governance&gt;/);
assert.match(email.html, /Review progress &amp; risks\.<br>Then record/);
assert.match(email.text, /Review progress & risks\.\nThen record/);
assert.match(email.text, /View status report: https:\/\/pmo\.example\.test\/reports\?workspaceId=w1/);

const task = renderTaskAssignmentMessage({ name: 'Team Member', title: 'Review data quality',
  projectName: 'MDG', deadline: '2026-11-05', priority: 'High', taskUrl: null });
assert.match(task.html, /Please|assigned to you/);
assert.doesNotMatch(task.html, /href=|localhost/);
assert.match(task.text, /Open the PMO application on its configured computer/);

const pdf = Buffer.from('%PDF-1.4\nTEST');
const mime = buildMime({ from: 'pmo@example.test', to: 'leader@example.test',
  subject: 'PMO report', ...email, pdf, filename: 'PMO_Status.pdf' });
const captured = capturedMail({ headers: { 'Content-Type': 'text/plain' }, body: mime });
assert.equal(captured.message.toRecipients[0].emailAddress.address, 'leader@example.test');
assert.equal(captured.message.subject, 'PMO report');
assert.match(captured.mime, /multipart\/alternative/);
assert.match(captured.mime, /multipart\/mixed/);
assert.match(captured.text, /Your status report is ready for review/);
assert.match(captured.message.body.content, /Data &lt;Governance&gt;/);
assert.equal(Buffer.from(captured.message.attachments[0].contentBytes, 'base64').toString(), pdf.toString());

const notice = (type, category = 'action', priority = 'Normal') => ({ recipientId: 'recipient', type, category, priority, title: 'Action needed' });
const project = { managerId: 'manager' };
assert.equal(majorEvent({ ...notice('task_update', 'update'), title: 'Progress changed' }), false);
assert.equal(majorEvent({ ...notice('task_due', 'action'), title: 'Task due today' }), true);
assert.equal(roleAllowsEvent(notice('task_reminder'), { id: 'member', role: 'user' }, project), true);
assert.equal(roleAllowsEvent(notice('task_reminder'), { id: 'legacy-member', role: 'Team Member' }, project), true);
assert.equal(roleAllowsEvent(notice('task_update'), { id: 'manager', role: 'manager' }, project), true);
assert.equal(roleAllowsEvent(notice('task_update'), { id: 'other', role: 'manager' }, project), false);
assert.equal(roleAllowsEvent(notice('pmo_follow_up'), { id: 'pmo', role: 'pmo' }, project), true);
assert.equal(roleAllowsEvent(notice('task_update'), { id: 'leader', role: 'leadership' }, project), false);
assert.equal(roleAllowsEvent(notice('escalation', 'action', 'Critical'), { id: 'leader', role: 'leadership' }, project), true);
assert.equal(roleAllowsEvent(notice('report'), { id: 'leader', role: 'leadership' }), true);
assert.equal(roleAllowsEvent(notice('report'), { id: 'member', role: 'user' }), false);
assert.equal(roleAllowsEvent(notice('account_request'), { id: 'admin', role: 'access_admin' }), true);
assert.equal(roleAllowsEvent(notice('task_update'), { id: 'admin', role: 'access_admin' }), false);
console.log('Email template, MIME and role policy checks passed.');
