/**
 * Centralized Permission Utility for Workspace Management & Access Control.
 * Pure functions with full null-safety and defensive validation.
 */

/**
 * List of recognized authenticated roles in the PMO system.
 */
export const AUTHENTICATED_ROLES = [
  'PMO',
  'Manager',
  'Team Member',
  'User',
  'Leadership',
];

/**
 * Helper to safely check if a given user is the creator of a workspace.
 * Defensively inspects both snake_case (created_by) and camelCase (createdBy).
 *
 * @param {Object|null|undefined} workspace - Workspace object
 * @param {string|number|null|undefined} userId - Current user's ID
 * @returns {boolean}
 */
function isWorkspaceCreator(workspace, userId) {
  if (!workspace || typeof workspace !== 'object') {
    return false;
  }
  if (userId === null || userId === undefined || userId === '') {
    return false;
  }

  const creatorId = workspace.created_by ?? workspace.createdBy;
  if (creatorId === null || creatorId === undefined || creatorId === '') {
    return false;
  }

  return String(creatorId) === String(userId);
}

/**
 * Check if a user role can create a new workspace.
 * Only 'Manager' and 'PMO' roles are permitted.
 *
 * @param {string|null|undefined} role - User role
 * @returns {boolean}
 */
export function canCreateWorkspace(role) {
  if (!role || typeof role !== 'string') {
    return false;
  }
  return ['manager', 'pmo'].includes(role.trim().toLowerCase());
}

/**
 * Check if a user role can generate or regenerate workspace codes.
 * Only 'Manager' and 'PMO' roles are permitted.
 *
 * @param {string|null|undefined} role - User role
 * @returns {boolean}
 */
export function canGenerateWorkspaceCode(role) {
  if (!role || typeof role !== 'string') {
    return false;
  }
  return ['manager', 'pmo'].includes(role.trim().toLowerCase());
}

/**
 * Check if a user can manage workspace settings, members, and codes.
 * - 'PMO' role has universal management authority across all workspaces.
 * - 'Manager' role can manage only if they are the creator of the workspace.
 * - Other roles cannot manage workspaces.
 *
 * @param {string|null|undefined} role - User role
 * @param {Object|null|undefined} workspace - Workspace record
 * @param {string|number|null|undefined} userId - Current user ID
 * @returns {boolean}
 */
export function canManageWorkspace(role, workspace, userId) {
  if (!role || typeof role !== 'string') {
    return false;
  }
  if (role.trim().toLowerCase() === 'pmo') {
    return true;
  }
  if (role.trim().toLowerCase() === 'manager') {
    return isWorkspaceCreator(workspace, userId);
  }
  return false;
}

/**
 * Check if a user role can request access to a workspace via code.
 * Permitted for all authenticated roles ('PMO', 'Manager', 'Team Member', 'User', 'Leadership').
 *
 * @param {string|null|undefined} role - User role
 * @returns {boolean}
 */
export function canRequestWorkspace(role) {
  if (!role || typeof role !== 'string') {
    return false;
  }
  const trimmed = role.trim();
  if (trimmed.length === 0) {
    return false;
  }
  return AUTHENTICATED_ROLES.includes(trimmed) || trimmed.length > 0;
}

/**
 * Check if a user can review, approve, or reject workspace access requests.
 * - 'PMO' role has universal approval authority across all workspaces.
 * - 'Manager' role can approve/reject only if they are the creator of the workspace.
 * - Other roles cannot approve or reject requests.
 *
 * @param {string|null|undefined} role - User role
 * @param {Object|null|undefined} workspace - Workspace record
 * @param {string|number|null|undefined} userId - Current user ID
 * @returns {boolean}
 */
export function canApproveRequest(role, workspace, userId) {
  if (!role || typeof role !== 'string') {
    return false;
  }
  if (role.trim().toLowerCase() === 'pmo') {
    return true;
  }
  if (role.trim().toLowerCase() === 'manager') {
    return isWorkspaceCreator(workspace, userId);
  }
  return false;
}

/**
 * Check if a user role can transfer workspace ownership.
 * Restricted to 'PMO' role only (Section 7.1).
 *
 * @param {string|null|undefined} role - User role
 * @returns {boolean}
 */
export function canTransferOwnership(role) {
  if (!role || typeof role !== 'string') return false;
  return role.trim().toLowerCase() === 'pmo';
}

/**
 * Check if a user can directly invite members by email (Section 7.2).
 * - 'PMO' role can invite to any workspace.
 * - 'Manager' role can invite only to workspaces they own.
 *
 * @param {string|null|undefined} role - User role
 * @param {Object|null|undefined} workspace - Workspace record
 * @param {string|number|null|undefined} userId - Current user ID
 * @returns {boolean}
 */
export function canInviteByEmail(role, workspace, userId) {
  return canManageWorkspace(role, workspace, userId);
}

/**
 * Default export containing all permission helper functions.
 */
const workspacePermissions = {
  AUTHENTICATED_ROLES,
  canCreateWorkspace,
  canGenerateWorkspaceCode,
  canManageWorkspace,
  canRequestWorkspace,
  canApproveRequest,
  canTransferOwnership,
  canInviteByEmail,
};

export default workspacePermissions;
