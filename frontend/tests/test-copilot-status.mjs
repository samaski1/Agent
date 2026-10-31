import assert from 'node:assert/strict';
import { buildToolHandlers } from '../src/services/agentTools.js';
import { runEnterpriseHeuristicEngine } from '../src/services/pmoKnowledgeEngine.js';

const state = {
  tasks: [{ id: 't1', title: 'Build integration', status: 'In Progress' }],
  currentUser: { id: 'owner', name: 'Task Owner', role: 'user' },
  projects: [], users: []
};
const actions = [];
let rejectSave = false;
const handlers = buildToolHandlers(state, async action => {
  actions.push(action);
  if (rejectSave && action.type === 'UPDATE_TASK_STATUS') return { success: false, error: 'Only a Manager or PMO can release this task.' };
  return { success: true };
});
const ask = text => runEnterpriseHeuristicEngine([{ role: 'user', content: text }], state, handlers);

const missingReason = await ask('Mark task t1 blocked');
assert.match(missingReason.text, /couldn't update/i);
assert.equal(missingReason.toolLogs[0].status, 'error');
assert.equal(actions.length, 0, 'No write is attempted without a reason');

rejectSave = true;
const rejected = await ask('Mark task t1 blocked because the upstream API is unavailable');
assert.match(rejected.text, /couldn't update/i);
assert.equal(rejected.toolLogs[0].status, 'error');
assert.equal(actions.some(action => action.type === 'ADD_AUDIT_LOG'), false, 'No success audit after a rejected write');

rejectSave = false;
const saved = await ask('Mark task t1 blocked because the upstream API is unavailable');
assert.match(saved.text, /Task Status Updated Successfully/);
assert.equal(saved.toolLogs[0].status, 'success');
assert.equal(actions.findLast(action => action.type === 'UPDATE_TASK_STATUS').payload.reason, 'the upstream API is unavailable');

const paused = await ask('Pause task t1 because the integration has not completed testing');
assert.equal(paused.toolLogs[0].status, 'success');
assert.equal(actions.findLast(action => action.type === 'UPDATE_TASK_STATUS').payload.status, 'Paused', 'A status word inside the reason cannot change the requested status');

const genericUpdate = await handlers.update_task({ taskId: 't1', status: 'Paused' });
assert.match(genericUpdate.error, /reason of 10 to 1000 characters/);
console.log('PASS: Copilot reports status failures, requires reasons, and forwards valid reasons.');
