import React from 'react';
import { useApp } from '../context/AppContext';
import { getPortfolioMetrics } from '../utils/aiEngine';
import { DollarSign, TrendingUp, AlertTriangle } from 'lucide-react';

export default function Budget() {
  const { state } = useApp();
  const { projects, budgetData, tasks, risks, escalations, users } = state;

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

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div>
        <h1 style={{ fontSize: '18px', fontWeight: 600, letterSpacing: '-0.02em' }}>Financial Ledgers</h1>
        <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>Monitor budget burn rates, project outlays, and cost allocations.</p>
      </div>

      {/* Top metrics summary cards */}
      <div className="grid-4">
        <div className="metric-card">
          <span className="metric-label">Total Allocated (INR)</span>
          <span className="metric-value">{(totalAllocated / 10000000).toFixed(2)} Cr</span>
        </div>
        <div className="metric-card">
          <span className="metric-label">Total Spent (INR)</span>
          <span className="metric-value">{(totalSpent / 10000000).toFixed(2)} Cr</span>
        </div>
        <div className="metric-card">
          <span className="metric-label">Spent Utilization</span>
          <span className="metric-value" style={{ color: 'var(--warning)' }}>{metrics.budgetPct}%</span>
        </div>
        <div className="metric-card">
          <span className="metric-label">Monthly Burn (INR)</span>
          <span className="metric-value" style={{ color: 'var(--danger)' }}>
            {(totalMonthlyBurn / 100000).toFixed(1)} L/mo
          </span>
        </div>
      </div>

      {/* Project Budgets Grid */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {projects.map(p => {
          const budget = budgetData[p.id];
          if (!budget) return null;
          
          const spentPct = Math.round((budget.spent / budget.total) * 100);
          const isOverrunRisk = spentPct > p.progress;

          return (
            <div key={p.id} className="card" style={{ padding: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span className="badge" style={{ fontFamily: 'var(--font-mono)' }}>{p.code}</span>
                    <span style={{ fontSize: '13px', fontWeight: 600 }}>{p.name}</span>
                  </div>
                  <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Lead: Priya Sharma</span>
                </div>
                
                {isOverrunRisk && (
                  <div className="badge badge-warning" style={{ fontSize: '10px' }}>
                    <AlertTriangle size={11} /> Spend Exceeds Progress (+{spentPct - p.progress}%)
                  </div>
                )}
              </div>

              {/* Progress Bar */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', margin: '12px 0' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Budget Outlay</span>
                  <span style={{ fontFamily: 'var(--font-mono)' }}>
                    INR {(budget.spent / 100000).toFixed(1)}L spent / {(budget.total / 100000).toFixed(1)}L ({spentPct}%)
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
                        INR {(budget.categories[cat] / 100000).toFixed(1)}L
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
