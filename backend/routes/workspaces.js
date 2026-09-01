const express = require('express');
const router = express.Router();
const { verifyToken } = require('../middleware/auth');
const {
  Workspace,
  WorkspaceMember,
  WorkspaceAccessRequest,
  WorkspaceActivity,
  Notification,
  User,
  Project,
  Task,
  Milestone,
  Risk
} = require('../models/index');

// ==========================================
// HELPER FUNCTIONS
// ==========================================

/**
 * Generate a random uppercase alphanumeric workspace code in format XXXX-XXXX
 * Excludes ambiguous characters (0, O, 1, I)
 */
function generateWorkspaceCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let p1 = '';
  let p2 = '';
  for (let i = 0; i < 4; i++) {
    p1 += chars.charAt(Math.floor(Math.random() * chars.length));
    p2 += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return `${p1}-${p2}`;
}

/**
 * Generate a unique workspace code with collision retries
 */
async function generateUniqueWorkspaceCode() {
  let unique = false;
  let code = '';
  let attempts = 0;
  while (!unique && attempts < 20) {
    code = generateWorkspaceCode();
    const existing = await Workspace.findOne({ where: { workspace_code: code } });
    if (!existing) {
      unique = true;
    }
    attempts++;
  }
  return code;
}

/**
 * Check if user is workspace admin (PMO role or workspace creator)
 */
function isWorkspaceAdmin(workspace, user) {
  if (!user) return false;
  if (user.role === 'PMO') return true;
  if (workspace && workspace.created_by === user.id) return true;
  return false;
}

/**
 * Check if user is an active member of workspace
 */
async function isWorkspaceMember(workspaceId, userId) {
  if (!workspaceId || !userId) return false;
  const member = await WorkspaceMember.findOne({
    where: {
      workspace_id: workspaceId,
      user_id: userId,
      status: 'active'
    }
  });
  return !!member;
}

// All workspace endpoints are protected by verifyToken
router.use(verifyToken);

// ==========================================
// 1. WORKSPACE CREATION & LISTING
// ==========================================

/**
 * POST /api/workspaces
 * Create a new workspace (Manager and PMO roles only)
 */
router.post('/', async (req, res) => {
  try {
    // Only PMO and Manager roles can create workspaces
    if (req.user.role !== 'PMO' && req.user.role !== 'Manager') {
      return res.status(403).json({
        error: 'Access denied. Only PMO and Manager roles can create workspaces.'
      });
    }

    const { name, description } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Workspace name is required.' });
    }

    const workspaceCode = await generateUniqueWorkspaceCode();

    const workspace = await Workspace.create({
      name: name.trim(),
      description: description ? description.trim() : null,
      workspace_code: workspaceCode,
      created_by: req.user.id,
      status: 'active'
    });

    // Auto-enroll creator as the first active member
    await WorkspaceMember.create({
      workspace_id: workspace.id,
      user_id: req.user.id,
      status: 'active',
      joined_at: new Date()
    });

    // Log workspace_created activity
    await WorkspaceActivity.create({
      workspace_id: workspace.id,
      user_id: req.user.id,
      action: 'workspace_created',
      metadata: { name: workspace.name, code: workspace.workspace_code },
      created_at: new Date()
    });

    const wsJson = workspace.toJSON();
    return res.status(201).json({
      ...wsJson,
      memberCount: 1,
      isAdmin: true,
      success: true,
      workspace: wsJson
    });
  } catch (err) {
    console.error('[Workspace API] Error creating workspace:', err);
    return res.status(500).json({ error: 'Failed to create workspace.', detail: err.message });
  }
});

/**
 * GET /api/workspaces
 * List workspaces the authenticated user is an active member of
 */
