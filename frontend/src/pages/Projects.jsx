import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import CreateProjectModal from '../components/CreateProjectModal';
import { Plus, Calendar, DollarSign, ArrowRight, FolderKanban } from 'lucide-react';
import { Card } from '@heroui/react';

export default function Projects() {
  const { state } = useApp();
  const navigate = useNavigate();
  const { projects, currentUser } = state;
  
  const [activeTab, setActiveTab] = useState('All');
  const [createModalOpen, setCreateModalOpen] = useState(false);

  const canCreate = currentUser?.role === 'PMO' || currentUser?.role === 'Manager';

  const filteredProjects = projects.filter(p => {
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
      case 'Critical': return <span className="badge badge-danger" style={{ fontSize: '9px' }}>CRIT</span>;
      case 'High': return <span className="badge badge-warning" style={{ fontSize: '9px' }}>HIGH</span>;
      default: return <span className="badge badge-info" style={{ fontSize: '9px' }}>MED</span>;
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
          <button className="btn btn-primary" onClick={() => setCreateModalOpen(true)}>
            <Plus size={14} /> Create Project
          </button>
        )}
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

      {/* Grid of Projects */}
      <div className="grid-2">
        {filteredProjects.map(p => {
          const spentPct = Math.round((p.spent / p.budget) * 100);
          return (
            <Card 
              key={p.id} 
              className="card transition-all duration-300 hover:scale-[1.01] hover:shadow-lg border border-[var(--border)] bg-[var(--bg-card)]"
              onClick={() => navigate(`/projects/${p.id}`)}
              style={{ cursor: 'pointer' }}
            >
              <Card.Header className="card-header p-0 flex justify-between items-center bg-transparent">
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ 
                    fontFamily: 'var(--font-mono)', 
                    fontSize: '11px', 
                    fontWeight: 600, 
                    color: 'var(--text-secondary)',
                    backgroundColor: 'var(--bg-elevated)',
                    border: '1px solid var(--border)',
                    padding: '2px 6px',
                    borderRadius: '4px'
                  }}>
                    {p.code}
                  </span>
                  {getPriorityBadge(p.priority)}
                </div>
                {getHealthBadge(p.health)}
              </Card.Header>

              <Card.Content className="p-0 flex flex-col gap-3 bg-transparent">
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <Card.Title className="card-title text-base font-semibold leading-tight">{p.name}</Card.Title>
                  <Card.Description style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 500 }}>Client: {p.clientName}</Card.Description>
                </div>

                <span className="card-body" style={{ 
                  display: '-webkit-box', 
                  WebkitLineClamp: 2, 
                  WebkitBoxOrient: 'vertical', 
                  overflow: 'hidden',
                  height: '36px',
                  fontSize: '13px'
                }}>
                  {p.description}
                </span>

                {/* Progress */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '4px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px' }}>
                    <span style={{ color: 'var(--text-secondary)' }}>Deliverables Progress</span>
                    <span style={{ fontFamily: 'var(--font-mono)' }}>{p.progress}%</span>
                  </div>
                  <div className="progress-bar">
                    <div className="progress-fill" style={{ width: `${p.progress}%` }} />
                  </div>
                </div>
              </Card.Content>

              <Card.Footer className="card-footer p-0 flex justify-between border-t border-[var(--border)] pt-3 mt-1 bg-transparent text-[11px] text-[var(--text-muted)]">
                <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <Calendar size={12} /> {p.endDate}
                </span>
                <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <DollarSign size={12} /> INR {p.spent / 100000}L spent ({spentPct}%)
                </span>
              </Card.Footer>
            </Card>
          );
        })}
      </div>

      <CreateProjectModal 
        isOpen={createModalOpen} 
        onClose={() => setCreateModalOpen(false)} 
      />
    </div>
  );
}
