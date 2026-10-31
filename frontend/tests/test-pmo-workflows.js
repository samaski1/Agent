import assert from 'node:assert/strict';
import { buildToolHandlers } from '../src/services/agentTools.js';
import { callGeminiAgent } from '../src/services/geminiService.js';
import { getModelAccuracy, getExecutiveInsights, getEffortAnalytics, getProjectPlanningInsights, predictProjectRisks } from '../src/utils/learningEngine.js';
import { generateDailyPlan } from '../src/data/mockData.js';

const state = { currentUser: { id: 'actual-user', name: 'Actual User', role: 'manager' }, activeWorkspaceId: 'workspace', projects: [{ id: 'p', code: 'P', name: 'Delivery' }], tasks: [{ id: 't', title: 'Actual task', projectId: 'p', status: 'To Do', assigneeId: 'actual-user' }], users: [{ id: 'actual-user', name: 'Actual User', role: 'manager' }], escalations: [], risks: [], notifications: [], meetings: [], taskCompletionHistory: [], budgetData: {}, integrations: { teamsConnected: false, outlookConnected: false } };
let assertions = 0;
const check = (condition, message) => { assert.ok(condition, message); assertions++; };
let release;
const pending = new Promise(resolve => { release = resolve; });
const actions = [];
const tools = buildToolHandlers(state, async action => { actions.push(action); if (action.type === 'UPDATE_TASK_STATUS') return pending; return { success: true }; }, () => {});
let finished = false;
const write = tools.update_task_status({ taskId: 't', status: 'In Progress' }).then(result => { finished = true; return result; });
await Promise.resolve();
check(!finished && actions.length === 1, 'AI waits for the database write before claiming success or continuing');
release({ success: true });
check((await write).success === true, 'Confirmed writes return success');
let attempts = 0;
const failing = buildToolHandlers(state, async () => { attempts++; return { success: false, error: 'Database refused this update' }; }, () => {});
await assert.rejects(() => failing.update_task_status({ taskId: 't', status: 'Completed' }), /Database refused/); assertions++;
check(attempts === 1, 'A failed write stops subsequent audit and notification actions');
const patches = [];
await buildToolHandlers(state, async action => { patches.push(action); return { success: true }; }, () => {}).update_task({ taskId: 't', progress: 30 });
check(Object.keys(patches[0].payload).sort().join(',') === 'id,progress', 'Task tools send only the changed fields, supporting task-owner permissions');
const offline = await tools.sync_external_calendar();
check(offline.success === false && offline.error.includes('not connected'), 'Disconnected calendar integration cannot claim synchronization');
check(getModelAccuracy([]).currentAccuracy === null && getEffortAnalytics([]).overallAccuracy === null, 'No effort records cannot produce a fabricated accuracy score');
check(getModelAccuracy([{ estimatedHours: 10, loggedHours: 12 }]).currentAccuracy === 80, 'Estimate agreement is calculated from recorded effort');
const insights = getExecutiveInsights([], [], [], []);
check(insights.forecastAccuracy === null && Object.keys(insights.avgDelayByDepartment).length === 0 && insights.recurringBottlenecks.length === 0, 'No fake forecast reliability, department delays or bottlenecks');
check(generateDailyPlan('actual-user', state.tasks, state.projects, [], state.users)?.userName === 'Actual User', 'Daily planning uses the actual workspace user');
check(generateDailyPlan('u1', [], [], [], []) === null, 'Daily planning cannot fall back to seeded identities');

const lateProject = { id: 'late', startDate: '2000-01-01', endDate: '2000-12-31', progress: 20 };
const planning = getProjectPlanningInsights(lateProject, []);
const risk = predictProjectRisks(lateProject, []);
check(planning.completionProbability < 50 && risk.delayProbability > 50, 'Schedule slippage affects both completion and delay estimates');
check(risk.reasons.some(reason => reason.includes('behind the elapsed project schedule')) && !risk.reasons.some(reason => reason.includes('stable')), 'A delayed project explains the warning instead of claiming stable velocity');
check(!planning.recommendations.some(rec => /backend|fullstack|2-3/.test(rec)), 'Recovery recommendations do not invent required roles or scope reductions');
check(getProjectPlanningInsights({ ...lateProject, endDate: 'invalid' }, [{ status: 'Blocked' }]).estimatedCompletionDate === '', 'Invalid dates do not crash the project forecast');

const originalFetch = globalThis.fetch;
let calls = 0;
globalThis.fetch = async () => {
  if (calls++ === 0) return { ok: true, json: async () => ({ choices: [{ message: { role: 'assistant', tool_calls: [{ id: 'call', function: { name: 'update_task_status', arguments: JSON.stringify({ taskId: 't', status: 'Completed' }) } }] } }] }) };
  throw new Error('Test gateway offline');
};
try {
  const result = await callGeminiAgent([{ sender: 'user', text: 'Complete task t' }], state, failing);
  check(result.toolLogs?.[0]?.status === 'error', 'Agent execution logs retain a failed write');
  check(result.text.includes('Failed:') && !result.text.includes('successfully executed'), 'Gateway fallback reports failures honestly');
} finally { globalThis.fetch = originalFetch; }
console.log('PASS: ' + assertions + ' frontend PMO workflow assertions.');