router.get('/', async (req, res) => {
  try {
    const memberships = await WorkspaceMember.findAll({
      where: { user_id: req.user.id, status: 'active' },
      include: [{
        model: Workspace,
        as: 'workspace',
        include: [
          { model: User, as: 'creator', attributes: ['id', 'name', 'email', 'avatar', 'role'] },
          { model: WorkspaceMember, as: 'members', where: { status: 'active' }, required: false }
        ]
      }],
      order: [['joined_at', 'DESC']]
    });

    const result = memberships
      .filter(m => m.workspace)
      .map(m => {
        const ws = m.workspace.toJSON();
        const isAdmin = isWorkspaceAdmin(ws, req.user);
        return {
          id: ws.id,
          name: ws.name,
          description: ws.description,
          workspace_code: isAdmin ? ws.workspace_code : null,
          created_by: ws.created_by,
          status: ws.status,
          creator: ws.creator,
          memberCount: ws.members ? ws.members.length : 0,
          isAdmin,
          joined_at: m.joined_at,
          createdAt: ws.createdAt,
          updatedAt: ws.updatedAt
        };
      });

    return res.json(result);
  } catch (err) {
    console.error('[Workspace API] Error listing workspaces:', err);
    return res.status(500).json({ error: 'Failed to fetch workspaces.', detail: err.message });
  }
});

// ==========================================
// 2. CODE VERIFICATION & REQUEST BY CODE
// (Must be mounted before /:id parameter routes)
// ==========================================

/**
 * POST /api/workspaces/verify-code
 * Publicly verify code format and existence without granting membership
 */
router.post('/verify-code', async (req, res) => {
  try {
    const rawCode = req.body.workspace_code || req.body.code || '';
    const cleanCode = rawCode.trim().toUpperCase();

    if (!cleanCode) {
      return res.status(400).json({ valid: false, error: 'Workspace code is required.' });
    }

    const workspace = await Workspace.findOne({
      where: { workspace_code: cleanCode, status: 'active' }
    });

    if (!workspace) {
      return res.status(404).json({
        valid: false,
        error: 'Invalid or expired workspace code.'
      });
    }

    return res.status(200).json({
      valid: true,
      workspace: {
        id: workspace.id,
        name: workspace.name,
        description: workspace.description
      }
    });
  } catch (err) {
    console.error('[Workspace API] Error verifying code:', err);
    return res.status(500).json({ valid: false, error: 'Failed to verify code.', detail: err.message });
  }
});

/**
 * POST /api/workspaces/request-by-code
 * Submit access request using workspace code
 */
