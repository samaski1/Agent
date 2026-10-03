import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { 
  MessageSquare, Send, Calendar, User, Cpu, Play, Check, 
  Loader2, AlertTriangle, AlertOctagon, ShieldCheck, Zap, RefreshCw
} from 'lucide-react';
import { useToast } from '../components/Toast';
import { SpotlightCard } from '../components/ui/spotlight';


export default function Collaboration() {
  const { state, dispatch } = useApp();
  const { showToast } = useToast();
  const { activityFeed, currentUser, projects, tasks } = state;
  
  const [commentText, setCommentText] = useState('');
  const [selectedProject, setSelectedProject] = useState('All');

  // Universal Input Engine Continuous Ingestion State
  const [simStep, setSimStep] = useState('idle'); // idle -> parsing -> complete
  const [parsingLogs, setParsingLogs] = useState([]);
  const [autoIngestActive, setAutoIngestActive] = useState(true);
  const [lastSyncTime, setLastSyncTime] = useState(new Date().toLocaleTimeString());

  // Calculate active task dynamically based on logged in user
  const getUserActiveTask = () => {
    if (!currentUser) return null;
    let task = tasks.find(t => t.assigneeId === currentUser.id && t.status === 'In Progress');
    if (!task) {
      task = tasks.find(t => t.assigneeId === currentUser.id && t.status === 'To Do');
    }
    if (!task) {
      // Fallback to first available In Progress task, or first task overall
      task = tasks.find(t => t.status === 'In Progress') || tasks[0];
    }
    return task;
  };

  const activeTask = getUserActiveTask();

  const filteredFeed = activityFeed.filter(act => {
    if (selectedProject === 'All') return true;
    return act.projectId === selectedProject;
  });

  const handlePostComment = (e) => {
    e.preventDefault();
    if (!commentText.trim()) return;

    const newComment = {
      id: `act_${Date.now()}`,
      userId: currentUser?.id || 'u1',
      userName: currentUser?.name || 'Thrishin Anchan',
      action: 'posted comment',
      target: selectedProject !== 'All' ? projects.find(p => p.id === selectedProject)?.name || 'General' : 'General Board',
      detail: commentText,
      projectId: selectedProject !== 'All' ? selectedProject : 'p1',
      timestamp: new Date().toISOString()
    };

    dispatch({
      type: 'ADD_ACTIVITY',
      payload: newComment
    });

    dispatch({
      type: 'ADD_AUDIT_LOG',
      payload: {
        actionType: 'POST_COMMENT',
        entity: 'Activity Feed',
        detail: `Posted comment on: ${newComment.target}.`,
        ipAddress: '192.168.10.12'
      }
    });

    setCommentText('');
  };

  // Scenario 9: Ingest Teams message and automatically update tasks/escalations (user-specific)
  const runTeamsIngestionSimulation = (isBackground = false) => {
    if (!activeTask) {
      if (!isBackground) showToast('No active tasks found to simulate ingestion.', 'warning');
      return;
    }

    setSimStep('parsing');
    setParsingLogs([]);

    const logs = [
      'Universal Input Webhook received inbound telemetry stream from MS Teams channel...',
      `Natural Language Parser matched token: "${activeTask.title} is basically done"`,
      `Mapping intent to Active Task: [${activeTask.id}] "${activeTask.title}"`,
      `Updating task ${activeTask.id} state: Status ➔ Review, Progress ➔ 95%`,
      'Detecting blocking condition: "waiting on the sandbox creds from finance"',
      'Generating high-priority Escalation node assigned to PMO (Thrishin Anchan)...',
      'Broadcasting alert notifications to affected project team members...',
      'Committed change transactions to system ledger. Workspace synchronized.'
    ];

    let i = 0;
    const stepDelay = isBackground ? 350 : 500;
    const interval = setInterval(() => {
      if (i < logs.length) {
        setParsingLogs(prev => [...prev, logs[i]]);
        i++;
      } else {
        clearInterval(interval);
        
        // Committing changes to system state
        const timestamp = new Date().toISOString();
        const targetTask = activeTask || tasks[0] || { id: 't1', title: 'Payment Module Integration', projectId: 'p1', description: '' };

        // 1. Move the user-specific task to Review with 95% progress
        dispatch({
          type: 'UPDATE_TASK',
          payload: {
            id: targetTask.id,
            status: 'Review',
            progress: 95,
            description: `${targetTask.description || ''} Blocker registered: waiting on sandbox credentials from Finance.`
          }
        });

        // 2. Create new escalation block
        dispatch({
          type: 'ADD_ESCALATION',
          payload: {
            id: `esc_teams_${Date.now()}`,
            projectId: targetTask.projectId || 'p1',
            title: `Finance Sandbox Credentials Block`,
            detail: `The resets for "${targetTask.title}" are blocked pending sandbox credential disbursals from the finance group.`,
            level: 'PMO',
            status: 'Open',
            raisedById: currentUser?.id || 'u3',
            assignedToId: 'u1', // Thrishin Anchan
            priority: 'High',
            raisedDate: new Date().toISOString().split('T')[0],
            dueDate: new Date(Date.now() + 86400000 * 5).toISOString().split('T')[0]
          }
        });

        // 3. Add telemetry notification
        dispatch({
          type: 'ADD_NOTIFICATION',
          payload: {
            id: `notif_teams_${Date.now()}`,
            type: 'escalation',
            priority: 'High',
            title: '🔌 Automated Teams Chat Ingestion',
            message: `Universal Input parsed message from ${currentUser?.name || 'Developer'}: Task "${targetTask.title}" moved to Review. Sandbox Credentials escalation raised to Finance.`,
            timestamp,
            read: false,
            navigateTo: '/escalations'
          }
        });

        // 4. Log Audit Trail
        dispatch({
          type: 'ADD_AUDIT_LOG',
          payload: {
            action: 'TEAMS_CHAT_INGESTION',
            details: `Universal Input background ingestion: parsed status update and raised credentials block on task ${activeTask.id} via Teams webhook.`,
            targetEntity: 'Task / Escalation',
          }
        });

        // 5. Add to Activity Feed
        dispatch({
          type: 'ADD_ACTIVITY',
          payload: {
            id: `act_teams_${Date.now()}`,
            type: 'system',
            userName: 'Universal Input Engine',
            action: `background-parsed chat webhook on "${activeTask.title}"`,
            timestamp,
            priority: 'High'
          }
        });

        setLastSyncTime(new Date().toLocaleTimeString());
        setSimStep('complete');
        showToast(isBackground ? 'Continuous background ingestion: Telemetry ingested and synced.' : 'Teams chat telemetry manually forced and synchronized.', 'success');
      }
    }, stepDelay);
  };

  // Continuous background webhook ingestion listener
  useEffect(() => {
    if (!autoIngestActive || simStep !== 'idle') return;

    // Background webhook poller: captures live telemetry automatically after 3.5s if not yet ingested
    const backgroundTimer = setTimeout(() => {
      runTeamsIngestionSimulation(true);
    }, 3500);

    return () => clearTimeout(backgroundTimer);
  }, [autoIngestActive, simStep]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      
      {/* Page Header */}
      <div>
        <h1 style={{ fontSize: '20px', fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--text-primary)' }}>Collaboration Board</h1>
        <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: '4px' }}>
          Interact with chat telemetry webhooks, review project timelines, and post team announcements.
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '20px', alignItems: 'start' }}>
        
        {/* Left Side: Activity list */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)' }}>Live Context Streams</h2>
            <select 
              className="form-select"
              style={{ padding: '6px 12px', fontSize: '12px', backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)' }}
              value={selectedProject}
              onChange={(e) => setSelectedProject(e.target.value)}
            >
              <option value="All">All Contexts</option>
              {projects.map(p => (
                <option key={p.id} value={p.id}>{p.code}</option>
              ))}
            </select>
          </div>

          <div style={{
            border: '1px solid var(--border)',
            borderRadius: '10px',
            backgroundColor: 'var(--bg-surface)',
            padding: '20px',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px'
          }}>
            {filteredFeed.map((act) => (
              <div key={act.id} style={{
                display: 'flex',
                gap: '14px',
                borderBottom: '1px solid var(--border)',
                paddingBottom: '16px'
              }}>
                <div className="avatar" style={{ flexShrink: 0 }}>
                  {(act.userName || 'System Alert').split(' ').map(n => n[0]).join('')}
                </div>
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <div style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                    <strong style={{ color: 'var(--text-primary)' }}>{act.userName}</strong> {act.action} <span style={{ color: 'var(--text-primary)', fontWeight: 650 }}>{act.target}</span>
                  </div>
                  {act.detail && (
                    <div style={{ 
                      fontSize: '12px', 
                      color: 'var(--text-muted)',
                      backgroundColor: 'var(--bg-page)',
                      border: '1px solid var(--border)',
                      padding: '10px 14px',
                      borderRadius: '8px',
                      marginTop: '4px',
                      lineHeight: 1.5
                    }}>
                      {act.detail}
                    </div>
                  )}
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '6px', marginTop: '4px' }}>
                    <Calendar size={12} /> {new Date(act.timestamp).toLocaleString('en-IN')}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Side: Post Comment + Teams Simulator */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          
          {/* Scenario 9 Ingestion Simulator */}
          <SpotlightCard className="card" style={{ padding: '22px', border: '1px solid var(--border)', backgroundColor: 'var(--bg-card)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '8px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Cpu size={16} style={{ color: 'var(--text-primary)' }} />
                <h2 style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)' }}>Universal Input Engine (Teams Webhook)</h2>
              </div>
              <span className="badge" style={{ display: 'flex', alignItems: 'center', gap: '5px', fontSize: '10px', backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)', color: 'var(--text-primary)' }}>
                <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: 'var(--brand-primary)', display: 'inline-block', boxShadow: '0 0 6px var(--brand-primary)' }} />
                Continuous Ingestion Active
              </span>
            </div>

            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '8px 12px',
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border)',
              borderRadius: '8px',
              fontSize: '11px',
              color: 'var(--text-secondary)',
              marginBottom: '14px'
            }}>
              <span>Automated background telemetry listener. Last sync: <strong style={{ color: 'var(--text-primary)' }}>{lastSyncTime}</strong></span>
              <span style={{ color: 'var(--brand-primary, #86bc25)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '5px' }}>
                <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#86bc25', boxShadow: '0 0 8px #86bc25' }} />
                Auto-sync ON
              </span>
            </div>

            {simStep === 'idle' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <p style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: '1.6' }}>
                  The Universal Input Engine continuously captures progress truth automatically from background workspace communications (Teams/Slack). Use the manual trigger below to force an immediate telemetry sync.
                </p>

                {/* Mock Teams Message Bubble */}
                <div style={{
                  padding: '12px 16px',
                  borderRadius: '10px',
                  backgroundColor: 'var(--bg-card)',
                  border: '1px solid var(--border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <div style={{
                        width: '18px', height: '18px', borderRadius: '50%',
                        backgroundColor: 'var(--brand-dim)', color: 'var(--brand-primary)', border: '1px solid var(--brand-border)', fontSize: '9px',
                        display: 'flex', alignItems: 'center', justifySelf: 'center', justifyContent: 'center', fontWeight: 'bold'
                      }}>{currentUser?.avatar || 'SM'}</div>
                      <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-primary)' }}>{currentUser?.name || 'Sachin Maski'} (Developer Chat)</span>
                    </div>
                    <span style={{ fontSize: '9px', color: 'var(--text-muted)' }}>12:24 PM</span>
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)', fontStyle: 'italic', lineHeight: 1.4 }}>
                    "btw the {activeTask?.title || 'payment gateway resets'} integration is basically done, just waiting on the sandbox creds from finance."
                  </div>
                </div>

                <button className="btn btn-secondary" onClick={() => runTeamsIngestionSimulation(false)} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', padding: '10px' }}>
                  <RefreshCw size={13} /> Force Telemetry Ingestion (Manual Fallback)
                </button>
              </div>
            )}

            {simStep === 'parsing' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <Loader2 size={16} className="spinner" style={{ animation: 'spin 1s linear infinite', color: 'var(--text-primary)' }} />
                  <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>
                    Universal Input parsing natural language intent...
                  </span>
                </div>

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
                  {parsingLogs.map((log, idx) => (
                    <div key={idx} style={{ color: 'var(--text-secondary)', lineHeight: '1.4' }}>
                      <strong style={{ color: 'var(--text-primary)' }}>[PARSER]</strong> {log}
                    </div>
                  ))}
                </div>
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
                  <ShieldCheck size={22} style={{ color: 'var(--brand-primary, #86bc25)' }} />
                </div>

                <div>
                  <h3 style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '4px' }}>
                    Chat Webhook Ingested Successfully
                  </h3>
                  <p style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: '1.5' }}>
                    The natural language update has been parsed and applied to the database. Project statuses, escalations, and warnings updated in real time.
                  </p>
                </div>

                <div style={{
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border)',
                  borderRadius: '8px',
                  padding: '12px',
                  textAlign: 'left',
                  fontSize: '11.5px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '5px'
                }}>
                  <div style={{ color: 'var(--text-muted)', fontWeight: 600 }}>AUTOMATIC ACTIONS COMMITTED:</div>
                  <div style={{ color: 'var(--text-secondary)' }}>
                    • Moved <strong>"{activeTask?.title || 'Implement UPK JWT token resets'}"</strong> task to **Review** (95% progress).
                  </div>
                  <div style={{ color: 'var(--text-secondary)' }}>
                    • Created **High Escalation Block**: <em>"Finance Sandbox Credentials Block"</em> (assigned to Thrishin Anchan).
                  </div>
                  <div style={{ color: 'var(--text-secondary)' }}>
                    • Broadcasted live notification alert in workspace feed.
                  </div>
                  <div style={{ color: 'var(--text-secondary)' }}>
                    • Inserted natural language trace entry to compliance logs.
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '8px', justifyContent: 'center', marginTop: '6px' }}>
                  <button className="btn btn-secondary" onClick={() => setSimStep('idle')} style={{ fontSize: '11px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    Reset View
                  </button>
                  <button className="btn btn-primary" onClick={() => runTeamsIngestionSimulation(false)} style={{ fontSize: '11px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <RefreshCw size={12} /> Force Re-sync (Manual Fallback)
                  </button>
                </div>
              </div>
            )}
          </SpotlightCard>

          {/* Standard Announcement Input */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <h2 style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)' }}>Post Announcement</h2>
            <div className="card" style={{ padding: '20px' }}>
              <form onSubmit={handlePostComment} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label" style={{ fontSize: '12px' }}>Scope Project</label>
                  <select 
                    className="form-select"
                    value={selectedProject}
                    onChange={(e) => setSelectedProject(e.target.value)}
                    style={{ fontSize: '13px', backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)' }}
                  >
                    <option value="All">General Board</option>
                    {projects.map(p => (
                      <option key={p.id} value={p.id}>{p.code} — {p.name}</option>
                    ))}
                  </select>
                </div>

                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label" style={{ fontSize: '12px' }}>Comment</label>
                  <textarea 
                    className="form-textarea"
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder="Type updates or announcements..."
                    style={{ fontSize: '13px', minHeight: '80px', backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)' }}
                    required
                  />
                </div>

                <button type="submit" className="btn btn-primary" style={{ display: 'flex', alignSelf: 'flex-end', fontSize: '12px', padding: '8px 16px', gap: '6px' }}>
                  <Send size={12} /> Post Update
                </button>
              </form>
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}
