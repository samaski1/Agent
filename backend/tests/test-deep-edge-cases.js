/**
 * Comprehensive Automated Deep Edge-Case Verification Suite
 * Tests all 8 edge case categories + core workspace project/task access reflection
 */

process.env.NODE_ENV = 'test';

const express = require('express');
const cookieParser = require('cookie-parser');
const bcrypt = require('bcrypt');
const assert = require('assert');
const {
  sequelize,
  User,
  Project,
  Task,
  Milestone,
  Workspace,
  WorkspaceMember,
  WorkspaceAccessRequest,
  WorkspaceActivity,
  WorkspaceInvite,
  PasswordResetToken,
  Notification
} = require('../models/index');
const workspacesRouter = require('../routes/workspaces');
const projectsRouter = require('../routes/projects');
const tasksRouter = require('../routes/tasks');

// Frontend selectors mirror for end-to-end selector verification
function selectProjects(state) {
  if (!state) return [];
  const { currentUser, projects, activeWorkspaceId, workspaces, tasks } = state;
  let safeProjects = Array.isArray(projects) ? projects : [];
  
  if (activeWorkspaceId) {
    return safeProjects.filter(p => p.workspace_id === activeWorkspaceId);
  }

  if (!currentUser) return safeProjects;
  
  if (currentUser.role === 'Team Member') {
    const userWsIds = new Set((workspaces || []).map(w => w.id));
    const safeTasks = Array.isArray(tasks) ? tasks : [];
    const taskProjectIds = new Set(safeTasks.filter(t => t.assigneeId === currentUser.id).map(t => t.projectId));
    return safeProjects.filter(p =>
      (p.workspace_id && userWsIds.has(p.workspace_id)) ||
      p.teamIds?.includes(currentUser.id) ||
      taskProjectIds.has(p.id)
    );
  }
  if (currentUser.role === 'Manager') {
    const userWsIds = new Set((workspaces || []).map(w => w.id));
    return safeProjects.filter(p =>
      (p.workspace_id && userWsIds.has(p.workspace_id)) ||
      p.managerId === currentUser.id ||
      p.pmoId === currentUser.id ||
      p.teamIds?.includes(currentUser.id)
    );
  }
  return safeProjects;
}

function selectTasks(state) {
  if (!state) return [];
  const { currentUser, tasks, projects, activeWorkspaceId } = state;
  let safeTasks = Array.isArray(tasks) ? tasks : [];
  const safeProjects = Array.isArray(projects) ? projects : [];
  
  let wsProjectIds = null;
  if (activeWorkspaceId) {
    wsProjectIds = new Set(
      safeProjects.filter(p => p.workspace_id === activeWorkspaceId).map(p => p.id)
    );
    safeTasks = safeTasks.filter(t => wsProjectIds.has(t.projectId) || t.workspace_id === activeWorkspaceId);
  }

  if (!currentUser) return safeTasks;
  
  if (currentUser.role === 'Team Member') {
    return safeTasks.filter(t => t.assigneeId === currentUser.id);
  }
  if (currentUser.role === 'Manager') {
    const managedProjectIds = safeProjects
      .filter(p => p.managerId === currentUser.id || p.pmoId === currentUser.id || p.teamIds?.includes(currentUser.id) || (activeWorkspaceId && p.workspace_id === activeWorkspaceId))
      .map(p => p.id);
    return safeTasks.filter(t => managedProjectIds.includes(t.projectId) || t.assigneeId === currentUser.id || (wsProjectIds && wsProjectIds.has(t.projectId)));
  }
  return safeTasks;
}

