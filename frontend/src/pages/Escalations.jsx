import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { 
  AlertOctagon, CheckSquare, Zap, Clock, ShieldCheck, Play, 
  Cpu, Loader2, ArrowRight, User, AlertTriangle, Check
} from 'lucide-react';
import { useToast } from '../components/Toast';
import { SpotlightCard } from '../components/ui/spotlight';

export default function Escalations() {
  const { state, dispatch } = useApp();
  const { showToast } = useToast();
  const { escalations, projects, users, tasks } = state;

  // Simulator State
  const [simStep, setSimStep] = useState('idle'); // idle -> running -> package_ready -> executing -> complete
  const [simulationLogs, setSimulationLogs] = useState([]);
  const [activeAgent, setActiveAgent] = useState('');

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
    showToast('Escalation acknowledged', 'success');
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
    showToast('Escalation resolved', 'success');
  };

  // Run the Silent Failure Inquest simulation
  const startSimulation = () => {
    setSimStep('running');
    setSimulationLogs([]);
    
    const logs = [
      { agent: 'Escalation Agent', text: 'Scanning task states... Found task "Implement UPK JWT token resets" has been In Progress for 9 days.' },
      { agent: 'Escalation Agent', text: 'Checked history: Reminders sent on Day 5 and Day 7 received no system replies.' },
      { agent: 'Escalation Agent', text: 'Traced downstream blockages: 3 downstream tasks are currently blocked (t2, t8, t11).' },
      { agent: 'Escalation Agent', text: 'No manual escalation flagged. Raising Silent Task Failure event.' },
      { agent: 'Resource Agent', text: 'Scanning developer capacity... Divya Nair identified as best-fit available backup.' },
      { agent: 'Planning Agent', text: 'Modeling migration profile: Reassign task to Divya Nair, extend task timeline by 2 days, recalculate downstream blocks.' }
    ];

    let i = 0;
    const interval = setInterval(() => {
      if (i < logs.length) {
        const logItem = logs[i];
        if (logItem) {
          setActiveAgent(logItem.agent || 'AI Analyst');
          setSimulationLogs(prev => [...prev, logItem]);
        }
        i++;
      } else {
        clearInterval(interval);
        setSimStep('package_ready');
      }
    }, 850);
  };

  const approveReassignment = () => {
    setSimStep('executing');

    setTimeout(() => {
      const timestamp = new Date().toISOString();

      // 1. Reassign task t3 to Divya Nair (u8)
      dispatch({
        type: 'UPDATE_TASK',
        payload: {
          id: 't3',
          assigneeId: 'u8', // Divya Nair
          deadline: '2026-07-04', // Extended timeline
          progress: 80 // Recalculated handover state
        }
      });

      // 2. Add Escalation Entry to table as Resolved
      dispatch({
        type: 'ADD_ESCALATION',
        payload: {
          id: `esc_silent_${Date.now()}`,
          projectId: 'p2',
          title: '🚨 Silent Task Failure Handover',
          detail: 'Auto-resolved: Task reassigned to Divya Nair due to 9 days developer silence and critical path blockage.',
          level: 'Leadership',
          status: 'Resolved',
          raisedById: 'u1', // PMO / System
          assignedToId: 'u8', // Handed over to Divya
          priority: 'Critical',
          raisedDate: '2026-06-28',
          dueDate: '2026-06-28'
        }
      });

      // 3. Add Telemetry Notification
      dispatch({
        type: 'ADD_NOTIFICATION',
        payload: {
          id: `notif_silent_${Date.now()}`,
          type: 'escalation',
          priority: 'Critical',
          title: '🚨 Silent Failure Mitigated',
          message: 'AI Escalation Agent auto-detected 9-day silent task delay. Reassigned "UPK JWT resets" to Divya Nair.',
          timestamp,
          read: false,
          navigateTo: '/escalations'
        }
      });

      // 4. Log Audit log
      dispatch({
        type: 'ADD_AUDIT_LOG',
        payload: {
          action: 'SILENT_FAILURE_MITIGATION',
          details: 'Handed over stuck task from Sachin Maski to Divya Nair. Cleared critical path blockages.',
          targetEntity: 'Task / Escalation Handover',
        }
      });

      setSimStep('complete');
      showToast('Handover completed. Project timeline stabilized.', 'success');
    }, 1500);
  };

  const openCount = escalations.filter(e => e.status === 'Open').length;
  const acknowledgedCount = escalations.filter(e => e.status === 'Acknowledged').length;
  const resolvedCount = escalations.filter(e => e.status === 'Resolved').length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      
      {/* Page Header */}
      <div>
        <h1 style={{ fontSize: '20px', fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--text-primary)' }}>Escalation Queue</h1>
        <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: '4px' }}>
          Review blockers raised by delivery teams, monitor active issues, and review automated silent failure traces.
        </p>
      </div>

      {/* KPI Cards */}
      <div className="grid-3">
        <SpotlightCard className="metric-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-label">Open Blockers</span>
            <AlertOctagon size={16} style={{ color: openCount > 0 ? 'var(--danger)' : 'var(--text-muted)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
            <span className="metric-value" style={{ color: openCount > 0 ? 'var(--danger)' : 'inherit' }}>
              {openCount}
            </span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              {openCount > 0 ? 'requires triage' : 'all clear'}
            </span>
          </div>
          <div className="metric-progress-track">
            <div className="metric-progress-fill" style={{ width: `${Math.min(100, openCount * 33)}%`, background: openCount > 0 ? 'var(--danger)' : 'var(--success)' }} />
          </div>
        </SpotlightCard>

        <SpotlightCard className="metric-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-label">Acknowledged Issues</span>
            <Clock size={16} style={{ color: acknowledgedCount > 0 ? 'var(--warning)' : 'var(--text-muted)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
            <span className="metric-value" style={{ color: acknowledgedCount > 0 ? 'var(--warning)' : 'inherit' }}>
              {acknowledgedCount}
            </span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              {acknowledgedCount > 0 ? 'in progress' : 'none'}
            </span>
          </div>
          <div className="metric-progress-track">
            <div className="metric-progress-fill" style={{ width: `${Math.min(100, acknowledgedCount * 33)}%`, background: acknowledgedCount > 0 ? 'var(--warning)' : 'var(--info)' }} />
          </div>
        </SpotlightCard>

        <SpotlightCard className="metric-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-label">Resolved Items</span>
            <ShieldCheck size={16} style={{ color: 'var(--success)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
            <span className="metric-value" style={{ color: 'var(--success)' }}>
              {resolvedCount}
            </span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              cleared
            </span>
          </div>
          <div className="metric-progress-track">
            <div className="metric-progress-fill" style={{ width: `${Math.min(100, resolvedCount * 20)}%`, background: 'var(--success)' }} />
          </div>
        </SpotlightCard>
      </div>

      {/* Main Grid split */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '20px', alignItems: 'start' }}>
        
        {/* Left Side: Escalation Table */}
        <div className="card" style={{ padding: '22px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertOctagon size={16} style={{ color: 'var(--text-primary)' }} />
            <h2 style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)' }}>Active Escalations</h2>
          </div>

          <div className="table-container" style={{ margin: 0, border: 'none' }}>
            <table className="table" style={{ width: '100%' }}>
              <thead>
                <tr>
                  <th style={{ fontSize: '11px' }}>Project</th>
                  <th style={{ fontSize: '11px' }}>Issue Title</th>
                  <th style={{ fontSize: '11px' }}>Level</th>
                  <th style={{ fontSize: '11px' }}>Status</th>
                  <th style={{ fontSize: '11px' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {escalations.map(esc => {
                  const proj = projects.find(p => p.id === esc.projectId);
                  const isResolved = esc.status === 'Resolved';
                  const isAck = esc.status === 'Acknowledged';

                  return (
                    <tr key={esc.id}>
                      <td style={{ fontFamily: 'var(--font-mono)', fontSize: '11px' }}>{proj ? proj.code : 'IND'}</td>
                      <td style={{ fontWeight: 600, color: 'var(--text-primary)', fontSize: '12.5px' }}>
                        <div>{esc.title}</div>
                        <div style={{ fontSize: '10.5px', color: 'var(--text-secondary)', fontWeight: 400, marginTop: '2px' }}>{esc.detail}</div>
                      </td>
                      <td>
                        <span className="badge" style={{ fontSize: '9px', backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)' }}>{esc.level}</span>
                      </td>
                      <td>
                        <span className={`badge ${isResolved ? 'badge-success' : isAck ? 'badge-warning' : 'badge-danger'}`} style={{ fontSize: '10px' }}>
                          {esc.status}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '6px' }}>
                          {!isAck && !isResolved && (
                            <button className="btn" style={{ padding: '4px 8px', fontSize: '10px' }} onClick={() => handleAcknowledge(esc.id)}>
                              Ack
                            </button>
                          )}
                          {!isResolved && (
                            <button className="btn btn-primary" style={{ padding: '4px 8px', fontSize: '10px' }} onClick={() => handleResolve(esc.id)}>
                              Resolve
                            </button>
                          )}
                          {isResolved && (
                            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Resolved</span>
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

        {/* Right Side: Silent Failure Monitor */}
        <div className="card" style={{ padding: '22px', border: '1px solid var(--border)', backgroundColor: 'var(--bg-card)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '14px' }}>
            <Cpu size={16} style={{ color: 'var(--text-primary)' }} />
            <h2 style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)' }}>AI Silent Task Failure Monitor</h2>
          </div>

          {simStep === 'idle' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <p style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: '1.6' }}>
                Simulate how the Escalation Agent automatically catches "silent failures" (tasks stuck In Progress with expired deadlines and zero communication) before they break a milestone.
              </p>
              
              <div style={{
                backgroundColor: 'var(--bg-elevated)',
                border: '1px solid var(--border)',
                borderRadius: '8px',
                padding: '12px',
                display: 'flex',
                flexDirection: 'column',
                gap: '4px'
              }}>
                <div style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--text-primary)' }}>⚠️ Silent Failure Alert Triggered</div>
                <div style={{ fontSize: '11px', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                  Task <strong>"Implement UPK JWT token resets"</strong> (Sachin Maski) has been In Progress for <strong>9 days</strong> (deadline was <strong>4 days ago</strong>). 3 downstream tasks blocked. Reminders ignored.
                </div>
              </div>

              <button className="btn btn-secondary" onClick={startSimulation} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', padding: '10px' }}>
                <Play size={13} fill="currentColor" /> Run Silent Failure Analysis
              </button>
            </div>
          )}

          {simStep === 'running' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <Loader2 size={16} className="spinner" style={{ animation: 'spin 1s linear infinite', color: 'var(--text-primary)' }} />
                <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>
                  Escalation Swarm tracing audit logs: <span style={{ color: 'var(--text-primary)' }}>{activeAgent}</span>
                </span>
              </div>

              {/* Progress Logger */}
              <div style={{
                maxHeight: '220px',
                overflowY: 'auto',
                backgroundColor: 'var(--bg-page)',
                border: '1px solid var(--border)',
                borderRadius: '8px',
                padding: '12px',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
                fontFamily: 'var(--font-mono)',
                fontSize: '11px',
              }}>
                {simulationLogs.map((log, idx) => (
                  <div key={idx} style={{ color: 'var(--text-secondary)', lineHeight: '1.4' }}>
                    <strong style={{ color: 'var(--text-primary)' }}>[{log?.agent || 'Agent'}]</strong> {log?.text || ''}
                  </div>
                ))}
              </div>
            </div>
          )}

          {simStep === 'package_ready' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                padding: '8px 12px',
                borderRadius: '6px',
                backgroundColor: 'var(--bg-elevated)',
                border: '1px solid var(--border)'
              }}>
                <Zap size={14} style={{ color: 'var(--text-primary)' }} />
                <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)' }}>AI Handover Escalation Pack Ready</span>
              </div>

              {/* Inquest Package Card */}
              <div style={{
                backgroundColor: 'var(--bg-elevated)',
                border: '1px solid var(--border)',
                borderRadius: '8px',
                padding: '16px',
                display: 'flex',
                flexDirection: 'column',
                gap: '12px'
              }}>
                <div style={{ borderBottom: '1px solid var(--border)', paddingBottom: '8px' }}>
                  <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)' }}>Delinquency Impact Details</div>
                  <div style={{ fontSize: '9px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>GENERATED BY ESCALATION AGENT</div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '12px' }}>
                  <div>
                    <span style={{ color: 'var(--text-muted)' }}>Overdue Blockage:</span>
                    <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                      ⚠️ "Implement UPK JWT token resets" (overdue by 4 days, silent for 9 days).
                    </div>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-muted)' }}>Milestone Threat:</span>
                    <div style={{ fontWeight: 600, color: 'var(--text-secondary)', marginTop: '2px' }}>
                      🔗 3 blocked downstream tasks: t2 (heap leak), t8 (tax layout), t11 (frontend forms).
                    </div>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-muted)' }}>Resource Roster Backup Recommendation:</span>
                    <div style={{ color: 'var(--text-primary)', marginTop: '2px', lineHeight: 1.4 }}>
                      Reassign task immediately to **Divya Nair** (matching backend skills, 65% capacity).
                    </div>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                <button className="btn" onClick={() => setSimStep('idle')} style={{ fontSize: '12px' }}>Discard</button>
                <button className="btn btn-secondary" onClick={approveReassignment} style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px' }}>
                  <Check size={12} /> One-Click Reassign & Stabilize
                </button>
              </div>
            </div>
          )}

          {simStep === 'executing' && (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px 20px', gap: '12px' }}>
              <Loader2 size={24} className="spinner" style={{ color: 'var(--text-primary)' }} />
              <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)' }}>
                Reassigning tasks, extending timelines, clearing downstream blocks...
              </span>
            </div>
          )}

          {simStep === 'complete' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', textAlign: 'center', padding: '10px 0' }}>
              <div style={{
                width: '48px',
                height: '48px',
                borderRadius: '50%',
                backgroundColor: 'var(--bg-elevated)',
                border: '1px solid var(--border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto'
              }}>
                <ShieldCheck size={22} style={{ color: 'var(--text-primary)' }} />
              </div>

              <div>
                <h3 style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '4px' }}>
                  Silent Failure Handled
                </h3>
                <p style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: '1.5' }}>
                  The task has been successfully handed over to Divya Nair. Downstream task blocks cleared and deadlines extended.
                </p>
              </div>

              <div style={{
                backgroundColor: 'var(--bg-elevated)',
                border: '1px solid var(--border)',
                borderRadius: '8px',
                padding: '12px',
                textAlign: 'left',
                fontSize: '11px',
                display: 'flex',
                flexDirection: 'column',
                gap: '4px'
              }}>
                <div style={{ color: 'var(--text-muted)', fontWeight: 600 }}>TELEMETRY TRANSFERS COMPLETED:</div>
                <div style={{ color: 'var(--text-secondary)' }}>• Reassigned "Implement UPK JWT token resets" to Divya Nair (u8)</div>
                <div style={{ color: 'var(--text-secondary)' }}>• Extended task due date to 2026-07-04</div>
                <div style={{ color: 'var(--text-secondary)' }}>• Registered resolved escalation "Silent Task Failure Handover"</div>
                <div style={{ color: 'var(--text-secondary)' }}>• Dispatched push notifications to all affected project members</div>
              </div>

              <button className="btn" onClick={() => setSimStep('idle')} style={{ fontSize: '12px', marginTop: '6px' }}>
                Test Another Failure Scan
              </button>
            </div>
          )}

        </div>
      </div>
    </div>
  );
}
