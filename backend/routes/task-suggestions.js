const express = require('express');
const { spawn } = require('node:child_process');
const path = require('node:path');
const { Op } = require('sequelize');
const { verifyToken } = require('../middleware/auth');
const { Workspace, WorkspaceMember, Project, Task, User, Skill, TaskType, TaskSkill, TimeEntry, OrgLeave, OrgLeaveImport, TaskSuggestion, TaskCompletionHistory } = require('../models/index');
const { forecastV1 } = require('../services/forecastV1');
const { forecastSampleInput } = require('../services/forecastSample');
const { availabilityFractions } = require('../services/leavePlanning');
const ROLE_LABELS = require('../../shared/role-labels.json');

const router = express.Router();
const dateOk = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
const median = values => { const sorted = values.filter(value => Number.isFinite(value) && value > 0).sort((a, b) => a - b); return sorted.length ? (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2 : null; };
const normalizeSkills = value => [...new Set((Array.isArray(value) ? value : String(value || '').split(',')).flatMap(item => String(item).split(',').map(name => name.trim().toLowerCase())).filter(Boolean))];
const roleLabel = role => ROLE_LABELS[role];
const isOpen = status => ['To Do', 'In Progress', 'Review', 'Blocked'].includes(status);
const weekdays = (start, due) => {
  let count = 0;
  for (let cursor = Date.parse(start + 'T00:00:00Z'); cursor <= Date.parse(due + 'T00:00:00Z'); cursor += 86400000) {
    const day = new Date(cursor).getUTCDay();
    if (day > 0 && day < 6) count++;
  }
  return count;
};
const overlapDays = (start, due, from, to) => {
  if (!dateOk(start) || !dateOk(due) || due < start) return 0;
  const overlapStart = start > from ? start : from;
  const overlapEnd = due < to ? due : to;
  return overlapEnd < overlapStart ? 0 : (Date.parse(overlapEnd + 'T00:00:00Z') - Date.parse(overlapStart + 'T00:00:00Z')) / 86400000 + 1;
};
const finiteHours = value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value)) && Number(value) > 0 ? Number(value) : null;
const typeMatches = (historyType, code) => {
  const aliases = { backend_api: ['backend_api', 'backend', 'api'], frontend_ui: ['frontend_ui', 'frontend', 'ui'], qa_testing: ['qa_testing', 'testing', 'qa'], data_migration: ['data_migration', 'database'], integration: ['integration', 'devops'], documentation: ['documentation'] };
  return (aliases[code] || [code]).includes(String(historyType || '').toLowerCase());
};

function runPredictor(payload) {
  return new Promise(resolve => {
    let done = false, output = '';
    const child = spawn(process.env.PYTHON_BIN || 'python', [path.join(__dirname, '..', 'predictor.py')], { stdio: ['pipe', 'pipe', 'ignore'] });
    const finish = result => { if (done) return; done = true; clearTimeout(timer); child.kill(); resolve(result); };
    const timer = setTimeout(() => finish(null), 2000);
    child.on('error', () => finish(null));
    child.stdin.on('error', () => finish(null));
    child.stdout.on('data', chunk => { output += chunk; if (output.length > 100000) finish(null); });
    child.on('close', code => {
      if (code !== 0) return finish(null);
      try { const result = JSON.parse(output); finish(finiteHours(result.predictedHours)); }
      catch (_) { finish(null); }
    });
    child.stdin.end(JSON.stringify(payload));
  });
}

