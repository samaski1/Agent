import { formatRupees } from '../utils/currency.js';
import { useState } from 'react';
import { useApp } from '../context/AppContext';
import { getPortfolioMetrics } from '../utils/aiEngine';
import { IndianRupee, TrendingUp, AlertTriangle, Edit2, Flame, Activity } from 'lucide-react';
import { SpotlightCard } from '../components/ui/spotlight';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/animate-ui/components/radix/dialog';

export default function Budget() {
  const { state, dispatch } = useApp();
  const { projects, budgetData, tasks, risks, escalations, users, currentUser } = state;

  const [editingProjectId, setEditingProjectId] = useState(null);
  const [formData, setFormData] = useState({
    total: 0,
    spent: 0,
    monthlyBurn: 0,
    design: 0,
    development: 0,
    qa: 0,
    infrastructure: 0,
    management: 0
  });

  const metrics = getPortfolioMetrics(projects, tasks, risks, escalations, users);

  // Compute overall budget metrics
  let totalAllocated = 0;
  let totalSpent = 0;
  let totalMonthlyBurn = 0;

  Object.keys(budgetData).forEach(pId => {
    const data = budgetData[pId];
    totalAllocated += data.total;
    totalSpent += data.spent;
    totalMonthlyBurn += data.monthlyBurn;
  });

  const handleEditClick = (pId, budget) => {
    setEditingProjectId(pId);
    setFormData({
      total: budget.total,
      spent: budget.spent,
      monthlyBurn: budget.monthlyBurn,
      design: budget.categories?.design || 0,
      development: budget.categories?.development || 0,
      qa: budget.categories?.qa || 0,
      infrastructure: budget.categories?.infrastructure || 0,
      management: budget.categories?.management || 0
    });
  };

  const handleClose = () => {
    setEditingProjectId(null);
  };

  const handleSave = (e) => {
    e.preventDefault();
    const updates = {
      total: parseFloat(formData.total) || 0,
      spent: parseFloat(formData.spent) || 0,
      monthlyBurn: parseFloat(formData.monthlyBurn) || 0,
      categories: {
        design: parseFloat(formData.design) || 0,
        development: parseFloat(formData.development) || 0,
        qa: parseFloat(formData.qa) || 0,
        infrastructure: parseFloat(formData.infrastructure) || 0,
        management: parseFloat(formData.management) || 0
      }
    };

    dispatch({
      type: 'UPDATE_BUDGET',
      payload: {
        projectId: editingProjectId,
        updates
      }
    });

    const proj = projects.find(p => p.id === editingProjectId);

    dispatch({
      type: 'ADD_AUDIT_LOG',
      payload: {
        actionType: 'UPDATE_BUDGET',
        entity: `Budget (${proj?.code || editingProjectId})`,
        detail: `Manual update to budget outlay details.`,
        ipAddress: '192.168.10.12'
      }
    });

    setEditingProjectId(null);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div>
        <h1 style={{ fontSize: '18px', fontWeight: 600, letterSpacing: '-0.02em' }}>Financial Ledgers</h1>
        <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>Monitor budget burn rates, project outlays, and cost allocations.</p>
      </div>

      {/* Top metrics summary cards */}
      <div className="grid-4">
        <SpotlightCard className="metric-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-label">Total Allocated</span>
            <IndianRupee size={16} style={{ color: 'var(--brand-primary)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
            <span className="metric-value">{formatRupees(totalAllocated, { unit: 'crore', decimals: 2 })}</span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>pool</span>
          </div>
          <div className="metric-progress-track">
            <div className="metric-progress-fill" style={{ width: '100%', background: 'var(--brand-primary)' }} />
          </div>
        </SpotlightCard>

        <SpotlightCard className="metric-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-label">Total Spent</span>
            <TrendingUp size={16} style={{ color: 'var(--info)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
            <span className="metric-value">{formatRupees(totalSpent, { unit: 'crore', decimals: 2 })}</span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>executed</span>
          </div>
          <div className="metric-progress-track">
            <div className="metric-progress-fill" style={{ width: `${Math.min(100, metrics.budgetPct)}%`, background: 'var(--info)' }} />
          </div>
        </SpotlightCard>

        <SpotlightCard className="metric-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-label">Spent Utilization</span>
            <Activity size={16} style={{ color: 'var(--warning)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
            <span className="metric-value" style={{ color: 'var(--warning)' }}>{metrics.budgetPct}%</span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>of total</span>
          </div>
          <div className="metric-progress-track">
            <div className="metric-progress-fill" style={{ width: `${Math.min(100, metrics.budgetPct)}%`, background: 'var(--warning)' }} />
          </div>
        </SpotlightCard>

        <SpotlightCard className="metric-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-label">Monthly Burn</span>
            <Flame size={16} style={{ color: 'var(--danger)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
            <span className="metric-value" style={{ color: 'var(--danger)' }}>
              {formatRupees(totalMonthlyBurn, { unit: 'lakh' })}/month
            </span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>rate</span>
          </div>
          <div className="metric-progress-track">
            <div className="metric-progress-fill" style={{ width: `${Math.min(100, (totalMonthlyBurn / 100000) * 8)}%`, background: 'var(--danger)' }} />
          </div>
        </SpotlightCard>
      </div>

      {/* Project Budgets Grid */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {projects.map(p => {
          const budget = budgetData[p.id];
          if (!budget) return null;
          
          const spentPct = Math.round((budget.spent / budget.total) * 100);
          const isOverrunRisk = spentPct > p.progress;
          const manager = users.find(u => u.id === p.managerId);

          return (
            <div key={p.id} className="card" style={{ padding: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span className="badge" style={{ fontFamily: 'var(--font-mono)' }}>{p.code}</span>
                    <span style={{ fontSize: '13px', fontWeight: 600 }}>{p.name}</span>
                  </div>
                  <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Lead: {manager ? manager.name : 'Unassigned'}</span>
                </div>
                
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  {isOverrunRisk && (
                    <div className="badge badge-warning" style={{ fontSize: '10px' }}>
                      <AlertTriangle size={11} /> Spend Exceeds Progress (+{spentPct - p.progress}%)
                    </div>
                  )}
                  {(currentUser?.role === 'PMO' || currentUser?.id === p.managerId) && (
                    <button 
                      className="btn btn-ghost btn-icon" 
                      onClick={() => handleEditClick(p.id, budget)}
                      style={{ width: '24px', height: '24px', padding: 0 }}
                      title="Edit Budget Allocations"
                    >
                      <Edit2 size={12} />
                    </button>
                  )}
                </div>
              </div>

              {/* Progress Bar */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', margin: '12px 0' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Budget Outlay</span>
                  <span style={{ fontFamily: 'var(--font-mono)' }}>
                    {formatRupees(budget.spent, { unit: 'lakh' })} spent / {formatRupees(budget.total, { unit: 'lakh' })} ({spentPct}%)
                  </span>
                </div>
                <div className="progress-bar" style={{ height: '6px' }}>
                  <div 
                    className="progress-fill" 
                    style={{ 
                      width: `${spentPct}%`,
                      backgroundColor: spentPct > 80 ? 'var(--danger)' : spentPct > 60 ? 'var(--warning)' : 'var(--success)'
                    }} 
                  />
                </div>
              </div>

              {/* Category Outlays */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '8px' }}>
                <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 600 }}>OUTLAY BY CATEGORY</span>
                <div className="grid-5" style={{ marginTop: '4px' }}>
                  {Object.keys(budget.categories).map(cat => (
                    <div key={cat} style={{
                      padding: '8px',
                      border: '1px solid var(--border)',
                      borderRadius: '4px',
                      backgroundColor: 'var(--bg-elevated)',
                      display: 'flex',
                      flexDirection: 'column'
                    }}>
                      <span style={{ fontSize: '9px', textTransform: 'uppercase', color: 'var(--text-muted)' }}>{cat}</span>
                      <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-primary)', fontFamily: 'var(--font-mono)', marginTop: '2px' }}>
                        {formatRupees(budget.categories[cat], { unit: 'lakh' })}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Edit Budget Modal (shadcn/animate-ui dialog wrapper) */}
      <Dialog open={!!editingProjectId} onOpenChange={(open) => { if (!open) handleClose(); }}>
        <DialogContent className="sm:max-w-[480px]" showCloseButton={true} style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
          <DialogHeader>
            <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
              BUDGET AUDITING / {projects.find(p => p.id === editingProjectId)?.code}
            </span>
            <DialogTitle style={{ marginTop: '2px', color: 'var(--text-primary)' }}>Edit Budget Allocations</DialogTitle>
            <DialogDescription style={{ fontSize: '12.5px', color: 'var(--text-secondary)', marginTop: '4px', lineHeight: '1.4' }}>
              Make changes to the project budget outlay and cost distributions here. Click save allocations when you're done.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSave}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', margin: '16px 0' }}>
              <div className="grid-2">
                <div className="form-group">
                  <label className="form-label">Total Allocation (₹)</label>
                  <input 
                    type="number" 
                    className="form-input" 
                    value={formData.total} 
                    onChange={(e) => setFormData({ ...formData, total: e.target.value })} 
                    required 
                  />
                </div>
                <div className="form-group">
                  <label className="form-label">Spent (₹)</label>
                  <input 
                    type="number" 
                    className="form-input" 
                    value={formData.spent} 
                    onChange={(e) => setFormData({ ...formData, spent: e.target.value })} 
                    required 
                  />
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">Monthly Burn Rate (₹)</label>
                <input 
                  type="number" 
                  className="form-input" 
                  value={formData.monthlyBurn} 
                  onChange={(e) => setFormData({ ...formData, monthlyBurn: e.target.value })} 
                  required 
                />
              </div>

              <div style={{ borderTop: '1px solid var(--border)', paddingTop: '12px', marginTop: '4px' }}>
                <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase' }}>
                  Outlay Allocations By Category
                </span>
                
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '8px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
                    <span style={{ fontSize: '11px', color: 'var(--text-secondary)', width: '100px' }}>Design</span>
                    <input 
                      type="number" 
                      className="form-input" 
                      style={{ flex: 1, padding: '4px 8px', fontSize: '12px' }} 
                      value={formData.design} 
                      onChange={(e) => setFormData({ ...formData, design: e.target.value })} 
                    />
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
                    <span style={{ fontSize: '11px', color: 'var(--text-secondary)', width: '100px' }}>Development</span>
                    <input 
                      type="number" 
                      className="form-input" 
                      style={{ flex: 1, padding: '4px 8px', fontSize: '12px' }} 
                      value={formData.development} 
                      onChange={(e) => setFormData({ ...formData, development: e.target.value })} 
                    />
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
                    <span style={{ fontSize: '11px', color: 'var(--text-secondary)', width: '100px' }}>QA</span>
                    <input 
                      type="number" 
                      className="form-input" 
                      style={{ flex: 1, padding: '4px 8px', fontSize: '12px' }} 
                      value={formData.qa} 
                      onChange={(e) => setFormData({ ...formData, qa: e.target.value })} 
                    />
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
                    <span style={{ fontSize: '11px', color: 'var(--text-secondary)', width: '100px' }}>Infrastructure</span>
                    <input 
                      type="number" 
                      className="form-input" 
                      style={{ flex: 1, padding: '4px 8px', fontSize: '12px' }} 
                      value={formData.infrastructure} 
                      onChange={(e) => setFormData({ ...formData, infrastructure: e.target.value })} 
                    />
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
                    <span style={{ fontSize: '11px', color: 'var(--text-secondary)', width: '100px' }}>Management</span>
                    <input 
                      type="number" 
                      className="form-input" 
                      style={{ flex: 1, padding: '4px 8px', fontSize: '12px' }} 
                      value={formData.management} 
                      onChange={(e) => setFormData({ ...formData, management: e.target.value })} 
                    />
                  </div>
                </div>
              </div>
            </div>
            
            <DialogFooter>
              <button type="button" className="btn" onClick={handleClose}>Cancel</button>
              <button type="submit" className="btn btn-primary">Save allocations</button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