router.post('/request-by-code', async (req, res) => {
  try {
    const rawCode = req.body.workspace_code || req.body.code || '';
    const cleanCode = rawCode.trim().toUpperCase();
    const reason = req.body.reason ? req.body.reason.trim() : null;

    if (!cleanCode) {
      return res.status(400).json({ error: 'Workspace code is required.' });
    }

    const workspace = await Workspace.findOne({
      where: { workspace_code: cleanCode, status: 'active' }
    });

    if (!workspace) {
      return res.status(404).json({ error: 'Invalid or expired workspace code.' });
    }

    // Check if user is already an active member
    const existingMember = await WorkspaceMember.findOne({
      where: { workspace_id: workspace.id, user_id: req.user.id, status: 'active' }
    });
    if (existingMember) {
      return res.status(400).json({ error: 'User is already an active member of this workspace.' });
    }

    // Check if user already has a pending request
    const existingPending = await WorkspaceAccessRequest.findOne({
      where: { workspace_id: workspace.id, user_id: req.user.id, status: 'pending' }
    });
    if (existingPending) {
      return res.status(409).json({ error: 'A pending access request already exists for this workspace.' });
    }

    // Create pending request
    const newRequest = await WorkspaceAccessRequest.create({
      workspace_id: workspace.id,
      user_id: req.user.id,
      status: 'pending',
      reason
    });

    // Log access_requested activity
    await WorkspaceActivity.create({
      workspace_id: workspace.id,
      user_id: req.user.id,
      action: 'access_requested',
      metadata: {
        requester_id: req.user.id,
        requester_name: req.user.name || req.user.email,
        reason: reason || ''
      },
      created_at: new Date()
    });

    // Create notification for workspace creator / PMO
    try {
      await Notification.create({
        id: `notif_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        type: 'workspace_request',
        title: 'New Workspace Access Request',
        message: `${req.user.name || 'A user'} requested access to "${workspace.name}"`,
        recipientId: workspace.created_by,
        priority: 'Medium',
        navigateTo: `/workspaces/${workspace.id}`
      });
    } catch (notifErr) {
      console.warn('[Workspace Notification] Non-blocking notification error:', notifErr.message);
    }

    return res.status(201).json({
      ...newRequest.toJSON(),
      success: true,
      message: 'Access request submitted successfully.',
      request: newRequest,
      workspace: { id: workspace.id, name: workspace.name }
    });
  } catch (err) {
    console.error('[Workspace API] Error requesting access by code:', err);
    return res.status(500).json({ error: 'Failed to submit access request.', detail: err.message });
  }
});

// ==========================================
// 3. WORKSPACE DETAIL & LIFECYCLE BY ID
// ==========================================

/**
 * GET /api/workspaces/:id
 * Get workspace details (Members or PMO only)
 */
router.get('/:id', async (req, res) => {
  try {
    const workspace = await Workspace.findByPk(req.params.id, {
      include: [
        { model: User, as: 'creator', attributes: ['id', 'name', 'email', 'avatar', 'role', 'department'] },
        {
          model: WorkspaceMember,
          as: 'members',
          where: { status: 'active' },
          required: false,
          include: [{ model: User, as: 'user', attributes: ['id', 'name', 'email', 'avatar', 'role', 'department', 'job_title'] }]
        }
      ]
    });

    if (!workspace) {
      return res.status(404).json({ error: 'Workspace not found.' });
    }

    // Check membership or PMO privilege
    const isMember = workspace.members && workspace.members.some(m => m.user_id === req.user.id && m.status === 'active');
    const isPMO = req.user.role === 'PMO';

    if (!isMember && !isPMO) {
      return res.status(403).json({ error: 'Access denied: You are not a member of this workspace.' });
    }

    // Archived check
    if (workspace.status === 'archived') {
      return res.status(403).json({ error: 'Workspace is archived. Access is blocked.' });
    }

    const isAdmin = isWorkspaceAdmin(workspace, req.user);
    const wsData = workspace.toJSON();

    if (!isAdmin) {
      delete wsData.workspace_code;
    }

    return res.json({
      ...wsData,
      memberCount: wsData.members ? wsData.members.length : 0,
      isAdmin
    });
  } catch (err) {
    console.error('[Workspace API] Error fetching workspace detail:', err);
    return res.status(500).json({ error: 'Failed to fetch workspace detail.', detail: err.message });
  }
});

/**
 * PUT /api/workspaces/:id/archive
 * Archive workspace (Creator or PMO only)
 */
router.put('/:id/archive', async (req, res) => {
  try {
    const workspace = await Workspace.findByPk(req.params.id);
    if (!workspace) {
      return res.status(404).json({ error: 'Workspace not found.' });
    }

    if (!isWorkspaceAdmin(workspace, req.user)) {
      return res.status(403).json({
        error: 'Access denied. Only workspace creator or PMO can archive this workspace.'
      });
    }

    workspace.status = 'archived';
    await workspace.save();

    await WorkspaceActivity.create({
      workspace_id: workspace.id,
      user_id: req.user.id,
      action: 'workspace_archived',
      metadata: { name: workspace.name },
      created_at: new Date()
    });

    return res.json({
      success: true,
      message: 'Workspace archived successfully.',
      workspace: {
        id: workspace.id,
        status: workspace.status
      }
    });
  } catch (err) {
    console.error('[Workspace API] Error archiving workspace:', err);
    return res.status(500).json({ error: 'Failed to archive workspace.', detail: err.message });
  }
});

/**
 * POST /api/workspaces/:id/regenerate-code
 * Regenerate workspace code (Creator or PMO only)
 */
router.post('/:id/regenerate-code', async (req, res) => {
  try {
    const workspace = await Workspace.findByPk(req.params.id);
    if (!workspace) {
      return res.status(404).json({ error: 'Workspace not found.' });
    }

    if (!isWorkspaceAdmin(workspace, req.user)) {
      return res.status(403).json({
        error: 'Access denied. Only workspace creator or PMO can regenerate code.'
      });
    }

    const previousCode = workspace.workspace_code;
    const newCode = await generateUniqueWorkspaceCode();

    workspace.workspace_code = newCode;
    await workspace.save();

    await WorkspaceActivity.create({
      workspace_id: workspace.id,
      user_id: req.user.id,
      action: 'code_regenerated',
      metadata: { old_code: previousCode, new_code: newCode },
      created_at: new Date()
    });

    return res.json({
      success: true,
      message: 'Workspace code regenerated successfully.',
      workspace_code: newCode
    });
  } catch (err) {
    console.error('[Workspace API] Error regenerating code:', err);
    return res.status(500).json({ error: 'Failed to regenerate code.', detail: err.message });
  }
});

/**
 * POST /api/workspaces/:id/request-access
 * Submit access request by workspace ID (Any authenticated user)
 */
router.post('/:id/request-access', async (req, res) => {
  try {
    const workspace = await Workspace.findByPk(req.params.id);
    if (!workspace || workspace.status === 'archived') {
      return res.status(404).json({ error: 'Workspace not found or archived.' });
    }

    // Check if already active member
    const existingMember = await WorkspaceMember.findOne({
      where: { workspace_id: workspace.id, user_id: req.user.id, status: 'active' }
    });
    if (existingMember) {
      return res.status(400).json({ error: 'User is already an active member of this workspace.' });
    }

    // Check pending request
    const existingPending = await WorkspaceAccessRequest.findOne({
      where: { workspace_id: workspace.id, user_id: req.user.id, status: 'pending' }
    });
    if (existingPending) {
      return res.status(409).json({ error: 'A pending access request already exists for this workspace.' });
    }

    const reason = req.body.reason ? req.body.reason.trim() : null;

    const newRequest = await WorkspaceAccessRequest.create({
      workspace_id: workspace.id,
      user_id: req.user.id,
      status: 'pending',
      reason
    });

    await WorkspaceActivity.create({
      workspace_id: workspace.id,
      user_id: req.user.id,
      action: 'access_requested',
      metadata: {
        requester_id: req.user.id,
        requester_name: req.user.name || req.user.email,
        reason: reason || ''
      },
      created_at: new Date()
    });

    try {
      await Notification.create({
        id: `notif_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        type: 'workspace_request',
        title: 'New Workspace Access Request',
        message: `${req.user.name || 'A user'} requested access to "${workspace.name}"`,
        recipientId: workspace.created_by,
        priority: 'Medium',
        navigateTo: `/workspaces/${workspace.id}`
      });
    } catch (notifErr) {
      console.warn('[Workspace Notification] Non-blocking notification error:', notifErr.message);
    }

    return res.status(201).json({
      ...newRequest.toJSON(),
      success: true,
      message: 'Access request submitted successfully.',
      request: newRequest
    });
  } catch (err) {
    console.error('[Workspace API] Error requesting access:', err);
    return res.status(500).json({ error: 'Failed to request access.', detail: err.message });
  }
});

