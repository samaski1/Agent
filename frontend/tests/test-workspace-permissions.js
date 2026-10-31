import assert from 'node:assert/strict';
import workspacePermissions, {
  canCreateWorkspace,
  canGenerateWorkspaceCode,
  canManageWorkspace,
  canRequestWorkspace,
  canApproveRequest,
} from '../src/utils/workspacePermissions.js';

console.log('--- Starting Workspace Permissions Test Suite ---');

let passedTests = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`  ✓ ${name}`);
    passedTests++;
  } catch (err) {
    console.error(`  ✗ ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

// 1. canCreateWorkspace
test('canCreateWorkspace returns true for PMO and Manager', () => {
  assert.equal(canCreateWorkspace('PMO'), true);
  assert.equal(canCreateWorkspace('pmo'), true);
  assert.equal(canCreateWorkspace('Manager'), true);
  assert.equal(canCreateWorkspace('manager'), true);
});

test('canCreateWorkspace returns false for Team Member, User, Leadership, and invalid roles', () => {
  assert.equal(canCreateWorkspace('Team Member'), false);
  assert.equal(canCreateWorkspace('User'), false);
  assert.equal(canCreateWorkspace('Leadership'), false);
  assert.equal(canCreateWorkspace('Guest'), false);
  assert.equal(canCreateWorkspace(''), false);
  assert.equal(canCreateWorkspace(null), false);
  assert.equal(canCreateWorkspace(undefined), false);
  assert.equal(canCreateWorkspace(123), false);
  assert.equal(canCreateWorkspace({}), false);
});

// 2. canGenerateWorkspaceCode
test('canGenerateWorkspaceCode returns true for PMO and Manager', () => {
  assert.equal(canGenerateWorkspaceCode('PMO'), true);
  assert.equal(canGenerateWorkspaceCode('pmo'), true);
  assert.equal(canGenerateWorkspaceCode('Manager'), true);
  assert.equal(canGenerateWorkspaceCode('manager'), true);
});

test('canGenerateWorkspaceCode returns false for other roles and falsy values', () => {
  assert.equal(canGenerateWorkspaceCode('Team Member'), false);
  assert.equal(canGenerateWorkspaceCode('User'), false);
  assert.equal(canGenerateWorkspaceCode('Leadership'), false);
  assert.equal(canGenerateWorkspaceCode('Admin'), false);
  assert.equal(canGenerateWorkspaceCode(null), false);
  assert.equal(canGenerateWorkspaceCode(undefined), false);
  assert.equal(canGenerateWorkspaceCode(''), false);
  assert.equal(canGenerateWorkspaceCode([]), false);
});

// 3. canManageWorkspace
test('canManageWorkspace returns true for PMO regardless of workspace or userId', () => {
  assert.equal(canManageWorkspace('PMO', null, null), true);
  assert.equal(canManageWorkspace('pmo', null, null), true);
  assert.equal(canManageWorkspace('PMO', undefined, undefined), true);
  assert.equal(canManageWorkspace('PMO', { created_by: 'user-1' }, 'user-2'), true);
  assert.equal(canManageWorkspace('PMO', { created_by: 'user-1' }, 'user-1'), true);
});

test('canManageWorkspace returns true for Manager only if they are the creator (created_by or createdBy)', () => {
  const wsSnake = { id: 'ws-1', created_by: 'mgr-1' };
  const wsCamel = { id: 'ws-2', createdBy: 'mgr-1' };
  const wsNumeric = { id: 'ws-3', created_by: 42 };

  assert.equal(canManageWorkspace('Manager', wsSnake, 'mgr-1'), true);
  assert.equal(canManageWorkspace('manager', wsSnake, 'mgr-1'), true);
  assert.equal(canManageWorkspace('Manager', wsCamel, 'mgr-1'), true);
  assert.equal(canManageWorkspace('Manager', wsNumeric, '42'), true);
  assert.equal(canManageWorkspace('Manager', wsNumeric, 42), true);

  // Non-matching creator
  assert.equal(canManageWorkspace('Manager', wsSnake, 'mgr-2'), false);
  assert.equal(canManageWorkspace('Manager', wsCamel, 'other-id'), false);
});

test('canManageWorkspace returns false for Manager when workspace or userId is missing', () => {
  assert.equal(canManageWorkspace('Manager', null, 'mgr-1'), false);
  assert.equal(canManageWorkspace('Manager', undefined, 'mgr-1'), false);
  assert.equal(canManageWorkspace('Manager', {}, 'mgr-1'), false);
  assert.equal(canManageWorkspace('Manager', { name: 'Test' }, 'mgr-1'), false);
  assert.equal(canManageWorkspace('Manager', { created_by: 'mgr-1' }, null), false);
  assert.equal(canManageWorkspace('Manager', { created_by: 'mgr-1' }, undefined), false);
  assert.equal(canManageWorkspace('Manager', { created_by: 'mgr-1' }, ''), false);
});

test('canManageWorkspace returns false for non-PMO/non-Manager even if creator matches', () => {
  const ws = { id: 'ws-1', created_by: 'user-1' };
  assert.equal(canManageWorkspace('Team Member', ws, 'user-1'), false);
  assert.equal(canManageWorkspace('User', ws, 'user-1'), false);
  assert.equal(canManageWorkspace('Leadership', ws, 'user-1'), false);
  assert.equal(canManageWorkspace(null, ws, 'user-1'), false);
  assert.equal(canManageWorkspace(undefined, ws, 'user-1'), false);
  assert.equal(canManageWorkspace('', ws, 'user-1'), false);
});

// 4. canRequestWorkspace
test('canRequestWorkspace returns true for all recognized authenticated roles', () => {
  assert.equal(canRequestWorkspace('PMO'), true);
  assert.equal(canRequestWorkspace('Manager'), true);
  assert.equal(canRequestWorkspace('Team Member'), true);
  assert.equal(canRequestWorkspace('User'), true);
  assert.equal(canRequestWorkspace('Leadership'), true);
  assert.equal(canRequestWorkspace('Custom Role'), true);
});

test('canRequestWorkspace returns false for null, undefined, empty string, or whitespace', () => {
  assert.equal(canRequestWorkspace(null), false);
  assert.equal(canRequestWorkspace(undefined), false);
  assert.equal(canRequestWorkspace(''), false);
  assert.equal(canRequestWorkspace('   '), false);
  assert.equal(canRequestWorkspace(0), false);
  assert.equal(canRequestWorkspace(false), false);
  assert.equal(canRequestWorkspace({}), false);
});

// 5. canApproveRequest
test('canApproveRequest returns true for PMO regardless of workspace/userId', () => {
  assert.equal(canApproveRequest('PMO', null, null), true);
  assert.equal(canApproveRequest('pmo', null, null), true);
  assert.equal(canApproveRequest('PMO', { created_by: 'u1' }, 'u2'), true);
});

test('canApproveRequest returns true for Manager only if creator', () => {
  const ws = { created_by: 'mgr-1' };
  const wsCamel = { createdBy: 'mgr-1' };

  assert.equal(canApproveRequest('Manager', ws, 'mgr-1'), true);
  assert.equal(canApproveRequest('Manager', wsCamel, 'mgr-1'), true);
  assert.equal(canApproveRequest('Manager', ws, 'mgr-2'), false);
  assert.equal(canApproveRequest('Manager', null, 'mgr-1'), false);
  assert.equal(canApproveRequest('Manager', ws, null), false);
});

test('canApproveRequest returns false for Team Member, User, Leadership', () => {
  const ws = { created_by: 'user-1' };
  assert.equal(canApproveRequest('Team Member', ws, 'user-1'), false);
  assert.equal(canApproveRequest('User', ws, 'user-1'), false);
  assert.equal(canApproveRequest('Leadership', ws, 'user-1'), false);
  assert.equal(canApproveRequest(null, ws, 'user-1'), false);
  assert.equal(canApproveRequest(undefined, null, undefined), false);
});

// 6. Default export & export consistency
test('default export contains all utility functions and constants', () => {
  assert.equal(typeof workspacePermissions.canCreateWorkspace, 'function');
  assert.equal(typeof workspacePermissions.canGenerateWorkspaceCode, 'function');
  assert.equal(typeof workspacePermissions.canManageWorkspace, 'function');
  assert.equal(typeof workspacePermissions.canRequestWorkspace, 'function');
  assert.equal(typeof workspacePermissions.canApproveRequest, 'function');
  assert.ok(Array.isArray(workspacePermissions.AUTHENTICATED_ROLES));
  assert.equal(workspacePermissions.canCreateWorkspace, canCreateWorkspace);
  assert.equal(workspacePermissions.canManageWorkspace, canManageWorkspace);
});

console.log(`\nAll ${passedTests} permission tests passed successfully!`);
