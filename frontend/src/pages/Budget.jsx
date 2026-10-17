import { formatRupees } from '../utils/currency.js';
import { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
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
  const { projects, budgetData, users, currentUser } = state;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [expensePosted, setExpensePosted] = useState({});
  useEffect(() => {
    let live = true;
    api.get(`/expenses/budget-summary${state.activeWorkspaceId ? `?workspaceId=${encodeURIComponent(state.activeWorkspaceId)}` : ''}`)
      .then(rows => { if (live) setExpensePosted(Object.fromEntries(rows.map(row => [row.id, Number(row.postedPaise || 0) / 100]))); })
      .catch(() => { if (live) setExpensePosted({}); });
    return () => { live = false; };
  }, [state.activeWorkspaceId]);
  const ledgers = projects.map(project => ({
    project,
    budget: budgetData[project.id] || { total: project.budget ?? 0, spent: project.spent ?? 0, monthlyBurn: 0, categories: {} }
  }));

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

  // Compute overall budget metrics
  let totalAllocated = 0;
  let totalSpent = 0;
  let totalMonthlyBurn = 0;

  ledgers.forEach(({ project, budget }) => {
    totalAllocated += Number(budget.total) || 0;
    totalSpent += (Number(budget.spent) || 0) + (expensePosted[project.id] || 0);
    totalMonthlyBurn += Number(budget.monthlyBurn) || 0;
  });
  const budgetPct = totalAllocated > 0 ? Math.round(totalSpent / totalAllocated * 100) : 0;

  const handleEditClick = (pId, budget) => {
    setError('');
    setEditingProjectId(pId);
    setFormData({
      total: budget.total ?? 0,
      spent: budget.spent ?? 0,
      monthlyBurn: budget.monthlyBurn ?? 0,
      design: budget.categories?.design || 0,
      development: budget.categories?.development || 0,
      qa: budget.categories?.qa || 0,
      infrastructure: budget.categories?.infrastructure || 0,
      management: budget.categories?.management || 0
    });
  };

  const handleClose = () => {
    if (saving) return;
    setEditingProjectId(null);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (saving) return;
    setError('');
    if (Object.values(formData).some(value => value === '' || !Number.isSafeInteger(Number(value)) || Number(value) < 0)) {
      setError('Enter a non-negative whole rupee amount in each field.'); return;
    }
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

    setSaving(true);
    const result = await dispatch({
      type: 'UPDATE_BUDGET',
      payload: {
        projectId: editingProjectId,
        updates
      }
    });
    setSaving(false);
    if (result?.success === false) { setError(result.error || 'Budget could not be saved.'); return; }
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
            <div className="metric-progress-fill" style={{ width: `${Math.min(100, budgetPct)}%`, background: 'var(--info)' }} />
          </div>
        </SpotlightCard>

        <SpotlightCard className="metric-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-label">Spent Utilization</span>
            <Activity size={16} style={{ color: 'var(--warning)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
            <span className="metric-value" style={{ color: 'var(--warning)' }}>{totalAllocated > 0 ? `${budgetPct}%` : 'No allocation'}</span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>of total</span>
          </div>
          <div className="metric-progress-track">
            <div className="metric-progress-fill" style={{ width: `${Math.min(100, budgetPct)}%`, background: 'var(--warning)' }} />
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
        {ledgers.map(({ project: p, budget }) => {
          
          const actualSpent = Number(budget.spent || 0) + Number(expensePosted[p.id] || 0);
          const spentPct = Number(budget.total) > 0 ? Math.round(actualSpent / Number(budget.total) * 100) : 0;
          const isOverrunRisk = Number(budget.total) === 0 ? actualSpent > 0 : spentPct > (p.progress || 0);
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
                  {(currentUser?.role === 'pmo' || currentUser?.id === p.managerId) && (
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
                    {formatRupees(actualSpent, { unit: 'lakh' })} spent / {formatRupees(budget.total, { unit: 'lakh' })} ({spentPct}%)
                  </span>
                </div>
                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Includes {formatRupees(expensePosted[p.id] || 0, { unit: 'lakh' })} in approved project expenses</span>
                <div className="progress-bar" style={{ height: '6px' }}>
                  <div 
                    className="progress-fill" 
                    style={{ 
                      width: `${Math.min(100, spentPct)}%`,
                      backgroundColor: spentPct > 80 ? 'var(--danger)' : spentPct > 60 ? 'var(--warning)' : 'var(--success)'
                    }} 
                  />
                </div>
              </div>

              {/* Category Outlays */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '8px' }}>
                <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 600 }}>OUTLAY BY CATEGORY</span>
                <div className="grid-5" style={{ marginTop: '4px' }}>
                  {Object.keys(budget.categories || {}).map(cat => (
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

      {projects.length === 0 && <div className="pmo-empty">No projects in this workspace. Create a project to start tracking its budget and spent amount.</div>}

      {/* Edit Budget Modal */}
      <Dialog open={!!editingProjectId} onOpenChange={(open) => { if (!open) handleClose(); }}>
        <DialogContent className="budget-edit-modal sm:max-w-[520px]" showCloseButton={true} style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
          <DialogHeader className="budget-edit-header">
            <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
              BUDGET AUDITING / {projects.find(p => p.id === editingProjectId)?.code}
            </span>
            <DialogTitle style={{ marginTop: '2px', color: 'var(--text-primary)' }}>Edit Budget Allocations</DialogTitle>
            <DialogDescription style={{ fontSize: '12.5px', color: 'var(--text-secondary)', marginTop: '4px', lineHeight: '1.4' }}>
              Update the allocation, spending, monthly burn plan, and category amounts.
            </DialogDescription>
          </DialogHeader>

          <form className="budget-edit-form" onSubmit={handleSave}>
            <div className="budget-edit-body">
            {error && <div role="alert" className="pmo-error">{error}</div>}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
              <div className="budget-edit-grid">
                <div className="form-group">
                  <label className="form-label">Total Allocation (₹)</label>
                  <input 
                    type="number" 
                    className="form-input" 
                    value={formData.total} 
                    min="0"
                    disabled={!!projects.find(p => p.id === editingProjectId)?.baselineCapturedAt}
                    onChange={(e) => setFormData({ ...formData, total: e.target.value })} 
                    required 
                  />
                  {projects.find(p => p.id === editingProjectId)?.baselineCapturedAt && <small style={{ color: 'var(--text-secondary)' }}>Approved allocation changes require Change Control. Spent can be updated here.</small>}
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
            </div>
            
            <DialogFooter className="budget-edit-footer">
              <button type="button" className="btn" onClick={handleClose}>Cancel</button>
              <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save allocations'}</button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
