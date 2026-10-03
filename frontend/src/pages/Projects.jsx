import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp, selectProjects } from '../context/AppContext';
import { ENABLE_FINANCIAL_METRICS } from '../config/features';
import CreateProjectModal from '../components/CreateProjectModal';
import { Plus, Calendar, DollarSign, ArrowRight, FolderKanban, Layers, CheckCircle2, Clock } from 'lucide-react';
import { SpotlightCard } from '../components/ui/spotlight';
import { ShimmerButton } from '../components/ui/shimmer-button';
import { VgpuMesh } from '../components/ui/vgpu-mesh';

export default function Projects() {
  const { state } = useApp();
  const navigate = useNavigate();
  const { currentUser, activeWorkspace, activeWorkspaceId, workspaces } = state;
  
  const [activeTab, setActiveTab] = useState('All');
  const [createModalOpen, setCreateModalOpen] = useState(false);

  const canCreate = currentUser?.role === 'PMO' || currentUser?.role === 'Manager';

  // Workspace-aware project filtering
  const currentWorkspace = activeWorkspace || workspaces?.find(w => w.id === activeWorkspaceId);
  const scopedProjects = selectProjects(state);

  const filteredProjects = scopedProjects.filter(p => {
    if (activeTab === 'All') return true;
    return p.status === activeTab;
  });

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
        <span className="inline-flex items-center gap-1.5 text-[10px] font-mono font-medium px-2.5 py-0.5 rounded-full bg-[var(--info-dim)] text-[var(--info)] border border-[var(--info-border)]">
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--info)]" />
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
        <VgpuMesh className="opacity-25 pointer-events-none" />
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

      {/* Tabs */}
      <div className="tabs-container">
        <div className="tabs">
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
      </div>

      {/* Grid of Projects with Aceternity SpotlightCard */}
      <div className="grid-2">
        {filteredProjects.map(p => {
          const spentPct = Math.round((p.spent / p.budget) * 100);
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
                  <span style={{ color: 'var(--text-secondary)' }}>Deliverables Progress</span>
                  <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{p.progress}%</span>
                </div>
                <div className="progress-bar">
                  <div className="progress-fill" style={{ width: `${p.progress}%` }} />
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
                {ENABLE_FINANCIAL_METRICS ? (
                  <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <DollarSign size={12} /> INR {p.spent / 100000}L spent ({spentPct}%)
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

      <CreateProjectModal 
        isOpen={createModalOpen} 
        onClose={() => setCreateModalOpen(false)} 
        workspaceId={state.activeWorkspaceId}
      />
    </div>
  );
}