// ==========================================
// 4. ACCESS REQUESTS MANAGEMENT
// ==========================================

/**
 * GET /api/workspaces/:id/requests
 * List pending access requests (Creator or PMO only)
 */
router.get('/:id/requests', async (req, res) => {
  try {
    const workspace = await Workspace.findByPk(req.params.id);
    if (!workspace) {
      return res.status(404).json({ error: 'Workspace not found.' });
    }

    if (!isWorkspaceAdmin(workspace, req.user)) {
      return res.status(403).json({
        error: 'Access denied. Only workspace creator or PMO can review requests.'
      });
    }

    const requests = await WorkspaceAccessRequest.findAll({
      where: { workspace_id: req.params.id, status: 'pending' },
      include: [
        { model: User, as: 'requester', attributes: ['id', 'name', 'email', 'role', 'avatar', 'department'] }
      ],
      order: [['createdAt', 'DESC']]
    });

    return res.json(requests);
  } catch (err) {
    console.error('[Workspace API] Error listing access requests:', err);
    return res.status(500).json({ error: 'Failed to fetch access requests.', detail: err.message });
  }
});

/**
 * POST /api/workspaces/:id/requests/:requestId/approve
 * Approve an access request (Creator or PMO only)
 */
router.post('/:id/requests/:requestId/approve', async (req, res) => {
  try {
    const workspace = await Workspace.findByPk(req.params.id);
    if (!workspace) {
      return res.status(404).json({ error: 'Workspace not found.' });
    }

    if (!isWorkspaceAdmin(workspace, req.user)) {
      return res.status(403).json({
        error: 'Access denied. Only workspace creator or PMO can approve requests.'
      });
    }

    const request = await WorkspaceAccessRequest.findOne({
      where: { id: req.params.requestId, workspace_id: req.params.id }
    });

    if (!request) {
      return res.status(404).json({ error: 'Access request not found.' });
    }

    if (request.status !== 'pending') {
      return res.status(400).json({ error: 'This access request has already been processed.' });
    }

    request.status = 'approved';
    request.reviewed_by = req.user.id;
    request.reviewed_at = new Date();
    await request.save();

    // Create or reactivate active WorkspaceMember
    let member = await WorkspaceMember.findOne({
      where: { workspace_id: req.params.id, user_id: request.user_id }
    });

    if (!member) {
      member = await WorkspaceMember.create({
        workspace_id: req.params.id,
        user_id: request.user_id,
        status: 'active',
        joined_at: new Date()
      });
    } else {
      member.status = 'active';
      member.joined_at = new Date();
      await member.save();
    }

    // Log access_approved activity
    await WorkspaceActivity.create({
      workspace_id: workspace.id,
      user_id: req.user.id,
      action: 'access_approved',
      metadata: {
        approved_user_id: request.user_id,
        requestId: request.id
      },
      created_at: new Date()
    });

    // Notify approved user
    try {
      await Notification.create({
        id: `notif_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        type: 'workspace_approved',
        title: 'Workspace Access Approved',
        message: `Your request to join "${workspace.name}" has been approved!`,
        recipientId: request.user_id,
        priority: 'High',
        navigateTo: `/workspaces/${workspace.id}`
      });
    } catch (notifErr) {
      console.warn('[Workspace Notification] Non-blocking notification error:', notifErr.message);
    }

    return res.json({
      success: true,
      message: 'Access request approved successfully.',
      request,
      member
    });
  } catch (err) {
    console.error('[Workspace API] Error approving request:', err);
    return res.status(500).json({ error: 'Failed to approve request.', detail: err.message });
  }
});

/**
 * POST /api/workspaces/:id/requests/:requestId/reject
 * Reject an access request with mandatory reason (Creator or PMO only)
 */
router.post('/:id/requests/:requestId/reject', async (req, res) => {
  try {
    const workspace = await Workspace.findByPk(req.params.id);
    if (!workspace) {
      return res.status(404).json({ error: 'Workspace not found.' });
    }

    if (!isWorkspaceAdmin(workspace, req.user)) {
      return res.status(403).json({
        error: 'Access denied. Only workspace creator or PMO can reject requests.'
      });
    }

    const rejectionReason = req.body.rejection_reason ? req.body.rejection_reason.trim() : '';
    if (!rejectionReason) {
      return res.status(400).json({ error: 'rejection_reason is required.' });
    }

    const request = await WorkspaceAccessRequest.findOne({
      where: { id: req.params.requestId, workspace_id: req.params.id }
    });

    if (!request) {
      return res.status(404).json({ error: 'Access request not found.' });
    }

    if (request.status !== 'pending') {
      return res.status(400).json({ error: 'This access request has already been processed.' });
    }

    request.status = 'rejected';
    request.rejection_reason = rejectionReason;
    request.reviewed_by = req.user.id;
    request.reviewed_at = new Date();
    await request.save();

    // Log access_rejected activity
    await WorkspaceActivity.create({
      workspace_id: workspace.id,
      user_id: req.user.id,
      action: 'access_rejected',
      metadata: {
        rejected_user_id: request.user_id,
        reason: rejectionReason,
        requestId: request.id
      },
      created_at: new Date()
    });

    // Notify rejected user
    try {
      await Notification.create({
        id: `notif_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        type: 'workspace_rejected',
        title: 'Workspace Access Declined',
        message: `Your request to join "${workspace.name}" was declined: ${rejectionReason}`,
        recipientId: request.user_id,
        priority: 'Medium'
      });
    } catch (notifErr) {
      console.warn('[Workspace Notification] Non-blocking notification error:', notifErr.message);
    }

    return res.json({
      success: true,
      message: 'Access request rejected.',
      request
    });
  } catch (err) {
    console.error('[Workspace API] Error rejecting request:', err);
    return res.status(500).json({ error: 'Failed to reject request.', detail: err.message });
  }
});

