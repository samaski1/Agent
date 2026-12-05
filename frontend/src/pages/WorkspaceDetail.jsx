import { formatRupees } from '../utils/currency.js';
import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { useToast } from '../components/Toast';
import { api } from '../services/api';
import CreateProjectModal from '../components/CreateProjectModal';
import WorkspaceOneDrive from '../components/WorkspaceOneDrive';
import {
  canManageWorkspace,
  canApproveRequest
} from '../utils/workspacePermissions';
import {
  Building2,
  ArrowLeft,
  Settings,
  Users,
  Copy,
  Check,
  CheckCircle2,
  XCircle,
  Trash2,
  Activity,
  ShieldAlert,
  UserCheck,
  Calendar,
  Layers,
  UserPlus,
  FolderKanban,
  CheckSquare,
  BarChart3,
  Cloud,
  Plus,
  TrendingUp,
  AlertTriangle,
  IndianRupee
} from 'lucide-react';
import { SpotlightCard } from '../components/ui/spotlight';

const workspaceTabs = ['overview', 'projects', 'tasks', 'reports', 'onedrive', 'members', 'requests', 'activities'];

export default function WorkspaceDetail() {
  const { workspaceId } = useParams();
  const { state } = useApp();
  return <WorkspaceDetailContent key={`${workspaceId}:${state.currentUser?.id}`} workspaceId={workspaceId} />;
}

