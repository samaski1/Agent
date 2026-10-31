/**
 * Automated Test Suite: Workspace Assignees Scoping & Role Edge Cases
 * Verification for:
 * 1. Assignee list scoping to active workspace members
 * 2. Exclusion of company managers/PMOs who are NOT members of the active workspace
 * 3. Immediate inclusion of newly approved/invited team members in state and assignee list
 * 4. Immediate exclusion of removed members (soft-delete status = 'removed')
 * 5. Role-based privacy aspects (Team Member workload masking, Manager/PMO full visibility)
 * 6. Multi-workspace isolation & workspace switching
 * 7. Global cross-workspace fallback view per role (PMO, Manager, Team Member, Leadership)
 */

process.env.NODE_ENV = 'test';

const express = require('express');
const cookieParser = require('cookie-parser');
const bcrypt = require('bcrypt');
const assert = require('assert');
const {
  sequelize,
  User,
  Workspace,
  WorkspaceMember,
  WorkspaceAccessRequest,
  WorkspaceInvite,
  WorkspaceActivity,
  Project,
  Task,
  Notification
} = require('../models/index');
const workspacesRouter = require('../routes/workspaces');
const tasksRouter = require('../routes/tasks');

// Replicate selectUsers from AppContext.jsx for headless testing
function selectUsers(state) {
  if (!state) return [];
  const { currentUser, users, projects, activeWorkspaceId, workspaces, workspaceMembers } = state;
  const safeUsers = Array.isArray(users) ? users : [];
  const safeProjects = Array.isArray(projects) ? projects : [];

  const userMap = new Map();
  safeUsers.forEach(u => {
    if (u && u.id) userMap.set(u.id, u);
  });

  const harvestMemberUser = (m) => {
    if (!m) return;
    if (m.user && m.user.id && !userMap.has(m.user.id)) {
      userMap.set(m.user.id, m.user);
    }
  };

  if (Array.isArray(workspaceMembers)) {
    workspaceMembers.forEach(harvestMemberUser);
  }
  if (Array.isArray(workspaces)) {
    workspaces.forEach(ws => {
      if (ws.creator && ws.creator.id && !userMap.has(ws.creator.id)) {
        userMap.set(ws.creator.id, ws.creator);
      }
      if (Array.isArray(ws.members)) {
        ws.members.forEach(harvestMemberUser);
      }
    });
  }
  if (currentUser && currentUser.id && !userMap.has(currentUser.id)) {
    userMap.set(currentUser.id, currentUser);
  }

  // CASE 1: ACTIVE WORKSPACE IS SELECTED
  if (activeWorkspaceId) {
    const wsMemberUserIds = new Set();

    if (Array.isArray(workspaceMembers)) {
      workspaceMembers.forEach(m => {
        if (!m) return;
        const isActive = !m.status || m.status === 'active';
        const matchesWs = !m.workspace_id || m.workspace_id === activeWorkspaceId;
        if (isActive && matchesWs) {
          const uId = m.user_id || m.userId || m.user?.id || (typeof m === 'string' ? m : null);
          if (uId) wsMemberUserIds.add(uId);
        }
      });
    }

    const currentWs = (workspaces || []).find(w => w.id === activeWorkspaceId) || state.activeWorkspace;
    if (currentWs) {
      if (currentWs.created_by) wsMemberUserIds.add(currentWs.created_by);
      if (Array.isArray(currentWs.members)) {
        currentWs.members.forEach(m => {
          if (!m) return;
          const isActive = !m.status || m.status === 'active';
          if (isActive) {
            const uId = m.user_id || m.userId || m.user?.id || (typeof m === 'string' ? m : null);
            if (uId) wsMemberUserIds.add(uId);
          }
        });
      }
    }

    const wsProjects = safeProjects.filter(p => p.workspace_id === activeWorkspaceId);
    wsProjects.forEach(p => {
      if (Array.isArray(p.teamIds)) p.teamIds.forEach(id => wsMemberUserIds.add(id));
      if (p.managerId) wsMemberUserIds.add(p.managerId);
      if (p.pmoId) wsMemberUserIds.add(p.pmoId);
    });

    if (currentUser && currentUser.id) {
      const isMember = wsMemberUserIds.has(currentUser.id) || 
                       (currentWs && (currentWs.created_by === currentUser.id || currentWs.isAdmin)) ||
                       currentUser.role === 'PMO';
      if (isMember) {
        wsMemberUserIds.add(currentUser.id);
      }
    }

    const scopedWorkspaceUsers = [];
    wsMemberUserIds.forEach(uId => {
      const userObj = userMap.get(uId);
      if (userObj) {
        scopedWorkspaceUsers.push(userObj);
      }
    });

    if (currentUser?.role === 'Team Member') {
      return scopedWorkspaceUsers.map(u => 
        u.id === currentUser.id ? u : { ...u, workload: null }
      );
    }

    return scopedWorkspaceUsers;
  }

  // CASE 2: NO ACTIVE WORKSPACE SELECTED
  if (!currentUser) return Array.from(userMap.values());

  if (currentUser.role === 'Team Member') {
    const userWsIds = new Set((workspaces || []).map(w => w.id));
    const userProjects = safeProjects.filter(p => 
      (p.workspace_id && userWsIds.has(p.workspace_id)) ||
      p.teamIds?.includes(currentUser.id)
    );
    const coWorkerIds = new Set();
    userProjects.forEach(p => {
      p.teamIds?.forEach(id => coWorkerIds.add(id));
      if (p.managerId) coWorkerIds.add(p.managerId);
      if (p.pmoId) coWorkerIds.add(p.pmoId);
    });
    (workspaces || []).forEach(ws => {
      if (ws.created_by) coWorkerIds.add(ws.created_by);
      if (Array.isArray(ws.members)) {
        ws.members.forEach(m => {
          const uId = m.user_id || m.userId || m.user?.id;
          if (uId && (!m.status || m.status === 'active')) coWorkerIds.add(uId);
        });
      }
    });
    coWorkerIds.add(currentUser.id);

    return Array.from(userMap.values())
      .filter(u => coWorkerIds.has(u.id))
      .map(u => u.id === currentUser.id ? u : { ...u, workload: null });
  }

  if (currentUser.role === 'Manager') {
    const managedWsIds = new Set(
      (workspaces || []).filter(w => w.created_by === currentUser.id || w.isAdmin).map(w => w.id)
    );
    const teamUserIds = new Set();
    safeProjects.forEach(p => {
      if (p.managerId === currentUser.id || (p.workspace_id && managedWsIds.has(p.workspace_id))) {
        p.teamIds?.forEach(id => teamUserIds.add(id));
        if (p.managerId) teamUserIds.add(p.managerId);
        if (p.pmoId) teamUserIds.add(p.pmoId);
      }
    });
    (workspaces || []).forEach(ws => {
      if (managedWsIds.has(ws.id) || ws.created_by === currentUser.id) {
        if (ws.created_by) teamUserIds.add(ws.created_by);
        if (Array.isArray(ws.members)) {
          ws.members.forEach(m => {
            const uId = m.user_id || m.userId || m.user?.id;
            if (uId && (!m.status || m.status === 'active')) teamUserIds.add(uId);
          });
        }
      }
    });
    teamUserIds.add(currentUser.id);

    return Array.from(userMap.values()).filter(u => teamUserIds.has(u.id));
  }

  return Array.from(userMap.values());
}