// ==========================================
// 5. MEMBERS MANAGEMENT
// ==========================================

/**
 * GET /api/workspaces/:id/members
 * List active members of workspace (Active members or PMO only)
 */
router.get('/:id/members', async (req, res) => {
  try {
    const workspace = await Workspace.findByPk(req.params.id);
    if (!workspace) {
      return res.status(404).json({ error: 'Workspace not found.' });
    }

    const memberRecord = await WorkspaceMember.findOne({
      where: { workspace_id: req.params.id, user_id: req.user.id, status: 'active' }
    });
    const isPMO = req.user.role === 'PMO';

    if (!memberRecord && !isPMO) {
      return res.status(403).json({ error: 'Access denied: You are not a member of this workspace.' });
    }

    const members = await WorkspaceMember.findAll({
      where: { workspace_id: req.params.id, status: 'active' },
      include: [
        { model: User, as: 'user', attributes: ['id', 'name', 'email', 'role', 'avatar', 'department', 'job_title'] }
      ],
      order: [['joined_at', 'ASC']]
    });

    return res.json(members);
  } catch (err) {
    console.error('[Workspace API] Error listing members:', err);
    return res.status(500).json({ error: 'Failed to fetch members.', detail: err.message });
  }
});

/**
 * DELETE /api/workspaces/:id/members/:userId
 * Remove a member (Soft delete: status = 'removed') (Creator or PMO only)
 */
