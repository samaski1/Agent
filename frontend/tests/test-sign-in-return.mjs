import assert from 'node:assert/strict';
import { consumeSignInReturnPath, signInReturnKey, signInReturnPath } from '../src/utils/signInReturn.js';

const workspace = '/workspaces/6d55aadb-b482-42ec-98f0-2e90ba8cc951';
const oneDrive = signInReturnPath(workspace, '?tab=onedrive');
const report = signInReturnPath('/reports', '?workspaceId=workspace-a&reportId=weekly%2Freport');
const task = signInReturnPath('/tasks', '?workspaceId=workspace-a&taskId=task-1');
assert.equal(oneDrive, `${workspace}?tab=onedrive`);
assert.equal(report, '/reports?reportId=weekly%2Freport&workspaceId=workspace-a');
assert.equal(task, '/tasks?taskId=task-1&workspaceId=workspace-a');
assert.equal(signInReturnPath(workspace, '?tab=reports'), null);
assert.equal(signInReturnPath('/reports', '?workspaceId=workspace-a'), null);

const values = new Map();
const storage = { getItem: key => values.get(key), removeItem: key => values.delete(key) };
for (const destination of [oneDrive, report, task]) {
  values.set(signInReturnKey, destination);
  assert.equal(consumeSignInReturnPath(storage), destination);
  assert.equal(consumeSignInReturnPath(storage), null);
}

for (const invalid of ['//example.test/tasks?taskId=task-1&workspaceId=w', `${oneDrive}&redirect=%2F%2Fexample.test`,
  '/workspaces/settings?tab=onedrive', '/reports?reportId=report-1']) {
  values.set(signInReturnKey, invalid);
  assert.equal(consumeSignInReturnPath(storage), null);
  assert.equal(values.has(signInReturnKey), false);
}

console.log('OneDrive, task, and report links return to the correct page after sign-in.');
