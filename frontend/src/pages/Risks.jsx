import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { ShieldAlert, Plus, X, AlertTriangle } from 'lucide-react';
import { SpotlightCard } from '../components/ui/spotlight';
import { ShimmerButton } from '../components/ui/shimmer-button';

export default function Risks() {
  const { state, dispatch } = useApp();
  const { risks, projects, users } = state;

  const [createOpen, setCreateOpen] = useState(false);
  const [formData, setFormData] = useState({
    projectId: projects[0]?.id || '',
    title: '',
    category: 'Regulatory',
    probability: '0.5',
    impact: '0.5',
    mitigation: ''
  });

  const getSeverityBadge = (score) => {
    if (score >= 10.0) return <span className="badge badge-danger">Critical ({score})</span>;
    if (score >= 6.0) return <span className="badge badge-warning">High ({score})</span>;
    return <span className="badge badge-brand">Monitoring ({score})</span>;
  };

  const handleCreateRisk = (e) => {
    e.preventDefault();
    if (!formData.title || !formData.projectId) return;

    const prob = parseFloat(formData.probability);
    const imp = parseFloat(formData.impact);
    const score = Math.round(prob * imp * 20 * 10) / 10; // score (max 20)
    const newId = `r_${Date.now()}`;

    const riskObj = {
      id: newId,
      projectId: formData.projectId,
      title: formData.title,
      category: formData.category,
      probability: prob,
      impact: imp,
      score,
      status: 'Open',
      mitigation: formData.mitigation || 'Continuous monitoring.',
      ownerId: users[0]?.id || 'u1'
    };

    dispatch({
      type: 'ADD_RISK',
      payload: riskObj
    });

    dispatch({
      type: 'ADD_AUDIT_LOG',
      payload: {
        actionType: 'CREATE_RISK',
        entity: `Risk (${newId})`,
        detail: `Registered threat "${formData.title}" under project code ${projects.find(p => p.id === formData.projectId)?.code}.`,
        ipAddress: '192.168.10.12'
      }
    });

    setFormData({
      projectId: projects[0]?.id || '',
      title: '',
      category: 'Regulatory',
      probability: '0.5',
      impact: '0.5',
      mitigation: ''
    });
    setCreateOpen(false);
  };

  const totalRisks = risks.length;
  const criticalRisksCount = risks.filter(r => r.score >= 10.0).length;
  const openCount = risks.filter(r => r.status === 'Open').length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1 style={{ fontSize: '18px', fontWeight: 600, letterSpacing: '-0.02em' }}>Risk Register</h1>
          <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>Monitor security, regulatory, technical, and resource factors.</p>
        </div>
        <ShimmerButton onClick={() => setCreateOpen(!createOpen)} className="px-3.5 py-1.5 text-xs font-semibold gap-1.5">
          {createOpen ? <X size={14} /> : <Plus size={14} />} Log Threat
        </ShimmerButton>
      </div>

      {createOpen && (
        <div className="card">
          <span className="card-title">Register Threat</span>
          <form onSubmit={handleCreateRisk} style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '8px' }}>
            <div className="grid-2">
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Project Context</label>
                <select 
                  className="form-select"
                  value={formData.projectId}
                  onChange={(e) => setFormData({ ...formData, projectId: e.target.value })}
                >
                  {projects.map(p => (
                    <option key={p.id} value={p.id}>{p.code} — {p.name}</option>
                  ))}
                </select>
              </div>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Threat Title</label>
                <input 
                  type="text"
                  className="form-input"
                  required
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  placeholder="e.g. Critical API endpoint downtime"
                />
              </div>
            </div>

            <div className="grid-3">
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Category</label>
                <select 
                  className="form-select"
                  value={formData.category}
                  onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                >
                  <option value="Regulatory">Regulatory</option>
                  <option value="Technical">Technical</option>
                  <option value="Resource">Resource</option>
                  <option value="Scope">Scope</option>
                  <option value="Infrastructure">Infrastructure</option>
                </select>
              </div>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Probability (0.1 - 1.0)</label>
                <input 
                  type="number" step="0.1" min="0.1" max="1.0"
                  className="form-input"
                  value={formData.probability}
                  onChange={(e) => setFormData({ ...formData, probability: e.target.value })}
                />
              </div>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Impact (0.1 - 1.0)</label>
                <input 
                  type="number" step="0.1" min="0.1" max="1.0"
                  className="form-input"
                  value={formData.impact}
                  onChange={(e) => setFormData({ ...formData, impact: e.target.value })}
                />
              </div>
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Mitigation Action Plan</label>
              <textarea 
                className="form-textarea"
                value={formData.mitigation}
                onChange={(e) => setFormData({ ...formData, mitigation: e.target.value })}
                placeholder="Detail the backup strategy..."
              />
            </div>

            <ShimmerButton type="submit" className="px-4 py-2 text-xs font-semibold self-end">
              Register Threat
            </ShimmerButton>
          </form>
        </div>
      )}

      {/* Stats Cards */}
      <div className="grid-3">
        <SpotlightCard className="metric-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-label">Total Threats Logged</span>
            <ShieldAlert size={16} style={{ color: 'var(--brand-primary)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
            <span className="metric-value">{totalRisks}</span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>registered risks</span>
          </div>
          <div className="metric-progress-track">
            <div className="metric-progress-fill" style={{ width: `${Math.min(100, totalRisks * 20)}%`, background: 'var(--brand-primary)' }} />
          </div>
        </SpotlightCard>

        <SpotlightCard className="metric-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-label">Critical Threat Levels</span>
            <AlertTriangle size={16} style={{ color: criticalRisksCount > 0 ? 'var(--danger)' : 'var(--text-muted)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
            <span className="metric-value" style={{ color: criticalRisksCount > 0 ? 'var(--danger)' : 'inherit' }}>
              {criticalRisksCount}
            </span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              {criticalRisksCount > 0 ? 'immediate review' : 'none'}
            </span>
          </div>
          <div className="metric-progress-track">
            <div className="metric-progress-fill" style={{ width: `${Math.min(100, criticalRisksCount * 33)}%`, background: criticalRisksCount > 0 ? 'var(--danger)' : 'var(--success)' }} />
          </div>
        </SpotlightCard>

        <SpotlightCard className="metric-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-label">Active Warnings</span>
            <AlertTriangle size={16} style={{ color: openCount > 0 ? 'var(--warning)' : 'var(--text-muted)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
            <span className="metric-value" style={{ color: openCount > 0 ? 'var(--warning)' : 'inherit' }}>
              {openCount}
            </span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              {openCount > 0 ? 'under observation' : 'all clear'}
            </span>
          </div>
          <div className="metric-progress-track">
            <div className="metric-progress-fill" style={{ width: `${Math.min(100, openCount * 33)}%`, background: openCount > 0 ? 'var(--warning)' : 'var(--success)' }} />
          </div>
        </SpotlightCard>
      </div>

      {/* Table */}
      <div className="table-container">
        <table className="table">
          <thead>
            <tr>
              <th>Project</th>
              <th>Threat Title</th>
              <th>Category</th>
              <th>Probability</th>
              <th>Impact</th>
              <th>Severity</th>
              <th>Mitigation Plan</th>
            </tr>
          </thead>
          <tbody>
            {risks.map(r => {
              const proj = projects.find(p => p.id === r.projectId);
              return (
                <tr key={r.id}>
                  <td style={{ fontFamily: 'var(--font-mono)', fontSize: '11px' }}>{proj ? proj.code : 'GLOBAL'}</td>
                  <td style={{ fontWeight: 500, color: 'var(--text-primary)' }}>{r.title}</td>
                  <td>{r.category}</td>
                  <td style={{ fontFamily: 'var(--font-mono)' }}>{r.probability}</td>
                  <td style={{ fontFamily: 'var(--font-mono)' }}>{r.impact}</td>
                  <td>{getSeverityBadge(r.score)}</td>
                  <td style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>{r.mitigation}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
