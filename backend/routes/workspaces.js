const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const { verifyToken } = require('../middleware/auth');
const {
  sequelize,
  Workspace,
  WorkspaceMember,
  WorkspaceAccessRequest,
  WorkspaceActivity,
  WorkspaceInvite,
  Notification,
  User,
  Project,
  ProjectReview,
  Task,
  Milestone,
  Risk,
  BudgetAllocation,
  AuditLog
} = require('../models/index');
const { Op } = require('sequelize');
const { transaction: deliveryTransaction } = require('../services/transactions');
const { deleteWorkspace } = require('../services/deleteDelivery');
const { stripFinancialFields } = require('../services/operationalSerialization');
const { resolveWorkflowActions } = require('../services/workflowNotifications');
const { hashInviteToken } = require('../services/inviteTokens');

const canViewFinancials = user => ['manager', 'leadership'].includes(String(user.role || '').toLowerCase());

// ==========================================
// HELPER FUNCTIONS
// ==========================================

function sanitizeMetadata(metadata) {
  if (!metadata || typeof metadata !== 'object') return {};
  try {
    const serialized = JSON.stringify(metadata);
    if (serialized.length > 10240) {
      return { truncated: true, preview: serialized.slice(0, 10240) };
    }
    return metadata;
  } catch {
    return {};
  }
}

function sanitizeText(str) {
  if (!str || typeof str !== 'string') return '';
  return str
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '')
    .replace(/<[^>]+>/g, '')
    .trim();
}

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

function isPMO(user) {
  return String(user?.role || '').toLowerCase() === 'pmo';
}

/**
 * Check if user is workspace admin (PMO role or workspace creator)
 */
