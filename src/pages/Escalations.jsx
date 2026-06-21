import React from 'react';
import { useApp } from '../context/AppContext';
import { AlertOctagon, CheckSquare, Zap, Clock } from 'lucide-react';

export default function Escalations() {
  const { state, dispatch } = useApp();
  const { escalations, projects, users } = state;

  const handleAcknowledge = (escId) => {
    dispatch({
      type: 'UPDATE_ESCALATION',
      payload: { id: escId, status: 'Acknowledged' }
    });

    dispatch({
      type: 'ADD_AUDIT_LOG',
      payload: {
        actionType: 'UPDATE_ESCALATION',
        entity: `Escalation (${escId})`,
        detail: 'Marked escalation status as Acknowledged.',
        ipAddress: '192.168.10.12'
      }
    });
  };

  const handleResolve = (escId) => {
    dispatch({
      type: 'RESOLVE_ESCALATION',
      payload: escId
    });

    dispatch({
      type: 'ADD_AUDIT_LOG',
      payload: {
        actionType: 'RESOLVE_ESCALATION',
        entity: `Escalation (${escId})`,
        detail: 'Marked escalation status as Resolved.',
        ipAddress: '192.168.10.12'
      }
    });
  };

  const openCount = escalations.filter(e => e.status === 'Open').length;
  const acknowledgedCount = escalations.filter(e => e.status === 'Acknowledged').length;
  const resolvedCount = escalations.filter(e => e.status === 'Resolved').length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div>
        <h1 style={{ fontSize: '18px', fontWeight: 600, letterSpacing: '-0.02em' }}>Escalation Queue</h1>
        <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>Review blockers raised by delivery teams requiring immediate action.</p>
      </div>

      {/* KPI Cards */}
      <div className="grid-3">
        <div className="metric-card">
          <span className="metric-label">Open Blockers</span>
          <span className="metric-value" style={{ color: openCount > 0 ? 'var(--danger)' : 'inherit' }}>
            {openCount}
          </span>
        </div>
        <div className="metric-card">
          <span className="metric-label">Acknowledged Issues</span>
          <span className="metric-value" style={{ color: 'var(--warning)' }}>
            {acknowledgedCount}
          </span>
        </div>
        <div className="metric-card">
          <span className="metric-label">Resolved items</span>
          <span className="metric-value" style={{ color: 'var(--success)' }}>
            {resolvedCount}
          </span>
        </div>
      </div>

      {/* Escalation Table */}
      <div className="table-container">
        <table className="table">
          <thead>
            <tr>
              <th>ID</th>
              <th>Project</th>
              <th>Issue Title</th>
              <th>Detail</th>
              <th>Level</th>
              <th>Raised By</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {escalations.map(esc => {
              const proj = projects.find(p => p.id === esc.projectId);
              const raised = users.find(u => u.id === esc.raisedById);
              const isResolved = esc.status === 'Resolved';
              const isAck = esc.status === 'Acknowledged';

              return (
                <tr key={esc.id}>
                  <td style={{ fontFamily: 'var(--font-mono)', fontSize: '11px' }}>{esc.id}</td>
                  <td style={{ fontFamily: 'var(--font-mono)', fontSize: '11px' }}>{proj ? proj.code : 'IND'}</td>
                  <td style={{ fontWeight: 500, color: 'var(--text-primary)' }}>{esc.title}</td>
                  <td style={{ fontSize: '11px', color: 'var(--text-secondary)', maxWidth: '220px' }}>{esc.detail}</td>
                  <td>
                    <span className="badge" style={{ fontSize: '9px' }}>{esc.level}</span>
                  </td>
                  <td>{raised ? raised.name : 'Unknown'}</td>
                  <td>
                    <span className={`badge ${isResolved ? 'badge-success' : isAck ? 'badge-warning' : 'badge-danger'}`} style={{ fontSize: '9px' }}>
                      {esc.status}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      {!isAck && !isResolved && (
                        <button className="btn" style={{ padding: '2px 8px', fontSize: '10px' }} onClick={() => handleAcknowledge(esc.id)}>
                          Ack
                        </button>
                      )}
                      {!isResolved && (
                        <button className="btn btn-primary" style={{ padding: '2px 8px', fontSize: '10px' }} onClick={() => handleResolve(esc.id)}>
                          Resolve
                        </button>
                      )}
                      {isResolved && (
                        <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>No Action Required</span>
                      )}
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
