import React from 'react';
import { useApp } from '../context/AppContext';
import { GitMerge, AlertTriangle, ShieldCheck, HelpCircle } from 'lucide-react';

export default function Dependencies() {
  const { state } = useApp();
  const { dependencies, tasks, projects } = state;

  const getTaskTitle = (taskId) => {
    const task = tasks.find(t => t.id === taskId);
    if (!task) return taskId;
    const proj = projects.find(p => p.id === task.projectId);
    return `${proj ? proj.code : 'IND'}: ${task.title}`;
  };

  const activeCount = dependencies.filter(d => d.status === 'Active').length;
  const criticalCount = dependencies.filter(d => d.impact === 'Critical' && d.status === 'Active').length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div>
        <h1 style={{ fontSize: '18px', fontWeight: 600, letterSpacing: '-0.02em' }}>Dependency Matrix</h1>
        <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>Track task-level dependencies, critical paths, and blockages across projects.</p>
      </div>

      {/* Metric summary Cards */}
      <div className="grid-3">
        <div className="metric-card">
          <span className="metric-label">Total Registered Dependencies</span>
          <span className="metric-value">{dependencies.length}</span>
        </div>
        <div className="metric-card">
          <span className="metric-label">Active Blockers</span>
          <span className="metric-value" style={{ color: activeCount > 0 ? 'var(--warning)' : 'inherit' }}>
            {activeCount}
          </span>
        </div>
        <div className="metric-card">
          <span className="metric-label">Critical Path Risks</span>
          <span className="metric-value" style={{ color: criticalCount > 0 ? 'var(--danger)' : 'inherit' }}>
            {criticalCount}
          </span>
        </div>
      </div>

      {/* Dependency table */}
      <div className="table-container">
        <table className="table">
          <thead>
            <tr>
              <th>ID</th>
              <th>From Task (Prerequisite)</th>
              <th>To Task (Blocked Item)</th>
              <th>Relation Type</th>
              <th>Schedule Impact</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {dependencies.map(dep => {
              const isActive = dep.status === 'Active';
              return (
                <tr key={dep.id}>
                  <td style={{ fontFamily: 'var(--font-mono)', fontSize: '11px' }}>{dep.id}</td>
                  <td style={{ fontWeight: 500, color: 'var(--text-primary)' }}>{getTaskTitle(dep.fromTaskId)}</td>
                  <td style={{ color: 'var(--text-secondary)' }}>{getTaskTitle(dep.toTaskId)}</td>
                  <td style={{ fontSize: '11px', fontFamily: 'var(--font-mono)' }}>{dep.type}</td>
                  <td>
                    <span className={`badge ${dep.impact === 'Critical' ? 'badge-danger' : dep.impact === 'High' ? 'badge-warning' : ''}`}>
                      {dep.impact}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      {isActive ? (
                        <AlertTriangle size={13} style={{ color: 'var(--warning)' }} />
                      ) : (
                        <ShieldCheck size={13} style={{ color: 'var(--success)' }} />
                      )}
                      <span style={{ fontSize: '11px', color: isActive ? 'var(--warning)' : 'var(--success)' }}>
                        {dep.status}
                      </span>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
