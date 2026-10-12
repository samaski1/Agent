import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { useToast } from '../components/Toast';
import { api } from '../services/api';
import { canManageWorkspace } from '../utils/workspacePermissions';
import TwoStepDeleteDialog from '../components/TwoStepDeleteDialog';
import {
  ArrowLeft,
  Settings,
  Shield,
  KeyRound,
  Copy,
  Check,
  RefreshCw,
  Archive,
  AlertTriangle,
  ShieldAlert,
  Info
} from 'lucide-react';

export default function WorkspaceSettings() {
  const { workspaceId } = useParams();
  const navigate = useNavigate();
  const { state } = useApp();
  const { currentUser } = state;
  const isPMO = String(currentUser?.role || '').toLowerCase() === 'pmo';
  const { showToast } = useToast();

  const [workspace, setWorkspace] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [hasCopiedCode, setHasCopiedCode] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [confirmRegenOpen, setConfirmRegenOpen] = useState(false);
  const [confirmArchiveOpen, setConfirmArchiveOpen] = useState(false);
  const [isArchiving, setIsArchiving] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [usersList, setUsersList] = useState([]);
  const [selectedNewOwnerId, setSelectedNewOwnerId] = useState('');
  const [isTransferring, setIsTransferring] = useState(false);

  useEffect(() => {
    if (isPMO) {
      api.get('/users').then(data => {
        const eligible = (Array.isArray(data) ? data : []).filter(u => ['manager', 'pmo'].includes(String(u.role || '').toLowerCase()));
        setUsersList(eligible);
      }).catch(() => {});
    }
  }, [isPMO]);

  const handleTransferOwnership = async () => {
    if (!selectedNewOwnerId) {
      showToast('Please select a target Manager or PMO user.', 'error');
      return;
    }
    if (!window.confirm('Are you sure you want to transfer workspace ownership? The new owner will have full administrative rights.')) {
      return;
    }

    try {
      setIsTransferring(true);
      const res = await api.post(`/workspaces/${workspaceId}/transfer-ownership`, {
        new_owner_id: selectedNewOwnerId
      });
      showToast(res.message || 'Workspace ownership transferred successfully.', 'success');
      fetchWorkspace();
    } catch (err) {
      console.error('[WorkspaceSettings] Error transferring ownership:', err);
      showToast(err.message || 'Failed to transfer ownership.', 'error');
    } finally {
      setIsTransferring(false);
    }
  };

  const fetchWorkspace = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await api.get(`/workspaces/${workspaceId}`);
      setWorkspace(data);
    } catch (err) {
      console.error('[WorkspaceSettings] Error fetching workspace:', err);
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    fetchWorkspace();
  }, [fetchWorkspace]);

  const isAdmin = canManageWorkspace(currentUser?.role, workspace, currentUser?.id) || workspace?.isAdmin;

  const handleCopyCode = (code) => {
    if (!code) return;
    navigator.clipboard.writeText(code);
    setHasCopiedCode(true);
    showToast(`Workspace code ${code} copied to clipboard!`, 'success');
    setTimeout(() => setHasCopiedCode(false), 2000);
  };

  const handleRegenerateCode = async () => {
    try {
      setIsRegenerating(true);
      const response = await api.post(`/workspaces/${workspaceId}/regenerate-code`);
      const newCode = response?.workspace_code || response?.code;

      setWorkspace(prev => ({
        ...prev,
        workspace_code: newCode
      }));

      setConfirmRegenOpen(false);
      showToast(`Workspace code regenerated successfully: ${newCode}`, 'success');
    } catch (err) {
      console.error('[WorkspaceSettings] Error regenerating code:', err);
      showToast(err.message || 'Failed to regenerate code.', 'error');
    } finally {
      setIsRegenerating(false);
    }
  };

  const handleArchiveWorkspace = async () => {
    try {
      setIsArchiving(true);
      await api.put(`/workspaces/${workspaceId}/archive`);
      showToast('Workspace archived successfully.', 'info');
      setConfirmArchiveOpen(false);
      fetchWorkspace();
    } catch (err) {
      console.error('[WorkspaceSettings] Error archiving workspace:', err);
      showToast(err.message || 'Failed to archive workspace.', 'error');
    } finally {
      setIsArchiving(false);
    }
  };

  const handleDeleteWorkspace = async confirmName => {
    try {
      setIsDeleting(true);
      setDeleteError('');
      await api.delete(`/workspaces/${workspaceId}`, { confirmName });
      window.location.replace('/workspaces');
    } catch (err) {
      setDeleteError(err.message || 'Workspace could not be deleted.');
    } finally {
      setIsDeleting(false);
    }
  };

  // Loading state
  if (loading) {
    return (
      <div style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '80px 0',
        color: 'var(--text-secondary)'
      }}>
        <div style={{
          width: '36px',
          height: '36px',
          border: '3px solid var(--border)',
          borderTop: '3px solid var(--text-primary)',
          borderRadius: '50%',
          animation: 'spin 1s linear infinite',
          marginBottom: '16px'
        }} />
        <span style={{ fontSize: '13.5px', fontWeight: 500 }}>Loading workspace settings...</span>
        <style>{`@keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }`}</style>
      </div>
    );
  }

  // Error / 403 Guard
  if (error || !workspace || !isAdmin) {
    return (
      <div style={{ maxWidth: '560px', margin: '40px auto', display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <button
          className="btn btn-ghost"
          onClick={() => navigate(`/workspaces/${workspaceId}`)}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', alignSelf: 'flex-start', paddingLeft: 0 }}
        >
          <ArrowLeft size={14} /> Back to Workspace
        </button>

        <div className="card" style={{
          padding: '36px 28px',
          textAlign: 'center',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '16px',
          backgroundColor: 'var(--bg-card)',
          border: '1px solid var(--border)',
          borderRadius: '12px'
        }}>
          <div style={{
            width: '52px',
            height: '52px',
            borderRadius: '50%',
            backgroundColor: 'var(--bg-elevated)',
            border: '1px solid var(--border)',
            color: 'var(--text-primary)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}>
            <ShieldAlert size={28} />
          </div>

          <div>
            <h2 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '8px' }}>
              403 - Workspace Administration Restricted
            </h2>
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Only the workspace creator or a PMO administrator can modify workspace settings, rotate codes, or archive workspaces.
            </p>
          </div>

          <button className="btn btn-primary" onClick={() => navigate(`/workspaces/${workspaceId}`)}>
            Back to Workspace
          </button>
        </div>
      </div>
    );
  }

  const isArchived = workspace.status === 'archived';

  return (
    <div style={{ maxWidth: '760px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '24px', paddingBottom: '40px' }}>
      {/* Top Header & Back Navigation */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <button
          className="btn btn-ghost"
          onClick={() => navigate(`/workspaces/${workspaceId}`)}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', paddingLeft: 0 }}
        >
          <ArrowLeft size={14} /> Back to {workspace.name}
        </button>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
        <div style={{
          width: '40px',
          height: '40px',
          borderRadius: '10px',
          backgroundColor: 'var(--accent-dim)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--accent)'
        }}>
          <Settings size={22} />
        </div>
        <div>
          <h1 style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.02em' }}>
            Workspace Settings
          </h1>
          <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)' }}>
            Manage access codes, governance controls, and lifecycle state for <strong>{workspace.name}</strong>.
          </p>
        </div>
      </div>

      {/* SECTION 1: GENERAL INFORMATION */}
      <div className="card" style={{
        padding: '24px',
        border: '1px solid var(--border)',
        backgroundColor: 'var(--bg-card)',
        borderRadius: '12px',
        display: 'flex',
        flexDirection: 'column',
        gap: '16px'
      }}>
        <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)' }}>
          Workspace Information
        </h3>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px', fontSize: '13px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <span style={{ color: 'var(--text-muted)', fontSize: '11.5px' }}>Name</span>
            <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{workspace.name}</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <span style={{ color: 'var(--text-muted)', fontSize: '11.5px' }}>Status</span>
            <div>
              {isArchived ? (
                <span className="badge badge-danger">Archived</span>
              ) : (
                <span className="badge badge-success">Active</span>
              )}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', gridColumn: '1 / -1' }}>
            <span style={{ color: 'var(--text-muted)', fontSize: '11.5px' }}>Description</span>
            <span style={{ color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              {workspace.description || 'No description provided.'}
            </span>
          </div>
        </div>
      </div>

      {/* SECTION 2: ACCESS CODE MANAGEMENT */}
      <div className="card" style={{
        padding: '24px',
        border: '1px solid var(--border)',
        backgroundColor: 'var(--bg-card)',
        borderRadius: '12px',
        display: 'flex',
        flexDirection: 'column',
        gap: '16px'
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)' }}>
              Workspace Access Code
            </h3>
            <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
              Used by project team members to request access to this workspace.
            </p>
          </div>

          <button
            className="btn btn-ghost"
            onClick={() => setConfirmRegenOpen(true)}
            disabled={isArchived || isRegenerating}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              border: '1px solid var(--border)',
              backgroundColor: 'var(--bg-elevated)',
              fontSize: '12px'
            }}
          >
            <RefreshCw size={13} className={isRegenerating ? 'animate-spin' : ''} />
            <span>Regenerate Code</span>
          </button>
        </div>

        {/* Code Box */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          backgroundColor: 'var(--bg-surface)',
          border: '1px solid var(--border)',
          borderRadius: '8px',
          padding: '12px 16px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <KeyRound size={18} style={{ color: 'var(--accent)' }} />
            <div>
              <div style={{ fontSize: '10.5px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                Active Access Code
              </div>
              <div style={{
                fontFamily: 'var(--font-mono)',
                fontWeight: 700,
                fontSize: '18px',
                color: 'var(--text-primary)',
                letterSpacing: '0.08em'
              }}>
                {workspace.workspace_code || 'N/A'}
              </div>
            </div>
          </div>

          <button
            className="btn btn-primary"
            onClick={() => handleCopyCode(workspace.workspace_code)}
            style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', padding: '6px 12px' }}
          >
            {hasCopiedCode ? <Check size={14} /> : <Copy size={14} />}
            <span>{hasCopiedCode ? 'Copied' : 'Copy Code'}</span>
          </button>
        </div>

        <div style={{
          backgroundColor: 'var(--bg-surface)',
          border: '1px solid var(--border)',
          borderRadius: '6px',
          padding: '12px',
          display: 'flex',
          alignItems: 'flex-start',
          gap: '8px',
          fontSize: '12px',
          color: 'var(--text-secondary)'
        }}>
          <Info size={15} style={{ color: 'var(--accent)', flexShrink: 0, marginTop: '2px' }} />
          <span>
            <strong>Code Rotation Policy:</strong> Regenerating the workspace code immediately invalidates the previous code. Pending and future access requests must use the new code. Existing active members will retain uninterrupted access.
          </span>
        </div>
      </div>

      {/* SECTION: OWNERSHIP SUCCESSION (PMO ONLY - Section 7.1) */}
      {isPMO && (
        <div className="card" style={{
          padding: '24px',
          border: '1px solid var(--border)',
          backgroundColor: 'var(--bg-card)',
          borderRadius: '12px',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Shield size={20} style={{ color: 'var(--accent)' }} />
            <div>
              <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)', margin: 0 }}>
                Workspace Ownership Succession (PMO Only)
              </h3>
              <p style={{ fontSize: '12px', color: 'var(--text-secondary)', margin: 0 }}>
                Reassign workspace primary ownership to another eligible Manager or PMO administrator.
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
            <select
              className="form-select"
              value={selectedNewOwnerId}
              onChange={(e) => setSelectedNewOwnerId(e.target.value)}
              style={{
                flex: 1,
                minWidth: '220px',
                padding: '8px 12px',
                borderRadius: '6px',
                border: '1px solid var(--border)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-primary)',
                fontSize: '13px'
              }}
            >
              <option value="">Select target Manager or PMO...</option>
              {usersList.map(u => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.role} - {u.email})
                </option>
              ))}
            </select>

            <button
              className="btn btn-primary"
              onClick={handleTransferOwnership}
              disabled={isTransferring || !selectedNewOwnerId}
              style={{ fontSize: '12.5px', padding: '8px 16px' }}
            >
              {isTransferring ? 'Transferring...' : 'Transfer Ownership'}
            </button>
          </div>
        </div>
      )}

      {/* SECTION 3: DANGER ZONE / ARCHIVING */}
      <div className="card" style={{
        padding: '24px',
        border: '1px solid #3f3f46',
        backgroundColor: 'var(--bg-card)',
        borderRadius: '12px',
        display: 'flex',
        flexDirection: 'column',
        gap: '16px'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <AlertTriangle size={20} style={{ color: 'var(--text-primary)' }} />
          <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)' }}>
            Danger Zone
          </h3>
        </div>

        <div style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '16px',
          borderTop: '1px solid var(--border)',
          paddingTop: '16px'
        }}>
          <div style={{ flex: 1, minWidth: '260px' }}>
            <div style={{ fontWeight: 600, fontSize: '13.5px', color: 'var(--text-primary)', marginBottom: '4px' }}>
              {isArchived ? 'Workspace is Archived' : 'Archive this Workspace'}
            </div>
            <p style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              {isArchived
                ? 'This workspace has been permanently archived. Access is closed for new member requests.'
                : 'Archiving closes this workspace to new access requests and freezes administrative modifications. All historical task, activity, and audit records are safely retained.'}
            </p>
          </div>

          {!isArchived && (
            <button
              className="btn btn-danger"
              onClick={() => setConfirmArchiveOpen(true)}
              disabled={isArchiving}
              style={{
                backgroundColor: 'var(--bg-elevated)',
                border: '1px solid var(--border)',
                color: 'var(--text-primary)',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '12.5px',
                padding: '8px 16px'
              }}
            >
              <Archive size={14} />
              <span>Archive Workspace</span>
            </button>
          )}
        </div>
        {isPMO && <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 16, borderTop: '1px solid var(--border)', paddingTop: 16 }}>
          <div style={{ flex: 1, minWidth: 260 }}>
            <div style={{ fontWeight: 600, fontSize: '13.5px', color: 'var(--text-primary)', marginBottom: 4 }}>Delete this Workspace</div>
            <p style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5 }}>Permanently deletes {workspace.projectCount || 0} projects and their tasks, plus this workspace’s PMO records and membership data.</p>
          </div>
          <button type="button" className="btn btn-danger" onClick={() => { setDeleteError(''); setConfirmDeleteOpen(true); }}>Delete Workspace</button>
        </div>}
      </div>

      {/* Confirmation Modal for Code Regeneration */}
      {confirmRegenOpen && (
        <div className="modal-overlay" style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.75)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          padding: '16px'
        }}>
          <div className="modal" style={{
            backgroundColor: 'var(--bg-card)',
            border: '1px solid var(--border)',
            borderRadius: '12px',
            maxWidth: '440px',
            width: '100%',
            padding: '24px',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px'
          }}>
            <h3 style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)' }}>
              Regenerate Workspace Code?
            </h3>
            <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Are you sure you want to generate a new access code? The current code <strong>{workspace.workspace_code}</strong> will be invalidated immediately.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '6px' }}>
              <button
                className="btn btn-ghost"
                onClick={() => setConfirmRegenOpen(false)}
                disabled={isRegenerating}
                style={{ border: '1px solid var(--border)' }}
              >
                Cancel
              </button>
              <button
                className="btn btn-primary"
                onClick={handleRegenerateCode}
                disabled={isRegenerating}
              >
                {isRegenerating ? 'Generating...' : 'Confirm Regeneration'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal for Archiving */}
      {confirmArchiveOpen && (
        <div className="modal-overlay" style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.75)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          padding: '16px'
        }}>
          <div className="modal" style={{
            backgroundColor: 'var(--bg-card)',
            border: '1px solid #3f3f46',
            borderRadius: '12px',
            maxWidth: '460px',
            width: '100%',
            padding: '24px',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--danger)' }}>
              <AlertTriangle size={20} />
              <h3 style={{ fontSize: '16px', fontWeight: 700 }}>
                Archive Workspace Confirmation
              </h3>
            </div>
            <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Are you sure you want to archive <strong>{workspace.name}</strong>? This action blocks new access requests and places the workspace in read-only status.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '6px' }}>
              <button
                className="btn btn-ghost"
                onClick={() => setConfirmArchiveOpen(false)}
                disabled={isArchiving}
                style={{ border: '1px solid var(--border)' }}
              >
                Cancel
              </button>
              <button
                className="btn btn-danger"
                onClick={handleArchiveWorkspace}
                disabled={isArchiving}
                style={{
                  backgroundColor: 'var(--danger)',
                  color: 'white'
                }}
              >
                {isArchiving ? 'Archiving...' : 'Yes, Archive Workspace'}
              </button>
            </div>
          </div>
        </div>
      )}
      {confirmDeleteOpen && <TwoStepDeleteDialog itemType="workspace" itemName={workspace.name} impact={`This will also delete ${workspace.projectCount || 0} projects and their tasks, PMO records, members, and invitations.`} busy={isDeleting} error={deleteError} onClose={() => setConfirmDeleteOpen(false)} onConfirm={handleDeleteWorkspace} />}
    </div>
  );
}