async function runEdgeCasesSuite() {
  console.log('=================================================================');
  console.log('  STARTING WORKSPACE ASSIGNEES & ROLE EDGE CASES TEST SUITE      ');
  console.log('=================================================================\n');

  // 1. Sync Database
  await sequelize.sync({ force: true });
  console.log('[Setup] Database synced in test mode.');

  // 2. Seed Users across all 4 roles
  const passwordHash = await bcrypt.hash('TestPass123!', 10);
  const testUsers = [
    { id: 'u1', name: 'Thrishin Anchan', email: 'thrishin@deloitte.com', role: 'PMO', password_hash: passwordHash, department: 'PMO', workload: 65 },
    { id: 'u2', name: 'Pratik Deshmukh', email: 'pratik@deloitte.com', role: 'Manager', password_hash: passwordHash, department: 'Engineering', workload: 70 },
    { id: 'u3', name: 'Sachin Maski', email: 'sachin@deloitte.com', role: 'Team Member', password_hash: passwordHash, department: 'Engineering', workload: 45 },
    { id: 'u4', name: 'Karan Joshi', email: 'karan@deloitte.com', role: 'Manager', password_hash: passwordHash, department: 'Digital', workload: 80 },
    { id: 'u5', name: 'Pritish Naik', email: 'pritish@deloitte.com', role: 'Leadership', password_hash: passwordHash, department: 'Executive', workload: 30 },
    { id: 'u6', name: 'Sneha Patel', email: 'sneha@deloitte.com', role: 'Team Member', password_hash: passwordHash, department: 'QA', workload: 50 }
  ];
  await User.bulkCreate(testUsers);
  console.log('[Setup] Seeded 6 users across all roles (PMO, Managers, Team Members, Leadership).\n');

  // 3. Set up Express App
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/workspaces', workspacesRouter);
  app.use('/api/tasks', tasksRouter);

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}/api/workspaces`;

  async function apiRequest(endpoint, { method = 'GET', userId, body } = {}) {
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

  try {
    // ----------------------------------------------------
    // TEST 1: Manager creates Workspace Alpha
    // ----------------------------------------------------
    console.log('Running Test 1: Manager Pratik (u2) creates Workspace Alpha...');
    const wsAlphaRes = await apiRequest('/', {
      method: 'POST',
      userId: 'u2',
      body: { name: 'Workspace Alpha', description: 'Alpha Core Portfolio' }
    });
    assert.strictEqual(wsAlphaRes.status, 201, 'Workspace Alpha creation must succeed');
    const wsAlpha = wsAlphaRes.data.workspace;
    const wsAlphaCode = wsAlphaRes.data.workspace_code;
    assert.ok(wsAlpha && wsAlpha.id, 'Workspace Alpha must have an ID');
    assert.ok(wsAlphaCode, 'Workspace Alpha must return access code');
    console.log(`✔ Test 1 PASSED: Workspace Alpha created (ID: ${wsAlpha.id}, Code: ${wsAlphaCode})`);

    // ----------------------------------------------------
    // TEST 2: Team Member Sachin (u3) requests access & Manager Pratik (u2) approves
    // ----------------------------------------------------
    console.log('\nRunning Test 2: Sachin (u3) requests access & Pratik (u2) approves...');
    const reqRes = await apiRequest('/request-by-code', {
      method: 'POST',
      userId: 'u3',
      body: { workspace_code: wsAlphaCode, reason: 'Joining project frontend team' }
    });
    assert.strictEqual(reqRes.status, 201, 'Request by code must succeed');
    const accessReqId = reqRes.data.request.id;

    // Approve the request
    const approveRes = await apiRequest(`/${wsAlpha.id}/requests/${accessReqId}/approve`, {
      method: 'POST',
      userId: 'u2'
    });
    assert.strictEqual(approveRes.status, 200, 'Approval must return 200 OK');
    console.log('✔ Test 2 PASSED: Sachin (u3) access request approved into Workspace Alpha');

    // ----------------------------------------------------
    // TEST 3: GET /api/workspaces/:id/members returns active members of Alpha
    // ----------------------------------------------------
    console.log('\nRunning Test 3: Verify GET /api/workspaces/:id/members for Workspace Alpha...');
    const membersRes = await apiRequest(`/${wsAlpha.id}/members`, {
      method: 'GET',
      userId: 'u2'
    });
    assert.strictEqual(membersRes.status, 200, 'Listing members must return 200 OK');
    const alphaMembers = membersRes.data;
    const alphaMemberUserIds = alphaMembers.map(m => m.user_id);
    assert.ok(alphaMemberUserIds.includes('u2'), 'Pratik (Manager creator) must be an active member');
    assert.ok(alphaMemberUserIds.includes('u3'), 'Sachin (Team Member approved) must be an active member');
    assert.ok(!alphaMemberUserIds.includes('u4'), 'Karan Joshi (unrelated Manager) must NOT be in Workspace Alpha');
    assert.ok(!alphaMemberUserIds.includes('u6'), 'Sneha Patel (unrelated Team Member) must NOT be in Workspace Alpha');
    console.log(`✔ Test 3 PASSED: Workspace Alpha members correctly scoped: ${alphaMemberUserIds.join(', ')}`);

    // ----------------------------------------------------
    // TEST 4: Frontend selectUsers scoping when activeWorkspaceId = Workspace Alpha
    // (Exact bug reproduction and verification)
    // ----------------------------------------------------
    console.log('\nRunning Test 4: Verify selectUsers() excludes unrelated Manager (Karan Joshi) and includes approved Team Member (Sachin)...');
    
    // Simulate AppContext state for Workspace Alpha
    const stateAlphaManager = {
      currentUser: testUsers.find(u => u.id === 'u2'), // Pratik (Manager)
      activeWorkspaceId: wsAlpha.id,
      activeWorkspace: { ...wsAlpha, members: alphaMembers },
      workspaces: [{ ...wsAlpha, members: alphaMembers }],
      workspaceMembers: alphaMembers,
      users: testUsers,
      projects: [{ id: 'p1', name: 'Alpha Project 1', workspace_id: wsAlpha.id, managerId: 'u2', teamIds: ['u2', 'u3'] }],
      tasks: []
    };

    const scopedUsersAlpha = selectUsers(stateAlphaManager);
    const scopedUserIds = scopedUsersAlpha.map(u => u.id);

    console.log('   Scoped users in Assignee dropdown:', scopedUsersAlpha.map(u => `${u.name} (${u.role})`));

    // CRITICAL ASSERTIONS:
    assert.ok(scopedUserIds.includes('u3'), 'Sachin Maski (Team Member) MUST be in the Assignee dropdown!');
    assert.ok(scopedUserIds.includes('u2'), 'Pratik Deshmukh (Manager) MUST be in the Assignee dropdown!');
    assert.ok(!scopedUserIds.includes('u4'), 'Karan Joshi (unrelated Manager) MUST NOT be in the Assignee dropdown!');
    assert.ok(!scopedUserIds.includes('u6'), 'Sneha Patel (unrelated Team Member) MUST NOT be in the Assignee dropdown!');
    console.log('✔ Test 4 PASSED: Assignee dropdown strictly contains Workspace Alpha members and excludes Karan Joshi');

    // ----------------------------------------------------
    // TEST 5: Role-based Privacy for Team Member inside Workspace Alpha
    // ----------------------------------------------------
    console.log('\nRunning Test 5: Verify role privacy for Team Member Sachin (u3) inside Workspace Alpha...');
    const stateAlphaTeamMember = {
      ...stateAlphaManager,
      currentUser: testUsers.find(u => u.id === 'u3') // Sachin Maski (Team Member)
    };

    const tmScopedUsers = selectUsers(stateAlphaTeamMember);
    const tmSachin = tmScopedUsers.find(u => u.id === 'u3');
    const tmPratik = tmScopedUsers.find(u => u.id === 'u2');

    assert.strictEqual(tmSachin.workload, 45, 'Team member own workload must remain visible');
    assert.strictEqual(tmPratik.workload, null, 'Co-worker workload must be masked as null for Team Member view');
    console.log('✔ Test 5 PASSED: Team member workload privacy rules strictly enforced inside workspace');

    // ----------------------------------------------------
    // TEST 6: Manager removes member -> Immediate exclusion from selectUsers
    // ----------------------------------------------------
    console.log('\nRunning Test 6: Remove Sachin (u3) from Workspace Alpha and verify immediate exclusion...');
    const removeRes = await apiRequest(`/${wsAlpha.id}/members/u3`, {
      method: 'DELETE',
      userId: 'u2'
    });
    assert.strictEqual(removeRes.status, 200, 'Member removal must return 200 OK');

    // Fetch updated members
    const updatedMembersRes = await apiRequest(`/${wsAlpha.id}/members`, {
      method: 'GET',
      userId: 'u2'
    });
    const updatedMembers = updatedMembersRes.data;
    assert.ok(!updatedMembers.some(m => m.user_id === 'u3'), 'Sachin must no longer be an active member in API response');

    // Test selectUsers with updated members (reflecting REMOVE_WORKSPACE_MEMBER action)
    const stateAfterRemoval = {
      ...stateAlphaManager,
      workspaces: [{ ...wsAlpha, members: updatedMembers }],
      workspaceMembers: updatedMembers,
      projects: [{ id: 'p1', name: 'Alpha Project 1', workspace_id: wsAlpha.id, managerId: 'u2', teamIds: ['u2'] }]
    };
    const usersAfterRemoval = selectUsers(stateAfterRemoval).map(u => u.id);
    assert.ok(!usersAfterRemoval.includes('u3'), 'Removed member Sachin must NOT appear in Assignee dropdown after removal');
    console.log('✔ Test 6 PASSED: Removed member immediately excluded from Assignee list');

    // ----------------------------------------------------
    // TEST 7: Multi-Workspace Isolation & Workspace Switching
    // ----------------------------------------------------
    console.log('\nRunning Test 7: Manager Karan (u4) creates Workspace Beta with Sneha (u6)...');
    const wsBetaRes = await apiRequest('/', {
      method: 'POST',
      userId: 'u4',
      body: { name: 'Workspace Beta', description: 'Beta Digital Platform' }
    });
    const wsBeta = wsBetaRes.data.workspace;
    const wsBetaCode = wsBetaRes.data.workspace_code;

    // Sneha joins Workspace Beta
    const snehaReq = await apiRequest('/request-by-code', {
      method: 'POST',
      userId: 'u6',
      body: { workspace_code: wsBetaCode, reason: 'QA Engineer for Beta' }
    });
    await apiRequest(`/${wsBeta.id}/requests/${snehaReq.data.request.id}/approve`, {
      method: 'POST',
      userId: 'u4'
    });

    const betaMembersRes = await apiRequest(`/${wsBeta.id}/members`, {
      method: 'GET',
      userId: 'u4'
    });
    const betaMembers = betaMembersRes.data;

    // Switch to Workspace Beta in selectUsers
    const stateBeta = {
      currentUser: testUsers.find(u => u.id === 'u4'), // Karan Joshi (Manager)
      activeWorkspaceId: wsBeta.id,
      activeWorkspace: { ...wsBeta, members: betaMembers },
      workspaces: [{ ...wsAlpha, members: updatedMembers }, { ...wsBeta, members: betaMembers }],
      workspaceMembers: betaMembers,
      users: testUsers,
      projects: [{ id: 'p_beta', name: 'Beta Project', workspace_id: wsBeta.id, managerId: 'u4', teamIds: ['u4', 'u6'] }],
      tasks: []
    };

    const betaScopedUsers = selectUsers(stateBeta).map(u => u.id);
    assert.ok(betaScopedUsers.includes('u4'), 'Karan Joshi MUST be in Workspace Beta assignees');
    assert.ok(betaScopedUsers.includes('u6'), 'Sneha Patel MUST be in Workspace Beta assignees');
    assert.ok(!betaScopedUsers.includes('u2'), 'Pratik Deshmukh MUST NOT be in Workspace Beta assignees');
    console.log('✔ Test 7 PASSED: Workspace Beta strictly isolated to Karan Joshi & Sneha Patel');

    // ----------------------------------------------------
    // TEST 8: Cross-Workspace (Global view, activeWorkspaceId = null) per Role
    // ----------------------------------------------------
    console.log('\nRunning Test 8: Cross-workspace global view fallback per role...');
    
    // PMO View
    const pmoGlobalState = {
      currentUser: testUsers.find(u => u.id === 'u1'),
      activeWorkspaceId: null,
      workspaces: [{ ...wsAlpha, members: updatedMembers }, { ...wsBeta, members: betaMembers }],
      users: testUsers,
      projects: []
    };
    const pmoGlobalUsers = selectUsers(pmoGlobalState);
    assert.strictEqual(pmoGlobalUsers.length, testUsers.length, 'PMO cross-workspace view must have access to all users');

    // Leadership View
    const leadGlobalState = {
      ...pmoGlobalState,
      currentUser: testUsers.find(u => u.id === 'u5')
    };
    const leadGlobalUsers = selectUsers(leadGlobalState);
    assert.strictEqual(leadGlobalUsers.length, testUsers.length, 'Leadership cross-workspace view must have access to all users');

    // Manager View
    const managerGlobalState = {
      currentUser: testUsers.find(u => u.id === 'u4'), // Karan Joshi
      activeWorkspaceId: null,
      workspaces: [{ ...wsBeta, members: betaMembers, created_by: 'u4' }],
      users: testUsers,
      projects: [{ id: 'p_beta', workspace_id: wsBeta.id, managerId: 'u4', teamIds: ['u4', 'u6'] }]
    };
    const mgrGlobalUsers = selectUsers(managerGlobalState).map(u => u.id);
    assert.ok(mgrGlobalUsers.includes('u4'), 'Manager sees self in global view');
    assert.ok(mgrGlobalUsers.includes('u6'), 'Manager sees workspace/project teammates in global view');
    assert.ok(!mgrGlobalUsers.includes('u2'), 'Manager does not see unrelated managers in global view');
    console.log('✔ Test 8 PASSED: Cross-workspace fallbacks verified for PMO, Leadership, and Manager');

    // ----------------------------------------------------
    // TEST 9: Invite Link Re-activation and Member Re-inclusion
    // ----------------------------------------------------
    console.log('\nRunning Test 9: Direct invite acceptance re-activates Sachin into Workspace Alpha...');
    const inviteRes = await apiRequest(`/${wsAlpha.id}/invites`, {
      method: 'POST',
      userId: 'u2',
      body: { email: 'sachin@deloitte.com' }
    });
    assert.strictEqual(inviteRes.status, 201, 'Invite creation must succeed');
    const inviteToken = inviteRes.data.invite.token;

    const acceptRes = await apiRequest('/invites/accept', {
      method: 'POST',
      userId: 'u3',
      body: { token: inviteToken }
    });
    assert.strictEqual(acceptRes.status, 200, 'Invite acceptance must succeed');

    const alphaMembersReactivated = (await apiRequest(`/${wsAlpha.id}/members`, { method: 'GET', userId: 'u2' })).data;
    const reactivatedUserIds = alphaMembersReactivated.map(m => m.user_id);
    assert.ok(reactivatedUserIds.includes('u3'), 'Sachin must be re-activated as active member of Workspace Alpha');

    const stateReactivated = {
      ...stateAlphaManager,
      workspaceMembers: alphaMembersReactivated
    };
    const usersReactivated = selectUsers(stateReactivated).map(u => u.id);
    assert.ok(usersReactivated.includes('u3'), 'Sachin must immediately re-appear in Assignee list');
    console.log('✔ Test 9 PASSED: Direct invite acceptance reactivated member into Assignee list');

    console.log('\n=================================================================');
    console.log('  ALL 9 WORKSPACE ASSIGNEE EDGE CASE TESTS PASSED PERFECTLY!     ');
    console.log('=================================================================\n');

  } finally {
    server.close();
  }
}

runEdgeCasesSuite().catch(err => {
  console.error('\n❌ Test Suite Failed:', err);
  process.exit(1);
});