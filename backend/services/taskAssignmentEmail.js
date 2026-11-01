const { renderEmail, formatDate } = require('./emailTemplates');

function renderTaskAssignmentMessage({ name, title, projectName, deadline, priority, taskUrl, reminder = false }) {
  return renderEmail({
    eyebrow: reminder ? 'Task completion reminder' : 'Task assignment / Action required',
    headline: reminder ? 'Please complete your assigned task' : 'A new task has been assigned to you',
    name,
    intro: reminder
      ? 'The PMO has asked you to complete this task. Review its due date and update its status. If you are blocked, record the reason in Deloitte PMO.'
      : 'A task has been assigned to you. Review the details and keep its status updated as work progresses.',
    details: [
      { label: 'Assigned task', value: title || 'Task' },
      { label: 'Project', value: projectName || 'PMO project' },
      { label: 'Due date', value: formatDate(deadline) || 'Not set' },
      { label: 'Priority', value: priority || 'Not set' }
    ],
    actionUrl: taskUrl,
    actionLabel: reminder ? 'Open task and update status' : 'Open assigned task',
    reason: taskUrl
      ? 'This link opens the task in your PMO workspace.'
      : 'Open the PMO application on its configured computer, then go to Tasks & Sprints.',
    footer: reminder ? 'Sent by your PMO through Deloitte PMO.' : 'Automated assignment notice · Deloitte PMO'
  });
}

const renderTaskAssignmentEmail = details => renderTaskAssignmentMessage(details).html;
const renderTaskCompletionReminderEmail = details => renderTaskAssignmentMessage({ ...details, reminder: true }).html;
module.exports = { renderTaskAssignmentEmail, renderTaskCompletionReminderEmail, renderTaskAssignmentMessage };