function WorkspaceDetailContent({ workspaceId }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { state, dispatch } = useApp();
  const { currentUser } = state;
  const { showToast } = useToast();

  const tabQuery = searchParams.get('tab');
  const [workspace, setWorkspace] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const activeTab = workspaceTabs.includes(tabQuery) ? tabQuery : 'overview';
  const setActiveTab = tab => setSearchParams(current => {
    const next = new URLSearchParams(current);
    if (tab === 'overview') next.delete('tab');
    else next.set('tab', tab);
    return next;
  });
  const [hasCopiedCode, setHasCopiedCode] = useState(false);
  const [isCreateProjectOpen, setIsCreateProjectOpen] = useState(false);

  // Projects state
  const [projects, setProjects] = useState([]);
  const [loadingProjects, setLoadingProjects] = useState(false);

  // Tasks state
  const [tasks, setTasks] = useState([]);
  const [loadingTasks, setLoadingTasks] = useState(false);

  // Reports state
  const [reports, setReports] = useState(null);
  const [loadingReports, setLoadingReports] = useState(false);

  // Members state
  const [members, setMembers] = useState([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [removingUserId, setRemovingUserId] = useState(null);

  // Requests state
  const [requests, setRequests] = useState([]);
  const [loadingRequests, setLoadingRequests] = useState(false);
  const [processingReqId, setProcessingReqId] = useState(null);
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [rejectionReason, setRejectionReason] = useState('');

  // Activities state
  const [activities, setActivities] = useState([]);
  const [loadingActivities, setLoadingActivities] = useState(false);

  // Email Invite state (Section 7.2)
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [createdInvite, setCreatedInvite] = useState(null);
  const [sendingInvite, setSendingInvite] = useState(false);

  const handleSendInvite = async (e) => {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    try {
      setSendingInvite(true);
      const res = await api.post(`/workspaces/${workspaceId}/invites`, { email: inviteEmail.trim() });
      setCreatedInvite(res.invite);
      showToast(`Invite created for ${inviteEmail.trim()}`, 'success');
    } catch (err) {
      showToast(err.message || 'Failed to send invite.', 'error');
    } finally {
      setSendingInvite(false);
    }
  };

  const fetchWorkspace = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await api.get(`/workspaces/${workspaceId}`);
      setWorkspace(data);
      if (data?.members) {
        setMembers(data.members);
      }
    } catch (err) {
      console.error('[WorkspaceDetail] Error fetching workspace:', err);
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    fetchWorkspace();
  }, [fetchWorkspace]);

  useEffect(() => {
    if (activeTab !== 'onedrive' || workspace?.id !== workspaceId || workspace.status !== 'active'
      || state.activeWorkspaceId === workspaceId) return;
    if (workspace.members?.some(member => member.user_id === currentUser?.id && member.status === 'active')) {
      dispatch({ type: 'SET_ACTIVE_WORKSPACE', payload: workspace });
    }
  }, [activeTab, currentUser?.id, dispatch, state.activeWorkspaceId, workspace, workspaceId]);

  const isAdmin = canManageWorkspace(currentUser?.role, workspace, currentUser?.id) || workspace?.isAdmin;
  const canApprove = canApproveRequest(currentUser?.role, workspace, currentUser?.id);
  const canCreateProj = currentUser?.role === 'pmo' || currentUser?.role === 'manager';

  // Fetch tab-specific data
  const fetchProjects = useCallback(async () => {
    try {
      setLoadingProjects(true);
      const data = await api.get(`/workspaces/${workspaceId}/projects`);
      setProjects(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('[WorkspaceDetail] Error fetching projects:', err);
    } finally {
      setLoadingProjects(false);
    }
  }, [workspaceId]);

  const fetchTasks = useCallback(async () => {
    try {
      setLoadingTasks(true);
      const data = await api.get(`/workspaces/${workspaceId}/tasks`);
      setTasks(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('[WorkspaceDetail] Error fetching tasks:', err);
    } finally {
      setLoadingTasks(false);
    }
  }, [workspaceId]);

  const fetchReports = useCallback(async () => {
    try {
      setLoadingReports(true);
      const data = await api.get(`/workspaces/${workspaceId}/reports`);
      setReports(data);
    } catch (err) {
      console.error('[WorkspaceDetail] Error fetching reports:', err);
    } finally {
      setLoadingReports(false);
    }
  }, [workspaceId]);

  const fetchMembers = useCallback(async () => {
    try {
      setLoadingMembers(true);
      const data = await api.get(`/workspaces/${workspaceId}/members`);
      setMembers(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('[WorkspaceDetail] Error fetching members:', err);
    } finally {
      setLoadingMembers(false);
    }
  }, [workspaceId]);

  const fetchRequests = useCallback(async () => {
    if (!canApprove) return;
    try {
      setLoadingRequests(true);
      const data = await api.get(`/workspaces/${workspaceId}/requests`);
      setRequests(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('[WorkspaceDetail] Error fetching requests:', err);
    } finally {
      setLoadingRequests(false);
    }
  }, [workspaceId, canApprove]);

  const fetchActivities = useCallback(async () => {
    try {
      setLoadingActivities(true);
      const data = await api.get(`/workspaces/${workspaceId}/activities`);
      setActivities(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('[WorkspaceDetail] Error fetching activities:', err);
    } finally {
      setLoadingActivities(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    if (activeTab === 'projects') fetchProjects();
    if (activeTab === 'tasks') fetchTasks();
    if (activeTab === 'reports') fetchReports();
    if (activeTab === 'members') fetchMembers();
    if (activeTab === 'requests') fetchRequests();
    if (activeTab === 'activities') fetchActivities();
  }, [activeTab, fetchProjects, fetchTasks, fetchReports, fetchMembers, fetchRequests, fetchActivities]);

  const handleCopyCode = (code) => {
    if (!code) return;
    navigator.clipboard.writeText(code);
    setHasCopiedCode(true);
    showToast(`Workspace code ${code} copied!`, 'success');
    setTimeout(() => setHasCopiedCode(false), 2000);
  };

  const handleRemoveMember = async (userId, userName) => {
    if (!window.confirm(`Are you sure you want to remove ${userName || 'this user'} from the workspace?`)) {
      return;
    }

    try {
      setRemovingUserId(userId);
      await api.delete(`/workspaces/${workspaceId}/members/${userId}`);
      showToast('Member removed from workspace.', 'success');
      setMembers(prev => prev.filter(m => (m.user_id || m.id) !== userId));
      fetchWorkspace();
      if (dispatch) {
        dispatch({ type: 'REMOVE_WORKSPACE_MEMBER', payload: { workspaceId, userId } });
      }
    } catch (err) {
      console.error('[WorkspaceDetail] Error removing member:', err);
      showToast(err.message || 'Failed to remove member.', 'error');
    } finally {
      setRemovingUserId(null);
    }
  };

  const handleApproveRequest = async (reqId, requesterName) => {
    try {
      setProcessingReqId(reqId);
      await api.post(`/workspaces/${workspaceId}/requests/${reqId}/approve`);
      showToast(`Approved access request for ${requesterName || 'user'}!`, 'success');
      setRequests(prev => prev.filter(r => r.id !== reqId));
      fetchWorkspace();
      fetchMembers();
      if (dispatch) {
        dispatch({ type: 'REFRESH_WORKSPACES' });
      }
    } catch (err) {
      console.error('[WorkspaceDetail] Error approving request:', err);
      showToast(err.message || 'Failed to approve request.', 'error');
    } finally {
      setProcessingReqId(null);
    }
  };

  const openRejectModal = (request) => {
    setSelectedRequest(request);
    setRejectionReason('');
    setRejectModalOpen(true);
  };

  const handleRejectSubmit = async (e) => {
    e.preventDefault();
    if (!selectedRequest) return;
    if (!rejectionReason.trim()) {
      showToast('Please provide a reason for rejection.', 'error');
      return;
    }

    try {
      setProcessingReqId(selectedRequest.id);
      await api.post(`/workspaces/${workspaceId}/requests/${selectedRequest.id}/reject`, {
        rejection_reason: rejectionReason.trim()
      });
      showToast(`Rejected request for ${selectedRequest.requester?.name || 'user'}.`, 'info');
      setRequests(prev => prev.filter(r => r.id !== selectedRequest.id));
      setRejectModalOpen(false);
      setSelectedRequest(null);
    } catch (err) {
      console.error('[WorkspaceDetail] Error rejecting request:', err);
      showToast(err.message || 'Failed to reject request.', 'error');
    } finally {
      setProcessingReqId(null);
    }
  };

  const handleProjectCreated = (newProj) => {
    showToast(`Project "${newProj.name}" created in workspace!`, 'success');
    fetchProjects();
    fetchReports();
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '360px', gap: '12px' }}>
        <div style={{
          width: '28px',
          height: '28px',
          border: '2px solid var(--border)',
          borderTop: '2px solid var(--text-primary)',
          borderRadius: '50%',
          animation: 'spin 1s linear infinite'
        }} />
        <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Loading workspace details...</span>
      </div>
    );
  }

  if (error) {
    const isForbidden = error?.status === 403 || error?.message?.includes('403') || error?.message?.includes('Access denied');
    return (
      <div style={{ maxWidth: '600px', margin: '40px auto', textAlign: 'center' }}>
        <div className="card" style={{ padding: '36px 24px', border: '1px solid var(--border)', backgroundColor: 'var(--bg-card)' }}>
          <div style={{
            width: '52px',
            height: '52px',
            borderRadius: '50%',
            backgroundColor: 'var(--bg-elevated)',
            border: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--text-primary)',
            margin: '0 auto 16px auto'
          }}>
            <ShieldAlert size={28} />
          </div>

          <h2 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '8px' }}>
            {isForbidden ? 'Workspace Access Restricted' : 'Unable to Load Workspace'}
          </h2>

          <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '24px', lineHeight: 1.5 }}>
            {isForbidden
              ? 'You do not currently have active membership in this workspace. Enter the workspace code in Request Workspace to submit an access request to the administrator.'
              : (error.message || 'The requested workspace could not be found or has been archived.')}
          </p>

          <div style={{ display: 'flex', gap: '12px', justifyContent: 'center' }}>
            <button className="btn btn-ghost" onClick={() => navigate('/workspaces')} style={{ border: '1px solid var(--border)' }}>
              All Workspaces
            </button>
            {isForbidden && (
              <button className="btn btn-primary" onClick={() => navigate('/workspaces/request')}>
                Request Access
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (!workspace) return null;

  const isArchived = workspace.status === 'archived';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Top Breadcrumb & Actions Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <button
          className="btn btn-ghost"
          onClick={() => navigate('/workspaces')}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', paddingLeft: 0 }}
        >
          <ArrowLeft size={14} /> Back to Workspaces
        </button>

        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          {isAdmin && (
            <button
              className="btn btn-ghost"
              onClick={() => navigate(`/workspaces/${workspaceId}/settings`)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                border: '1px solid var(--border)',
                backgroundColor: 'var(--bg-elevated)'
              }}
            >
              <Settings size={14} />
              <span>Settings</span>
            </button>
          )}

          {canCreateProj && (
            <button
              className="btn btn-primary"
              onClick={() => setIsCreateProjectOpen(true)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <Plus size={14} />
              <span>Create Project</span>
            </button>
          )}
        </div>
      </div>

      {/* Workspace Hero Header */}
      <div className="card" style={{
        padding: '24px',
        border: '1px solid var(--border)',
        backgroundColor: 'var(--bg-card)',
        display: 'flex',
        flexDirection: 'column',
        gap: '16px'
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '16px' }}>
            <div style={{
              width: '48px',
              height: '48px',
              borderRadius: '12px',
              backgroundColor: 'var(--accent-dim)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--accent)',
              flexShrink: 0
            }}>
              <Building2 size={24} />
            </div>

            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <h1 style={{ fontSize: '22px', fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.02em', margin: 0 }}>
                  {workspace.name}
                </h1>

                {isArchived ? (
                  <span className="badge badge-danger" style={{ fontSize: '11px' }}>Archived</span>
                ) : (
                  <span className="badge badge-success" style={{ fontSize: '11px' }}>Active</span>
                )}

                {isAdmin && (
                  <span style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: '4px',
                    backgroundColor: 'var(--bg-elevated)',
                    color: 'var(--text-primary)',
                    border: '1px solid var(--border)'
                  }}>
                    Administrator
                  </span>
                )}
              </div>

              {workspace.description && (
                <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: '6px', marginBottom: 0, maxWidth: '720px' }}>
                  {workspace.description}
                </p>
              )}
            </div>
          </div>

          {/* Admin Workspace Code Display */}
          {isAdmin && workspace.workspace_code && (
            <div style={{
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              borderRadius: '8px',
              padding: '10px 14px',
              display: 'flex',
              flexDirection: 'column',
              gap: '4px',
              minWidth: '180px'
            }}>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Workspace Code
              </span>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: '15px', fontWeight: 700, color: 'var(--accent)', letterSpacing: '0.05em' }}>
                  {workspace.workspace_code}
                </span>
                <button
                  className="btn btn-ghost btn-icon"
                  onClick={() => handleCopyCode(workspace.workspace_code)}
                  title="Copy code"
                  style={{ padding: '4px', width: '28px', height: '28px' }}
                >
                  {hasCopiedCode ? <Check size={14} style={{ color: 'var(--success)' }} /> : <Copy size={14} style={{ color: 'var(--text-muted)' }} />}
                </button>
              </div>
            </div>
          )}
        </div>

        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '24px',
          flexWrap: 'wrap',
          paddingTop: '16px',
          borderTop: '1px solid var(--border)',
          marginTop: '8px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', color: 'var(--text-secondary)' }}>
            <Users size={15} style={{ color: 'var(--text-muted)' }} />
            <span><strong>{members.length || workspace.memberCount || 1}</strong> active members</span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', color: 'var(--text-secondary)' }}>
            <FolderKanban size={15} style={{ color: 'var(--text-muted)' }} />
            <span><strong>{projects.length}</strong> scoped projects</span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', color: 'var(--text-secondary)' }}>
            <Calendar size={15} style={{ color: 'var(--text-muted)' }} />
            <span>Created {workspace.createdAt ? new Date(workspace.createdAt).toLocaleDateString() : 'Recently'}</span>
          </div>

          {workspace.creator && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12.5px', color: 'var(--text-secondary)' }}>
              <UserCheck size={15} style={{ color: 'var(--text-muted)' }} />
              <span>Lead: <strong>{workspace.creator.name}</strong></span>
            </div>
          )}
        </div>
      </div>

      {/* Tabs Navigation */}
      <div className="tabs-container">
        <div className="tabs workspace-detail-tabs">
          <div
            className={`tab ${activeTab === 'overview' ? 'active' : ''}`}
            onClick={() => setActiveTab('overview')}
            style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <Layers size={14} />
            <span>Overview</span>
          </div>

          <div
            className={`tab ${activeTab === 'projects' ? 'active' : ''}`}
            onClick={() => setActiveTab('projects')}
            style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <FolderKanban size={14} />
            <span>Projects ({projects.length})</span>
          </div>

          <div
            className={`tab ${activeTab === 'tasks' ? 'active' : ''}`}
            onClick={() => setActiveTab('tasks')}
            style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <CheckSquare size={14} />
            <span>Tasks ({tasks.length})</span>
          </div>

          <div
            className={`tab ${activeTab === 'reports' ? 'active' : ''}`}
            onClick={() => setActiveTab('reports')}
            style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <BarChart3 size={14} />
            <span>Reports & KPIs</span>
          </div>

          <button
            type="button"
            className={`tab workspace-onedrive-tab ${activeTab === 'onedrive' ? 'active' : ''}`}
            aria-pressed={activeTab === 'onedrive'}
            onClick={() => setActiveTab('onedrive')}
          >
            <Cloud size={14} aria-hidden="true" />
            <span>OneDrive</span>
          </button>

          <div
            className={`tab ${activeTab === 'members' ? 'active' : ''}`}
            onClick={() => setActiveTab('members')}
            style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <Users size={14} />
            <span>Members ({members.length || workspace.memberCount || 1})</span>
          </div>

          {canApprove && (
            <div
              className={`tab ${activeTab === 'requests' ? 'active' : ''}`}
              onClick={() => setActiveTab('requests')}
              style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              <UserPlus size={14} />
              <span>Pending Requests</span>
              {requests.length > 0 && (
                <span className="badge badge-warning" style={{ fontSize: '10px', padding: '1px 6px' }}>
                  {requests.length}
                </span>
              )}
            </div>
          )}

          <div
            className={`tab ${activeTab === 'activities' ? 'active' : ''}`}
            onClick={() => setActiveTab('activities')}
            style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <Activity size={14} />
            <span>Activity Log</span>
          </div>
        </div>
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div className="card" style={{ padding: '20px', border: '1px solid var(--border)', backgroundColor: 'var(--bg-card)' }}>
            <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '12px' }}>
              Workspace Information
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '16px', fontSize: '13px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <span style={{ color: 'var(--text-muted)', fontSize: '11.5px' }}>Workspace ID</span>
                <span style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-primary)', fontSize: '12px' }}>{workspace.id}</span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <span style={{ color: 'var(--text-muted)', fontSize: '11.5px' }}>Status</span>
                <span style={{ color: isArchived ? 'var(--danger)' : 'var(--success)', fontWeight: 600 }}>
                  {isArchived ? 'Archived (Read-Only)' : 'Active (Accepting Requests)'}
                </span>
              </div>
              {workspace.creator && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <span style={{ color: 'var(--text-muted)', fontSize: '11.5px' }}>Created By</span>
                  <span style={{ color: 'var(--text-primary)' }}>{workspace.creator.name} ({workspace.creator.email})</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: PROJECTS */}
      {activeTab === 'projects' && (
        <div className="card" style={{ padding: '20px', border: '1px solid var(--border)', backgroundColor: 'var(--bg-card)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <div>
              <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)' }}>
                Workspace Projects
              </h3>
              <p style={{ fontSize: '12px', color: 'var(--text-secondary)', margin: 0 }}>
                Showing only projects scoped to this workspace.
              </p>
            </div>

            {canCreateProj && (
              <button
                className="btn btn-primary"
                onClick={() => setIsCreateProjectOpen(true)}
                style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12.5px' }}
              >
                <Plus size={14} />
                <span>Create Project</span>
              </button>
            )}
          </div>

          {loadingProjects ? (
            <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--text-secondary)', fontSize: '13px' }}>
              Loading workspace projects...
            </div>
          ) : projects.length === 0 ? (
            <div style={{
              textAlign: 'center',
              padding: '40px 16px',
              border: '1px dashed var(--border)',
              borderRadius: '8px',
              backgroundColor: 'var(--bg-surface)'
            }}>
              <FolderKanban size={32} style={{ color: 'var(--text-muted)', marginBottom: '8px' }} />
              <div style={{ fontWeight: 600, fontSize: '14px', color: 'var(--text-primary)', marginBottom: '4px' }}>
                No Projects in this Workspace Yet
              </div>
              <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', maxWidth: '420px', margin: '0 auto 16px auto' }}>
                Create a project to initialize deliverables, timelines, and milestones isolated to this workspace.
              </p>
              {canCreateProj && (
                <button
                  className="btn btn-primary"
                  onClick={() => setIsCreateProjectOpen(true)}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <Plus size={14} />
                  <span>Create First Project</span>
                </button>
              )}
            </div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: '16px' }}>
              {projects.map(p => (
                <div
                  key={p.id}
                  onClick={() => navigate(`/projects?projectId=${p.id}`)}
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border)',
                    borderRadius: '8px',
                    padding: '16px',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '12px',
                    transition: 'border-color 0.15s ease'
                  }}
                  onMouseEnter={(e) => e.currentTarget.style.borderColor = 'var(--accent)'}
                  onMouseLeave={(e) => e.currentTarget.style.borderColor = 'var(--border)'}
                >
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                      <span style={{
                        fontSize: '11px',
                        fontFamily: 'var(--font-mono)',
                        fontWeight: 700,
                        padding: '2px 6px',
                        borderRadius: '4px',
                        backgroundColor: 'var(--bg-elevated)',
                        color: 'var(--accent)'
                      }}>
                        {p.code}
                      </span>
                      <span className={`badge badge-${p.health === 'Critical' ? 'danger' : p.health === 'At Risk' ? 'warning' : 'success'}`} style={{ fontSize: '10.5px' }}>
                        {p.health || 'On Track'}
                      </span>
                    </div>

                    <h4 style={{ fontSize: '14.5px', fontWeight: 600, color: 'var(--text-primary)', margin: '0 0 6px 0' }}>
                      {p.name}
                    </h4>

                    {p.description && (
                      <p style={{ fontSize: '12px', color: 'var(--text-secondary)', margin: 0, lineClamp: 2, display: '-webkit-box', WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                        {p.description}
                      </p>
                    )}
                  </div>

                  <div style={{ paddingTop: '10px', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11.5px', color: 'var(--text-muted)' }}>
                    <span>{p.taskCount || 0} tasks ({p.completedTaskCount || 0} done)</span>
                    {p.budget != null && ['manager', 'leadership'].includes(String(currentUser?.role || '').toLowerCase()) && <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                      {formatRupees(p.budget, { unit: 'lakh' })} budget
                    </span>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: TASKS */}
      {activeTab === 'tasks' && (
        <div className="card" style={{ padding: '20px', border: '1px solid var(--border)', backgroundColor: 'var(--bg-card)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)' }}>
              Workspace Tasks
            </h3>
            <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
              {tasks.length} total tasks
            </span>
          </div>

          {loadingTasks ? (
            <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--text-secondary)', fontSize: '13px' }}>
              Loading workspace tasks...
            </div>
          ) : tasks.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--text-muted)', fontSize: '13px' }}>
              No tasks found for projects in this workspace.
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border)', textAlign: 'left', color: 'var(--text-muted)', fontSize: '11.5px' }}>
                    <th style={{ padding: '10px 12px' }}>TASK</th>
                    <th style={{ padding: '10px 12px' }}>PROJECT</th>
                    <th style={{ padding: '10px 12px' }}>STATUS</th>
                    <th style={{ padding: '10px 12px' }}>PRIORITY</th>
                    <th style={{ padding: '10px 12px' }}>ASSIGNEE</th>
                    <th style={{ padding: '10px 12px' }}>DUE DATE</th>
                  </tr>
                </thead>
                <tbody>
                  {tasks.map(t => (
                    <tr key={t.id} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td style={{ padding: '12px', fontWeight: 600, color: 'var(--text-primary)' }}>
                        {t.title}
                      </td>
                      <td style={{ padding: '12px', color: 'var(--accent)', fontSize: '12px', fontFamily: 'var(--font-mono)' }}>
                        {t.project?.code || t.project?.name || '-'}
                      </td>
                      <td style={{ padding: '12px' }}>
                        <span className={`badge badge-${t.status === 'Completed' ? 'success' : t.status === 'In Progress' ? 'info' : 'warning'}`} style={{ fontSize: '10.5px' }}>
                          {t.status}
                        </span>
                      </td>
                      <td style={{ padding: '12px', color: 'var(--text-secondary)', fontSize: '12px' }}>
                        {t.priority}
                      </td>
                      <td style={{ padding: '12px' }}>
                        <span style={{ fontSize: '12.5px', color: 'var(--text-primary)' }}>
                          {t.assignee?.name || 'Unassigned'}
                        </span>
                      </td>
                      <td style={{ padding: '12px', color: 'var(--text-muted)', fontSize: '12px' }}>
                        {t.dueDate || '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 4: REPORTS & KPIS */}
      {activeTab === 'reports' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {loadingReports ? (
            <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--text-secondary)', fontSize: '13px' }}>
              Loading workspace KPIs & analytics...
            </div>
          ) : reports ? (
            <>
              {/* Stat Cards */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '14px' }}>
                {['manager', 'leadership'].includes(String(currentUser?.role || '').toLowerCase()) && <SpotlightCard className="metric-card">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span className="metric-label">Total Budget</span>
                    <IndianRupee size={16} style={{ color: 'var(--brand-primary)' }} />
                  </div>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
                    <span className="metric-value">
                      {formatRupees(reports.totalBudget, { unit: 'crore', decimals: 2 })}
                    </span>
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                      {formatRupees(reports.totalSpent, { unit: 'crore', decimals: 2 })} spent
                    </span>
                  </div>
                  <div className="metric-progress-track">
                    <div className="metric-progress-fill" style={{ 
                      width: `${reports.totalBudget > 0 ? Math.min(100, Math.round((reports.totalSpent / reports.totalBudget) * 100)) : 0}%`, 
                      background: 'var(--brand-primary)' 
                    }} />
                  </div>
                </SpotlightCard>}

                <SpotlightCard className="metric-card">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span className="metric-label">Task Delivery Rate</span>
                    <CheckSquare size={16} style={{ color: 'var(--accent)' }} />
                  </div>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
                    <span className="metric-value" style={{ color: 'var(--accent)' }}>
                      {reports.taskCompletionRate}%
                    </span>
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                      {reports.completedTasks} of {reports.totalTasks} tasks
                    </span>
                  </div>
                  <div className="metric-progress-track">
                    <div className="metric-progress-fill" style={{ 
                      width: `${Math.min(100, reports.taskCompletionRate || 0)}%`, 
                      background: 'var(--accent)' 
                    }} />
                  </div>
                </SpotlightCard>

                <SpotlightCard className="metric-card">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span className="metric-label">Milestone Progress</span>
                    <TrendingUp size={16} style={{ color: 'var(--success)' }} />
                  </div>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
                    <span className="metric-value" style={{ color: 'var(--success)' }}>
                      {reports.milestoneCompletionRate}%
                    </span>
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                      {reports.completedMilestones} of {reports.totalMilestones} delivered
                    </span>
                  </div>
                  <div className="metric-progress-track">
                    <div className="metric-progress-fill" style={{ 
                      width: `${Math.min(100, reports.milestoneCompletionRate || 0)}%`, 
                      background: 'var(--success)' 
                    }} />
                  </div>
                </SpotlightCard>

                <SpotlightCard className="metric-card">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span className="metric-label">Active Risks</span>
                    <AlertTriangle size={16} style={{ color: reports.highRisks > 0 ? 'var(--danger)' : 'var(--text-muted)' }} />
                  </div>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
                    <span className="metric-value" style={{ color: reports.highRisks > 0 ? 'var(--danger)' : 'inherit' }}>
                      {reports.totalRisks}
                    </span>
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                      {reports.highRisks} High/Critical
                    </span>
                  </div>
                  <div className="metric-progress-track">
                    <div className="metric-progress-fill" style={{ 
                      width: `${reports.totalRisks > 0 ? Math.min(100, Math.round((reports.highRisks / reports.totalRisks) * 100)) : 0}%`, 
                      background: reports.highRisks > 0 ? 'var(--danger)' : 'var(--success)' 
                    }} />
                  </div>
                </SpotlightCard>
              </div>

              {/* Health Distribution */}
              <div className="card" style={{ padding: '20px', border: '1px solid var(--border)', backgroundColor: 'var(--bg-card)' }}>
                <h4 style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '12px' }}>
                  Portfolio Health Distribution
                </h4>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px' }}>
                  <div style={{ padding: '14px', borderRadius: '8px', backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <span style={{ fontSize: '11px', color: 'var(--success)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>On Track</span>
                    <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--success)', fontFamily: 'var(--font-mono)' }}>
                      {reports.healthBreakdown?.['On Track'] || 0}
                    </div>
                  </div>

                  <div style={{ padding: '14px', borderRadius: '8px', backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <span style={{ fontSize: '11px', color: 'var(--warning)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>At Risk</span>
                    <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--warning)', fontFamily: 'var(--font-mono)' }}>
                      {reports.healthBreakdown?.['At Risk'] || 0}
                    </div>
                  </div>

                  <div style={{ padding: '14px', borderRadius: '8px', backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <span style={{ fontSize: '11px', color: 'var(--danger)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>Critical</span>
                    <div style={{ fontSize: '24px', fontWeight: 800, color: 'var(--danger)', fontFamily: 'var(--font-mono)' }}>
                      {reports.healthBreakdown?.['Critical'] || 0}
                    </div>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--text-muted)', fontSize: '13px' }}>
              No report data available.
            </div>
          )}
        </div>
      )}

      {/* TAB 5: MEMBERS */}
      {activeTab === 'onedrive' && <WorkspaceOneDrive key={currentUser?.id} workspaceId={workspaceId} />}

      {activeTab === 'members' && (
        <div className="card" style={{ padding: '20px', border: '1px solid var(--border)', backgroundColor: 'var(--bg-card)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
            <div>
              <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)', margin: 0 }}>
                Active Members
              </h3>
              <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                {members.length} {members.length === 1 ? 'member' : 'members'} enrolled
              </span>
            </div>

            {isAdmin && (
              <button
                className="btn btn-primary"
                onClick={() => {
                  setCreatedInvite(null);
                  setInviteEmail('');
                  setInviteModalOpen(true);
                }}
                style={{ fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px', padding: '6px 12px' }}
              >
                <UserPlus size={14} />
                <span>Invite by Email</span>
              </button>
            )}
          </div>

          {loadingMembers ? (
            <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--text-secondary)', fontSize: '13px' }}>
              Loading member list...
            </div>
          ) : members.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--text-muted)', fontSize: '13px' }}>
              No active members found.
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border)', textAlign: 'left', color: 'var(--text-muted)', fontSize: '11.5px' }}>
                    <th style={{ padding: '10px 12px' }}>USER</th>
                    <th style={{ padding: '10px 12px' }}>ROLE</th>
                    <th style={{ padding: '10px 12px' }}>JOINED</th>
                    <th style={{ padding: '10px 12px' }}>STATUS</th>
                    {isAdmin && <th style={{ padding: '10px 12px', textAlign: 'right' }}>ACTIONS</th>}
                  </tr>
                </thead>
                <tbody>
                  {members.map(m => {
                    const memberUser = m.user || m;
                    const isCreator = String(m.user_id || memberUser.id) === String(workspace.created_by);
                    const isSelf = String(m.user_id || memberUser.id) === String(currentUser?.id);

                    return (
                      <tr key={m.id || memberUser.id} style={{ borderBottom: '1px solid var(--border)' }}>
                        <td style={{ padding: '12px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <div style={{
                              width: '32px',
                              height: '32px',
                              borderRadius: '50%',
                              backgroundColor: 'var(--bg-elevated)',
                              border: '1px solid var(--border)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontWeight: 600,
                              fontSize: '12px',
                              color: 'var(--accent)'
                            }}>
                              {memberUser.avatar || (memberUser.name ? memberUser.name.charAt(0) : 'U')}
                            </div>
                            <div>
                              <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                                {memberUser.name || 'User'}
                                {isSelf && <span style={{ color: 'var(--text-muted)', fontWeight: 400, fontSize: '11px', marginLeft: '6px' }}>(You)</span>}
                                {isCreator && (
                                  <span style={{
                                    fontSize: '10px',
                                    fontWeight: 700,
                                    marginLeft: '6px',
                                    padding: '1px 5px',
                                    borderRadius: '3px',
                                    backgroundColor: 'var(--bg-elevated)',
                                    color: 'var(--text-primary)',
                                    border: '1px solid var(--border)'
                                  }}>
                                    Creator
                                  </span>
                                )}
                              </div>
                              <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                                {memberUser.email || 'No email'}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td style={{ padding: '12px', color: 'var(--text-secondary)' }}>
                          {memberUser.role || 'Member'}
                        </td>
                        <td style={{ padding: '12px', color: 'var(--text-muted)', fontSize: '12px' }}>
                          {m.joined_at ? new Date(m.joined_at).toLocaleDateString() : 'Active'}
                        </td>
                        <td style={{ padding: '12px' }}>
                          <span className="badge badge-success" style={{ fontSize: '10.5px' }}>Active</span>
                        </td>
                        {isAdmin && (
                          <td style={{ padding: '12px', textAlign: 'right' }}>
                            {!isCreator && !isSelf && (
                              <button
                                className="btn btn-ghost"
                                onClick={() => handleRemoveMember(m.user_id || memberUser.id, memberUser.name)}
                                disabled={removingUserId === (m.user_id || memberUser.id)}
                                title="Remove Member"
                                style={{
                                  color: 'var(--danger)',
                                  padding: '4px 8px',
                                  fontSize: '11.5px',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px'
                                }}
                              >
                                <Trash2 size={13} />
                                <span>Remove</span>
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 6: PENDING REQUESTS (Admins only) */}
      {activeTab === 'requests' && canApprove && (
        <div className="card" style={{ padding: '20px', border: '1px solid var(--border)', backgroundColor: 'var(--bg-card)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
            <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)' }}>
              Pending Access Requests
            </h3>
            <button className="btn btn-ghost" onClick={fetchRequests} style={{ fontSize: '12px' }}>
              Refresh
            </button>
          </div>

          {loadingRequests ? (
            <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--text-secondary)', fontSize: '13px' }}>
              Loading pending requests...
            </div>
          ) : requests.length === 0 ? (
            <div style={{
              textAlign: 'center',
              padding: '40px 16px',
              border: '1px dashed var(--border)',
              borderRadius: '8px',
              backgroundColor: 'var(--bg-surface)'
            }}>
              <CheckCircle2 size={32} style={{ color: 'var(--success)', marginBottom: '8px' }} />
              <div style={{ fontWeight: 600, fontSize: '14px', color: 'var(--text-primary)', marginBottom: '4px' }}>
                All Caught Up!
              </div>
              <div style={{ fontSize: '12.5px', color: 'var(--text-secondary)' }}>
                There are no pending access requests awaiting review for this workspace.
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {requests.map(req => {
                const requester = req.requester || {};
                const isProcessing = processingReqId === req.id;

                return (
                  <div
                    key={req.id}
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: '14px',
                      padding: '16px',
                      borderRadius: '8px',
                      backgroundColor: 'var(--bg-surface)',
                      border: '1px solid var(--border)'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', flex: 1, minWidth: '260px' }}>
                      <div style={{
                        width: '36px',
                        height: '36px',
                        borderRadius: '50%',
                        backgroundColor: 'var(--bg-elevated)',
                        border: '1px solid var(--border)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 600,
                        fontSize: '13px',
                        color: 'var(--accent)',
                        flexShrink: 0
                      }}>
                        {requester.avatar || (requester.name ? requester.name.charAt(0) : 'U')}
                      </div>

                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span style={{ fontWeight: 600, fontSize: '14px', color: 'var(--text-primary)' }}>
                            {requester.name || 'Unknown User'}
                          </span>
                          <span style={{
                            fontSize: '10.5px',
                            fontWeight: 600,
                            padding: '1px 6px',
                            borderRadius: '3px',
                            backgroundColor: 'var(--bg-elevated)',
                            color: 'var(--text-secondary)'
                          }}>
                            {requester.role || 'User'}
                          </span>
                        </div>

                        <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>
                          {requester.email}
                        </div>

                        {req.reason && (
                          <div style={{
                            fontSize: '12.5px',
                            color: 'var(--text-secondary)',
                            backgroundColor: 'var(--bg-elevated)',
                            padding: '6px 10px',
                            borderRadius: '4px',
                            marginTop: '8px',
                            border: '1px solid var(--border)'
                          }}>
                            <strong>Reason:</strong> {req.reason}
                          </div>
                        )}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <button
                        className="btn btn-ghost"
                        onClick={() => openRejectModal(req)}
                        disabled={isProcessing}
                        style={{ color: 'var(--danger)', border: '1px solid var(--border)', fontSize: '12.5px' }}
                      >
                        Reject
                      </button>

                      <button
                        className="btn btn-primary"
                        onClick={() => handleApproveRequest(req.id, requester.name)}
                        disabled={isProcessing}
                        style={{ fontSize: '12.5px', minWidth: '90px' }}
                      >
                        {isProcessing ? 'Processing...' : 'Approve'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 7: ACTIVITIES */}
      {activeTab === 'activities' && (
        <div className="card" style={{ padding: '20px', border: '1px solid var(--border)', backgroundColor: 'var(--bg-card)' }}>
          <h3 style={{ fontSize: '15px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '16px' }}>
            Workspace Activity Log
          </h3>

          {loadingActivities ? (
            <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--text-secondary)', fontSize: '13px' }}>
              Loading activities...
            </div>
          ) : activities.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '32px 0', color: 'var(--text-muted)', fontSize: '13px' }}>
              No recorded activities yet.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {activities.map(act => (
                <div
                  key={act.id}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '12px',
                    padding: '12px 14px',
                    borderRadius: '6px',
                    backgroundColor: 'var(--bg-surface)',
                    border: '1px solid var(--border)',
                    fontSize: '12.5px'
                  }}
                >
                  <Activity size={16} style={{ color: 'var(--accent)', flexShrink: 0, marginTop: '2px' }} />
                  <div style={{ flex: 1 }}>
                    <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                      {act.actor?.name || 'System'}
                    </span>
                    <span style={{ color: 'var(--text-secondary)', marginLeft: '6px' }}>
                      performed <strong>{act.action.replace(/_/g, ' ')}</strong>
                    </span>
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
                      {new Date(act.createdAt || act.created_at).toLocaleString()}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Rejection Reason Modal */}
      {rejectModalOpen && selectedRequest && (
        <div className="modal-overlay">
          <div className="modal" style={{ maxWidth: '460px' }}>
            <div className="modal-header">
              <span className="modal-title">Reject Workspace Access Request</span>
              <button className="btn btn-ghost btn-icon" onClick={() => setRejectModalOpen(false)}>
                <XCircle size={16} />
              </button>
            </div>
            <form onSubmit={handleRejectSubmit}>
              <div className="modal-body">
                <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '14px' }}>
                  Please provide a reason for rejecting the request from <strong>{selectedRequest.requester?.name || 'this user'}</strong>. This will be visible to the applicant.
                </p>

                <div className="form-group">
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '12.5px' }}>
                    Rejection Reason <span style={{ color: 'var(--danger)' }}>*</span>
                  </label>
                  <textarea
                    className="form-textarea"
                    placeholder="e.g. Not an active member of this project initiative..."
                    value={rejectionReason}
                    onChange={(e) => setRejectionReason(e.target.value)}
                    required
                    rows={3}
                    style={{ width: '100%', fontSize: '13px' }}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-ghost" onClick={() => setRejectModalOpen(false)}>
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={!rejectionReason.trim() || processingReqId}
                  style={{ backgroundColor: 'var(--danger)', borderColor: 'var(--danger)', color: 'white' }}
                >
                  {processingReqId ? 'Rejecting...' : 'Confirm Rejection'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Direct Email Invite Modal (Section 7.2) */}
      {inviteModalOpen && (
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
            maxWidth: '460px',
            width: '100%',
            padding: '24px',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <UserPlus size={18} style={{ color: 'var(--accent)' }} />
                <h3 style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
                  Direct Email Invite
                </h3>
              </div>
              <button className="btn btn-ghost btn-icon" onClick={() => setInviteModalOpen(false)}>
                <XCircle size={16} />
              </button>
            </div>

            {createdInvite ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div style={{
                  padding: '12px',
                  borderRadius: '6px',
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border)',
                  color: 'var(--text-primary)',
                  fontSize: '12.5px'
                }}>
                  Invitation created for <strong>{createdInvite.email}</strong>!
                </div>

                <div style={{
                  backgroundColor: 'var(--bg-surface)',
                  border: '1px solid var(--border)',
                  borderRadius: '6px',
                  padding: '12px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px'
                }}>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Invite Link (Valid for 7 days)
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <input
                      type="text"
                      readOnly
                      value={`${window.location.origin}/workspaces/invites/accept?token=${createdInvite.token}`}
                      style={{
                        flex: 1,
                        padding: '6px 10px',
                        fontSize: '12px',
                        borderRadius: '4px',
                        border: '1px solid var(--border)',
                        backgroundColor: 'var(--bg-elevated)',
                        color: 'var(--text-primary)',
                        fontFamily: 'var(--font-mono)'
                      }}
                    />
                    <button
                      className="btn btn-primary"
                      onClick={() => {
                        navigator.clipboard.writeText(`${window.location.origin}/workspaces/invites/accept?token=${createdInvite.token}`);
                        showToast('Invite link copied to clipboard!', 'success');
                      }}
                      style={{ fontSize: '12px', padding: '6px 12px' }}
                    >
                      Copy Link
                    </button>
                  </div>
                </div>

                <button
                  className="btn btn-ghost"
                  onClick={() => setCreatedInvite(null)}
                  style={{ fontSize: '12px', border: '1px solid var(--border)' }}
                >
                  Invite Another Member
                </button>
              </div>
            ) : (
              <form onSubmit={handleSendInvite} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>
                  Enter the email address of the team member you wish to invite. Accepting the invitation will grant direct active membership.
                </p>

                <div className="form-group">
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '12.5px', marginBottom: '6px' }}>
                    Email Address <span style={{ color: 'var(--danger)' }}>*</span>
                  </label>
                  <input
                    type="email"
                    className="form-input"
                    placeholder="teammate@company.com"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    required
                    autoFocus
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      borderRadius: '6px',
                      border: '1px solid var(--border)',
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-primary)',
                      fontSize: '13px'
                    }}
                  />
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '6px' }}>
                  <button type="button" className="btn btn-ghost" onClick={() => setInviteModalOpen(false)}>
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn btn-primary"
                    disabled={!inviteEmail.trim() || sendingInvite}
                    style={{ fontSize: '12.5px', padding: '8px 16px' }}
                  >
                    {sendingInvite ? 'Generating...' : 'Create Invite Link'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Create Project Modal */}
      <CreateProjectModal
        isOpen={isCreateProjectOpen}
        onClose={() => setIsCreateProjectOpen(false)}
        workspaceId={workspaceId}
        onProjectCreated={handleProjectCreated}
      />
    </div>
  );
}
