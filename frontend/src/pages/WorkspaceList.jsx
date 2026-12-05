import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { useToast } from '../components/Toast';
import { api } from '../services/api';
import {
  canCreateWorkspace,
  canManageWorkspace,
  canRequestWorkspace
} from '../utils/workspacePermissions';
import {
  Building2,
  Plus,
  KeyRound,
  Search,
  Users,
  Copy,
  Check,
  ArrowRight,
  Shield,
  Clock,
  Sparkles,
  Settings,
  AlertCircle,
  Cloud
} from 'lucide-react';
import { SpotlightCard } from '../components/ui/spotlight';


export default function WorkspaceList() {
  const { state, dispatch } = useApp();
  const { currentUser } = state;
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [workspaces, setWorkspaces] = useState([]);
  const [portfolioData, setPortfolioData] = useState([]);
  const [activeTab, setActiveTab] = useState('My Workspaces'); // 'My Workspaces' or 'PMO Portfolio View'
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [copiedCodeId, setCopiedCodeId] = useState(null);

  const isPMO = String(currentUser?.role || '').toLowerCase() === 'pmo';
  const canCreate = canCreateWorkspace(currentUser?.role);
  const canRequest = canRequestWorkspace(currentUser?.role);

  const fetchWorkspaces = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await api.get('/workspaces');
      setWorkspaces(Array.isArray(data) ? data : []);

      if (isPMO) {
        try {
          const pData = await api.get('/workspaces/pmo/portfolio');
          setPortfolioData(Array.isArray(pData) ? pData : []);
        } catch (pErr) {
          console.warn('[WorkspaceList] PMO portfolio fetch note:', pErr.message);
        }
      }
    } catch (err) {
      console.error('[WorkspaceList] Error fetching workspaces:', err);
      setError(err.message || 'Failed to load workspaces.');
      showToast(err.message || 'Failed to load workspaces.', 'error');
    } finally {
      setLoading(false);
    }
  }, [isPMO, showToast]);

  useEffect(() => {
    fetchWorkspaces();
  }, [fetchWorkspaces]);

  const formatLastActive = (dateStr) => {
    if (!dateStr) return 'Active today';
    const d = new Date(dateStr);
    const now = new Date();
    const diffHours = Math.floor((now - d) / (1000 * 60 * 60));
    if (diffHours < 1) return 'Active just now';
    if (diffHours < 24) return 'Active today';
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays === 1) return 'Active 1 day ago';
    return `Active ${diffDays} days ago`;
  };

  const handleCopyCode = (e, code, wsId) => {
    e.stopPropagation();
    if (!code) return;
    navigator.clipboard.writeText(code);
    setCopiedCodeId(wsId);
    showToast(`Workspace code ${code} copied to clipboard!`, 'success');
    setTimeout(() => setCopiedCodeId(null), 2000);
  };

  const openWorkspace = (ws, tab = '') => {
    const selected = workspaces.find(workspace => workspace.id === ws.id) || ws;
    dispatch({ type: 'SET_ACTIVE_WORKSPACE', payload: selected });
    navigate(`/workspaces/${encodeURIComponent(ws.id)}${tab ? `?tab=${tab}` : ''}`);
  };

  const canOpenOneDrive = ws => ws?.status === 'active' && ws.members?.some(member =>
    member.status === 'active' && member.user_id === currentUser?.id);

  const filteredWorkspaces = workspaces.filter(ws => {
    const matchesSearch =
      (ws.name || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (ws.description || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
      (ws.workspace_code || '').toLowerCase().includes(searchQuery.toLowerCase());

    if (!matchesSearch) return false;
    if (statusFilter === 'Active') return ws.status === 'active';
    if (statusFilter === 'Archived') return ws.status === 'archived';
    return true;
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px', paddingBottom: '32px' }}>
      {/* Page Header */}
      <div style={{
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        alignItems: 'flex-start',
        gap: '16px'
      }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px' }}>
            <div style={{
              width: '32px',
              height: '32px',
              borderRadius: '8px',
              backgroundColor: 'var(--accent-dim)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--accent)'
            }}>
              <Building2 size={18} />
            </div>
            <h1 style={{ fontSize: '22px', fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--text-primary)' }}>
              Workspaces
            </h1>
            <span style={{
              fontSize: '11px',
              fontWeight: 600,
              padding: '2px 8px',
              borderRadius: '12px',
              backgroundColor: 'var(--bg-elevated)',
              color: 'var(--text-primary)',
              border: '1px solid var(--border)',
              fontFamily: 'var(--font-mono)'
            }}>
              Multi-Tenant Governance
            </span>
          </div>
          <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
            Manage isolated project environments, team permissions, and workspace access requests.
          </p>
        </div>

        {/* Header Action Buttons */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          {canRequest && (
            <button
              className="btn btn-ghost"
              onClick={() => navigate('/workspaces/request')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                border: '1px solid var(--border)',
                backgroundColor: 'var(--bg-elevated)'
              }}
            >
              <KeyRound size={15} style={{ color: 'var(--accent)' }} />
              <span>Request Workspace</span>
            </button>
          )}

          {canCreate && (
            <button
              className="btn btn-primary"
              onClick={() => navigate('/workspaces/create')}
              style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
            >
              <Plus size={16} />
              <span>Create Workspace</span>
            </button>
          )}
        </div>
      </div>

      {/* Sub-navigation tabs for PMO */}
      {isPMO && (
        <div style={{ display: 'flex', gap: '8px', borderBottom: '1px solid var(--border)', paddingBottom: '8px' }}>
          <button
            className={`btn ${activeTab === 'My Workspaces' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setActiveTab('My Workspaces')}
            style={{ fontSize: '12.5px', padding: '6px 14px' }}
          >
            {isPMO ? 'All Workspaces' : 'My Workspaces'} ({workspaces.length})
          </button>
          <button
            className={`btn ${activeTab === 'PMO Portfolio View' ? 'btn-primary' : 'btn-ghost'}`}
            onClick={() => setActiveTab('PMO Portfolio View')}
            style={{ fontSize: '12.5px', padding: '6px 14px', display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <Sparkles size={14} style={{ color: activeTab === 'PMO Portfolio View' ? '#000' : 'var(--accent)' }} />
            <span>PMO Portfolio Rollup ({portfolioData.length})</span>
          </button>
        </div>
      )}

      {/* Filter and Search Bar */}
      <div style={{
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: '12px',
        backgroundColor: 'var(--bg-surface)',
        border: '1px solid var(--border)',
        borderRadius: '8px',
        padding: '12px 16px'
      }}>
        {/* Status Tabs */}
        <div className="tabs-container" style={{ margin: 0, border: 'none', padding: 0 }}>
          <div className="tabs" style={{ margin: 0 }}>
            {['All', 'Active', 'Archived'].map(tab => (
              <div
                key={tab}
                className={`tab ${statusFilter === tab ? 'active' : ''}`}
                onClick={() => setStatusFilter(tab)}
                style={{ cursor: 'pointer' }}
              >
                {tab}
              </div>
            ))}
          </div>
        </div>

        {/* Search Input */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          backgroundColor: 'var(--bg-elevated)',
          border: '1px solid var(--border)',
          borderRadius: '6px',
          padding: '6px 12px',
          minWidth: '240px'
        }}>
          <Search size={14} style={{ color: 'var(--text-muted)' }} />
          <input
            type="text"
            placeholder="Search workspaces by name or code..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{
              background: 'transparent',
              border: 'none',
              outline: 'none',
              color: 'var(--text-primary)',
              fontSize: '13px',
              width: '100%'
            }}
          />
        </div>
      </div>

      {/* Main Content Area */}
      {loading ? (
        <div style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '60px 0',
          color: 'var(--text-secondary)'
        }}>
          <div style={{
            width: '32px',
            height: '32px',
            border: '3px solid var(--border)',
            borderTop: '3px solid var(--text-primary)',
            borderRadius: '50%',
            animation: 'spin 1s linear infinite',
            marginBottom: '16px'
          }} />
          <span style={{ fontSize: '13px', fontWeight: 500 }}>Loading workspaces...</span>
          <style>{`@keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }`}</style>
        </div>
      ) : error ? (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          padding: '16px',
          borderRadius: '8px',
          backgroundColor: '#18181b',
          border: '1px solid #3f3f46',
          color: '#fafafa'
        }}>
          <AlertCircle size={20} style={{ flexShrink: 0 }} />
          <span>{error}</span>
        </div>
      ) : activeTab === 'PMO Portfolio View' && isPMO ? (
        /* Section 7.4: PMO Cross-Workspace Portfolio View */
        <div style={{
          backgroundColor: 'var(--bg-card)',
          border: '1px solid var(--border)',
          borderRadius: '10px',
          overflow: 'hidden'
        }}>
          <div className="relative overflow-hidden group" style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div className="pointer-events-none absolute inset-0" aria-hidden="true" style={{ background: 'radial-gradient(ellipse at 72% 50%, var(--brand-dim), transparent 60%)' }} />
            <div style={{ position: 'relative', zIndex: 1 }}>
              <h3 style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-primary)' }}>
                Cross-Workspace Portfolio Oversight
              </h3>
              <p style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                System-wide rollup across all {portfolioData.length} administered workspaces.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '8px', position: 'relative', zIndex: 1 }}>
              <span className="badge badge-success" style={{ fontSize: '11px' }}>
                {portfolioData.filter(w => w.status === 'active').length} Active
              </span>
              <span className="badge badge-danger" style={{ fontSize: '11px' }}>
                {portfolioData.filter(w => w.status === 'archived').length} Archived
              </span>
            </div>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px', textAlign: 'left' }}>
              <thead>
                <tr style={{ backgroundColor: 'var(--bg-surface)', borderBottom: '1px solid var(--border)', color: 'var(--text-secondary)' }}>
                  <th style={{ padding: '12px 16px' }}>Workspace</th>
                  <th style={{ padding: '12px 16px' }}>Owner</th>
                  <th style={{ padding: '12px 16px' }}>Members</th>
                  <th style={{ padding: '12px 16px' }}>Pending Reqs</th>
                  <th style={{ padding: '12px 16px' }}>Projects</th>
                  <th style={{ padding: '12px 16px' }}>Health</th>
                  <th style={{ padding: '12px 16px' }}>Activity Signal</th>
                  <th style={{ padding: '12px 16px', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {portfolioData.map(ws => {
                  return (
                    <tr
                      key={ws.id}
                      style={{ borderBottom: '1px solid var(--border)', transition: 'background-color 0.12s' }}
                      onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'var(--bg-surface)'}
                      onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
                    >
                      <td style={{ padding: '12px 16px' }}>
                        <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{ws.name}</div>
                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--brand-primary)' }}>{ws.workspace_code}</div>
                      </td>
                      <td style={{ padding: '12px 16px', color: 'var(--text-secondary)' }}>
                        {ws.creator?.name || 'System Admin'}
                      </td>
                      <td style={{ padding: '12px 16px' }}>
                        <span style={{ fontWeight: 600 }}>{ws.memberCount}</span>
                      </td>
                      <td style={{ padding: '12px 16px' }}>
                        {ws.pendingRequestsCount > 0 ? (
                          <span style={{ backgroundColor: 'var(--warning-dim)', color: 'var(--warning)', border: '1px solid var(--warning-border)', padding: '2px 8px', borderRadius: '4px', fontWeight: 700, fontSize: '11px' }}>
                            {ws.pendingRequestsCount} Pending
                          </span>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>0</span>
                        )}
                      </td>
                      <td style={{ padding: '12px 16px', fontWeight: 600 }}>
                        {ws.projectCount}
                      </td>
                      <td style={{ padding: '12px 16px' }}>
                        <span className={`badge ${ws.overallHealth === 'On Track' ? 'badge-success' : ws.overallHealth === 'At Risk' ? 'badge-warning' : 'badge-danger'}`} style={{ fontSize: '11px' }}>
                          {ws.overallHealth}
                        </span>
                      </td>
                      <td style={{ padding: '12px 16px', color: 'var(--text-muted)', fontSize: '11.5px' }}>
                        <Clock size={12} style={{ display: 'inline', marginRight: '4px' }} />
                        {formatLastActive(ws.last_activity_at)}
                      </td>
                      <td style={{ padding: '12px 16px', textAlign: 'right' }}>
                        {canOpenOneDrive(workspaces.find(workspace => workspace.id === ws.id)) && (
                          <button type="button" className="btn btn-secondary" aria-label={`OneDrive for ${ws.name}`}
                            onClick={() => openWorkspace(ws, 'onedrive')} style={{ marginRight: '6px' }}>
                            <Cloud size={14} aria-hidden="true" /> OneDrive
                          </button>
                        )}
                        <button
                          className="btn btn-ghost"
                          onClick={() => openWorkspace(ws)}
                          style={{ fontSize: '11.5px', padding: '4px 10px', color: 'var(--accent)', border: '1px solid var(--border)' }}
                        >
                          Open ➔
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : filteredWorkspaces.length === 0 ? (
        /* Empty State */
        <div style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '60px 24px',
          border: '1px dashed var(--border)',
          borderRadius: '12px',
          backgroundColor: 'var(--bg-surface)',
          textAlign: 'center',
          gap: '16px'
        }}>
          <div style={{
            width: '48px',
            height: '48px',
            borderRadius: '50%',
            backgroundColor: 'var(--bg-elevated)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--text-muted)'
          }}>
            <Building2 size={24} />
          </div>

          <div style={{ maxWidth: '420px' }}>
            <h3 style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '6px' }}>
              No workspaces found
            </h3>
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              {searchQuery
                ? `No workspaces matching "${searchQuery}". Try a different keyword.`
                : "You don't belong to any workspaces yet. Request access using a workspace code, or create a new workspace if you have administrative privileges."}
            </p>
          </div>

          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', justifyContent: 'center' }}>
            {canRequest && (
              <button
                className="btn btn-ghost"
                onClick={() => navigate('/workspaces/request')}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  border: '1px solid var(--border)',
                  backgroundColor: 'var(--bg-elevated)'
                }}
              >
                <KeyRound size={15} style={{ color: 'var(--accent)' }} />
                <span>Request Workspace Access</span>
              </button>
            )}
            {canCreate && (
              <button
                className="btn btn-primary"
                onClick={() => navigate('/workspaces/create')}
                style={{ display: 'flex', alignItems: 'center', gap: '8px' }}
              >
                <Plus size={16} />
                <span>Create Workspace</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        /* Workspace Cards Grid */
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 340px), 1fr))',
          gap: '16px'
        }}>
          {filteredWorkspaces.map(ws => {
            const isAdmin = canManageWorkspace(currentUser?.role, ws, currentUser?.id) || ws.isAdmin;
            const isArchived = ws.status === 'archived';

            return (
              <SpotlightCard
                key={ws.id}
                className="card"
                onClick={() => openWorkspace(ws)}
                style={{
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '14px',
                  position: 'relative',
                  border: '1px solid var(--border)',
                  backgroundColor: 'var(--bg-card)',
                  padding: '20px',
                  borderRadius: '12px'
                }}
              >
                {/* Top Badge Row */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {isAdmin ? (
                      <span style={{
                        fontSize: '10.5px',
                        fontWeight: 700,
                        padding: '2px 8px',
                        borderRadius: '4px',
                        backgroundColor: 'var(--bg-subtle)',
                        color: 'var(--text-primary)',
                        border: '1px solid var(--border-focus)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px'
                      }}>
                        <Shield size={11} /> Admin
                      </span>
                    ) : (
                      <span style={{
                        fontSize: '10.5px',
                        fontWeight: 600,
                        padding: '2px 8px',
                        borderRadius: '4px',
                        backgroundColor: 'var(--bg-elevated)',
                        color: 'var(--text-secondary)',
                        border: '1px solid var(--border)'
                      }}>
                        Member
                      </span>
                    )}

                    {isArchived ? (
                      <span className="badge badge-danger" style={{ fontSize: '10.5px' }}>Archived</span>
                    ) : (
                      <span className="badge badge-success" style={{ fontSize: '10.5px' }}>Active</span>
                    )}
                  </div>

                  {/* Settings Icon shortcut for Admins */}
                  {isAdmin && (
                    <button
                      className="btn btn-ghost btn-icon"
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate(`/workspaces/${ws.id}/settings`);
                      }}
                      title="Workspace Settings"
                      style={{ padding: '4px', height: '26px', width: '26px' }}
                    >
                      <Settings size={14} style={{ color: 'var(--text-muted)' }} />
                    </button>
                  )}
                </div>

                {/* Workspace Title and Description */}
                <div>
                  <h3 style={{
                    fontSize: '16px',
                    fontWeight: 600,
                    color: 'var(--text-primary)',
                    marginBottom: '6px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}>
                    {ws.name}
                  </h3>
                  <p style={{
                    fontSize: '12.5px',
                    color: 'var(--text-secondary)',
                    lineHeight: 1.5,
                    display: '-webkit-box',
                    WebkitLineClamp: 2,
                    WebkitBoxOrient: 'vertical',
                    overflow: 'hidden',
                    minHeight: '38px'
                  }}>
                    {ws.description || 'No description provided.'}
                  </p>
                </div>

                {/* Workspace Code (Admin Only) */}
                {isAdmin && ws.workspace_code && (
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    backgroundColor: 'var(--bg-elevated)',
                    border: '1px solid var(--border)',
                    borderRadius: '6px',
                    padding: '6px 10px',
                    fontSize: '12px'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--text-muted)' }}>
                      <KeyRound size={13} style={{ color: 'var(--accent)' }} />
                      <span style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Code:</span>
                      <span style={{
                        fontFamily: 'var(--font-mono)',
                        fontWeight: 600,
                        color: 'var(--text-primary)',
                        letterSpacing: '0.05em'
                      }}>
                        {ws.workspace_code}
                      </span>
                    </div>

                    <button
                      className="btn btn-ghost btn-icon"
                      onClick={(e) => handleCopyCode(e, ws.workspace_code, ws.id)}
                      title="Copy workspace code"
                      style={{ padding: '2px 6px', height: '22px' }}
                    >
                      {copiedCodeId === ws.id ? (
                        <Check size={12} style={{ color: 'var(--success)' }} />
                      ) : (
                        <Copy size={12} style={{ color: 'var(--text-muted)' }} />
                      )}
                    </button>
                  </div>
                )}

                {/* Footer Info with Activity Signal (Section 7.6) */}
                <div style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '8px',
                  borderTop: '1px solid var(--border)',
                  paddingTop: '12px',
                  marginTop: 'auto',
                  fontSize: '11.5px',
                  color: 'var(--text-muted)'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <Users size={13} />
                      <span>{ws.memberCount || 1} {(ws.memberCount || 1) === 1 ? 'member' : 'members'}</span>
                    </div>
                    <span>•</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <Clock size={12} />
                      <span>{formatLastActive(ws.last_activity_at || ws.updatedAt)}</span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px' }}>
                    {canOpenOneDrive(ws) && (
                      <button type="button" className="btn btn-secondary" aria-label={`OneDrive for ${ws.name}`}
                        onClick={event => { event.stopPropagation(); openWorkspace(ws, 'onedrive'); }}>
                        <Cloud size={14} aria-hidden="true" /> OneDrive
                      </button>
                    )}
                    <button type="button" className="btn btn-ghost" aria-label={`Open ${ws.name}`}
                      onClick={event => { event.stopPropagation(); openWorkspace(ws); }}>
                      Open <ArrowRight size={13} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </SpotlightCard>
            );
          })}
        </div>
      )}
    </div>
  );
}
