import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { 
  GitMerge, AlertTriangle, ShieldCheck, Cpu, Play, Check, 
  Users, Calendar, TrendingUp, Sparkles, ArrowRight, Loader2,
  FileText, CheckCircle2, ChevronRight, Zap, BellRing, Send, User, AlertCircle
} from 'lucide-react';
import { useToast } from '../components/Toast';
import { SpotlightCard } from '../components/ui/spotlight';
import { ShimmerButton } from '../components/ui/shimmer-button';

export default function Dependencies() {
  const { state, dispatch } = useApp();
  const { showToast } = useToast();
  const { dependencies, tasks, projects, users, currentUser } = state;

  // State for Agentic AI Simulation
  const [simStep, setSimStep] = useState('idle'); // idle -> running_agents -> brief_ready -> executing -> completed
  const [agentLogs, setAgentLogs] = useState([]);
  const [currentAgent, setCurrentAgent] = useState('');

  // State for notifying blocker custom message
  const [notifyingDepId, setNotifyingDepId] = useState(null);
  const [customWarningMsg, setCustomWarningMsg] = useState('');

  const isManagerOrPMO = currentUser?.role === 'Manager' || currentUser?.role === 'PMO';

  // Calculate delay in days between deadline and current system date (2026-06-28)
  const calculateDelayDays = (deadlineStr) => {
    const today = new Date('2026-06-28');
    const deadline = new Date(deadlineStr);
    const timeDiff = today.getTime() - deadline.getTime();
    const daysDiff = Math.ceil(timeDiff / (1000 * 3600 * 24));
    return daysDiff > 0 ? daysDiff : 0;
  };

  const getTaskDetails = (taskId) => {
    const task = tasks.find(t => t.id === taskId);
    if (!task) return null;
    const project = projects.find(p => p.id === task.projectId);
    const assignee = users.find(u => u.id === task.assigneeId);
    return { ...task, project, assignee };
  };

  const activeCount = dependencies.filter(d => d.status === 'Active').length;
  const criticalCount = dependencies.filter(d => d.impact === 'Critical' && d.status === 'Active').length;

  // Run the Agentic AI simulation
  const startSimulation = () => {
    setSimStep('running_agents');
    setAgentLogs([]);
    
    const logs = [
      { agent: 'Dependency Agent', text: 'Detecting event: API Integration task marked delayed by 5 days.' },
      { agent: 'Dependency Agent', text: 'Traced impact graph: 7 downstream tasks affected (Frontend Integration, QA Testing, Load Testing, Security Auditing, UAT, Staging, Rollout).' },
      { agent: 'Dependency Agent', text: 'Milestone slip projection: 8 days delay.' },
      { agent: 'Resource Agent', text: 'Scanning developer schedules... Found Divya Nair completed sprint 3 days early.' },
      { agent: 'Resource Agent', text: 'Calculated Divya Nair available capacity: 6 days.' },
      { agent: 'Planning Agent', text: 'Modeling recovery scenario: Reassigning 4 low-complexity API endpoints to Divya Nair.' },
      { agent: 'Planning Agent', text: 'Keeping original lead developer (Pratik Deshmukh) on core cryptographic architecture.' },
      { agent: 'Planning Agent', text: 'Scenario validated: Net milestone delay reduced from 8 days to 2 days.' }
    ];

    let i = 0;
    const interval = setInterval(() => {
      if (i < logs.length && logs[i]) {
        setCurrentAgent(logs[i].agent);
        setAgentLogs(prev => [...prev, logs[i]]);
        i++;
      } else {
        clearInterval(interval);
        setSimStep('brief_ready');
      }
    }, 900);
  };

  const approveRecovery = () => {
    setSimStep('executing');

    setTimeout(() => {
      const timestamp = new Date().toISOString();

      dispatch({
        type: 'UPDATE_TASK',
        payload: {
          id: 't3',
          assigneeId: 'u8', // Divya Nair
          estimatedHours: 20,
          deadline: '2026-06-24'
        }
      });

      dispatch({
        type: 'ADD_NOTIFICATION',
        payload: {
          type: 'task_update',
          priority: 'High',
          title: '⚡ Autonomous Recovery Action Executed',
          message: 'AI Planning Agent reassigned 4 API tasks to Divya Nair. Project milestone delay reduced from 8 days to 2.',
          timestamp,
          read: false,
          navigateTo: '/dependencies'
        }
      });

      dispatch({
        type: 'ADD_AUDIT_LOG',
        payload: {
          action: 'AUTONOMOUS_RECOVERY',
          details: 'Orchestrator routed 4 API tasks from Pratik Deshmukh to Divya Nair. Milestone slip mitigated from 8 days to 2.',
          targetEntity: 'Task / Dependency',
        }
      });

      dispatch({
        type: 'ADD_ACTIVITY',
        payload: {
          id: `act_rec_${Date.now()}`,
          type: 'system',
          userName: 'AI Planning Agent',
          action: 'executed recovery scenario for API delay mitigation',
          timestamp,
          priority: 'High'
        }
      });

      setSimStep('completed');
      showToast('Autonomous recovery plan executed. Timelines updated.', 'success');
    }, 1500);
  };

  const resetSimulation = () => {
    setSimStep('idle');
    setAgentLogs([]);
    setCurrentAgent('');
  };

  // Trigger manual nudge/warning notification to the blocker
  const handleNotifyBlocker = (dep, fromTask, toTask, delayDays) => {
    const defaultMsg = `You are late by ${delayDays} days on "${fromTask.title}". This is holding up "${toTask.title}" assigned to ${toTask.assignee?.name || 'team members'}, preventing it from starting on time. Please prioritize and complete this work immediately.`;
    setNotifyingDepId(dep.id);
    setCustomWarningMsg(defaultMsg);
  };

  const submitNotifyBlocker = (dep, fromTask, toTask) => {
    if (!customWarningMsg.trim()) return;

    const timestamp = new Date().toISOString();

    // Send notification to the blocker (fromTask.assigneeId)
    dispatch({
      type: 'ADD_NOTIFICATION',
      payload: {
        type: 'escalation',
        title: '⚠️ Critical Dependency Delay Warning',
        message: customWarningMsg.trim(),
        timestamp,
        priority: 'Critical',
        read: false,
        recipientId: fromTask.assigneeId,
        senderId: currentUser.id,
        senderName: currentUser.name,
        navigateTo: '/dependencies'
      }
    });

    // Log into audit trail
    dispatch({
      type: 'ADD_AUDIT_LOG',
      payload: {
        action: 'DEPENDENCY_NUDGE',
        details: `${currentUser.name} (${currentUser.role}) issued delay reminder to ${fromTask.assignee?.name}: "${fromTask.title}" blocks "${toTask.title}".`,
        targetEntity: 'User Notification',
      }
    });

    showToast(`Delay notification successfully dispatched to ${fromTask.assignee?.name}`, 'success');
    setNotifyingDepId(null);
    setCustomWarningMsg('');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      
      {/* Page Header */}
      <div>
        <h1 style={{ fontSize: '20px', fontWeight: 700, letterSpacing: '-0.02em' }}>Dependency Matrix</h1>
        <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: '4px' }}>
          Monitor inter-task schedules, clarify delay impacts, and nudge blockers to keep the timeline on track.
        </p>
      </div>

      {/* Metrics Row */}
      <div className="grid-3">
        <SpotlightCard className="metric-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-label">Total Dependencies</span>
            <GitMerge size={16} style={{ color: 'var(--brand-primary)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
            <span className="metric-value">{dependencies.length}</span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>links tracked</span>
          </div>
          <div className="metric-progress-track">
            <div className="metric-progress-fill" style={{ width: `${Math.min(100, dependencies.length * 20)}%`, background: 'var(--brand-primary)' }} />
          </div>
        </SpotlightCard>

        <SpotlightCard className="metric-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-label">Active Blockers</span>
            <AlertTriangle size={16} style={{ color: activeCount > 0 ? 'var(--danger)' : 'var(--text-muted)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
            <span className="metric-value" style={{ color: activeCount > 0 ? 'var(--danger)' : 'inherit' }}>
              {activeCount}
            </span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              {activeCount > 0 ? 'impediments' : 'all clear'}
            </span>
          </div>
          <div className="metric-progress-track">
            <div className="metric-progress-fill" style={{ width: `${Math.min(100, activeCount * 33)}%`, background: activeCount > 0 ? 'var(--danger)' : 'var(--success)' }} />
          </div>
        </SpotlightCard>

        <SpotlightCard className="metric-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-label">Critical Path Risks</span>
            <Zap size={16} style={{ color: criticalCount > 0 ? 'var(--warning)' : 'var(--text-muted)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
            <span className="metric-value" style={{ color: criticalCount > 0 ? 'var(--warning)' : 'inherit' }}>
              {criticalCount}
            </span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              {criticalCount > 0 ? 'schedule threats' : 'stable'}
            </span>
          </div>
          <div className="metric-progress-track">
            <div className="metric-progress-fill" style={{ width: `${Math.min(100, criticalCount * 33)}%`, background: criticalCount > 0 ? 'var(--warning)' : 'var(--success)' }} />
          </div>
        </SpotlightCard>
      </div>

      {/* Main Grid: Live Matrix + Autonomous AI Recovery Simulator */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '20px', alignItems: 'start' }}>
        
        {/* Left Side: Live Dependency List with Delay Tracking */}
        <div className="card" style={{ padding: '22px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
            <GitMerge size={16} style={{ color: 'var(--text-primary)' }} />
            <h2 style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)' }}>Live Dependency Map</h2>
          </div>
          
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {dependencies.map(dep => {
              const fromTask = getTaskDetails(dep.fromTaskId);
              const toTask = getTaskDetails(dep.toTaskId);
              if (!fromTask || !toTask) return null;

              const isCompleted = fromTask.status === 'Completed';
              const delayDays = isCompleted ? 0 : calculateDelayDays(fromTask.deadline);
              const isDelayed = delayDays > 0;

              return (
                <div key={dep.id} style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '12px',
                  padding: '16px',
                  borderRadius: '10px',
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border)',
                  borderLeft: `4px solid ${isDelayed ? '#71717a' : '#3f3f46'}`
                }}>
                  {/* Relation Header */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>
                      <span>ID: {dep.id.toUpperCase()}</span>
                      <span>•</span>
                      <span>{dep.type}</span>
                    </div>
                    <span style={{
                      fontSize: '10px',
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: '4px',
                      backgroundColor: 'var(--bg-elevated)',
                      color: 'var(--text-primary)',
                      border: '1px solid var(--border)'
                    }}>
                      {dep.impact.toUpperCase()}
                    </span>
                  </div>

                  {/* Visual Dependency Flow Diagram */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 0', borderBottom: '1px solid var(--border)', borderTop: '1px solid var(--border)' }}>
                    {/* Prerequisite Node */}
                    <div style={{ flex: 1, padding: '8px 12px', borderRadius: '6px', backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
                      <div style={{ fontSize: '9px', color: 'var(--text-muted)', fontWeight: 600 }}>PREREQUISITE TASK</div>
                      <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)', textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>
                        {fromTask.title}
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '4px', fontSize: '10px' }}>
                        <span style={{ color: 'var(--text-secondary)' }}>👤 {fromTask.assignee?.name || 'Unassigned'}</span>
                        <span style={{ color: isDelayed ? 'var(--text-primary)' : 'var(--text-muted)', fontWeight: isDelayed ? 600 : 400 }}>📅 Due: {fromTask.deadline}</span>
                      </div>
                    </div>

                    <ArrowRight size={16} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />

                    {/* Blocked Node */}
                    <div style={{ flex: 1, padding: '8px 12px', borderRadius: '6px', backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border)' }}>
                      <div style={{ fontSize: '9px', color: 'var(--text-muted)', fontWeight: 600 }}>BLOCKED TASK</div>
                      <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)', textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>
                        {toTask.title}
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '4px', fontSize: '10px' }}>
                        <span style={{ color: 'var(--text-secondary)' }}>👤 {toTask.assignee?.name || 'Unassigned'}</span>
                        <span style={{ color: 'var(--text-muted)' }}>Status: {toTask.status}</span>
                      </div>
                    </div>
                  </div>

                  {/* Delay Breakdown Clarification Alert */}
                  {isDelayed ? (
                    <div style={{
                      backgroundColor: 'var(--bg-card)',
                      border: '1px solid var(--border)',
                      borderRadius: '6px',
                      padding: '10px 12px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '6px'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <AlertCircle size={14} style={{ color: 'var(--danger)', flexShrink: 0 }} />
                        <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)' }}>
                          Delay Impact: Delayed by {delayDays} days
                        </span>
                      </div>
                      <p style={{ fontSize: '11px', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.5 }}>
                        <strong>{fromTask.assignee?.name}</strong> is late completing <strong>"{fromTask.title}"</strong>. Because <strong>"{toTask.title}"</strong> is dependent on it, <strong>{toTask.assignee?.name}</strong> is blocked from starting on schedule.
                      </p>

                      {/* PM/Manager Action: Nudge Blocker */}
                      {isManagerOrPMO && (
                        <div style={{ marginTop: '4px', borderTop: '1px solid var(--border)', paddingTop: '8px' }}>
                          {notifyingDepId === dep.id ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                              <textarea
                                value={customWarningMsg}
                                onChange={(e) => setCustomWarningMsg(e.target.value)}
                                rows={3}
                                style={{
                                  width: '100%',
                                  padding: '8px',
                                  fontSize: '11px',
                                  borderRadius: '6px',
                                  backgroundColor: 'var(--bg-surface)',
                                  border: '1px solid var(--border)',
                                  color: 'var(--text-primary)',
                                  resize: 'vertical',
                                  fontFamily: 'inherit',
                                  outline: 'none'
                                }}
                              />
                              <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end' }}>
                                <button className="btn" style={{ fontSize: '10px', padding: '4px 8px' }} onClick={() => setNotifyingDepId(null)}>Cancel</button>
                                <button className="btn btn-primary" style={{ fontSize: '10px', padding: '4px 8px', display: 'flex', alignItems: 'center', gap: '4px' }} onClick={() => submitNotifyBlocker(dep, fromTask, toTask)}>
                                  <Send size={10} /> Send Alert
                                </button>
                              </div>
                            </div>
                          ) : (
                            <button
                              className="btn btn-secondary"
                              style={{
                                fontSize: '10.5px',
                                padding: '4px 10px',
                                border: '1px solid var(--border)',
                                backgroundColor: 'var(--bg-elevated)',
                                color: 'var(--text-primary)',
                                display: 'flex',
                                alignItems: 'center',
                                gap: '6px'
                              }}
                              onClick={() => handleNotifyBlocker(dep, fromTask, toTask, delayDays)}
                            >
                              <BellRing size={12} /> Notify Blocker to Complete Work
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: '#a1a1aa' }}>
                      <ShieldCheck size={14} />
                      <span>Dependency schedule is on track. Prerequisite is not delayed.</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Side: Autonomous Recovery Simulation Center */}
        <SpotlightCard className="card" style={{ padding: '22px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '14px' }}>
            <Cpu size={16} style={{ color: 'var(--brand-primary)' }} />
            <h2 style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)' }}>Agentic AI Recovery Simulator</h2>
          </div>

          {simStep === 'idle' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <p style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: '1.6' }}>
                Simulate how the platform's multi-agent orchestrator autonomously intercepts project delays, maps dependencies, and drafts mitigation plans.
              </p>
              <div style={{
                padding: '12px',
                borderRadius: '8px',
                backgroundColor: 'var(--bg-elevated)',
                border: '1px solid var(--border)'
              }}>
                <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '4px' }}>Trigger Scenario</div>
                <div style={{ fontSize: '11px', color: 'var(--text-secondary)', lineHeight: '1.5' }}>
                  A backend developer reports that the <strong>API Integration task</strong> is delayed by <strong>5 days</strong> due to scoping changes.
                </div>
              </div>
              <ShimmerButton onClick={startSimulation} className="w-full py-2.5 text-xs font-semibold gap-2">
                <Play size={13} fill="currentColor" /> Trigger Delay Scenario
              </ShimmerButton>
            </div>
          )}

          {simStep === 'running_agents' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <Loader2 size={16} className="spinner" style={{ animation: 'spin 1s linear infinite', color: 'var(--brand-primary)' }} />
                <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>
                  Multi-Agent Orchestrator Routing: <span style={{ color: 'var(--brand-primary)' }}>{currentAgent}</span>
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
                {agentLogs.map((log, idx) => {
                  if (!log) return null;
                  return (
                    <div key={idx} style={{ color: 'var(--text-secondary)', lineHeight: '1.4' }}>
                      <strong style={{ color: 'var(--brand-primary)' }}>[{log.agent}]</strong> {log.text}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {simStep === 'brief_ready' && (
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
                <Sparkles size={14} style={{ color: 'var(--accent)' }} />
                <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)' }}>AI Structured Mitigation Brief Ready</span>
              </div>

              {/* Mitigation Brief Card */}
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
                  <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)' }}>Impact & Mitigation Plan</div>
                  <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>GENERATED BY MULTI-AGENT SWARM</div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '12px' }}>
                  <div>
                    <span style={{ color: 'var(--text-muted)' }}>Event Impact:</span>
                    <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                      ⚠️ 7 downstream tasks blocked. Project milestone slips 8 days.
                    </div>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-muted)' }}>Resource Roster Scan:</span>
                    <div style={{ fontWeight: 600, color: 'var(--text-primary)', marginTop: '2px' }}>
                      🔍 Divya Nair finished sprint early (has 6 days free capacity).
                    </div>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-muted)' }}>Planning Recommendation:</span>
                    <div style={{ color: 'var(--text-primary)', marginTop: '2px', lineHeight: '1.4' }}>
                      Reassign <strong>4 API endpoint tasks</strong> to Divya. Keep original lead on cryptography.
                    </div>
                  </div>
                  <div style={{
                    padding: '8px',
                    borderRadius: '6px',
                    backgroundColor: 'var(--bg-card)',
                    border: '1px dashed var(--border)',
                    fontWeight: 700,
                    textAlign: 'center',
                    color: 'var(--accent)',
                    marginTop: '4px'
                  }}>
                    Calculated Delay Mitigation: 8 Days ➔ 2 Days
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end' }}>
                <button className="btn" onClick={resetSimulation} style={{ fontSize: '12px' }}>Discard</button>
                <ShimmerButton onClick={approveRecovery} className="px-3.5 py-1.5 text-xs font-semibold gap-1.5">
                  <Check size={12} /> One-Click Approve & Execute
                </ShimmerButton>
              </div>
            </div>
          )}

          {simStep === 'executing' && (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px 20px', gap: '12px' }}>
              <Loader2 size={24} className="spinner" style={{ animation: 'spin 1s linear infinite', color: 'var(--text-primary)' }} />
              <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-secondary)' }}>
                Updating 7 affected tasks, reassigning backends, notifying team...
              </span>
            </div>
          )}

          {simStep === 'completed' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', textAlign: 'center', padding: '10px 0' }}>
              <div style={{
                width: '48px',
                height: '48px',
                borderRadius: '50%',
                backgroundColor: 'var(--bg-card)',
                border: '1px solid var(--border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto'
              }}>
                <CheckCircle2 size={22} style={{ color: 'var(--accent)' }} />
              </div>

              <div>
                <h3 style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '4px' }}>
                  Swarm Recovery Completed
                </h3>
                <p style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: '1.5' }}>
                  The recovery scenario was successfully committed to the database. Task lists updated, team members notified, and leadership forecast revised.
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
                <div style={{ color: 'var(--text-muted)', fontWeight: 600 }}>COMPLETED ACTIONS:</div>
                <div style={{ color: 'var(--text-secondary)' }}>• Reassigned 4 tasks to Divya Nair (u8)</div>
                <div style={{ color: 'var(--text-secondary)' }}>• Recalculated milestones for 7 downstream blockages</div>
                <div style={{ color: 'var(--text-secondary)' }}>• Logged audit trail entry AUTONOMOUS_RECOVERY</div>
                <div style={{ color: 'var(--text-secondary)' }}>• Pushed live telemetry notification to PMO chat feed</div>
              </div>

              <button className="btn" onClick={resetSimulation} style={{ fontSize: '12px', marginTop: '6px' }}>
                Run Another Test
              </button>
            </div>
          )}

        </SpotlightCard>
      </div>
    </div>
  );
}