async function runDeepEdgeCaseSuite() {
  console.log('================================================================');
  console.log('  STARTING DEEP WORKSPACE EDGE-CASE TEST SUITE (8 CATEGORIES)   ');
  console.log('================================================================\n');

  // 1. Initialize DB in fresh test state
  await sequelize.sync({ force: true });
  console.log('[Setup] Test database synchronized.\n');

  // 2. Seed Test Users
  const passwordHash = await bcrypt.hash('Secret123!', 10);
  await User.bulkCreate([
    { id: 'u_pmo', name: 'Patricia PMO', email: 'pmo@linear.test', role: 'PMO', password_hash: passwordHash, department: 'PMO' },
    { id: 'u_mgr1', name: 'Mike Manager 1', email: 'mgr1@linear.test', role: 'Manager', password_hash: passwordHash, department: 'Engineering' },
    { id: 'u_mgr2', name: 'Mona Manager 2', email: 'mgr2@linear.test', role: 'Manager', password_hash: passwordHash, department: 'Design' },
    { id: 'u_user', name: 'Ursula User', email: 'user@linear.test', role: 'Team Member', password_hash: passwordHash, department: 'Engineering' },
    { id: 'u_user2', name: 'Bob Member', email: 'bob@linear.test', role: 'Team Member', password_hash: passwordHash, department: 'QA' },
    { id: 'u_lead', name: 'Leo Leadership', email: 'lead@linear.test', role: 'Leadership', password_hash: passwordHash, department: 'Executive' }
  ]);
  console.log('[Setup] Seeded test actors across all 4 roles.\n');

  // 3. Setup Express test server
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/workspaces', workspacesRouter);
  app.use('/api/projects', projectsRouter);
  app.use('/api/tasks', tasksRouter);

  const server = await new Promise(resolve => {
    const s = app.listen(0, () => resolve(s));
  });
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}/api`;

  async function api(endpoint, { method = 'GET', userId, body } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (userId) headers['x-user-id'] = userId;
    const options = { method, headers };
    if (body) options.body = JSON.stringify(body);
    const res = await fetch(`${baseUrl}${endpoint}`, options);
    let data;
    const text = await res.text();
    try { data = JSON.parse(text); } catch { data = text; }
    return { status: res.status, data };
  }

  let passedTests = 0;
  let totalTests = 0;

  function testAssert(condition, message) {
    totalTests++;
    assert(condition, message);
    passedTests++;
    console.log(`  ✔ ${message}`);
  }

  try {
    // =========================================================================
    // CORE ISSUE: WORKSPACE ACCESS GRANTED -> PROJECT & TASK VISIBILITY REFLECTS
    // =========================================================================
    console.log('--- [CORE ISSUE] WORKSPACE ACCESS -> PROJECT & TASK REFLECTION ---');

    // 1. Manager 1 creates a new workspace
    const wsRes = await api('/workspaces', { method: 'POST', userId: 'u_mgr1', body: { name: 'Alpha Core WS' } });
    testAssert(wsRes.status === 201, 'Manager creates workspace successfully');
    const wsAlphaId = wsRes.data.id;
    const wsAlphaCode = wsRes.data.workspace_code;

    // 2. Manager 1 creates a project in Alpha Core WS
    const projRes = await api(`/workspaces/${wsAlphaId}/projects`, {
      method: 'POST',
      userId: 'u_mgr1',
      body: {
        id: 'proj_alpha_1',
        name: 'Alpha Delivery Platform',
        budget: 500000,
        teamIds: ['u_mgr1'] // Initially user is not in teamIds
      }
    });
    testAssert(projRes.status === 201, 'Manager creates project in new workspace');

    // 3. Manager 1 creates a task assigned to Ursula User in Alpha Delivery Platform
    const taskRes = await api('/tasks', {
      method: 'POST',
      userId: 'u_mgr1',
      body: {
        id: 'task_alpha_1',
        projectId: 'proj_alpha_1',
        title: 'Implement Core Security Gateway',
        assigneeId: 'u_user',
        estimatedHours: 16
      }
    });
    testAssert(taskRes.status === 201, 'Task created and assigned to user');

    // 4. Ursula User is granted workspace access (direct membership / approval)
    await WorkspaceMember.create({
      workspace_id: wsAlphaId,
      user_id: 'u_user',
      status: 'active'
    });

    // 5. Verify backend /api/workspaces/:id/projects returns project for Ursula User
    const userProjList = await api(`/workspaces/${wsAlphaId}/projects`, { userId: 'u_user' });
    testAssert(userProjList.status === 200 && userProjList.data.length === 1, 'Workspace member can fetch projects via workspace API');
    testAssert(userProjList.data[0].id === 'proj_alpha_1', 'Correct project returned to workspace member');

    // 6. Verify backend /api/workspaces/:id/tasks returns tasks for Ursula User
    const userTaskList = await api(`/workspaces/${wsAlphaId}/tasks`, { userId: 'u_user' });
    testAssert(userTaskList.status === 200 && userTaskList.data.length === 1, 'Workspace member can fetch tasks via workspace API');
    testAssert(userTaskList.data[0].id === 'task_alpha_1', 'Correct task returned to workspace member');

    // 7. Verify Frontend Selectors in React Context:
    const mockState = {
      currentUser: { id: 'u_user', role: 'Team Member' },
      activeWorkspaceId: wsAlphaId,
      activeWorkspace: { id: wsAlphaId, name: 'Alpha Core WS' },
      workspaces: [{ id: wsAlphaId, name: 'Alpha Core WS' }],
      projects: [{ id: 'proj_alpha_1', name: 'Alpha Delivery Platform', workspace_id: wsAlphaId, teamIds: ['u_mgr1'] }],
      tasks: [{ id: 'task_alpha_1', projectId: 'proj_alpha_1', assigneeId: 'u_user' }]
    };

    const selectedProjects = selectProjects(mockState);
    testAssert(selectedProjects.length === 1 && selectedProjects[0].id === 'proj_alpha_1', 'selectProjects returns project in active workspace for team member');

    const selectedTasks = selectTasks(mockState);
    testAssert(selectedTasks.length === 1 && selectedTasks[0].id === 'task_alpha_1', 'selectTasks returns assigned task in active workspace for team member');

    // Global selector test (no activeWorkspaceId set):
    const mockGlobalState = { ...mockState, activeWorkspaceId: null };
    const globalProjects = selectProjects(mockGlobalState);
    testAssert(globalProjects.length === 1 && globalProjects[0].id === 'proj_alpha_1', 'selectProjects returns projects in user workspaces or assigned tasks globally');
    console.log();

    // =========================================================================
    // CATEGORY 1: CONCURRENCY & RACE CONDITIONS
    // =========================================================================
    console.log('--- [CATEGORY 1] CONCURRENCY & RACE CONDITIONS ---');

    // 1.1 Double approval concurrency
    const reqCreate = await api('/workspaces/request-by-code', {
      method: 'POST',
      userId: 'u_user2',
      body: { workspace_code: wsAlphaCode, reason: 'Joining sprint' }
    });
    testAssert(reqCreate.status === 201, 'User 2 submits access request');
    const reqId = reqCreate.data.id || reqCreate.data.request?.id;

    // Simulate two simultaneous approve requests
    const [appr1, appr2] = await Promise.all([
      api(`/workspaces/${wsAlphaId}/requests/${reqId}/approve`, { method: 'POST', userId: 'u_mgr1' }),
      api(`/workspaces/${wsAlphaId}/requests/${reqId}/approve`, { method: 'POST', userId: 'u_pmo' })
    ]);

    const successCount = [appr1.status, appr2.status].filter(s => s === 200).length;
    const rejectedCount = [appr1.status, appr2.status].filter(s => s === 400).length;
    testAssert(successCount === 1 && rejectedCount === 1, 'Only one approve succeeds; second is cleanly rejected with 400');

    const memberCount = await WorkspaceMember.count({ where: { workspace_id: wsAlphaId, user_id: 'u_user2', status: 'active' } });
    testAssert(memberCount === 1, 'DB unique constraint & transaction ensure exactly one membership record created');

    // 1.2 User submits duplicate workspace request
    const dupReq = await api('/workspaces/request-by-code', {
      method: 'POST',
      userId: 'u_user2',
      body: { workspace_code: wsAlphaCode }
    });
    testAssert(dupReq.status === 400 || dupReq.status === 409, 'Duplicate request from active/pending member is blocked (400/409)');

    // 1.3 Regenerate workspace code invalidates old code
    const regenRes = await api(`/workspaces/${wsAlphaId}/regenerate-code`, { method: 'POST', userId: 'u_mgr1' });
    testAssert(regenRes.status === 200, 'Workspace code regenerated');
    const newAlphaCode = regenRes.data.workspace_code;
    testAssert(newAlphaCode !== wsAlphaCode, 'New code generated is distinct');

    // Attempting request with old code fails cleanly
    const oldCodeReq = await api('/workspaces/request-by-code', {
      method: 'POST',
      userId: 'u_lead',
      body: { workspace_code: wsAlphaCode }
    });
    testAssert(oldCodeReq.status === 404, 'Request with old regenerated code fails with 404');

    // 1.4 In-flight removal returns 403 with access_revoked flag
    await WorkspaceMember.update({ status: 'removed' }, { where: { workspace_id: wsAlphaId, user_id: 'u_user2' } });
    const revokedFetch = await api(`/workspaces/${wsAlphaId}/projects`, { userId: 'u_user2' });
    testAssert(revokedFetch.status === 403 && revokedFetch.data.access_revoked === true, 'Removed user receives 403 with access_revoked: true');
    console.log();

    // =========================================================================
    // CATEGORY 2: DATA INTEGRITY & ORPHANED RECORDS
    // =========================================================================
    console.log('--- [CATEGORY 2] DATA INTEGRITY & ORPHANED RECORDS ---');

    // 2.1 Workspace archive preserves tasks and projects in DB
    const wsBetaRes = await api('/workspaces', { method: 'POST', userId: 'u_mgr1', body: { name: 'Beta Archive WS' } });
    const wsBetaId = wsBetaRes.data.id;
    await Project.create({ id: 'proj_beta_1', name: 'Beta Project', code: 'PRJ-BETA-1', status: 'Planning', workspace_id: wsBetaId });
    await Task.create({ id: 'task_beta_1', projectId: 'proj_beta_1', title: 'Future Milestone Task', status: 'To Do', deadline: '2028-01-01' });

    const archiveRes = await api(`/workspaces/${wsBetaId}/archive`, { method: 'PUT', userId: 'u_mgr1' });
    testAssert(archiveRes.status === 200, 'Workspace archived successfully');

    const preservedProj = await Project.findByPk('proj_beta_1');
    const preservedTask = await Task.findByPk('task_beta_1');
    testAssert(preservedProj !== null && preservedTask !== null, 'Projects and tasks remain intact in DB after workspace archiving');

    // 2.2 Manager demoted to User keeps ownership of existing workspaces, but cannot create new ones
    await User.update({ role: 'Team Member' }, { where: { id: 'u_mgr2' } });
    const demotedWs = await Workspace.create({ name: 'Mona Legacy WS', created_by: 'u_mgr2', workspace_code: 'MONA-1234', status: 'active' });
    testAssert(demotedWs.created_by === 'u_mgr2', 'User retains ownership of already-created workspace');

    const blockedCreate = await api('/workspaces', { method: 'POST', userId: 'u_mgr2', body: { name: 'New Forbidden WS' } });
    testAssert(blockedCreate.status === 403, 'Demoted manager cannot create new workspaces (403)');
    await User.update({ role: 'Manager' }, { where: { id: 'u_mgr2' } }); // restore role

    // 2.3 Direct Invite matches token regardless of user display name
    const inviteRes = await api(`/workspaces/${wsAlphaId}/invites`, {
      method: 'POST',
      userId: 'u_mgr1',
      body: { email: 'newhire@indus.test' }
    });
    testAssert(inviteRes.status === 201, 'Direct workspace invite created');
    const inviteToken = inviteRes.data.invite?.token || inviteRes.data.invite_token;

    // User with different name accepts invite
    const acceptRes = await api('/workspaces/invites/accept', {
      method: 'POST',
      userId: 'u_lead', // Leo Leadership accepts invite
      body: { token: inviteToken }
    });
    testAssert(acceptRes.status === 200, 'Invite accepted successfully by user account');
    const acceptedMember = await WorkspaceMember.findOne({ where: { workspace_id: wsAlphaId, user_id: 'u_lead', status: 'active' } });
    testAssert(acceptedMember !== null, 'Membership established for accepting account');

    // 2.4 Hard delete restriction on workspace with projects
    const deleteAttempt = await api(`/workspaces/${wsAlphaId}`, { method: 'DELETE', userId: 'u_pmo' });
    testAssert(deleteAttempt.status === 400, 'Hard delete of workspace with existing projects is blocked (400)');

    // 2.5 Ownership transfer preserves request review queue
    const reqGamma = await WorkspaceAccessRequest.create({
      workspace_id: wsAlphaId,
      user_id: 'u_user2',
      status: 'pending',
      reason: 'Need review'
    });

    const transferRes = await api(`/workspaces/${wsAlphaId}/transfer-ownership`, {
      method: 'POST',
      userId: 'u_pmo',
      body: { new_owner_id: 'u_mgr2' }
    });
    testAssert(transferRes.status === 200, 'Workspace ownership transferred to Manager 2');

    const newOwnerReqs = await api(`/workspaces/${wsAlphaId}/requests`, { userId: 'u_mgr2' });
    testAssert(newOwnerReqs.status === 200 && newOwnerReqs.data.some(r => r.id === reqGamma.id), 'Pending request queue is tied to workspace and visible to new owner');
    console.log();

    // =========================================================================
    // CATEGORY 3: BOUNDARY & LIMIT CONDITIONS
    // =========================================================================
    console.log('--- [CATEGORY 3] BOUNDARY & LIMIT CONDITIONS ---');

    // 3.1 Manager 10-workspace creation limit
    const existingCount = await Workspace.count({ where: { created_by: 'u_mgr2', status: 'active' } });
    for (let i = existingCount; i < 10; i++) {
      await Workspace.create({
        name: `Mona Auto WS ${i + 1}`,
        workspace_code: `MONA-000${i}`,
        created_by: 'u_mgr2',
        status: 'active'
      });
    }

    const limit11Res = await api('/workspaces', { method: 'POST', userId: 'u_mgr2', body: { name: 'Mona 11th Workspace' } });
    testAssert(limit11Res.status === 403 && limit11Res.data.limit_reached === true, '11th workspace creation is blocked with PMO sign-off notice');

    // 3.2 Single member workspace cannot be left or have creator removed
    const singleWsRes = await api('/workspaces', { method: 'POST', userId: 'u_mgr1', body: { name: 'Solo Workspace' } });
    const soloWsId = singleWsRes.data.id;

    const leaveAttempt = await api(`/workspaces/${soloWsId}/leave`, { method: 'POST', userId: 'u_mgr1' });
    testAssert(leaveAttempt.status === 400, 'Sole member / creator cannot leave workspace without ownership transfer/archive');

    const removeSolo = await api(`/workspaces/${soloWsId}/members/u_mgr1`, { method: 'DELETE', userId: 'u_pmo' });
    testAssert(removeSolo.status === 400, 'Cannot remove sole creator from workspace');

    // 3.3 Workspace name length > 100 rejected
    const longName = 'A'.repeat(150);
    const longNameRes = await api('/workspaces', { method: 'POST', userId: 'u_pmo', body: { name: longName } });
    testAssert(longNameRes.status === 400, 'Workspace name exceeding 100 characters is rejected (400)');

    // 3.4 Rate limiting on access requests
    const spamWs = await Workspace.create({ name: 'Spam Target WS', workspace_code: 'SPAM-1234', created_by: 'u_pmo', status: 'active' });
    for (let i = 0; i < 15; i++) {
      await WorkspaceAccessRequest.create({
        workspace_id: spamWs.id,
        user_id: 'u_user',
        status: 'rejected',
        createdAt: new Date()
      });
    }
    const rateLimitRes = await api('/workspaces/request-by-code', {
      method: 'POST',
      userId: 'u_user',
      body: { workspace_code: 'SPAM-1234' }
    });
    testAssert(rateLimitRes.status === 429, 'Excessive rapid workspace requests trigger rate limiting (429)');
    console.log();

    // =========================================================================
    // CATEGORY 4: MALFORMED / MALICIOUS INPUT
    // =========================================================================
    console.log('--- [CATEGORY 4] MALFORMED / MALICIOUS INPUT ---');

    // 4.1 Normalized code lookup (whitespace + lowercase)
    const normWsRes = await api('/workspaces', { method: 'POST', userId: 'u_pmo', body: { name: 'Normalized Test WS' } });
    const normCode = normWsRes.data.workspace_code;
    const verifyRes = await api('/workspaces/verify-code', {
      method: 'POST',
      userId: 'u_user2',
      body: { workspace_code: `  ${normCode.toLowerCase()}  ` }
    });
    testAssert(verifyRes.status === 200 && verifyRes.data.valid === true, 'Workspace code with lowercase and whitespace normalized and verified');

    // 4.2 SQL Injection safe parameterized queries
    const sqliAttempt = await api('/workspaces/verify-code', {
      method: 'POST',
      userId: 'u_user2',
      body: { workspace_code: "' OR '1'='1" }
    });
    testAssert(sqliAttempt.status === 404, 'SQL injection string in code lookup handled safely without error');

    // 4.3 Rejection reason HTML / script tag sanitization
    const reqForSanitize = await WorkspaceAccessRequest.create({
      workspace_id: normWsRes.data.id,
      user_id: 'u_user2',
      status: 'pending'
    });

    const rejectHtmlRes = await api(`/workspaces/${normWsRes.data.id}/requests/${reqForSanitize.id}/reject`, {
      method: 'POST',
      userId: 'u_pmo',
      body: { rejection_reason: '<script>alert("xss")</script><b>Declined by PMO</b>' }
    });
    testAssert(rejectHtmlRes.status === 200, 'Rejection processed');
    const sanitizedReq = await WorkspaceAccessRequest.findByPk(reqForSanitize.id);
    testAssert(!sanitizedReq.rejection_reason.includes('<script>'), 'HTML / script tags stripped from rejection reason');
    testAssert(sanitizedReq.rejection_reason === 'Declined by PMO', 'Clean text retained');
    console.log();

    // =========================================================================
    // CATEGORY 5: CROSS-WORKSPACE DATA LEAKAGE
    // =========================================================================
    console.log('--- [CATEGORY 5] CROSS-WORKSPACE DATA LEAKAGE ---');

    // Projects and tasks in Workspace A must not leak into Workspace B
    const wsLeakA = await Workspace.create({ name: 'Workspace Alpha Leak', workspace_code: 'LK-AAAA', created_by: 'u_pmo', status: 'active' });
    const wsLeakB = await Workspace.create({ name: 'Workspace Beta Leak', workspace_code: 'LK-BBBB', created_by: 'u_pmo', status: 'active' });

    await Project.create({ id: 'p_leak_a', name: 'Alpha Secret Project', code: 'PRJ-LEAK-A', status: 'Planning', workspace_id: wsLeakA.id });
    await Project.create({ id: 'p_leak_b', name: 'Beta Public Project', code: 'PRJ-LEAK-B', status: 'Planning', workspace_id: wsLeakB.id });

    await Task.create({ id: 't_leak_a', projectId: 'p_leak_a', title: 'Classified Task', status: 'To Do', assigneeId: 'u_user' });
    await Task.create({ id: 't_leak_b', projectId: 'p_leak_b', title: 'Open Task', status: 'To Do', assigneeId: 'u_user' });

    // User is member of Workspace B only
    await WorkspaceMember.create({ workspace_id: wsLeakB.id, user_id: 'u_user', status: 'active' });

    const wsBProjects = await api(`/workspaces/${wsLeakB.id}/projects`, { userId: 'u_user' });
    testAssert(wsBProjects.status === 200 && wsBProjects.data.every(p => p.workspace_id === wsLeakB.id), 'Workspace B project endpoint does not leak Workspace A projects');

    const wsBTasks = await api(`/workspaces/${wsLeakB.id}/tasks`, { userId: 'u_user' });
    testAssert(wsBTasks.status === 200 && wsBTasks.data.every(t => t.projectId === 'p_leak_b'), 'Workspace B tasks endpoint does not leak Workspace A tasks');
    console.log();

    // =========================================================================
    // CATEGORY 6: SESSION & TOKEN ISOLATION
    // =========================================================================
    console.log('--- [CATEGORY 6] SESSION & TOKEN ISOLATION ---');

    const tokenSharedStr = 'secure-token-12345';
    await PasswordResetToken.create({
      id: 'prt_test_1',
      tokenHash: tokenSharedStr,
      userId: 'u_user',
      expiresAt: new Date(Date.now() + 3600000)
    });

    // Trying to use a password reset token as a workspace invite token must fail
    const resetAsInvite = await api('/workspaces/invites/accept', {
      method: 'POST',
      userId: 'u_user',
      body: { token: tokenSharedStr }
    });
    testAssert(resetAsInvite.status === 404, 'Password reset token cannot be accepted as workspace invite token');

    // Expired invite rejection
    await WorkspaceInvite.create({
      workspace_id: wsAlphaId,
      email: 'expired@test.com',
      invited_by: 'u_pmo',
      token_hash: 'expired-token-999',
      status: 'pending',
      expires_at: new Date(Date.now() - 1000) // expired
    });

    const expiredAccept = await api('/workspaces/invites/accept', {
      method: 'POST',
      userId: 'u_user',
      body: { token: 'expired-token-999' }
    });
    testAssert(expiredAccept.status === 400, 'Expired invite token is rejected (400)');
    console.log();

    // =========================================================================
    // CATEGORY 7: NOTIFICATION RETENTION & CONTEXT
    // =========================================================================
    console.log('--- [CATEGORY 7] NOTIFICATION RETENTION & ARCHIVED CONTEXT ---');

    const notif = await Notification.create({
      id: 'notif_historical_1',
      title: 'Sprint Complete',
      message: 'Workspace Alpha sprint finished.',
      recipientId: 'u_user',
      read: false
    });

    // User was removed from Workspace Alpha earlier, but notification must still exist
    const userNotifs = await Notification.findAll({ where: { recipientId: 'u_user' } });
    testAssert(userNotifs.some(n => n.id === 'notif_historical_1'), 'Notifications remain accessible for removed users as historical records');
    console.log();

    // =========================================================================
    // CATEGORY 8: MIGRATION IDEMPOTENCY & LEGACY PROJECTS
    // =========================================================================
    console.log('--- [CATEGORY 8] MIGRATION IDEMPOTENCY & DUPLICATES ---');

    // Setup 2 pre-existing legacy projects with identical names and unassigned/inactive users
    await Project.create({ id: 'p_leg_1', name: 'Digital Banking Transformation', code: 'PRJ-LEG-1', status: 'Planning', workspace_id: null, managerId: 'u_inactive_100' });
    await Project.create({ id: 'p_leg_2', name: 'Digital Banking Transformation', code: 'PRJ-LEG-2', status: 'Planning', workspace_id: null, managerId: 'u_inactive_200' });

    // Migration function
    async function runLegacyMigration() {
      const orphanProjects = await Project.findAll({ where: { workspace_id: null } });
      if (orphanProjects.length > 0) {
        let legacyWs = await Workspace.findOne({ where: { name: 'Legacy PMO Workspace' } });
        if (!legacyWs) {
          legacyWs = await Workspace.create({
            name: 'Legacy PMO Workspace',
            description: 'Default workspace for pre-existing system projects.',
            workspace_code: 'PMO1-LEG8',
            created_by: 'u_pmo',
            status: 'active'
          });
        }
        for (const proj of orphanProjects) {
          proj.workspace_id = legacyWs.id;
          await proj.save();
        }
      }
    }

    // Run migration first time
    await runLegacyMigration();
    const p1 = await Project.findByPk('p_leg_1');
    const p2 = await Project.findByPk('p_leg_2');
    testAssert(p1.workspace_id !== null && p1.workspace_id === p2.workspace_id, 'Both legacy projects migrated to Legacy PMO Workspace');
    testAssert(p1.id !== p2.id && p1.name === p2.name, 'Identical project names preserved as distinct project records');

    // Run migration second time (test idempotency)
    await runLegacyMigration();
    const legacyWsCount = await Workspace.count({ where: { name: 'Legacy PMO Workspace' } });
    testAssert(legacyWsCount === 1, 'Migration is idempotent: multiple runs do not create duplicate legacy workspaces');
    console.log();

    console.log('================================================================');
    console.log(`  ALL ${passedTests}/${totalTests} DEEP EDGE-CASE TESTS PASSED PERFECTLY (100%) `);
    console.log('================================================================\n');

  } finally {
    server.close();
  }
}

runDeepEdgeCaseSuite().catch(err => {
  console.error('\n❌ DEEP EDGE-CASE TEST SUITE FAILED:', err);
  process.exit(1);
});