router.delete('/:id/members/:userId', async (req, res) => {
  try {
    const workspace = await Workspace.findByPk(req.params.id);
    if (!workspace) {
      return res.status(404).json({ error: 'Workspace not found.' });
    }

    if (!isWorkspaceAdmin(workspace, req.user)) {
      return res.status(403).json({
        error: 'Access denied. Only workspace creator or PMO can remove members.'
      });
    }

    if (req.params.userId === workspace.created_by) {
      return res.status(400).json({ error: 'Cannot remove the workspace creator.' });
    }

    const member = await WorkspaceMember.findOne({
      where: { workspace_id: req.params.id, user_id: req.params.userId, status: 'active' }
    });

    if (!member) {
      return res.status(404).json({ error: 'Member not found in workspace.' });
    }

    member.status = 'removed';
    await member.save();

    await WorkspaceActivity.create({
      workspace_id: workspace.id,
      user_id: req.user.id,
      action: 'member_removed',
      metadata: { removed_user_id: req.params.userId },
      created_at: new Date()
    });

    try {
      await Notification.create({
        id: `notif_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        type: 'workspace_removed',
        title: 'Removed from Workspace',
        message: `You have been removed from workspace "${workspace.name}".`,
        recipientId: req.params.userId,
        priority: 'Medium'
      });
    } catch (notifErr) {
      console.warn('[Workspace Notification] Non-blocking notification error:', notifErr.message);
    }

    return res.json({
      success: true,
      message: 'Member removed from workspace successfully.'
    });
  } catch (err) {
    console.error('[Workspace API] Error removing member:', err);
    return res.status(500).json({ error: 'Failed to remove member.', detail: err.message });
  }
});

// ==========================================
// 6. ACTIVITIES LOG
// ==========================================

/**
 * GET /api/workspaces/:id/activities
 * List recent workspace activity events (Active members or PMO only)
 */
router.get('/:id/activities', async (req, res) => {
  try {
    const workspace = await Workspace.findByPk(req.params.id);
    if (!workspace) {
      return res.status(404).json({ error: 'Workspace not found.' });
    }

    const memberRecord = await WorkspaceMember.findOne({
      where: { workspace_id: req.params.id, user_id: req.user.id, status: 'active' }
    });
    const isPMO = req.user.role === 'PMO';

    if (!memberRecord && !isPMO) {
      return res.status(403).json({ error: 'Access denied: You are not a member of this workspace.' });
    }

    const activities = await WorkspaceActivity.findAll({
      where: { workspace_id: req.params.id },
      include: [
        { model: User, as: 'actor', attributes: ['id', 'name', 'avatar', 'role'] }
      ],
      order: [['created_at', 'DESC'], ['createdAt', 'DESC']],
      limit: 50
    });

    return res.json(activities);
  } catch (err) {
    console.error('[Workspace API] Error listing activities:', err);
    return res.status(500).json({ error: 'Failed to fetch activities.', detail: err.message });
  }
});

// ==========================================
// 7. WORKSPACE-SCOPED PROJECTS, TASKS & REPORTS
// ==========================================

/**
 * GET /api/workspaces/:id/projects
 * List all projects belonging to this workspace (Members or PMO only)
 */
router.get('/:id/projects', async (req, res) => {
  try {
    const workspace = await Workspace.findByPk(req.params.id);
    if (!workspace || workspace.status === 'archived') {
      return res.status(404).json({ error: 'Workspace not found or archived.' });
    }

    const isMember = await isWorkspaceMember(req.params.id, req.user.id);
    const isPMO = req.user.role === 'PMO';
    if (!isMember && !isPMO) {
      return res.status(403).json({ error: 'Access denied: You are not a member of this workspace.' });
    }

    const projects = await Project.findAll({
      where: { workspace_id: req.params.id },
      include: [
        { model: Milestone, as: 'milestoneList' },
        { model: Task, as: 'taskList', attributes: ['id', 'status'] }
      ],
      order: [['createdAt', 'DESC']]
    });

    const formatted = projects.map(p => {
      const data = p.toJSON();
      data.milestones = data.milestoneList || [];
      data.taskCount = (data.taskList || []).length;
      data.completedTaskCount = (data.taskList || []).filter(t => t.status === 'Done').length;
      delete data.milestoneList;
      delete data.taskList;
      return data;
    });

    return res.json(formatted);
  } catch (err) {
    console.error('[Workspace Projects API] Error fetching projects:', err);
    return res.status(500).json({ error: 'Failed to fetch workspace projects.', detail: err.message });
  }
});

/**
 * POST /api/workspaces/:id/projects
 * Create a new project inside this workspace (Manager / PMO members only)
 */
router.post('/:id/projects', async (req, res) => {
  try {
    const workspace = await Workspace.findByPk(req.params.id);
    if (!workspace || workspace.status === 'archived') {
      return res.status(404).json({ error: 'Workspace not found or archived.' });
    }

    // Role check: Manager or PMO
    if (req.user.role !== 'PMO' && req.user.role !== 'Manager') {
      return res.status(403).json({ error: 'Access denied. Only Manager and PMO can create projects.' });
    }

    const isMember = await isWorkspaceMember(req.params.id, req.user.id);
    const isPMO = req.user.role === 'PMO';
    if (!isMember && !isPMO) {
      return res.status(403).json({ error: 'Access denied: You must be a member of this workspace to create projects.' });
    }

    const {
      id, name, code, description, status, health, priority,
      budget, spent, startDate, endDate, managerId, pmoId, clientName, tags, teamIds
    } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Project name is required.' });
    }

    const projectId = id || `p_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
    let finalCode = code || `IND-${name.trim().substring(0, 3).toUpperCase()}`;
    const existingProjWithCode = await Project.findOne({ where: { code: finalCode } });
    if (existingProjWithCode) {
      finalCode = `${finalCode}-${Math.floor(100 + Math.random() * 900)}`;
    }

    const assignedManagerId = managerId || (req.user.role === 'Manager' ? req.user.id : null);
    const assignedPmoId = pmoId || (req.user.role === 'PMO' ? req.user.id : null);

    const project = await Project.create({
      id: projectId,
      name: name.trim(),
      code: finalCode,
      description: description ? description.trim() : null,
      status: status || 'Planning',
      health: health || 'On Track',
      priority: priority || 'Medium',
      budget: Number(budget) || 0,
      spent: Number(spent) || 0,
      startDate: startDate || null,
      endDate: endDate || null,
      managerId: assignedManagerId,
      pmoId: assignedPmoId,
      clientName: clientName || null,
      tags: Array.isArray(tags) ? tags : [],
      teamIds: Array.isArray(teamIds) ? teamIds : [req.user.id],
      workspace_id: req.params.id // ALWAYS taken from URL path
    });

    await WorkspaceActivity.create({
      workspace_id: workspace.id,
      user_id: req.user.id,
      action: 'project_created',
      metadata: { projectId: project.id, projectName: project.name, code: project.code },
      created_at: new Date()
    });

    return res.status(201).json(project.toJSON());
  } catch (err) {
    console.error('[Workspace Projects API] Error creating project:', err);
    return res.status(500).json({ error: 'Failed to create project in workspace.', detail: err.message });
  }
});

/**
 * GET /api/workspaces/:id/projects/:projectId
 * Get a specific workspace-scoped project
 */
router.get('/:id/projects/:projectId', async (req, res) => {
  try {
    const isMember = await isWorkspaceMember(req.params.id, req.user.id);
    const isPMO = req.user.role === 'PMO';
    if (!isMember && !isPMO) {
      return res.status(403).json({ error: 'Access denied.' });
    }

    const project = await Project.findOne({
      where: { id: req.params.projectId, workspace_id: req.params.id },
      include: [{ model: Milestone, as: 'milestoneList' }]
    });

    if (!project) {
      return res.status(404).json({ error: 'Project not found in this workspace.' });
    }

    const formatted = project.toJSON();
    formatted.milestones = formatted.milestoneList || [];
    delete formatted.milestoneList;
    return res.json(formatted);
  } catch (err) {
    console.error('[Workspace Projects API] Error:', err);
    return res.status(500).json({ error: 'Failed to fetch project.' });
  }
});

/**
 * GET /api/workspaces/:id/tasks
 * Get all tasks for projects in this workspace
 */
router.get('/:id/tasks', async (req, res) => {
  try {
    const isMember = await isWorkspaceMember(req.params.id, req.user.id);
    const isPMO = req.user.role === 'PMO';
    if (!isMember && !isPMO) {
      return res.status(403).json({ error: 'Access denied.' });
    }

    const projects = await Project.findAll({
      where: { workspace_id: req.params.id },
      attributes: ['id', 'name', 'code']
    });
    const projectIds = projects.map(p => p.id);

    const tasks = await Task.findAll({
      where: { projectId: projectIds },
      include: [
        { model: User, as: 'assignee', attributes: ['id', 'name', 'avatar', 'role'] },
        { model: Project, as: 'project', attributes: ['id', 'name', 'code'] }
      ],
      order: [['dueDate', 'ASC']]
    });

    return res.json(tasks);
  } catch (err) {
    console.error('[Workspace Tasks API] Error:', err);
    return res.status(500).json({ error: 'Failed to fetch workspace tasks.' });
  }
});

/**
 * GET /api/workspaces/:id/reports
 * Aggregate governance & KPI reports across workspace projects
 */
router.get('/:id/reports', async (req, res) => {
  try {
    const isMember = await isWorkspaceMember(req.params.id, req.user.id);
    const isPMO = req.user.role === 'PMO';
    if (!isMember && !isPMO) {
      return res.status(403).json({ error: 'Access denied.' });
    }

    const projects = await Project.findAll({
      where: { workspace_id: req.params.id },
      include: [
        { model: Milestone, as: 'milestoneList' },
        { model: Task, as: 'taskList' },
        { model: Risk, as: 'riskList' }
      ]
    });

    let totalBudget = 0;
    let totalSpent = 0;
    let totalTasks = 0;
    let completedTasks = 0;
    let totalMilestones = 0;
    let completedMilestones = 0;
    let totalRisks = 0;
    let highRisks = 0;

    const healthBreakdown = { 'On Track': 0, 'At Risk': 0, 'Critical': 0 };
    const statusBreakdown = { 'Planning': 0, 'In Progress': 0, 'Completed': 0, 'On Hold': 0 };

    projects.forEach(p => {
      totalBudget += Number(p.budget) || 0;
      totalSpent += Number(p.spent) || 0;
      if (healthBreakdown[p.health] !== undefined) healthBreakdown[p.health]++;
      if (statusBreakdown[p.status] !== undefined) statusBreakdown[p.status]++;

      (p.taskList || []).forEach(t => {
        totalTasks++;
        if (t.status === 'Done') completedTasks++;
      });

      (p.milestoneList || []).forEach(m => {
        totalMilestones++;
        if (m.status === 'Completed') completedMilestones++;
      });

      (p.riskList || []).forEach(r => {
        totalRisks++;
        if (r.severity === 'High' || r.severity === 'Critical') highRisks++;
      });
    });

    return res.json({
      projectCount: projects.length,
      totalBudget,
      totalSpent,
      budgetVariance: totalBudget - totalSpent,
      totalTasks,
      completedTasks,
      taskCompletionRate: totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0,
      totalMilestones,
      completedMilestones,
      milestoneCompletionRate: totalMilestones > 0 ? Math.round((completedMilestones / totalMilestones) * 100) : 0,
      totalRisks,
      highRisks,
      healthBreakdown,
      statusBreakdown
    });
  } catch (err) {
    console.error('[Workspace Reports API] Error:', err);
    return res.status(500).json({ error: 'Failed to generate workspace reports.' });
  }
});

module.exports = router;