function isWorkspaceAdmin(workspace, user) {
  if (!user) return false;
  if (isPMO(user)) return true;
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

/**
 * Update workspace last_activity_at timestamp
 */
async function touchWorkspaceActivity(workspaceId) {
  if (!workspaceId) return;
  try {
    await Workspace.update(
      { last_activity_at: new Date() },
      { where: { id: workspaceId } }
    );
  } catch (err) {
    console.warn('[Workspace Activity Signal] Failed to touch activity:', err.message);
  }
}

// All workspace endpoints are protected by verifyToken
router.use(verifyToken);

// ==========================================
// 1. WORKSPACE CREATION & LISTING
// ==========================================

/**
 * POST /api/workspaces
 * Create a new workspace (Manager and PMO roles only)
 * Includes creation limits (10 for Manager) and optional starter templates
 */
router.post('/', async (req, res) => {
  try {
    const userRole = String(req.user.role || '').toLowerCase();
    // Only PMO and Manager roles can create workspaces
    if (userRole !== 'pmo' && userRole !== 'manager') {
      return res.status(403).json({
        error: 'Access denied. Only PMO and Manager roles can create workspaces.'
      });
    }

    const { name, description, template, pmo_override } = req.body;
    if (!name || !name.trim()) {
      return res.status(400).json({ error: 'Workspace name is required.' });
    }

    // Section 7.3: Creation limits for Managers (Soft limit: 10 active workspaces)
    if (userRole === 'manager') {
      const activeOwnedCount = await Workspace.count({
        where: { created_by: req.user.id, status: 'active' }
      });
      if (activeOwnedCount >= 10 && !pmo_override) {
        return res.status(403).json({
          error: 'Workspace creation limit reached. Managers can own up to 10 active workspaces. PMO sign-off or override required for additional workspaces.',
          limit_reached: true,
          active_workspaces: activeOwnedCount
        });
      }
    }

    if (name.trim().length > 100) {
      return res.status(400).json({ error: 'Workspace name cannot exceed 100 characters.' });
    }

    let workspace = null;
    let createAttempts = 0;
    while (!workspace && createAttempts < 5) {
      try {
        const workspaceCode = await generateUniqueWorkspaceCode();
        workspace = await Workspace.create({
          name: name.trim(),
          description: description ? description.trim() : null,
          workspace_code: workspaceCode,
          created_by: req.user.id,
          status: 'active',
          last_activity_at: new Date()
        });
      } catch (createErr) {
        if (createErr.name === 'SequelizeUniqueConstraintError' && createAttempts < 4) {
          createAttempts++;
          continue;
        }
        throw createErr;
      }
    }

    // Auto-enroll creator as the first active member
    await WorkspaceMember.findOrCreate({
      where: { workspace_id: workspace.id, user_id: req.user.id },
      defaults: { status: 'active', joined_at: new Date() }
    });

    // Log workspace_created activity
    await WorkspaceActivity.create({
      workspace_id: workspace.id,
      user_id: req.user.id,
      action: 'workspace_created',
      metadata: sanitizeMetadata({ name: workspace.name, code: workspace.workspace_code, template: template || 'Blank Workspace' }),
      created_at: new Date()
    });

    // Section 7.5: Starter Templates pre-population
    if (template && template !== 'Blank Workspace') {
      let starterProjName = `${workspace.name} - Initial Phase`;
      let starterCode = `PRJ-01`;
      let starterBudget = 1000000;

      if (template === 'Client Engagement') {
        starterProjName = `${workspace.name} - Client Delivery`;
        starterCode = `CLT-01`;
        starterBudget = 1500000;
      } else if (template === 'Internal Initiative') {
        starterProjName = `${workspace.name} - Core Architecture`;
        starterCode = `INT-01`;
        starterBudget = 750000;
      } else if (template === 'Compliance Project') {
        starterProjName = `${workspace.name} - Audit & Controls`;
        starterCode = `CMP-01`;
        starterBudget = 1200000;
      }

      try {
        const starterProject = await Project.create({
          id: `p_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
          name: starterProjName,
          code: starterCode,
          description: `Pre-configured project generated from ${template} template.`,
          status: 'Planning',
          health: 'On Track',
          priority: 'High',
          budget: starterBudget,
          spent: 0,
          managerId: userRole === 'manager' ? req.user.id : null,
          pmoId: userRole === 'pmo' ? req.user.id : null,
          teamIds: [req.user.id],
          workspace_id: workspace.id
        });

        // Add 2 standard milestones
        const d1 = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
        const d2 = new Date(Date.now() + 45 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

        await Milestone.create({
          id: `m_${Date.now()}_1`,
          projectId: starterProject.id,
          title: 'Phase 1 Scoping & Alignment',
          dueDate: d1,
          status: 'In Progress'
        });
        await Milestone.create({
          id: `m_${Date.now()}_2`,
          projectId: starterProject.id,
          title: 'Phase 2 Execution & Final Review',
          dueDate: d2,
          status: 'Pending'
        });
      } catch (tmplErr) {
        console.warn('[Workspace Starter Template Note]:', tmplErr.message);
      }
    }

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
 * List workspaces the authenticated user is an active member of (or all for PMO)
 */
router.get('/', async (req, res) => {
  try {
    if (isPMO(req.user)) {
      const allWorkspaces = await Workspace.findAll({
        where: { status: { [Op.ne]: 'archived' } },
        include: [
          { model: User, as: 'creator', attributes: ['id', 'name', 'email', 'avatar', 'role', 'department'] },
          {
            model: WorkspaceMember,
            as: 'members',
            where: { status: 'active' },
            required: false,
            include: [{ model: User, as: 'user', attributes: ['id', 'name', 'email', 'avatar', 'role', 'department', 'job_title'] }]
          }
        ],
        order: [['last_activity_at', 'DESC'], ['createdAt', 'DESC']]
      });

      const result = allWorkspaces.map(ws => {
        const wsJson = ws.toJSON();
        return {
          id: wsJson.id,
          name: wsJson.name,
          description: wsJson.description,
          workspace_code: wsJson.workspace_code,
          created_by: wsJson.created_by,
          status: wsJson.status,
          creator: wsJson.creator,
          memberCount: wsJson.members ? wsJson.members.length : 0,
          members: wsJson.members || [],
          isAdmin: true,
          createdAt: wsJson.createdAt,
          updatedAt: wsJson.updatedAt
        };
      });

      return res.json(result);
    }

    const memberships = await WorkspaceMember.findAll({
      where: { user_id: req.user.id, status: 'active' },
      include: [{
        model: Workspace,
        as: 'workspace',
        where: { status: { [Op.ne]: 'archived' } },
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
          members: ws.members || [],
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
// 2. PMO PORTFOLIO, INVITES & STATIC ROUTES
// (Must be mounted before /:id parameter routes)
// ==========================================

/**
 * GET /api/workspaces/pmo/portfolio
 * PMO Cross-Workspace Portfolio View (Section 7.4)
 * Rollup of all workspaces PMO administers
 */
router.get('/pmo/portfolio', async (req, res) => {
  try {
    if (!isPMO(req.user)) {
      return res.status(403).json({ error: 'Access denied: PMO role required for Portfolio View.' });
    }

    const workspaces = await Workspace.findAll({
      include: [
        { model: User, as: 'creator', attributes: ['id', 'name', 'email', 'avatar', 'role', 'department'] },
        { model: WorkspaceMember, as: 'members', where: { status: 'active' }, required: false },
        { model: WorkspaceAccessRequest, as: 'accessRequests', where: { status: 'pending' }, required: false },
        {
          model: Project,
          as: 'projects',
          required: false,
          attributes: ['id', 'name', 'health', 'status']
        }
      ],
      order: [['last_activity_at', 'DESC'], ['createdAt', 'DESC']]
    });

    const portfolio = workspaces.map(ws => {
      const projects = ws.projects || [];
      const healthCounts = { 'On Track': 0, 'At Risk': 0, 'Critical': 0 };

      projects.forEach(p => {
        if (healthCounts[p.health] !== undefined) healthCounts[p.health]++;
      });

      return {
        id: ws.id,
        name: ws.name,
        description: ws.description,
        workspace_code: ws.workspace_code,
        created_by: ws.created_by,
        creator: ws.creator,
        status: ws.status,
        last_activity_at: ws.last_activity_at || ws.updatedAt,
        memberCount: (ws.members || []).length,
        pendingRequestsCount: (ws.accessRequests || []).length,
        projectCount: projects.length,
        healthCounts,
        overallHealth: healthCounts['Critical'] > 0 ? 'Critical' : (healthCounts['At Risk'] > 0 ? 'At Risk' : 'On Track')
      };
    });

    return res.json(portfolio);
  } catch (err) {
    console.error('[Workspace Portfolio API] Error:', err);
    return res.status(500).json({ error: 'Failed to fetch PMO portfolio rollup.', detail: err.message });
  }
});

/**
 * GET /api/workspaces/offboarding-check/:userId
 * Check whether a user owns active workspaces before deactivation (Section 7.1)
 */
router.get('/offboarding-check/:userId', async (req, res) => {
  try {
    if (!isPMO(req.user)) {
      return res.status(403).json({ error: 'Access denied: PMO role required for offboarding checks.' });
    }

    const targetUserId = req.params.userId;
    const activeOwnedWorkspaces = await Workspace.findAll({
      where: { created_by: targetUserId, status: 'active' },
      attributes: ['id', 'name', 'workspace_code', 'createdAt']
    });

    return res.json({
      can_deactivate: activeOwnedWorkspaces.length === 0,
      active_owned_count: activeOwnedWorkspaces.length,
      active_workspaces: activeOwnedWorkspaces,
      message: activeOwnedWorkspaces.length === 0 
        ? 'Account has no active owned workspaces and can be safely deactivated.'
        : `User owns ${activeOwnedWorkspaces.length} active workspace(s). Ownership must be transferred first.`
    });
  } catch (err) {
    console.error('[Workspace Offboarding Check] Error:', err);
    return res.status(500).json({ error: 'Failed to perform offboarding check.', detail: err.message });
  }
});

/**
 * POST /api/workspaces/invites/accept
 * Accept an invite token directly without separate request-then-approve flow (Section 7.2)
 */
router.post('/invites/accept', async (req, res) => {
  try {
    const { token } = req.body || {};
    if (typeof token !== 'string' || !token.trim() || token.length > 256) {
      return res.status(400).json({ error: 'Invite token is required.' });
    }
    const tokenHash = hashInviteToken(token.trim());

    const invite = await WorkspaceInvite.findOne({
      where: { token_hash: tokenHash, status: 'pending' },
      include: [{ model: Workspace, as: 'workspace' }]
    });

    if (!invite) {
      return res.status(404).json({ error: 'Invalid, already used, or cancelled invite link.' });
    }

    if (new Date(invite.expires_at) < new Date()) {
      invite.status = 'expired';
      await invite.save();
      return res.status(400).json({ error: 'Invite link has expired (valid for 7 days).' });
    }

    const workspace = invite.workspace;
    if (!workspace || workspace.status === 'archived') {
      return res.status(400).json({ error: 'The invited workspace is no longer active.' });
    }

    if (String(invite.email).trim().toLowerCase() !== String(req.user.email || '').trim().toLowerCase()) {
      return res.status(403).json({ error: 'This invitation belongs to another email address.' });
    }

    const result = await deliveryTransaction(async transaction => {
      const [claimed] = await WorkspaceInvite.update({ status: 'accepted' }, {
        where: { id: invite.id, token_hash: tokenHash, status: 'pending', expires_at: { [Op.gt]: new Date() } }, transaction
      });
      if (!claimed) return null;
      let member = await WorkspaceMember.findOne({
        where: { workspace_id: workspace.id, user_id: req.user.id }, transaction
      });
      if (!member) {
        member = await WorkspaceMember.create({
          workspace_id: workspace.id, user_id: req.user.id, status: 'active', joined_at: new Date()
        }, { transaction });
      } else {
        await member.update({ status: 'active', joined_at: new Date() }, { transaction });
      }
      await WorkspaceActivity.create({
        workspace_id: workspace.id, user_id: req.user.id, action: 'member_joined_via_invite',
        metadata: { email: invite.email, invited_by: invite.invited_by }, created_at: new Date()
      }, { transaction });
      return member;
    });
    if (!result) return res.status(409).json({ error: 'Invite link has already been used or has expired.' });

    await touchWorkspaceActivity(workspace.id);

    return res.status(200).json({
      success: true,
      message: `Successfully joined "${workspace.name}" via email invitation!`,
      workspace: { id: workspace.id, name: workspace.name },
      member: result
    });
  } catch (err) {
    console.error('[Workspace Invite Accept API] Error:', err);
    return res.status(500).json({ error: 'Failed to accept workspace invite.', detail: err.message });
  }
});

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

    // Rate limiting check: Max 15 requests in 15 minutes per user
    const recentRequestCount = await WorkspaceAccessRequest.count({
      where: {
        user_id: req.user.id,
        createdAt: { [Op.gte]: new Date(Date.now() - 15 * 60 * 1000) }
      }
    });
    if (recentRequestCount >= 15) {
      return res.status(429).json({
        error: 'Too many workspace access requests. Please wait before submitting more requests.'
      });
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
      metadata: sanitizeMetadata({
        requester_id: req.user.id,
        requester_name: req.user.name || req.user.email,
        reason: reason || ''
      }),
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
        category: 'action', actionRequired: true, entityType: 'workspace_access', entityId: String(newRequest.id),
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
    const userIsPMO = isPMO(req.user);

    if (!isMember && !userIsPMO) {
      return res.status(403).json({ error: 'Access denied: You are no longer a member of this workspace.', access_revoked: true });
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
      projectCount: await Project.count({ where: { workspace_id: workspace.id } }),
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
 * Auto-rejects all pending access requests with system reason (Section 7.7)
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

    // Section 7.7: Auto-reject all pending requests when workspace is archived
    const pendingRequests = await WorkspaceAccessRequest.findAll({
      where: { workspace_id: workspace.id, status: 'pending' }
    });

    for (const preq of pendingRequests) {
      preq.status = 'rejected';
      preq.rejection_reason = 'Workspace was archived before this request was reviewed';
      preq.reviewed_by = req.user.id;
      preq.reviewed_at = new Date();
      await preq.save();
      await resolveWorkflowActions({ entityType: 'workspace_access', entityId: String(preq.id) });

      try {
        await Notification.create({
          id: `notif_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
          type: 'workspace_rejected',
          title: 'Workspace Access Request Cancelled',
          message: `Your request to join "${workspace.name}" was cancelled because the workspace was archived.`,
          recipientId: preq.user_id,
          priority: 'Medium', category: 'decision', entityType: 'workspace_access', entityId: String(preq.id)
        });
      } catch (nErr) {}
    }

    await WorkspaceActivity.create({
      workspace_id: workspace.id,
      user_id: req.user.id,
      action: 'workspace_archived',
      metadata: { name: workspace.name, auto_rejected_requests: pendingRequests.length },
      created_at: new Date()
    });

    return res.json({
      success: true,
      message: 'Workspace archived successfully. All pending requests auto-rejected.',
      auto_rejected_requests: pendingRequests.length,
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
 * POST /api/workspaces/:id/transfer-ownership
 * Transfer workspace ownership (PMO role only) (Section 7.1)
 */
router.post('/:id/transfer-ownership', async (req, res) => {
  try {
    if (!isPMO(req.user)) {
      return res.status(403).json({ error: 'Access denied: Only PMO can transfer workspace ownership.' });
    }

    const workspace = await Workspace.findByPk(req.params.id);
    if (!workspace) {
      return res.status(404).json({ error: 'Workspace not found.' });
    }

    const { new_owner_id } = req.body;
    if (!new_owner_id) {
      return res.status(400).json({ error: 'new_owner_id is required.' });
    }

    const newOwner = await User.findByPk(new_owner_id);
    if (!newOwner) {
      return res.status(404).json({ error: 'Target new owner user not found.' });
    }

    const newOwnerRole = String(newOwner.role || '').toLowerCase();
    if (newOwnerRole !== 'manager' && newOwnerRole !== 'pmo') {
      return res.status(400).json({ error: 'Ownership can only be transferred to a Manager or PMO.' });
    }

    const oldOwnerId = workspace.created_by;
    workspace.created_by = newOwner.id;
    await workspace.save();

    // Ensure new owner is an active member
    let member = await WorkspaceMember.findOne({
      where: { workspace_id: workspace.id, user_id: newOwner.id }
    });
    if (!member) {
      await WorkspaceMember.create({
        workspace_id: workspace.id,
        user_id: newOwner.id,
        status: 'active',
        joined_at: new Date()
      });
    } else if (member.status !== 'active') {
      member.status = 'active';
      await member.save();
    }

    await WorkspaceActivity.create({
      workspace_id: workspace.id,
      user_id: req.user.id,
      action: 'ownership_transferred',
      metadata: { old_owner_id: oldOwnerId, new_owner_id: newOwner.id, new_owner_name: newOwner.name },
      created_at: new Date()
    });

    await touchWorkspaceActivity(workspace.id);

    try {
      await Notification.create({
        id: `notif_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        type: 'workspace_ownership',
        title: 'Workspace Ownership Transferred',
        message: `You are now the owner of workspace "${workspace.name}".`,
        recipientId: newOwner.id,
        priority: 'High',
        category: 'update', entityType: 'workspace', entityId: workspace.id,
        navigateTo: `/workspaces/${workspace.id}`
      });
    } catch (nErr) {}

    return res.json({
      success: true,
      message: `Workspace ownership transferred to ${newOwner.name}.`,
      workspace: { id: workspace.id, created_by: workspace.created_by }
    });
  } catch (err) {
    console.error('[Workspace API] Error transferring ownership:', err);
    return res.status(500).json({ error: 'Failed to transfer workspace ownership.', detail: err.message });
  }
});

/**
 * POST /api/workspaces/:id/invites
 * Direct invite by email (Creator or PMO only) (Section 7.2)
 */
router.post('/:id/invites', async (req, res) => {
  try {
    const workspace = await Workspace.findByPk(req.params.id);
    if (!workspace || workspace.status === 'archived') {
      return res.status(404).json({ error: 'Workspace not found or archived.' });
    }

    if (!isWorkspaceAdmin(workspace, req.user)) {
      return res.status(403).json({ error: 'Access denied: Only workspace creator or PMO can send invites.' });
    }

    const { email } = req.body;
    if (typeof email !== 'string' || !email.trim()) {
      return res.status(400).json({ error: 'Email address is required.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const token = crypto.randomBytes(24).toString('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days expiration

    const invite = await WorkspaceInvite.create({
      workspace_id: workspace.id,
      email: cleanEmail,
      invited_by: req.user.id,
      token_hash: hashInviteToken(token),
      status: 'pending',
      expires_at: expiresAt
    });

    await WorkspaceActivity.create({
      workspace_id: workspace.id,
      user_id: req.user.id,
      action: 'invite_sent',
      metadata: { email: cleanEmail, invite_id: invite.id },
      created_at: new Date()
    });

    await touchWorkspaceActivity(workspace.id);

    return res.status(201).json({
      success: true,
      message: `Invitation generated for ${cleanEmail} (valid for 7 days).`,
      invite: {
        id: invite.id,
        email: invite.email,
        token: token,
        expires_at: invite.expires_at
      }
    });
  } catch (err) {
    console.error('[Workspace API] Error creating invite:', err);
    return res.status(500).json({ error: 'Failed to create invite.', detail: err.message });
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

    // Rate limiting check: Max 15 requests in 15 minutes per user
    const recentRequestCount = await WorkspaceAccessRequest.count({
      where: {
        user_id: req.user.id,
        createdAt: { [Op.gte]: new Date(Date.now() - 15 * 60 * 1000) }
      }
    });
    if (recentRequestCount >= 15) {
      return res.status(429).json({
        error: 'Too many workspace access requests. Please wait before submitting more requests.'
      });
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
      metadata: sanitizeMetadata({
        requester_id: req.user.id,
        requester_name: req.user.name || req.user.email,
        reason: reason || ''
      }),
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
        category: 'action', actionRequired: true, entityType: 'workspace_access', entityId: String(newRequest.id),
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

    // Atomic update status so concurrent requests see status !== 'pending'
    const [affectedRows] = await WorkspaceAccessRequest.update(
      {
        status: 'approved',
        reviewed_by: req.user.id,
        reviewed_at: new Date()
      },
      {
        where: { id: req.params.requestId, workspace_id: req.params.id, status: 'pending' }
      }
    );

    if (affectedRows === 0) {
      const existing = await WorkspaceAccessRequest.findOne({
        where: { id: req.params.requestId, workspace_id: req.params.id }
      });
      if (!existing) {
        return res.status(404).json({ error: 'Access request not found.' });
      }
      return res.status(400).json({ error: 'This access request has already been processed.' });
    }

    const request = await WorkspaceAccessRequest.findOne({
      where: { id: req.params.requestId, workspace_id: req.params.id }
    });

    // Create or reactivate active WorkspaceMember safely with unique constraint handling
    let member = await WorkspaceMember.findOne({
      where: { workspace_id: req.params.id, user_id: request.user_id }
    });

    if (!member) {
      try {
        member = await WorkspaceMember.create({
          workspace_id: req.params.id,
          user_id: request.user_id,
          status: 'active',
          joined_at: new Date()
        });
      } catch (mErr) {
        if (mErr.name === 'SequelizeUniqueConstraintError') {
          member = await WorkspaceMember.findOne({
            where: { workspace_id: req.params.id, user_id: request.user_id }
          });
        } else {
          throw mErr;
        }
      }
    }

    if (member && member.status !== 'active') {
      member.status = 'active';
      member.joined_at = new Date();
      await member.save();
    }

    // Log access_approved activity
    await WorkspaceActivity.create({
      workspace_id: workspace.id,
      user_id: req.user.id,
      action: 'access_approved',
      metadata: sanitizeMetadata({
        approved_user_id: request.user_id,
        requestId: request.id
      }),
      created_at: new Date()
    });

    // Notify approved user
    await resolveWorkflowActions({ entityType: 'workspace_access', entityId: String(request.id) });
    try {
      await Notification.create({
        id: `notif_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        type: 'workspace_approved',
        title: 'Workspace Access Approved',
        message: `Your request to join "${workspace.name}" has been approved!`,
        recipientId: request.user_id,
        priority: 'High',
        category: 'decision', entityType: 'workspace_access', entityId: String(request.id),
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

    const rawReason = req.body.rejection_reason ? req.body.rejection_reason.trim() : '';
    const rejectionReason = sanitizeText(rawReason);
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
    await resolveWorkflowActions({ entityType: 'workspace_access', entityId: String(request.id) });

    // Log access_rejected activity
    await WorkspaceActivity.create({
      workspace_id: workspace.id,
      user_id: req.user.id,
      action: 'access_rejected',
      metadata: sanitizeMetadata({
        rejected_user_id: request.user_id,
        reason: rejectionReason,
        requestId: request.id
      }),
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
        priority: 'Medium', category: 'decision', entityType: 'workspace_access', entityId: String(request.id)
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
    const userIsPMO = isPMO(req.user);

    if (!memberRecord && !userIsPMO) {
      return res.status(403).json({ error: 'Access denied: You are not a member of this workspace.' });
    }

    const members = await WorkspaceMember.findAll({
      where: { workspace_id: req.params.id, status: 'active' },
      include: [
        { model: User, as: 'user', attributes: ['id', 'name', 'email', 'role', 'avatar', 'department', 'job_title'] }
      ],
      order: [['joined_at', 'ASC']]
    });

    // Ensure creator is present in active members
    if (workspace.created_by && !members.some(m => m.user_id === workspace.created_by)) {
      const [creatorMember] = await WorkspaceMember.findOrCreate({
        where: { workspace_id: req.params.id, user_id: workspace.created_by },
        defaults: { status: 'active', joined_at: workspace.createdAt || new Date() }
      });
      if (creatorMember.status !== 'active') {
        creatorMember.status = 'active';
        await creatorMember.save();
      }
      const creatorUser = await User.findByPk(workspace.created_by, {
        attributes: ['id', 'name', 'email', 'role', 'avatar', 'department', 'job_title']
      });
      members.unshift({
        ...creatorMember.toJSON(),
        user: creatorUser ? creatorUser.toJSON() : null
      });
    }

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
      return res.status(400).json({ error: 'Cannot remove the workspace creator. Transfer ownership or archive the workspace first.' });
    }

    const activeMemberCount = await WorkspaceMember.count({
      where: { workspace_id: req.params.id, status: 'active' }
    });
    if (activeMemberCount <= 1) {
      return res.status(400).json({ error: 'You are the only member. Transfer ownership or archive the workspace first.' });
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
      metadata: sanitizeMetadata({ removed_user_id: req.params.userId }),
      created_at: new Date()
    });

    try {
      await Notification.create({
        id: `notif_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        type: 'workspace_removed',
        title: 'Removed from Workspace',
        message: `You have been removed from workspace "${workspace.name}".`,
        recipientId: req.params.userId,
        priority: 'Medium', category: 'update', entityType: 'workspace', entityId: workspace.id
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

/**
 * POST /api/workspaces/:id/leave
 * Allow active member to leave workspace (if not sole member/creator)
 */
router.post('/:id/leave', async (req, res) => {
  try {
    const workspace = await Workspace.findByPk(req.params.id);
    if (!workspace) {
      return res.status(404).json({ error: 'Workspace not found.' });
    }

    const member = await WorkspaceMember.findOne({
      where: { workspace_id: req.params.id, user_id: req.user.id, status: 'active' }
    });
    if (!member) {
      return res.status(404).json({ error: 'You are not an active member of this workspace.' });
    }

    const activeMemberCount = await WorkspaceMember.count({
      where: { workspace_id: req.params.id, status: 'active' }
    });
    if (activeMemberCount <= 1 || req.user.id === workspace.created_by) {
      return res.status(400).json({ error: 'You are the only member. Transfer ownership or archive the workspace first.' });
    }

    member.status = 'removed';
    await member.save();

    await WorkspaceActivity.create({
      workspace_id: workspace.id,
      user_id: req.user.id,
      action: 'member_left',
      metadata: sanitizeMetadata({ user_id: req.user.id }),
      created_at: new Date()
    });

    return res.json({ success: true, message: 'You have left the workspace.' });
  } catch (err) {
    console.error('[Workspace API] Error leaving workspace:', err);
    return res.status(500).json({ error: 'Failed to leave workspace.', detail: err.message });
  }
});

/**
 * DELETE /api/workspaces/:id
 * Hard delete workspace (PMO only), including its projects and workspace records.
 */
router.delete('/:id', async (req, res) => {
  try {
    if (!isPMO(req.user)) {
      return res.status(403).json({ error: 'Access denied: Only PMO can delete workspaces.' });
    }

    const result = await deliveryTransaction(async transaction => {
      const workspace = await Workspace.findByPk(req.params.id, { transaction, lock: transaction.LOCK.UPDATE });
      if (!workspace) return { status: 404, error: 'Workspace not found.' };
      if (req.body?.confirmName !== workspace.name) return { status: 400, error: 'Type the exact workspace name to confirm deletion.' };
      if (await ProjectReview.count({ where: { workspace_id: workspace.id }, transaction })) {
        return { status: 409, error: 'This workspace has immutable project reviews and cannot be deleted.' };
      }
      const removed = await deleteWorkspace(workspace, transaction);
      await AuditLog.create({
        id: `audit_${crypto.randomUUID()}`,
        timestamp: new Date().toISOString(),
        userId: req.user.id,
        actionType: 'DELETE_WORKSPACE',
        entity: `Workspace (${workspace.id})`,
        detail: `Deleted workspace: "${workspace.name}" (${removed.projectCount} projects, ${removed.taskCount} tasks).`,
        ipAddress: req.ip || req.connection.remoteAddress
      }, { transaction });
      return { success: true, ...removed };
    });
    if (result.status) return res.status(result.status).json({ error: result.error });
    return res.json({ ...result, message: 'Workspace deleted successfully.' });
  } catch (err) {
    console.error('[Workspace API] Error deleting workspace:', err);
    return res.status(500).json({ error: 'Failed to delete workspace.', detail: err.message });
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
    const userIsPMO = isPMO(req.user);

    if (!memberRecord && !userIsPMO) {
      return res.status(403).json({ error: 'Access denied: You are no longer a member of this workspace.', access_revoked: true });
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
    const userIsPMO = isPMO(req.user);
    if (!isMember && !userIsPMO) {
      return res.status(403).json({ error: 'Access denied: You are no longer a member of this workspace.', access_revoked: true });
    }

    const projects = await Project.findAll({
      where: { workspace_id: req.params.id },
      include: [
        { model: Milestone, as: 'milestoneList' },
        { model: Task, as: 'taskList', attributes: ['id', 'status'] }
      ],
      order: [['createdAt', 'DESC']]
    });
    const financialIds = projects.filter(project => String(req.user.role || '').toLowerCase() === 'leadership' || String(req.user.role || '').toLowerCase() === 'manager' && project.managerId === req.user.id).map(project => project.id);
    const financialById = new Map((await require('../services/projectFinancials').calculate(financialIds)).projects.map(row => [row.projectId, row]));

    const formatted = projects.map(p => {
      const data = p.toJSON();
      data.milestones = data.milestoneList || [];
      data.taskCount = (data.taskList || []).length;
      data.completedTaskCount = (data.taskList || []).filter(t => t.status === 'Completed').length;
      delete data.milestoneList;
      delete data.taskList;
      const finance = financialById.get(data.id);
      return finance ? { ...data, budget: finance.budgetPaise / 100, spent: finance.actualPaise / 100, legacySpent: finance.legacySpentPaise / 100 } : stripFinancialFields(data);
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
router.post('/:id/projects', (req, res, next) => {
  req.body.workspace_id = req.params.id;
  require('../services/workspaceScope').domainScope('Project')(req, res, next);
}, require('../middleware/auth').requireRole('Manager','PMO'), require('./projects').createProject);

/**
 * GET /api/workspaces/:id/projects/:projectId
 * Get a specific workspace-scoped project
 */
router.get('/:id/projects/:projectId', async (req, res) => {
  try {
    const isMember = await isWorkspaceMember(req.params.id, req.user.id);
    const userIsPMO = isPMO(req.user);
    if (!isMember && !userIsPMO) {
      return res.status(403).json({ error: 'Access denied: You are no longer a member of this workspace.', access_revoked: true });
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
    const role = String(req.user.role || '').toLowerCase();
    const canSeeFinance = role === 'leadership' || role === 'manager' && project.managerId === req.user.id;
    const finance = canSeeFinance ? (await require('../services/projectFinancials').calculate([project.id])).projects[0] : null;
    return res.json(finance ? { ...formatted, budget: finance.budgetPaise / 100, spent: finance.actualPaise / 100, legacySpent: finance.legacySpentPaise / 100 } : stripFinancialFields(formatted));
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
    const userIsPMO = isPMO(req.user);
    if (!isMember && !userIsPMO) {
      return res.status(403).json({ error: 'Access denied: You are no longer a member of this workspace.', access_revoked: true });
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
      order: [['createdAt', 'DESC']]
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
    const userIsPMO = isPMO(req.user);
    if (!isMember && !userIsPMO) {
      return res.status(403).json({ error: 'Access denied: You are no longer a member of this workspace.', access_revoked: true });
    }

    const projects = await Project.findAll({
      where: { workspace_id: req.params.id },
      include: [
        { model: Milestone, as: 'milestoneList' },
        { model: Task, as: 'taskList' },
        { model: Risk, as: 'riskList' }
      ]
    });

    const financialIds = String(req.user.role || '').toLowerCase() === 'manager' ? projects.filter(p => p.managerId === req.user.id).map(p => p.id) : projects.map(p => p.id);
    const financials = canViewFinancials(req.user) ? await require('../services/projectFinancials').calculate(financialIds) : null;
    const totalBudget = financials?.totals.budgetPaise / 100 || 0;
    const totalSpent = financials?.totals.actualPaise / 100 || 0;
    let totalTasks = 0;
    let completedTasks = 0;
    let totalMilestones = 0;
    let completedMilestones = 0;
    let totalRisks = 0;
    let highRisks = 0;

    const healthBreakdown = { 'On Track': 0, 'At Risk': 0, 'Critical': 0 };
    const statusBreakdown = { 'Planning': 0, 'In Progress': 0, 'Completed': 0, 'On Hold': 0 };

    projects.forEach(p => {
      if (healthBreakdown[p.health] !== undefined) healthBreakdown[p.health]++;
      if (statusBreakdown[p.status] !== undefined) statusBreakdown[p.status]++;

      (p.taskList || []).forEach(t => {
        totalTasks++;
        if (t.status === 'Completed') completedTasks++;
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
      ...(canViewFinancials(req.user) ? { totalBudget, totalSpent, budgetVariance: totalBudget - totalSpent } : {}),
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
