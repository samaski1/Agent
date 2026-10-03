import React, { useState, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { useToast } from '../components/Toast';
import { scanForSilentFailures, getMonitorSummary } from '../utils/silentMonitor';
import {
  Eye, Scan, AlertTriangle, Activity, Clock, CheckCircle,
  ChevronDown, ChevronRight, Zap, ArrowRight, RefreshCw,
  AlertOctagon, Radio, ShieldAlert
} from 'lucide-react';
import { SpotlightCard } from '../components/ui/spotlight';

const SCAN_LOGS = [
  'Loading active task telemetry signals...',
  'Analyzing activity feed for silence patterns...',
  'Calculating deadline breach coefficients...',
  'Scoring effort overrun deviations...',
  'Detecting zero-progress anomalies...',
  'Classifying tasks into risk tiers...',
  'Generating escalation advisories...'
];

const CLASSIFICATION_CONFIG = {
  'Critical Stall': {
    emoji: '🔴',
    border: 'rgba(239, 68, 68, 0.4)',
    text: '#f87171',
    bg: 'rgba(239, 68, 68, 0.08)',
    scoreColor: '#f87171'
  },
  'Silent Failure': {
    emoji: '🟡',
    border: 'rgba(234, 179, 8, 0.4)',
    text: '#fbbf24',
    bg: 'rgba(234, 179, 8, 0.08)',
    scoreColor: '#fbbf24'
  },
  'At Risk': {
    emoji: '🟢',
    border: 'var(--brand-border)',
    text: 'var(--brand-primary)',
    bg: 'var(--brand-dim)',
    scoreColor: 'var(--brand-primary)'
  }
};

export default function SilentMonitor() {
  const { state, dispatch } = useApp();
  const { tasks, activityFeed, users, projects, currentUser } = state;
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [isScanning, setIsScanning] = useState(false);
  const [scanComplete, setScanComplete] = useState(false);
  const [alerts, setAlerts] = useState([]);
  const [expandedId, setExpandedId] = useState(null);
  const [lastScanTime, setLastScanTime] = useState(null);
  const [escalatedIds, setEscalatedIds] = useState(new Set());
  const [scanLogVisible, setScanLogVisible] = useState([]);

  const summary = useMemo(() => getMonitorSummary(alerts), [alerts]);

  const runScan = useCallback(() => {
    setIsScanning(true);
    setScanComplete(false);
    setAlerts([]);
    setScanLogVisible([]);
    setExpandedId(null);

    // Animate logs one by one
    SCAN_LOGS.forEach((log, i) => {
      setTimeout(() => {
        setScanLogVisible(prev => [...prev, log]);
      }, i * 280);
    });

    // Complete scan after all logs
    setTimeout(() => {
      const flagged = scanForSilentFailures(tasks, activityFeed, users);
      setAlerts(flagged);
      setLastScanTime(new Date().toISOString());
      setScanComplete(true);
      setIsScanning(false);
      dispatch({ type: 'SET_MONITOR_ALERTS', payload: flagged });

      if (flagged.length === 0) {
        showToast('All tasks healthy — no silent failures detected.', 'success');
      } else {
        const critical = flagged.filter(f => f.classification === 'Critical Stall').length;
        showToast(
          `Scan complete: ${flagged.length} task${flagged.length !== 1 ? 's' : ''} flagged${critical > 0 ? ` (${critical} critical)` : ''}.`,
          'warning'
        );
      }
    }, SCAN_LOGS.length * 280 + 600);
  }, [tasks, activityFeed, users, dispatch, showToast]);

  const handleAutoEscalate = useCallback((alert) => {
    const { task, assignee, classification, riskScore, reasons } = alert;

    dispatch({
      type: 'ADD_ESCALATION',
      payload: {
        id: `esc_monitor_${Date.now()}`,
        projectId: task.projectId,
        title: `[AI Monitor] ${classification}: "${task.title}"`,
        detail: `AI Silent Monitor flagged this task as a ${classification} with Risk Score ${riskScore}/100.\n\nDetection signals:\n${reasons.map(r => `• ${r}`).join('\n')}\n\nAssignee: ${assignee?.name || 'Unknown'}.`,
        level: 'PMO',
        status: 'Open',
        raisedById: currentUser?.id || 'u1',
        assignedToId: 'u1',
        priority: riskScore >= 85 ? 'Critical' : 'High',
        raisedDate: new Date().toISOString().split('T')[0],
        dueDate: new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
      }
    });

    dispatch({
      type: 'ADD_NOTIFICATION',
      payload: {
        id: `notif_monitor_${Date.now()}`,
        type: 'escalation',
        title: `AI Monitor: ${classification} Auto-Escalated`,
        message: `Task "${task.title}" was auto-escalated by the AI Silent Monitor (Risk Score: ${riskScore}/100).`,
        timestamp: new Date().toISOString(),
        priority: riskScore >= 85 ? 'Critical' : 'High',
        read: false,
        navigateTo: '/escalations'
      }
    });

    dispatch({
      type: 'ADD_AUDIT_LOG',
      payload: {
        action: 'AI_MONITOR_ESCALATE',
        details: `AI Silent Monitor auto-escalated "${task.title}" — Risk Score: ${riskScore}/100, Classification: ${classification}`,
        targetEntity: 'Task / Escalation'
      }
    });

    setEscalatedIds(prev => new Set([...prev, task.id]));
    showToast(`Escalation raised for "${task.title.substring(0, 30)}..."`, 'success');
  }, [currentUser, dispatch, showToast]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>

      {/* ── Header ─────────────────────────────────────────────────────────── */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '6px' }}>
            <div style={{
              width: '34px', height: '34px', borderRadius: '10px',
              backgroundColor: 'var(--brand-dim)',
              border: '1px solid var(--brand-border)',
              display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0
            }}>
              <Eye size={17} style={{ color: 'var(--brand-primary)' }} />
            </div>
            <h1 style={{ fontSize: '20px', fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--text-primary)' }}>
               AI Silent Task Failure Monitor
            </h1>
          </div>
          <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginLeft: '44px' }}>
            Autonomously detects stagnant and failing tasks using behavioral telemetry — no external tools required.
          </p>
        </div>
        <button
          onClick={runScan}
          disabled={isScanning}
          style={{
            display: 'flex', alignItems: 'center', gap: '8px',
            padding: '10px 20px', borderRadius: '8px',
            border: 'none',
            cursor: isScanning ? 'not-allowed' : 'pointer',
            backgroundColor: isScanning ? 'var(--bg-elevated)' : 'var(--brand-primary)',
            color: isScanning ? 'var(--text-muted)' : '#051b0b',
            fontSize: '13px', fontWeight: 600, flexShrink: 0,
            opacity: isScanning ? 0.8 : 1,
            transition: 'all 0.2s'
          }}
        >
          {isScanning
            ? <><RefreshCw size={14} style={{ animation: 'spin 1s linear infinite' }} /> Scanning...</>
            : <><Scan size={14} /> Run AI Scan</>
          }
        </button>
      </div>

      {/* ── Scanning Animation Panel ────────────────────────────────────────── */}
      {isScanning && (
        <div style={{
          backgroundColor: 'var(--bg-surface)',
          border: '1px solid var(--brand-border)',
          borderRadius: '12px', padding: '22px',
          display: 'flex', flexDirection: 'column', gap: '14px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Radio size={14} style={{ color: 'var(--brand-primary)' }} />
            <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>
              AI Monitor scanning workspace telemetry...
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '7px' }}>
            {scanLogVisible.map((log, i) => (
              <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)' }}>
                <div style={{ width: '5px', height: '5px', borderRadius: '50%', backgroundColor: 'var(--brand-primary)', flexShrink: 0 }} />
                {log}
              </div>
            ))}
          </div>

          <div style={{ height: '3px', backgroundColor: 'var(--border)', borderRadius: '2px', overflow: 'hidden' }}>
            <div style={{
              height: '100%',
              width: `${(scanLogVisible.length / SCAN_LOGS.length) * 100}%`,
              backgroundColor: 'var(--brand-primary)',
              borderRadius: '2px',
              transition: 'width 0.3s ease'
            }} />
          </div>
        </div>
      )}

      {/* ── Post-Scan Summary Cards ─────────────────────────────────────────── */}
      {scanComplete && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '14px' }}>
            {[
              { label: 'Total Flagged', value: summary.total, color: 'var(--brand-primary)', icon: Activity, subtext: 'telemetry anomalies' },
              { label: 'Critical Stalls', value: summary.criticalStalls, color: summary.criticalStalls > 0 ? 'var(--danger)' : 'var(--text-muted)', icon: AlertOctagon, subtext: 'immediate intervention' },
              { label: 'Silent Failures', value: summary.silentFailures, color: summary.silentFailures > 0 ? 'var(--warning)' : 'var(--text-muted)', icon: AlertTriangle, subtext: 'dormant progress risks' },
              { label: 'At Risk', value: summary.atRisk, color: summary.atRisk > 0 ? 'var(--info)' : 'var(--text-muted)', icon: Clock, subtext: 'approaching deadline' }
            ].map(({ label, value, color, icon: Icon, subtext }) => (
              <SpotlightCard key={label} className="metric-card">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span className="metric-label">{label}</span>
                  <Icon size={16} style={{ color }} />
                </div>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
                  <span className="metric-value" style={{ color }}>{value}</span>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{subtext}</span>
                </div>
                <div className="metric-progress-track">
                  <div className="metric-progress-fill" style={{ 
                    width: `${summary.total > 0 ? Math.min(100, Math.round((value / summary.total) * 100)) : 0}%`, 
                    background: color 
                  }} />
                </div>
              </SpotlightCard>
            ))}
          </div>

          {/* ── Alert List ─────────────────────────────────────────────────── */}
          {alerts.length === 0 ? (
            <div style={{
              backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border)',
              borderRadius: '12px', padding: '48px',
              display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '14px'
            }}>
              <CheckCircle size={36} style={{ color: 'var(--success)' }} />
              <span style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-primary)' }}>All tasks are healthy</span>
              <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                No silent failures, stalls, or at-risk tasks detected.
              </span>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)' }}>
                  Flagged Tasks ({alerts.length})
                </h2>
                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                  Sorted by risk score · Scanned {new Date(lastScanTime).toLocaleString('en-IN')}
                </span>
              </div>

              {alerts.map((alert, alertIndex) => {
                const { task, assignee, riskScore, classification, daysSinceActivity, daysOverdue, reasons, suggestedActions } = alert;
                const config = CLASSIFICATION_CONFIG[classification];
                const isExpanded = expandedId === task.id;
                const isEscalated = escalatedIds.has(task.id);
                const project = projects.find(p => p.id === task.projectId);

                return (
                  <div
                    key={task.id}
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      border: `1px solid ${config.border}`,
                      borderRadius: '10px', overflow: 'hidden',
                      transition: 'box-shadow 0.2s'
                    }}
                  >
                    {/* Main Row */}
                    <div
                      onClick={() => setExpandedId(isExpanded ? null : task.id)}
                      style={{
                        padding: '14px 16px', cursor: 'pointer',
                        display: 'flex', gap: '16px', alignItems: 'center'
                      }}
                    >
                      {/* Risk Score */}
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', minWidth: '48px' }}>
                        <span style={{ fontSize: '22px', fontWeight: 800, color: config.scoreColor, lineHeight: 1 }}>
                          {riskScore}
                        </span>
                        <div style={{ width: '48px', height: '4px', backgroundColor: 'var(--border)', borderRadius: '2px' }}>
                          <div style={{
                            width: `${riskScore}%`, height: '100%',
                            backgroundColor: config.scoreColor, borderRadius: '2px',
                            transition: 'width 0.6s ease'
                          }} />
                        </div>
                        <span style={{ fontSize: '9px', color: 'var(--text-muted)', letterSpacing: '0.05em' }}>RISK</span>
                      </div>

                      {/* Badge */}
                      <div style={{
                        padding: '4px 10px', borderRadius: '6px',
                        backgroundColor: config.bg, border: `1px solid ${config.border}`,
                        fontSize: '10px', fontWeight: 700, color: config.text,
                        whiteSpace: 'nowrap', minWidth: '120px', textAlign: 'center'
                      }}>
                        {config.emoji} {classification}
                      </div>

                      {/* Task info */}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                          {/* Short project-specific task ID e.g. UPK-03 */}
                          <span style={{
                            fontSize: '10px', fontWeight: 700, fontFamily: 'var(--font-mono)',
                            color: 'var(--text-primary)',
                            backgroundColor: 'var(--bg-elevated)',
                            border: '1px solid var(--border)',
                            padding: '2px 6px', borderRadius: '4px', whiteSpace: 'nowrap', flexShrink: 0
                          }}>
                            {project?.code?.replace('IND-', '') || 'TSK'}-{String(alertIndex + 1).padStart(2, '0')}
                          </span>
                          {/* Truncated title */}
                          <span style={{
                            fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)',
                            whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'
                          }}>
                            {task.title}
                          </span>
                        </div>
                        <div style={{ display: 'flex', gap: '8px', fontSize: '11px', color: 'var(--text-muted)', flexWrap: 'wrap' }}>
                          <span style={{
                            color: task.status === 'Blocked' ? 'var(--danger)' : task.status === 'In Progress' ? 'var(--brand-primary)' : 'var(--text-muted)'
                          }}>{task.status}</span>
                          <span>·</span>
                          <span>{task.progress}% done</span>
                          {daysOverdue > 0 && (
                            <><span>·</span><span style={{ color: 'var(--danger)', fontWeight: 600 }}>{daysOverdue}d overdue</span></>
                          )}
                        </div>
                      </div>

                      {/* Assignee */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: '120px' }}>
                        <div className="avatar" style={{ width: '28px', height: '28px', fontSize: '10px', flexShrink: 0 }}>
                          {assignee?.avatar || '?'}
                        </div>
                        <div>
                          <div style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-primary)', lineHeight: 1.3 }}>
                            {assignee?.name?.split(' ')[0] || 'Unknown'}
                          </div>
                          <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                            {daysSinceActivity >= 999 ? 'No activity' : `${daysSinceActivity}d silent`}
                          </div>
                        </div>
                      </div>

                      {/* Actions */}
                      <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexShrink: 0 }}>
                        {isEscalated ? (
                          <span style={{ fontSize: '11px', color: 'var(--success)', display: 'flex', alignItems: 'center', gap: '4px', fontWeight: 600 }}>
                            <CheckCircle size={11} /> Escalated
                          </span>
                        ) : (
                          <button
                            onClick={(e) => { e.stopPropagation(); handleAutoEscalate(alert); }}
                            style={{
                              display: 'flex', alignItems: 'center', gap: '5px',
                              padding: '5px 10px', borderRadius: '6px', cursor: 'pointer',
                              backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)',
                              color: 'var(--text-primary)', fontSize: '11px', fontWeight: 600, whiteSpace: 'nowrap'
                            }}
                          >
                            <Zap size={10} style={{ color: 'var(--brand-primary)' }} /> Auto-Escalate
                          </button>
                        )}
                        {isExpanded
                          ? <ChevronDown size={14} style={{ color: 'var(--text-muted)' }} />
                          : <ChevronRight size={14} style={{ color: 'var(--text-muted)' }} />
                        }
                      </div>
                    </div>

                    {/* Expanded Detail Panel */}
                    {isExpanded && (
                      <div style={{
                        padding: '16px 20px',
                        borderTop: `1px solid ${config.border}`,
                        backgroundColor: config.bg,
                        display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px'
                      }}>
                        {/* Reasons */}
                        <div>
                          <span style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.07em', display: 'block', marginBottom: '10px' }}>
                            Detection Signals
                          </span>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            {reasons.map((r, i) => (
                              <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '12px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                                <AlertTriangle size={11} style={{ color: config.text, marginTop: '3px', flexShrink: 0 }} />
                                {r}
                              </div>
                            ))}
                          </div>
                        </div>

                        {/* Actions */}
                        <div>
                          <span style={{ fontSize: '10px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.07em', display: 'block', marginBottom: '10px' }}>
                            Suggested Actions
                          </span>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            {suggestedActions.map((a, i) => (
                              <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '12px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                                <ArrowRight size={11} style={{ color: 'var(--brand-primary)', marginTop: '3px', flexShrink: 0 }} />
                                {a}
                              </div>
                            ))}
                          </div>
                          <button
                            onClick={() => navigate('/tasks')}
                            style={{
                              marginTop: '14px', display: 'flex', alignItems: 'center', gap: '6px',
                              fontSize: '11px', color: 'var(--brand-primary)', background: 'none',
                              border: 'none', cursor: 'pointer', padding: 0, fontWeight: 600
                            }}
                          >
                            View Task in Kanban <ArrowRight size={11} />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* ── Pre-Scan Empty State ─────────────────────────────────────────────── */}
      {!scanComplete && !isScanning && (
        <div style={{
          backgroundColor: 'var(--bg-surface)', border: '1px dashed var(--border)',
          borderRadius: '14px', padding: '56px 40px',
          display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '20px'
        }}>
          <div style={{
            width: '60px', height: '60px', borderRadius: '18px',
            backgroundColor: 'var(--brand-dim)',
            border: '1px solid var(--brand-border)',
            display: 'flex', alignItems: 'center', justifyContent: 'center'
          }}>
            <Eye size={26} style={{ color: 'var(--brand-primary)' }} />
          </div>

          <div style={{ textAlign: 'center' }}>
            <p style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '8px' }}>
              Monitor Not Yet Activated
            </p>
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)', maxWidth: '400px', lineHeight: 1.6 }}>
              Click <strong>Run AI Scan</strong> to activate. The engine will analyze all active tasks for signs of stagnation, silence, and failure using your own workspace data.
            </p>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '12px', maxWidth: '440px', width: '100%' }}>
            {[
              { icon: '📊', label: 'Progress Stagnation', desc: 'No % change detected' },
              { icon: '🔇', label: 'Activity Feed Silence', desc: 'No feed updates in 3+ days' },
              { icon: '📅', label: 'Deadline Breach', desc: 'Past due with no completion' },
              { icon: '⏱️', label: 'Effort Overrun', desc: 'Logged hours exceed estimate' }
            ].map(({ icon, label, desc }) => (
              <div key={label} style={{
                backgroundColor: 'var(--bg-page)', border: '1px solid var(--border)',
                borderRadius: '10px', padding: '14px',
                display: 'flex', gap: '12px', alignItems: 'flex-start'
              }}>
                <span style={{ fontSize: '18px' }}>{icon}</span>
                <div>
                  <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '3px' }}>{label}</div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{desc}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
