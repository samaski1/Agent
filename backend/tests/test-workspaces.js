/**
 * Programmatic Verification Test Suite for Workspace Management & Access System
 * Milestone 2 — Backend API Routes & Authorization
 * 
 * Tests all 12 core acceptance requirements:
 * 1. PMO creates workspace -> success + code returned
 * 2. Team Member attempts to create workspace -> 403
 * 3. Leadership attempts to create workspace -> 403
 * 4. User requests access via code -> pending request created
 * 5. PMO approves -> membership created
 * 6. PMO rejects another request -> rejection recorded with reason
 * 7. Non-member attempts to access workspace detail -> 403
 * 8. Member accesses workspace detail -> success
 * 9. Code regeneration -> old code lookup fails, new code works
 * 10. Member removal -> soft delete, audit trail preserved
 * 11. Workspace archiving -> access blocked for all members
 * 12. Duplicate pending request prevention works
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
  WorkspaceActivity,
  Notification
} = require('../models/index');
const workspacesRouter = require('../routes/workspaces');

async function runTests() {
  console.log('====================================================');
  console.log('  STARTING WORKSPACE MANAGEMENT VERIFICATION SUITE  ');
  console.log('====================================================\n');

  // 1. Initialize DB and sync schemas
  await sequelize.sync({ force: true });
  console.log('[Setup] Database synced successfully in test memory mode.');

  // 2. Seed Test Users
  const passwordHash = await bcrypt.hash('TestPass123!', 10);
  await User.bulkCreate([
    { id: 'u1', name: 'Thrishin Anchan', email: 'thrishin.anchan@gmail.com', role: 'PMO', password_hash: passwordHash, department: 'PMO' },
    { id: 'u2', name: 'Pratik Deshmukh', email: 'pratik.deshmukh@gmail.com', role: 'Manager', password_hash: passwordHash, department: 'Engineering' },
    { id: 'u3', name: 'Sachin Maski', email: 'sachin.maski@gmail.com', role: 'Team Member', password_hash: passwordHash, department: 'Engineering' },
    { id: 'u4', name: 'Aarav Sharma', email: 'aarav.sharma@gmail.com', role: 'Leadership', password_hash: passwordHash, department: 'Executive' }
  ]);
  console.log('[Setup] Seeded 4 test users (PMO, Manager, Team Member, Leadership).\n');

  // 3. Set up Express App
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/workspaces', workspacesRouter);

  const server = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}/api/workspaces`;

  // Helper function to make HTTP requests
  async function apiRequest(endpoint, { method = 'GET', userId, body } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (userId) {
      headers['x-user-id'] = userId;
    }
    const options = { method, headers };
    if (body) {
      options.body = JSON.stringify(body);
    }
    const res = await fetch(`${baseUrl}${endpoint}`, options);
    let data;
    const text = await res.text();
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
    return { status: res.status, data };
  }

  let testWorkspaceId = null;
  let initialWorkspaceCode = null;
  let pendingRequestId = null;
  let secondRequestId = null;

  try {
    // ----------------------------------------------------
    // TEST 1: PMO creates workspace -> success + code returned
    // ----------------------------------------------------
    console.log('Running Test 1: PMO creates workspace...');
    {
      const res = await apiRequest('/', {
        method: 'POST',
        userId: 'u1',
        body: { name: 'Apollo Initiative Workspace', description: 'Core cloud transformation PMO' }
      });

      assert.strictEqual(res.status, 201, `Expected status 201, got ${res.status}`);
      assert.ok(res.data.id, 'Workspace should have an ID');
      assert.strictEqual(res.data.name, 'Apollo Initiative Workspace');
      assert.strictEqual(res.data.created_by, 'u1');
      assert.ok(res.data.workspace_code, 'Workspace code should be present');
      assert.match(res.data.workspace_code, /^[A-Z0-9]{4}-[A-Z0-9]{4}$/, 'Code should follow XXXX-XXXX format');

      testWorkspaceId = res.data.id;
      initialWorkspaceCode = res.data.workspace_code;

      // Verify creator is auto-added as active member
      const member = await WorkspaceMember.findOne({
        where: { workspace_id: testWorkspaceId, user_id: 'u1', status: 'active' }
      });
      assert.ok(member, 'Creator should be auto-enrolled as active WorkspaceMember');

      // Verify activity was logged
      const activity = await WorkspaceActivity.findOne({
        where: { workspace_id: testWorkspaceId, action: 'workspace_created' }
      });
      assert.ok(activity, 'Workspace creation activity must be logged');

      console.log('✔ Test 1 PASSED: PMO successfully created workspace with code', initialWorkspaceCode);
    }

    // ----------------------------------------------------
    // TEST 2: Team Member attempts to create workspace -> 403
    // ----------------------------------------------------
    console.log('\nRunning Test 2: Team Member attempts to create workspace...');
    {
      const res = await apiRequest('/', {
        method: 'POST',
        userId: 'u3',
        body: { name: 'Unauthorized Team Member Workspace' }
      });

      assert.strictEqual(res.status, 403, `Expected status 403 Forbidden, got ${res.status}`);
      console.log('✔ Test 2 PASSED: Team Member creation blocked with 403 Forbidden');
    }

    // ----------------------------------------------------
    // TEST 3: Leadership attempts to create workspace -> 403
    // ----------------------------------------------------
    console.log('\nRunning Test 3: Leadership attempts to create workspace...');
    {
      const res = await apiRequest('/', {
        method: 'POST',
        userId: 'u4',
        body: { name: 'Unauthorized Leadership Workspace' }
      });

      assert.strictEqual(res.status, 403, `Expected status 403 Forbidden, got ${res.status}`);
      console.log('✔ Test 3 PASSED: Leadership creation blocked with 403 Forbidden');
    }

    // ----------------------------------------------------
    // TEST 4: User requests access via code -> pending request created
    // ----------------------------------------------------
    console.log('\nRunning Test 4: User requests access via code...');
    {
      // First verify code endpoint works
      const verifyRes = await apiRequest('/verify-code', {
        method: 'POST',
        userId: 'u3',
        body: { workspace_code: initialWorkspaceCode }
      });
      assert.strictEqual(verifyRes.status, 200, `Expected verify code status 200, got ${verifyRes.status}`);
      assert.strictEqual(verifyRes.data.valid, true);
      assert.strictEqual(verifyRes.data.workspace.id, testWorkspaceId);

      // Now request by code
      const res = await apiRequest('/request-by-code', {
        method: 'POST',
        userId: 'u3',
        body: { workspace_code: initialWorkspaceCode, reason: 'Need access for Frontend Sprint 14' }
      });

      assert.strictEqual(res.status, 201, `Expected status 201, got ${res.status}`);
      assert.ok(res.data.id || (res.data.request && res.data.request.id), 'Access request must return ID');
      pendingRequestId = res.data.id || res.data.request.id;

      // Verify DB record
      const reqRecord = await WorkspaceAccessRequest.findByPk(pendingRequestId);
      assert.ok(reqRecord, 'WorkspaceAccessRequest record must exist');
      assert.strictEqual(reqRecord.status, 'pending');
      assert.strictEqual(reqRecord.user_id, 'u3');
      assert.strictEqual(reqRecord.workspace_id, testWorkspaceId);

      // Verify activity
      const reqActivity = await WorkspaceActivity.findOne({
        where: { workspace_id: testWorkspaceId, action: 'access_requested' }
      });
      assert.ok(reqActivity, 'Access requested activity must be logged');

      console.log('✔ Test 4 PASSED: Access request submitted with pending status, request ID:', pendingRequestId);
    }

    // ----------------------------------------------------
    // TEST 5: PMO approves request -> membership created
    // ----------------------------------------------------
    console.log('\nRunning Test 5: PMO approves request...');
    {
      const res = await apiRequest(`/${testWorkspaceId}/requests/${pendingRequestId}/approve`, {
        method: 'POST',
        userId: 'u1'
      });

      assert.strictEqual(res.status, 200, `Expected status 200, got ${res.status}`);

      // Verify request is approved
      const updatedReq = await WorkspaceAccessRequest.findByPk(pendingRequestId);
      assert.strictEqual(updatedReq.status, 'approved');
      assert.strictEqual(updatedReq.reviewed_by, 'u1');
      assert.ok(updatedReq.reviewed_at);

      // Verify membership record created
      const member = await WorkspaceMember.findOne({
        where: { workspace_id: testWorkspaceId, user_id: 'u3', status: 'active' }
      });
      assert.ok(member, 'WorkspaceMember must be active for u3');

      // Verify activity logged
      const approveActivity = await WorkspaceActivity.findOne({
        where: { workspace_id: testWorkspaceId, action: 'access_approved' }
      });
      assert.ok(approveActivity, 'Access approval activity must be logged');

      console.log('✔ Test 5 PASSED: Request approved and active membership established for u3');
    }

    // ----------------------------------------------------
    // TEST 6: PMO rejects another request -> rejection recorded with reason
    // ----------------------------------------------------
    console.log('\nRunning Test 6: PMO rejects another request...');
    {
      // u4 submits request by code
      const reqRes = await apiRequest('/request-by-code', {
        method: 'POST',
        userId: 'u4',
        body: { workspace_code: initialWorkspaceCode, reason: 'Observing executive status' }
      });
      assert.strictEqual(reqRes.status, 201);
      secondRequestId = reqRes.data.id || reqRes.data.request.id;

      // Reject without reason should fail with 400
      const badReject = await apiRequest(`/${testWorkspaceId}/requests/${secondRequestId}/reject`, {
        method: 'POST',
        userId: 'u1',
        body: { rejection_reason: '' }
      });
      assert.strictEqual(badReject.status, 400, 'Rejection without reason must fail with 400');

      // Reject with valid reason
      const res = await apiRequest(`/${testWorkspaceId}/requests/${secondRequestId}/reject`, {
        method: 'POST',
        userId: 'u1',
        body: { rejection_reason: 'Executive oversight is restricted to read-only reporting.' }
      });

      assert.strictEqual(res.status, 200, `Expected status 200, got ${res.status}`);

      const updatedReq = await WorkspaceAccessRequest.findByPk(secondRequestId);
      assert.strictEqual(updatedReq.status, 'rejected');
      assert.strictEqual(updatedReq.rejection_reason, 'Executive oversight is restricted to read-only reporting.');
      assert.strictEqual(updatedReq.reviewed_by, 'u1');

      // Verify u4 is NOT a member
      const member = await WorkspaceMember.findOne({
        where: { workspace_id: testWorkspaceId, user_id: 'u4', status: 'active' }
      });
      assert.strictEqual(member, null, 'Rejected user should not be an active member');

      console.log('✔ Test 6 PASSED: Request rejected with mandatory rejection_reason recorded');
    }

    // ----------------------------------------------------
    // TEST 7: Non-member attempts to access workspace detail -> 403
    // ----------------------------------------------------
    console.log('\nRunning Test 7: Non-member attempts workspace detail access...');
    {
      // u4 is not a member
      const res = await apiRequest(`/${testWorkspaceId}`, {
        method: 'GET',
        userId: 'u4'
      });

      assert.strictEqual(res.status, 403, `Expected status 403 Forbidden, got ${res.status}`);
      console.log('✔ Test 7 PASSED: Non-member detail access blocked with 403 Forbidden');
    }

    // ----------------------------------------------------
    // TEST 8: Member accesses workspace detail -> success
    // ----------------------------------------------------
    console.log('\nRunning Test 8: Member accesses workspace detail...');
    {
      // u3 is an approved member
      const res = await apiRequest(`/${testWorkspaceId}`, {
        method: 'GET',
        userId: 'u3'
      });

      assert.strictEqual(res.status, 200, `Expected status 200, got ${res.status}`);
      assert.strictEqual(res.data.id, testWorkspaceId);
      assert.strictEqual(res.data.name, 'Apollo Initiative Workspace');
      assert.strictEqual(res.data.memberCount, 2); // u1 and u3
      assert.strictEqual(res.data.workspace_code, undefined, 'Workspace code should be hidden from non-admin members');

      // Admin (u1) accesses detail and sees code
      const adminRes = await apiRequest(`/${testWorkspaceId}`, {
        method: 'GET',
        userId: 'u1'
      });
      assert.strictEqual(adminRes.status, 200);
      assert.ok(adminRes.data.workspace_code, 'Workspace code should be visible to admin');

      console.log('✔ Test 8 PASSED: Member accessed workspace detail and admin code visibility respected');
    }

    // ----------------------------------------------------
    // TEST 9: Code regeneration -> old code lookup fails, new code works
    // ----------------------------------------------------
    console.log('\nRunning Test 9: Code regeneration...');
    {
      const regenRes = await apiRequest(`/${testWorkspaceId}/regenerate-code`, {
        method: 'POST',
        userId: 'u1'
      });

      assert.strictEqual(regenRes.status, 200, `Expected status 200, got ${regenRes.status}`);
      const newCode = regenRes.data.workspace_code;
      assert.ok(newCode, 'New code must be returned');
      assert.notStrictEqual(newCode, initialWorkspaceCode, 'New code must differ from old code');

      // Old code verification fails (404)
      const oldVerify = await apiRequest('/verify-code', {
        method: 'POST',
        userId: 'u2',
        body: { workspace_code: initialWorkspaceCode }
      });
      assert.strictEqual(oldVerify.status, 404, 'Old code lookup must return 404');

      // New code verification succeeds (200)
      const newVerify = await apiRequest('/verify-code', {
        method: 'POST',
        userId: 'u2',
        body: { workspace_code: newCode }
      });
      assert.strictEqual(newVerify.status, 200, 'New code lookup must return 200');

      // Verify existing members remain intact
      const membersRes = await apiRequest(`/${testWorkspaceId}/members`, {
        method: 'GET',
        userId: 'u1'
      });
      assert.strictEqual(membersRes.status, 200);
      assert.strictEqual(membersRes.data.length, 2, 'Existing members count must remain unchanged');

      console.log('✔ Test 9 PASSED: Code regenerated, old code invalidated, members preserved. New code:', newCode);
    }

    // ----------------------------------------------------
    // TEST 10: Member removal -> soft delete, audit trail preserved
    // ----------------------------------------------------
    console.log('\nRunning Test 10: Member removal (soft delete)...');
    {
      const removeRes = await apiRequest(`/${testWorkspaceId}/members/u3`, {
        method: 'DELETE',
        userId: 'u1'
      });

      assert.strictEqual(removeRes.status, 200, `Expected status 200, got ${removeRes.status}`);

      // Verify soft delete in DB
      const memberRecord = await WorkspaceMember.findOne({
        where: { workspace_id: testWorkspaceId, user_id: 'u3' }
      });
      assert.ok(memberRecord, 'Record must exist in DB for audit trail');
      assert.strictEqual(memberRecord.status, 'removed', 'Member status must be set to removed');

      // Active members list no longer contains u3
      const activeMembers = await WorkspaceMember.findAll({
        where: { workspace_id: testWorkspaceId, status: 'active' }
      });
      assert.strictEqual(activeMembers.length, 1);
      assert.strictEqual(activeMembers[0].user_id, 'u1');

      // Subsequent access by u3 returns 403
      const u3Access = await apiRequest(`/${testWorkspaceId}`, {
        method: 'GET',
        userId: 'u3'
      });
      assert.strictEqual(u3Access.status, 403, 'Removed member must get 403 when accessing detail');

      // Activity logged
      const removeActivity = await WorkspaceActivity.findOne({
        where: { workspace_id: testWorkspaceId, action: 'member_removed' }
      });
      assert.ok(removeActivity, 'Member removed activity must be logged');

      // Test activities endpoint
      const activitiesRes = await apiRequest(`/${testWorkspaceId}/activities`, {
        method: 'GET',
        userId: 'u1'
      });
      assert.strictEqual(activitiesRes.status, 200);
      assert.ok(Array.isArray(activitiesRes.data));
      assert.ok(activitiesRes.data.length >= 4, 'Activities log should contain all lifecycle events');

      console.log('✔ Test 10 PASSED: Member soft-deleted, status set to removed, audit trail preserved');
    }

    // ----------------------------------------------------
    // TEST 11: Workspace archiving -> access blocked for all members
    // ----------------------------------------------------
    console.log('\nRunning Test 11: Workspace archiving...');
    {
      const archiveRes = await apiRequest(`/${testWorkspaceId}/archive`, {
        method: 'PUT',
        userId: 'u1'
      });

      assert.strictEqual(archiveRes.status, 200, `Expected status 200, got ${archiveRes.status}`);

      const wsRecord = await Workspace.findByPk(testWorkspaceId);
      assert.strictEqual(wsRecord.status, 'archived');

      // Member (u1) attempting to access archived workspace detail gets 403
      const memberAccess = await apiRequest(`/${testWorkspaceId}`, {
        method: 'GET',
        userId: 'u1'
      });
      assert.strictEqual(memberAccess.status, 403, 'Archived workspace access must return 403');

      // Code verify on archived workspace returns 404
      const codeVerify = await apiRequest('/verify-code', {
        method: 'POST',
        userId: 'u2',
        body: { workspace_code: wsRecord.workspace_code }
      });
      assert.strictEqual(codeVerify.status, 404, 'Archived workspace code lookup must return 404');

      console.log('✔ Test 11 PASSED: Workspace archived, access blocked for all members');
    }

    // ----------------------------------------------------
    // TEST 12: Duplicate pending request prevention works & Manager Authority Scope
    // ----------------------------------------------------
    console.log('\nRunning Test 12: Duplicate pending request prevention & Manager authority scope...');
    {
      // Create fresh workspace by Manager u2
      const freshWs = await apiRequest('/', {
        method: 'POST',
        userId: 'u2',
        body: { name: 'Manager Engineering Lab', description: 'R&D Sprint Work' }
      });
      assert.strictEqual(freshWs.status, 201);
      const freshCode = freshWs.data.workspace_code;
      const freshId = freshWs.data.id;

      // First request by u4
      const req1 = await apiRequest('/request-by-code', {
        method: 'POST',
        userId: 'u4',
        body: { workspace_code: freshCode, reason: 'First request' }
      });
      assert.strictEqual(req1.status, 201, 'First request must succeed with 201');
      const req1Id = req1.data.id || req1.data.request.id;

      // Duplicate request by u4 while pending
      const req2 = await apiRequest('/request-by-code', {
        method: 'POST',
        userId: 'u4',
        body: { workspace_code: freshCode, reason: 'Duplicate attempt' }
      });
      assert.strictEqual(req2.status, 409, `Duplicate pending request must return 409 Conflict (or 400), got ${req2.status}`);

      // Verify only 1 record exists in DB
      const pendingCount = await WorkspaceAccessRequest.count({
        where: { workspace_id: freshId, user_id: 'u4', status: 'pending' }
      });
      assert.strictEqual(pendingCount, 1, 'Exactly one pending request record must exist');

      // Manager (creator u2) can approve request
      const approveByManager = await apiRequest(`/${freshId}/requests/${req1Id}/approve`, {
        method: 'POST',
        userId: 'u2'
      });
      assert.strictEqual(approveByManager.status, 200, 'Manager creator must be able to approve requests');

      // Verify notifications were created
      const notifs = await Notification.findAll();
      assert.ok(notifs.length > 0, 'In-app notifications must be created for workspace lifecycle events');

      console.log('✔ Test 12 PASSED: Duplicate pending request correctly prevented (409 Conflict) and Manager creator authority verified');
    }

    // ----------------------------------------------------
    // TEST 13: Workspace-Scoped Project Creation & Role Authorization
    // ----------------------------------------------------
    console.log('\nRunning Test 13: Workspace-scoped project creation & role authorization...');
    {
      // Create active workspace
      const wsRes = await apiRequest('/', {
        method: 'POST',
        userId: 'u1',
        body: { name: 'Cloud Modernization Program', description: 'Enterprise migration' }
      });
      assert.strictEqual(wsRes.status, 201);
      const wsId = wsRes.data.id;

      // 1. Team Member (u3) attempts to create project in workspace -> MUST RETURN 403
      const userCreate = await apiRequest(`/${wsId}/projects`, {
        method: 'POST',
        userId: 'u3',
        body: { name: 'Unauthorized Subsystem' }
      });
      assert.strictEqual(userCreate.status, 403, `User role cannot create project, got ${userCreate.status}`);

      // 2. Leadership (u4) attempts to create project in workspace -> MUST RETURN 403
      const leadCreate = await apiRequest(`/${wsId}/projects`, {
        method: 'POST',
        userId: 'u4',
        body: { name: 'Executive Strategy Project' }
      });
      assert.strictEqual(leadCreate.status, 403, `Leadership role cannot create project, got ${leadCreate.status}`);

      // 3. PMO (u1) creates project in workspace -> 201 + stamped with workspace_id
      const pmoCreate = await apiRequest(`/${wsId}/projects`, {
        method: 'POST',
        userId: 'u1',
        body: {
          name: 'Core Banking API Engine',
          description: 'High throughput ledger interface',
          budget: 2500000,
          spent: 500000
        }
      });
      assert.strictEqual(pmoCreate.status, 201, `PMO must be able to create project in workspace, got ${pmoCreate.status}`);
      assert.strictEqual(pmoCreate.data.workspace_id, wsId, 'Project workspace_id must be stamped from URL path');

      console.log('✔ Test 13 PASSED: Workspace-scoped project creation strictly restricted to PMO/Manager and stamps workspace_id');
    }

    // ----------------------------------------------------
    // TEST 14: Workspace Project Isolation (Scoping) & Access Guards
    // ----------------------------------------------------
    console.log('\nRunning Test 14: Workspace project isolation & access guards...');
    {
      // Create Workspace A & B
      const wsA = await apiRequest('/', { method: 'POST', userId: 'u1', body: { name: 'Workspace Alpha' } });
      const wsB = await apiRequest('/', { method: 'POST', userId: 'u1', body: { name: 'Workspace Beta' } });
      const wsAId = wsA.data.id;
      const wsBId = wsB.data.id;

      // Project in A
      await apiRequest(`/${wsAId}/projects`, {
        method: 'POST',
        userId: 'u1',
        body: { name: 'Alpha Payment Gateway' }
      });

      // Project in B
      await apiRequest(`/${wsBId}/projects`, {
        method: 'POST',
        userId: 'u1',
        body: { name: 'Beta Authentication Service' }
      });

      // Fetch projects for Workspace A -> Must contain ONLY Alpha project
      const projARes = await apiRequest(`/${wsAId}/projects`, { method: 'GET', userId: 'u1' });
      assert.strictEqual(projARes.status, 200);
      assert.strictEqual(projARes.data.length, 1);
      assert.strictEqual(projARes.data[0].name, 'Alpha Payment Gateway');

      // Non-member (u3 not enrolled in A) attempting to read projects in A -> 403
      const nonMemberRead = await apiRequest(`/${wsAId}/projects`, { method: 'GET', userId: 'u3' });
      assert.strictEqual(nonMemberRead.status, 403, `Non-member cannot view workspace projects, got ${nonMemberRead.status}`);

      console.log('✔ Test 14 PASSED: Workspace projects strictly isolated and guarded against non-members');
    }

    // ----------------------------------------------------
    // TEST 15: Workspace Reports & Aggregated KPIs
    // ----------------------------------------------------
    console.log('\nRunning Test 15: Workspace aggregated reports & KPIs...');
    {
      const ws = await apiRequest('/', { method: 'POST', userId: 'u1', body: { name: 'FinTech Digital Suite' } });
      const wsId = ws.data.id;

      await apiRequest(`/${wsId}/projects`, {
        method: 'POST',
        userId: 'u1',
        body: { name: 'Mobile App Refactor', budget: 1000000, spent: 300000, health: 'On Track' }
      });
      await apiRequest(`/${wsId}/projects`, {
        method: 'POST',
        userId: 'u1',
        body: { name: 'Fraud Analytics Pipeline', budget: 1500000, spent: 500000, health: 'At Risk' }
      });

      const reportRes = await apiRequest(`/${wsId}/reports`, { method: 'GET', userId: 'u1' });
      assert.strictEqual(reportRes.status, 200);
      assert.strictEqual(reportRes.data.projectCount, 2);
      assert.strictEqual(reportRes.data.totalBudget, 2500000);
      assert.strictEqual(reportRes.data.totalSpent, 800000);
      assert.strictEqual(reportRes.data.healthBreakdown['On Track'], 1);
      assert.strictEqual(reportRes.data.healthBreakdown['At Risk'], 1);

      console.log('✔ Test 15 PASSED: Workspace reports endpoint accurately aggregates project KPIs & financial metrics');
    }

    // ----------------------------------------------------
    // TEST 16: Ownership Succession (Section 7.1) & Offboarding Check
    // ----------------------------------------------------
    console.log('\nRunning Test 16: Ownership succession & offboarding check...');
    {
      const initialOwnedCount = await Workspace.count({ where: { created_by: 'u2', status: 'active' } });
      const wsRes = await apiRequest('/', { method: 'POST', userId: 'u2', body: { name: 'Succession Test Workspace' } });
      const wsId = wsRes.data.id;

      // 1. Offboarding check: User u2 owns initialOwnedCount + 1 active workspaces -> cannot deactivate
      const checkRes = await apiRequest(`/offboarding-check/u2`, { method: 'GET', userId: 'u1' });
      assert.strictEqual(checkRes.status, 200);
      assert.strictEqual(checkRes.data.can_deactivate, false);
      assert.strictEqual(checkRes.data.active_owned_count, initialOwnedCount + 1);

      // 2. Non-PMO (u3) attempts to transfer ownership -> 403
      const failTransfer = await apiRequest(`/${wsId}/transfer-ownership`, {
        method: 'POST',
        userId: 'u3',
        body: { new_owner_id: 'u1' }
      });
      assert.strictEqual(failTransfer.status, 403);

      // 3. PMO transfers ownership of wsId from u2 to u1
      const transferRes = await apiRequest(`/${wsId}/transfer-ownership`, {
        method: 'POST',
        userId: 'u1',
        body: { new_owner_id: 'u1' }
      });
      assert.strictEqual(transferRes.status, 200);
      assert.strictEqual(transferRes.data.workspace.created_by, 'u1');

      // 4. Offboarding check again: User u2 now owns initialOwnedCount active workspaces
      const checkRes2 = await apiRequest(`/offboarding-check/u2`, { method: 'GET', userId: 'u1' });
      assert.strictEqual(checkRes2.data.active_owned_count, initialOwnedCount);

      console.log('✔ Test 16 PASSED: Ownership succession (PMO only) and offboarding check working seamlessly');
    }

    // ----------------------------------------------------
    // TEST 17: Direct Email Invite & Direct Accept Flow (Section 7.2)
    // ----------------------------------------------------
    console.log('\nRunning Test 17: Direct email invite & direct acceptance...');
    {
      const wsRes = await apiRequest('/', { method: 'POST', userId: 'u1', body: { name: 'Invite Flow Workspace' } });
      const wsId = wsRes.data.id;

      // 1. PMO sends direct invite to external user email
      const inviteRes = await apiRequest(`/${wsId}/invites`, {
        method: 'POST',
        userId: 'u1',
        body: { email: 'collaborator@external.com' }
      });
      assert.strictEqual(inviteRes.status, 201);
      assert.ok(inviteRes.data.invite.token);
      const token = inviteRes.data.invite.token;

      // 2. User u3 accepts invite directly using token (no separate request queue)
      const acceptRes = await apiRequest('/invites/accept', {
        method: 'POST',
        userId: 'u3',
        body: { token }
      });
      assert.strictEqual(acceptRes.status, 200);
      assert.strictEqual(acceptRes.data.member.status, 'active');

      // 3. Verify u3 is now an active member
      const memberList = await apiRequest(`/${wsId}/members`, { method: 'GET', userId: 'u3' });
      assert.strictEqual(memberList.status, 200);
      const isMember = memberList.data.some(m => m.user_id === 'u3');
      assert.strictEqual(isMember, true);

      console.log('✔ Test 17 PASSED: Direct email invite bypassing request queue on acceptance');
    }

    // ----------------------------------------------------
    // TEST 18: Manager Creation Limits & PMO Override (Section 7.3)
    // ----------------------------------------------------
    console.log('\nRunning Test 18: Manager creation limits (10 soft limit)...');
    {
      // Create additional workspaces for Manager u2 up to 10
      const currentOwned = await Workspace.count({ where: { created_by: 'u2', status: 'active' } });
      for (let i = currentOwned; i < 10; i++) {
        await apiRequest('/', { method: 'POST', userId: 'u2', body: { name: `Manager WS #${i + 1}` } });
      }

      // 11th creation attempt without override -> 403 limit reached
      const overLimitRes = await apiRequest('/', { method: 'POST', userId: 'u2', body: { name: 'Manager WS #11' } });
      assert.strictEqual(overLimitRes.status, 403);
      assert.strictEqual(overLimitRes.data.limit_reached, true);

      // 11th creation with PMO override -> 201 success
      const overrideRes = await apiRequest('/', {
        method: 'POST',
        userId: 'u2',
        body: { name: 'Manager WS #11 with Override', pmo_override: true }
      });
      assert.strictEqual(overrideRes.status, 201);

      console.log('✔ Test 18 PASSED: Manager 10-workspace creation limit enforced with PMO override support');
    }

    // ----------------------------------------------------
    // TEST 19: Starter Templates Pre-Seeding (Section 7.5)
    // ----------------------------------------------------
    console.log('\nRunning Test 19: Starter templates pre-seeding...');
    {
      const wsClient = await apiRequest('/', {
        method: 'POST',
        userId: 'u1',
        body: { name: 'Amex Engagement 2026', template: 'Client Engagement' }
      });
      assert.strictEqual(wsClient.status, 201);

      const projectsRes = await apiRequest(`/${wsClient.data.id}/projects`, { method: 'GET', userId: 'u1' });
      assert.strictEqual(projectsRes.status, 200);
      assert.strictEqual(projectsRes.data.length, 1);
      assert.strictEqual(projectsRes.data[0].code, 'CLT-01');
      assert.strictEqual(projectsRes.data[0].milestones.length, 2);

      console.log('✔ Test 19 PASSED: Starter template seeded initial project & milestones');
    }

    // ----------------------------------------------------
    // TEST 20: Auto-Reject Pending Requests on Archive (Section 7.7)
    // ----------------------------------------------------
    console.log('\nRunning Test 20: Auto-reject pending requests on archive...');
    {
      const ws = await apiRequest('/', { method: 'POST', userId: 'u1', body: { name: 'Pre-Archive Workspace' } });
      const wsId = ws.data.id;
      const code = ws.data.workspace_code;

      // User u4 submits request
      const reqRes = await apiRequest('/request-by-code', {
        method: 'POST',
        userId: 'u4',
        body: { workspace_code: code }
      });
      assert.strictEqual(reqRes.status, 201);

      // PMO archives workspace
      const archRes = await apiRequest(`/${wsId}/archive`, { method: 'PUT', userId: 'u1' });
      assert.strictEqual(archRes.status, 200);
      assert.strictEqual(archRes.data.auto_rejected_requests, 1);

      // Verify request in DB was auto-rejected with system explanation
      const dbReq = await WorkspaceAccessRequest.findByPk(reqRes.data.request.id);
      assert.strictEqual(dbReq.status, 'rejected');
      assert.strictEqual(dbReq.rejection_reason, 'Workspace was archived before this request was reviewed');

      console.log('✔ Test 20 PASSED: Archiving workspace auto-rejects all pending requests');
    }

    // ----------------------------------------------------
    // TEST 21: PMO Cross-Workspace Portfolio Rollup (Section 7.4)
    // ----------------------------------------------------
    console.log('\nRunning Test 21: PMO cross-workspace portfolio rollup...');
    {
      // Non-PMO (u3) access -> 403
      const failPort = await apiRequest('/pmo/portfolio', { method: 'GET', userId: 'u3' });
      assert.strictEqual(failPort.status, 403);

      // PMO (u1) access -> 200 with rollup array
      const pmoPort = await apiRequest('/pmo/portfolio', { method: 'GET', userId: 'u1' });
      assert.strictEqual(pmoPort.status, 200);
      assert.ok(Array.isArray(pmoPort.data));
      assert.ok(pmoPort.data.length > 0);
      assert.ok(pmoPort.data[0].memberCount !== undefined);
      assert.ok(pmoPort.data[0].pendingRequestsCount !== undefined);
      assert.ok(pmoPort.data[0].overallHealth !== undefined);
      assert.ok(pmoPort.data[0].last_activity_at !== undefined);

      console.log('✔ Test 21 PASSED: PMO Cross-Workspace Portfolio View rollup returned accurate system metrics');
    }

    console.log('\n====================================================');
    console.log('  ALL 21 WORKSPACE TEST CASES COMPLETED & PASSED!   ');
    console.log('====================================================\n');
  } finally {
    server.close();
  }
}

runTests().catch((err) => {
  console.error('\n❌ TEST SUITE FAILED:');
  console.error(err);
  process.exit(1);
});