router.post('/:workspaceId/task-suggestions', verifyToken, async (req, res) => {
  try {
    const workspace = await Workspace.findByPk(req.params.workspaceId);
    if (!workspace || workspace.status !== 'active') return res.status(404).json({ error: 'Workspace not found.' });
    if (!['manager', 'pmo'].includes(req.user.role) || req.user.status !== 'active') return res.status(403).json({ error: 'Suggestions require Manager or PMO access.' });
    if (req.user.role === 'manager') {
      const member = await WorkspaceMember.findOne({ where: { workspace_id: workspace.id, user_id: req.user.id, status: 'active' } });
      if (!member) return res.status(404).json({ error: 'Workspace not found.' });
      if (workspace.created_by !== req.user.id) return res.status(403).json({ error: 'Managers may suggest only in workspaces they own.' });
    }
    const draft = req.body || {};
    const project = await Project.findByPk(draft.project_id);
    if (!project || project.workspace_id !== workspace.id) return res.status(400).json({ error: 'Project must belong to this workspace.' });
    const taskType = await TaskType.findOne({ where: { code: draft.task_type, active: true } });
    if (!taskType) return res.status(400).json({ error: 'Choose an active task type.' });
    if (draft.required_skill_ids != null && (!Array.isArray(draft.required_skill_ids) || draft.required_skill_ids.length > 30 || draft.required_skill_ids.some(id => typeof id !== 'string'))) return res.status(400).json({ error: 'Choose up to 30 required skills.' });
    if (!['Low', 'Medium', 'High'].includes(draft.complexity) || !['Low', 'Medium', 'High', 'Critical'].includes(draft.priority)) return res.status(400).json({ error: 'Choose valid complexity and priority.' });
    const required = [...new Set([draft.primary_skill_id, ...(Array.isArray(draft.required_skill_ids) ? draft.required_skill_ids : [])].filter(Boolean))];
    const skills = await Skill.findAll({ where: { id: required } });
    if (!draft.primary_skill_id || skills.length !== required.length) return res.status(400).json({ error: 'Choose valid required skills.' });
    const start = draft.start_date, due = draft.due_date;
    if ((start && !dateOk(start)) || (due && !dateOk(due)) || (start && due && due < start)) return res.status(400).json({ error: 'Enter a valid task window.' });
    if (draft.estimated_hours != null && draft.estimated_hours !== '' && (!finiteHours(draft.estimated_hours) || Number(draft.estimated_hours) > 500)) return res.status(400).json({ error: 'Estimated hours must be greater than zero and at most 500.' });
    const requestedAt = new Date();
    const activeMembers = await WorkspaceMember.findAll({ where: { workspace_id: workspace.id, status: 'active' } });
    const members = await User.findAll({ where: { id: activeMembers.map(item => item.user_id), status: 'active', role: { [Op.in]: ['user', 'manager', 'pmo'] } } });
    const requiredNames = skills.map(skill => skill.name);
    const qualified = members.filter(user => requiredNames.every(name => normalizeSkills(user.skills).includes(name))).sort((a, b) => String(a.id).localeCompare(String(b.id)));
    const unqualifiedCount = members.length - qualified.length;
    const projects = await Project.findAll({ where: { workspace_id: workspace.id } });
    const tasks = await Task.findAll({ where: { projectId: projects.map(item => item.id) } });
    const taskSkills = await TaskSkill.findAll({ where: { task_id: tasks.map(item => item.id) } });
    const history = await TaskCompletionHistory.findAll({ where: { projectId: projects.map(item => item.id) } });
    const teamActuals = history.filter(item => typeMatches(item.taskType, draft.task_type)).map(item => Number(item.loggedHours));
    const teamMedian = median(teamActuals);
    const imports = await OrgLeaveImport.findAll({ where: { imported_at: { [Op.lte]: requestedAt } }, order: [['imported_at', 'DESC']], limit: 1 });
    const leaveStatus = !imports.length ? 'unknown' : requestedAt - new Date(imports[0].imported_at) > 86400000 ? 'stale' : 'current';
    const leaveRows = await OrgLeave.findAll({ where: { imported_at: { [Op.lte]: requestedAt } } });
    const datesMissing = !start || !due;
    const leaveHorizonEnd = new Date(requestedAt.getTime() + 120 * 86400000).toISOString().slice(0, 10);
    const appLeave = await availabilityFractions(workspace.id, requestedAt.toISOString().slice(0, 10), leaveHorizonEnd);
    const leaveFractions = [...appLeave].flatMap(([userId, dates]) => Object.entries(dates).map(([date, fraction]) => ({ user_id: userId, date, fraction })));
    const ranked = qualified.slice(0, 20).map(user => {
      const personTasks = tasks.filter(task => task.assigneeId === user.id && isOpen(task.status));
      let currentLoad = 0, committed = 0, unknownHours = 0;
      for (const task of personTasks) {
        const amount = finiteHours(task.estimatedHours) ?? teamMedian;
        if (amount === null) unknownHours++;
        else currentLoad += amount;
      }
      if (!datesMissing) for (const task of personTasks) {
        const amount = finiteHours(task.estimatedHours) ?? teamMedian;
        if (amount === null) continue;
        const taskStart = task.start_date || task.plannedStart, taskDue = task.due_date || task.deadline;
        if (!dateOk(taskStart) || !dateOk(taskDue) || taskDue < taskStart) { unknownHours++; continue; }
        const overlap = overlapDays(taskStart, taskDue, start, due);
        const full = overlapDays(taskStart, taskDue, taskStart, taskDue);
        committed += full ? amount * overlap / full : 0;
      }
      let capacity = datesMissing ? null : weekdays(start, due) * 8;
      if (!datesMissing && leaveStatus !== 'unknown') {
        let leaveDays = 0;
        for (let cursor = Date.parse(start + 'T00:00:00Z'); cursor <= Date.parse(due + 'T00:00:00Z'); cursor += 86400000) {
          const day = new Date(cursor).toISOString().slice(0, 10);
          const weekday = new Date(cursor).getUTCDay();
          if (weekday > 0 && weekday < 6) leaveDays += Number(appLeave.get(user.id)?.[day] || 0);
        }
        capacity = Math.max(0, capacity - leaveDays * 8);
      } else if (leaveStatus === 'unknown') capacity = null;
      const assignments30 = tasks.filter(task => task.assigneeId === user.id && task.createdAt && requestedAt - new Date(task.createdAt) <= 30 * 86400000).length;
      const loadPercentage = unknownHours ? Infinity : datesMissing || capacity === null ? currentLoad / 40 : capacity > 0 ? committed / capacity : Infinity;
      return { user, committed, capacity, currentLoad, loadPercentage, assignments30, unknownHours };
    }).sort((a, b) => a.loadPercentage - b.loadPercentage || a.assignments30 - b.assignments30 || String(a.user.id).localeCompare(String(b.user.id)));
    const top = ranked.slice(0, 5);
    let offline = false;
    const cards = await Promise.all(top.map(async (item, index) => {
      const similar = history.filter(row => typeMatches(row.taskType, draft.task_type) && row.assigneeId === item.user.id);
      const confidence = similar.length >= 10 ? 'high' : similar.length >= 3 ? 'medium' : 'low';
      const predictorResult = await runPredictor({ task: { taskType: similar[0]?.taskType || draft.task_type, complexity: draft.complexity, priority: ({ Critical: 1, High: 2, Medium: 3, Low: 4 })[draft.priority] || 3, assigneeId: item.user.id }, history: history.map(row => row.toJSON()), users: [item.user.toJSON()] });
      const predicted = similar.some(row => finiteHours(row.loggedHours) !== null) ? predictorResult : null;
      const fallback = predicted === null;
      if (predictorResult === null) offline = true;
      const estimate = predicted ?? teamMedian;
      const reasons = [`Holds all required skills: ${requiredNames.join(', ')}`];
      if (!similar.length) reasons.push('No similar completed work yet; based on listed skills.');
      if (!datesMissing && item.capacity !== null && item.unknownHours === 0) reasons.push(item.committed > item.capacity ? `Over capacity by ${(item.committed - item.capacity).toFixed(1)} h in this window` : `Free ${(item.capacity - item.committed).toFixed(1)} h of ${item.capacity.toFixed(1)} h in this window`);
      if (estimate !== null) reasons.push(fallback ? `Model estimate ${estimate.toFixed(1)} h (team average, low confidence)` : `Model estimate ${estimate.toFixed(1)} h (${confidence} confidence)`);
      if (leaveStatus === 'stale') reasons.push(`Leave data last synced ${new Date(imports[0].imported_at).toISOString().slice(0, 10)}`);
      const card = { id: item.user.id, name: item.user.name, role: roleLabel(item.user.role), employee_id: item.user.employee_id, email: item.user.email, reasons, model_estimate_hours: estimate, confidence: fallback ? 'low' : confidence, estimate_source: fallback ? 'team average' : 'model' };
      if (req.user.role === 'pmo') card.details = { load_percentage: Number.isFinite(item.loadPercentage) ? item.loadPercentage : null, committed_hours: item.unknownHours ? null : item.committed, capacity_hours: item.capacity, unknown_task_hours: item.unknownHours, assignments_30_days: item.assignments30 };
      return card;
    }));
    const allMembers = members.sort((a, b) => a.name.localeCompare(b.name) || String(a.employee_id || '').localeCompare(String(b.employee_id || '')) || a.id.localeCompare(b.id)).map(user => ({ id: user.id, name: user.name, role: roleLabel(user.role), employee_id: user.employee_id, email: user.email }));
    let forecast = null;
    if (!datesMissing) {
      const allSkills = await Skill.findAll();
      const timeEntries = await TimeEntry.findAll({ where: { workspace_id: workspace.id } });
      const forecastInput = { as_of: requestedAt, timezone: workspace.timezone || 'Asia/Kolkata', start_date: start, due_date: due, primary_skill_id: draft.primary_skill_id, projects: projects.map(item => item.toJSON()), tasks: tasks.map(item => item.toJSON()), task_skills: taskSkills.map(item => item.toJSON()), time_entries: timeEntries.map(item => item.toJSON()), members: activeMembers.map(item => item.toJSON()), users: members.map(item => item.toJSON()), skills: allSkills.map(item => item.toJSON()), org_leave: leaveRows.map(item => item.toJSON()), leave_fraction: leaveFractions, org_leave_imports: imports.map(item => item.toJSON()) };
      const liveForecast = forecastV1(forecastInput);
      const sampleData = liveForecast.weeks.some(week => week.status === 'Not shown');
      const displayInput = sampleData ? forecastSampleInput(forecastInput, skills.find(skill => skill.id === draft.primary_skill_id).name) : forecastInput;
      const currentForecast = sampleData ? forecastV1(displayInput) : liveForecast;
      const addedForecast = forecastV1({ ...displayInput, draft: { primary_skill_id: draft.primary_skill_id, start_date: start, due_date: due, estimated_hours: draft.estimated_hours } });
      forecast = { weeks: currentForecast.weeks.map((week, index) => week.status === 'Not shown' ? week : { ...week, if_added_gap: addedForecast.weeks[index]?.if_added_gap ?? week.gap, becomes_deficit: addedForecast.weeks[index]?.becomes_deficit || false }), leave_status: currentForecast.leave_status, leave_last_synced: currentForecast.leave_last_synced, sample_data: sampleData };
    }
    const suggestion = await TaskSuggestion.create({ workspace_id: workspace.id, requested_by: req.user.id, shown_user_ids: cards.map(card => card.id), top_user_id: cards[0]?.id || null, top_estimate_hours: cards[0]?.model_estimate_hours ?? null, mode: datesMissing || leaveStatus === 'unknown' ? 'current_load' : 'availability', offline, created_at: requestedAt });
    res.json({ suggestion_id: suggestion.id, recommended: cards.slice(0, 3), alternatives: cards.slice(3, 5), all_members: allMembers, not_qualified_count: unqualifiedCount, dates_missing: datesMissing, leave_status: leaveStatus, leave_last_synced: imports[0]?.imported_at || null, offline, forecast });
  } catch (error) {
    console.error('[Task suggestions] Request failed:', error.name, error.parent?.code || error.original?.code || error.code || (error instanceof TypeError || error instanceof RangeError ? error.message : 'unclassified'));
    res.status(500).json({ error: 'Task suggestions could not be loaded.' });
  }
});

module.exports = router;
