import { formatRupees } from '../utils/currency.js';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp, selectProjects } from '../context/AppContext';
import { ENABLE_FINANCIAL_METRICS } from '../config/features';
import CreateProjectModal from '../components/CreateProjectModal';
import { api } from '../services/api';
import { Plus, Calendar, IndianRupee, FolderKanban, Layers, Search, X } from 'lucide-react';
import { SpotlightCard } from '../components/ui/spotlight';
import { ShimmerButton } from '../components/ui/shimmer-button';

export default function Projects() {
  const { state } = useApp();
  const navigate = useNavigate();
  const { currentUser, activeWorkspace, activeWorkspaceId, workspaces } = state;
  
  const [activeTab, setActiveTab] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [reviewStatuses, setReviewStatuses] = useState({});
  const [reviewThemes, setReviewThemes] = useState([]);

  const canCreate = currentUser?.role === 'pmo' || currentUser?.role === 'manager';

  // Workspace-aware project filtering
  const currentWorkspace = activeWorkspace || workspaces?.find(w => w.id === activeWorkspaceId);
  const scopedProjects = selectProjects(state);
  const reviewScopeKey = scopedProjects.map(project => `${project.id}:${project.status}:${project.workspace_id}`).join('|');
  const completedWorkspaceKey = [...new Set(scopedProjects.filter(project => project.status === 'Completed')
    .map(project => project.workspace_id).filter(Boolean))].join('|');

  const filteredProjects = scopedProjects.filter(p => {
    const matchesTab = activeTab === 'All' || p.status === activeTab;
    const matchesSearch = !searchQuery.trim() ||
      p.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.code?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.clientName?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.description?.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesTab && matchesSearch;
  });

  useEffect(() => {
    if (activeTab !== 'Completed' || !['pmo', 'manager', 'leadership'].includes(currentUser?.role)) {
      setReviewStatuses({});
      setReviewThemes([]);
      return;
    }
    let active = true;
    const ids = completedWorkspaceKey.split('|').filter(Boolean);
    Promise.all(ids.map(async id => {
      const base = `/workspaces/${encodeURIComponent(id)}/reviews`;
      const [summary, themes] = await Promise.allSettled([api.get(`${base}/summary`), api.get(`${base}/themes`)]);
      return { id, summary, themes };
    })).then(results => {
      if (!active) return;
      setReviewStatuses(Object.fromEntries(results.flatMap(({ summary }) => summary.status === 'fulfilled'
        ? summary.value.projects.map(row => [row.project_id, row.status]) : [])));
      setReviewThemes(results.filter(({ themes }) => themes.status === 'fulfilled' && themes.value.available)
        .map(({ id, themes }) => ({ id, ...themes.value })));
    });
    return () => { active = false; };
  }, [activeTab, activeWorkspaceId, currentUser?.role, currentUser?.id, reviewScopeKey, completedWorkspaceKey]);

  const getHealthBadge = (health) => {
    switch (health) {
      case 'On Track': return <span className="badge badge-success">On Track</span>;
      case 'At Risk': return <span className="badge badge-warning">At Risk</span>;
      default: return <span className="badge badge-danger">Delayed</span>;
    }
  };

  const getPriorityBadge = (priority) => {
    switch (priority) {
      case 'Critical': return (
        <span className="inline-flex items-center gap-1.5 text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-full bg-[var(--danger-dim)] text-[var(--danger)] border border-[var(--danger-border)]">
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--danger)] shadow-[0_0_6px_var(--danger)]" />
          CRIT
        </span>
      );
      case 'High': return (
        <span className="inline-flex items-center gap-1.5 text-[10px] font-mono font-medium px-2.5 py-0.5 rounded-full bg-[var(--warning-dim)] text-[var(--warning)] border border-[var(--warning-border)]">
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--warning)]" />
          HIGH
        </span>
      );
      default: return (
        <span className="inline-flex items-center gap-1.5 text-[10px] font-mono font-medium px-2.5 py-0.5 rounded-full bg-[var(--brand-dim)] text-[var(--brand-primary)] border border-[var(--brand-border)]">
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--brand-primary)]" />
          MED
        </span>
      );
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1 style={{ fontSize: '18px', fontWeight: 600, letterSpacing: '-0.02em' }}>Enterprise Portfolios</h1>
          <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>Directory of active banking operations and service engagements</p>
        </div>
        {canCreate && (
          <ShimmerButton onClick={() => setCreateModalOpen(true)} className="px-3.5 py-1.5 text-xs font-semibold">
            <Plus size={14} /> Create Project
          </ShimmerButton>
        )}
      </div>

      {/* Active Workspace Breadcrumb / Scope Banner */}
      <div 
        className="relative overflow-hidden group"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '12px 18px',
          borderRadius: '10px',
          background: 'var(--bg-elevated)',
          border: '1px solid var(--border)',
          fontSize: '12px',
          boxShadow: '0 2px 8px rgba(0, 0, 0, 0.04)'
        }}
      >
        <div className="pointer-events-none absolute inset-0" aria-hidden="true" style={{ background: 'radial-gradient(ellipse at 72% 50%, var(--brand-dim), transparent 60%)' }} />
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', position: 'relative', zIndex: 1 }}>
          <Layers size={14} style={{ color: 'var(--brand-primary)', filter: 'none' }} />
          <span style={{ color: 'var(--text-muted)' }}>Workspace:</span>
          <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
            {currentWorkspace ? currentWorkspace.name : 'All Enterprise Portfolios'}
          </span>
          {currentWorkspace?.description && (
            <span style={{ color: 'var(--text-secondary)' }}>
              · {currentWorkspace.description}
            </span>
          )}
        </div>
        <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', position: 'relative', zIndex: 1 }}>
          {scopedProjects.length} initiative{scopedProjects.length === 1 ? '' : 's'} visible
        </span>
      </div>

      {/* Search and Tabs Toolbar */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '12px',
        padding: '6px 14px',
        borderRadius: '12px',
        backgroundColor: 'var(--bg-card)',
        border: '1px solid var(--border)',
        backdropFilter: 'blur(12px)'
      }}>
        {/* Status Tabs */}
        <div className="tabs" style={{ borderBottom: 'none' }}>
          {['All', 'In Progress', 'Planning', 'Completed'].map(tab => (
            <div 
              key={tab}
              className={`tab ${activeTab === tab ? 'active' : ''}`}
              onClick={() => setActiveTab(tab)}
            >
              {tab}
            </div>
          ))}
        </div>

        {/* Live Search */}
        <div style={{
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          minWidth: '240px'
        }}>
          <Search size={14} style={{ position: 'absolute', left: '10px', color: 'var(--text-muted)', pointerEvents: 'none' }} />
          <input
            type="text"
            placeholder="Search portfolios, code, client..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{
              width: '100%',
              padding: '6px 28px 6px 30px',
              fontSize: '12px',
              borderRadius: '8px',
              border: '1px solid var(--border)',
              backgroundColor: 'var(--bg-elevated)',
              color: 'var(--text-primary)',
              outline: 'none',
              transition: 'border-color 0.2s'
            }}
            onFocus={(e) => e.target.style.borderColor = 'var(--brand-primary)'}
            onBlur={(e) => e.target.style.borderColor = 'var(--border)'}
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              style={{
                position: 'absolute',
                right: '8px',
                background: 'transparent',
                border: 'none',
                color: 'var(--text-muted)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center'
              }}
            >
              <X size={12} />
            </button>
          )}
        </div>
      </div>

      {activeTab === 'Completed' && reviewThemes.map(theme => (
        <section key={theme.id} className="card" aria-label="Recurring improvements" style={{ padding: 16 }}>
          <h2 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>Recurring improvements</h2>
          {!activeWorkspaceId && <p style={{ color: 'var(--text-secondary)', fontSize: 12, marginBottom: 8 }}>
            {workspaces?.find(workspace => workspace.id === theme.id)?.name || 'Workspace'}
          </p>}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {theme.categories.map(item => (
              <div key={item.category} style={{ padding: 10, border: '1px solid var(--border)', borderRadius: 8, fontSize: 12 }}>
                <strong>{item.category}</strong><div>{item.projects_affected} projects affected</div>
                <div>{item.open_recommendations} open · {item.accepted_recommendations} accepted</div>
              </div>
            ))}
          </div>
        </section>
      ))}

      {/* Grid of Projects with Aceternity SpotlightCard */}
      {filteredProjects.length === 0 ? (
        <SpotlightCard className="p-12 text-center flex flex-col items-center justify-center gap-3 border border-dashed border-[var(--border)] rounded-2xl bg-[var(--bg-card)]">
          <FolderKanban size={32} className="text-[var(--text-muted)] opacity-50" />
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">No initiatives found</h3>
          <p className="text-xs text-[var(--text-secondary)] max-w-sm">
            {searchQuery ? `No portfolios match "${searchQuery}". Try clearing your search.` : 'No portfolios match this status filter.'}
          </p>
          {searchQuery && (
            <button 
              className="btn btn-ghost text-xs mt-2" 
              onClick={() => { setSearchQuery(''); setActiveTab('All'); }}
            >
              Clear filters
            </button>
          )}
        </SpotlightCard>
      ) : (
        <div className="grid-2">
          {filteredProjects.map(p => {
            const spentPct = p.budget ? Math.round((p.spent / p.budget) * 100) : 0;
            return (
              <SpotlightCard 
                key={p.id} 
                className="card group cursor-pointer transition-all duration-300 hover:border-[var(--border-hover)]"
                onClick={() => navigate(`/projects/${p.id}`)}
              >
                <div className="card-header">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ 
                      fontFamily: 'var(--font-mono)', 
                      fontSize: '11px', 
                      fontWeight: 700, 
                      color: 'var(--text-primary)',
                      backgroundColor: 'var(--bg-elevated)',
                      border: '1px solid var(--border)',
                      padding: '2px 8px',
                      borderRadius: '6px',
                      boxShadow: 'none'
                    }}>
                      {p.code}
                    </span>
                    {getPriorityBadge(p.priority)}
                  </div>
                  {getHealthBadge(p.health)}
                </div>
                {activeTab === 'Completed' && Object.prototype.hasOwnProperty.call(reviewStatuses, p.id) && (
                  <span className="badge" style={{ width: 'fit-content' }}>
                    {reviewStatuses[p.id] === 'published' || reviewStatuses[p.id] === 'superseded' ? 'Reviewed'
                      : reviewStatuses[p.id] === 'draft' || reviewStatuses[p.id] === 'note' ? 'Draft' : 'No review'}
                  </span>
                )}

                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <span className="card-title group-hover:text-zinc-100 transition-colors">{p.name}</span>
                  <span style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 500 }}>Client: {p.clientName}</span>
                </div>

                <span className="card-body" style={{ 
                  display: '-webkit-box', 
                  WebkitLineClamp: 2, 
                  WebkitBoxOrient: 'vertical', 
                  overflow: 'hidden',
                  height: '36px' 
                }}>
                  {p.description}
                </span>

                {/* Progress */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '4px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px' }}>
                    <span style={{ color: 'var(--text-secondary)' }} title="Progress recorded by the PMO or Manager">Project Progress</span>
                    <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{p.progress}%</span>
                  </div>
                  <div className="progress-bar">
                    <div className="progress-fill" style={{ width: `${p.progress}%`, background: 'linear-gradient(90deg, #86bc25, #98d12b)' }} />
                  </div>
                </div>

                {/* Metrics summary */}
                <div style={{ 
                  display: 'flex', 
                  justifyContent: 'space-between', 
                  borderTop: '1px solid var(--border)',
                  paddingTop: '12px',
                  marginTop: '4px',
                  fontSize: '11px',
                  color: 'var(--text-muted)'
                }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <Calendar size={12} /> {p.endDate}
                  </span>
                  {ENABLE_FINANCIAL_METRICS && ['manager', 'leadership'].includes(currentUser?.role) ? (
                    <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <IndianRupee size={12} /> {formatRupees(p.spent, { unit: 'lakh' })} spent ({spentPct}%)
                    </span>
                  ) : (
                    <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <FolderKanban size={12} /> {p.status || 'Active'}
                    </span>
                  )}
                </div>
              </SpotlightCard>
            );
          })}
        </div>
      )}

      <CreateProjectModal 
        isOpen={createModalOpen} 
        onClose={() => setCreateModalOpen(false)} 
        workspaceId={state.activeWorkspaceId}
      />
    </div>
  );
}
