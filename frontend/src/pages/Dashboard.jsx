import { formatRupees } from '../utils/currency.js';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import PMOAIAgent from '../components/PMOAIAgent';
import { useToast } from '../components/Toast';
import { HoverCard, HoverCardTrigger, HoverCardContent } from '../components/ui/hover-card';
import { getExecutiveInsights } from '../utils/learningEngine';
import { 
  getPortfolioMetrics, 
  predictProjectDelay, 
  getProjectHealthScore, 
  generateAIInsights 
} from '../utils/aiEngine';
import { ENABLE_FINANCIAL_METRICS } from '../config/features';
import AIActionModal from '../components/AIActionModal';
import { 
  FolderKanban, AlertTriangle, CheckSquare, Zap, Activity, 
  ArrowRight, ShieldAlert, Sparkles, IndianRupee, CheckCircle2,
  HelpCircle, ThumbsUp, Bell
} from 'lucide-react';
import { SpotlightCard } from '../components/ui/spotlight';
import { api } from '../services/api';
import PMOOperationalDashboard from './PMOOperationalDashboard';

function DailyAgendaSummary({ workspaceId, currentUser, navigate }) {
  const [overview, setOverview] = useState(null);
  const [teamOverview, setTeamOverview] = useState(null);
  const canViewTeam = ['manager', 'pmo', 'leadership'].includes(String(currentUser?.role || '').toLowerCase());
  useEffect(() => {
    if (!workspaceId || !currentUser) { setOverview(null); setTeamOverview(null); return; }
    let cancelled = false;
    api.get(`/daily-plan/overview?workspaceId=${encodeURIComponent(workspaceId)}`)
      .then(data => { if (!cancelled) setOverview(data); })
      .catch(() => { if (!cancelled) setOverview(null); });
    if (canViewTeam) api.get(`/daily-plan/overview?workspaceId=${encodeURIComponent(workspaceId)}&scope=team`)
      .then(data => { if (!cancelled) setTeamOverview(data); })
      .catch(() => { if (!cancelled) setTeamOverview(null); });
    return () => { cancelled = true; };
  }, [workspaceId, currentUser, canViewTeam]);
  if (!overview) return null;
  return <section style={{ border: '1px solid var(--border)', borderRadius: 10, padding: 16, marginBottom: 18, background: 'var(--bg-surface)' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
      <div><strong>My daily task agenda</strong><div style={{ fontSize: 12, color: 'var(--text-muted)' }}>{overview.today} · {overview.timezone}</div></div>
      <button type="button" className="btn btn-ghost" onClick={() => navigate('/tasks?scope=mine')}>View my tasks</button>
    </div>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, marginTop: 12, fontSize: 13 }}>
      <span>Today: <strong>{overview.counts.today}</strong></span>
      <span>Next 2 days: <strong>{overview.counts.nextTwoDays}</strong></span>
      <span>Overdue: <strong>{overview.counts.overdue}</strong></span>
      <span>Blocked / paused: <strong>{overview.counts.blocked}</strong></span>
      <span>Upcoming: <strong>{overview.counts.upcoming}</strong></span>
    </div>
    {teamOverview && <div style={{ display: 'flex', gap: 15, alignItems: 'center', flexWrap: 'wrap', marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--border)', fontSize: 12 }}>
      <strong>Team workload</strong><span>{teamOverview.teamSummary?.length || 0} members</span>
      <span>{teamOverview.counts.pending} pending</span><span>{teamOverview.counts.overdue} overdue</span>
      <span>{teamOverview.counts.blocked} blocked / paused</span>
      <button type="button" className="btn btn-ghost" onClick={() => navigate('/tasks?scope=team')}>View team</button>
    </div>}
  </section>;
}


// ==========================================
// 1. EMPLOYEE DASHBOARD
// ==========================================
function EmployeeDashboard({ state, navigate }) {
  const { currentUser, projects, tasks, users } = state;
  const [questionText, setQuestionText] = useState('');
  const [askSubmitted, setAskSubmitted] = useState(false);
  const [aiAnswer, setAiAnswer] = useState('');

  // Interactive controls for progress updates & notes


  // Filter tasks to only show those assigned to the current employee
  const myTasks = tasks.filter(t => t.assigneeId === currentUser.id);
  const pendingTasks = myTasks.filter(t => t.status !== 'Completed');
  const blockedTasks = myTasks.filter(t => t.status === 'Blocked');
  const completedTasks = myTasks.filter(t => t.status === 'Completed');











  const handleAskSystem = (e) => {
    e.preventDefault();
    if (!questionText.trim()) return;
    setAskSubmitted(true);
    setAiAnswer('Scanning project directory and constraints...');
    setTimeout(() => {
      setAiAnswer(`Based on your assigned projects (${projects.map(p => p.code).join(', ') || 'None'}), your current priority is to resolve outstanding tasks. The daily agenda lists your next actions.`);
    }, 1500);
  };

  const getDependencyText = (task) => {
    if (!task.dependsOn || task.dependsOn.length === 0) return null;
    const parentIds = task.dependsOn;
    const parentTasks = state.tasks.filter(t => parentIds.includes(t.id));
    if (parentTasks.length === 0) return 'Pending external deployment';
    return parentTasks.map(pt => {
      const assignee = users.find(u => u.id === pt.assigneeId);
      return `"${pt.title}" (${assignee ? assignee.name : 'Unassigned'})`;
    }).join(', ');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div>
        <h1 style={{ fontSize: '18px', fontWeight: 600, letterSpacing: '-0.02em' }}>My Daily Workspace</h1>
        <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>
          Smart priorities and task updates for {currentUser.name}
        </p>
      </div>

      <div className="grid-4">
        <SpotlightCard className="metric-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-label">Assigned Projects</span>
            <FolderKanban size={16} style={{ color: 'var(--brand-primary)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
            <span className="metric-value">{projects.length}</span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>initiatives</span>
          </div>
          <div className="metric-progress-track">
            <div className="metric-progress-fill" style={{ width: `${Math.min(100, projects.length * 25)}%`, background: 'var(--brand-primary)' }} />
          </div>
        </SpotlightCard>

        <SpotlightCard className="metric-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-label">My Pending Tasks</span>
            <Activity size={16} style={{ color: pendingTasks.length > 0 ? 'var(--warning)' : 'var(--text-muted)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
            <span className="metric-value" style={{ color: pendingTasks.length > 0 ? 'var(--warning)' : 'inherit' }}>
              {pendingTasks.length}
            </span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              {pendingTasks.length > 0 ? 'in progress' : 'all caught up'}
            </span>
          </div>
          <div className="metric-progress-track">
            <div className="metric-progress-fill" style={{ 
              width: `${myTasks.length > 0 ? Math.round((pendingTasks.length / myTasks.length) * 100) : 0}%`, 
              background: 'var(--warning)' 
            }} />
          </div>
        </SpotlightCard>

        <SpotlightCard className="metric-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-label">My Blocked Tasks</span>
            <AlertTriangle size={16} style={{ color: blockedTasks.length > 0 ? 'var(--danger)' : 'var(--text-muted)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
            <span className="metric-value" style={{ color: blockedTasks.length > 0 ? 'var(--danger)' : 'inherit' }}>
              {blockedTasks.length}
            </span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              {blockedTasks.length > 0 ? 'attention required' : 'no blockers'}
            </span>
          </div>
          <div className="metric-progress-track">
            <div className="metric-progress-fill" style={{ 
              width: `${myTasks.length > 0 ? Math.round((blockedTasks.length / myTasks.length) * 100) : 0}%`, 
              background: blockedTasks.length > 0 ? 'var(--danger)' : 'var(--success)' 
            }} />
          </div>
        </SpotlightCard>

        <SpotlightCard className="metric-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-label">Completed Tasks</span>
            <CheckCircle2 size={16} style={{ color: 'var(--success)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
            <span className="metric-value" style={{ color: 'var(--success)' }}>{completedTasks.length}</span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              {myTasks.length > 0 ? `${Math.round((completedTasks.length / myTasks.length) * 100)}% done` : 'done'}
            </span>
          </div>
          <div className="metric-progress-track">
            <div className="metric-progress-fill" style={{ 
              width: `${myTasks.length > 0 ? Math.round((completedTasks.length / myTasks.length) * 100) : 0}%`, 
              background: 'var(--success)' 
            }} />
          </div>
        </SpotlightCard>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '20px' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ fontSize: '13px', fontWeight: 600 }}>My Smart Daily Plan</h2>
            <button className="btn btn-ghost" onClick={() => navigate('/daily-plan')} style={{ fontSize: '11px' }}>
              View Plan Details <ArrowRight size={12} />
            </button>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {pendingTasks.length === 0 ? (
              <div style={{
                border: '1px dashed var(--border)',
                borderRadius: '8px',
                padding: '24px',
                textAlign: 'center',
                color: 'var(--text-secondary)'
              }}>
                <ThumbsUp size={24} style={{ color: 'var(--success)', marginBottom: '8px' }} />
                <p style={{ fontSize: '13px' }}>All caught up! You have no pending tasks.</p>
              </div>
            ) : (
              pendingTasks.map(t => {
                const proj = projects.find(p => p.id === t.projectId);
                const depText = getDependencyText(t);
                
                // Set up default controls state values for each card




                return (
                  <div key={t.id} style={{
                    border: '1px solid var(--border)',
                    borderRadius: '8px',
                    padding: '16px',
                    backgroundColor: 'var(--bg-surface)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px'
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span className="badge badge-info" style={{ fontSize: '9px' }}>{proj ? proj.code : 'TASK'}</span>
                          <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)' }}>{t.title}</span>
                          <span className={`badge ${t.status === 'In Progress' ? 'badge-success' : t.status === 'Paused' ? 'badge-warning' : 'badge-ghost'}`} style={{ fontSize: '9px' }}>
                            {t.status || 'Not Started'}
                          </span>
                        </div>
                        <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>{t.description}</span>
                      </div>
                      
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                        Priority: <strong style={{ color: t.priority === 'Critical' ? 'var(--danger)' : 'inherit' }}>{t.priority}</strong>
                      </div>
                    </div>

                    {depText && (
                      <div style={{ 
                        fontSize: '11px', 
                        color: 'var(--text-primary)', 
                        display: 'flex', 
                        alignItems: 'center', 
                        gap: '6px',
                        backgroundColor: 'var(--bg-card)',
                        border: '1px solid var(--border)',
                        padding: '6px 10px',
                        borderRadius: '4px'
                      }}>
                        <AlertTriangle size={12} style={{ color: 'var(--danger)' }} />
                        <span><strong>Blocked:</strong> Waiting on {depText}</span>
                      </div>
                    )}

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', borderTop: '1px solid var(--border)', paddingTop: '10px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: 'var(--text-secondary)' }}>
                        <span>Progress: <strong>{t.progress || 0}%</strong></span>
                        <span>Started At: {t.startedAt ? new Date(t.startedAt).toLocaleTimeString() : 'Not Started'}</span>
                      </div>
                      <div className="progress-bar" style={{ height: '6px' }}>
                        <div className="progress-fill" style={{ width: `${t.progress || 0}%`, backgroundColor: 'var(--accent)' }} />
                      </div>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', color: 'var(--text-muted)', marginTop: '8px' }}>
                      <span>Deadline: {t.deadline}</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
          <h2 style={{ fontSize: '13px', fontWeight: 600 }}>System Interaction</h2>
          
          <div style={{
            border: '1px solid var(--border)',
            borderRadius: '8px',
            backgroundColor: 'var(--bg-elevated)',
            padding: '16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <HelpCircle size={16} style={{ color: 'var(--accent)' }} />
              <span style={{ fontSize: '12px', fontWeight: 600 }}>Quick Inquirer</span>
            </div>
            
            <form onSubmit={handleAskSystem} style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <textarea
                placeholder="Ask about project policies, deadlines, or request resources..."
                value={questionText}
                onChange={(e) => setQuestionText(e.target.value)}
                className="form-textarea"
                rows={3}
                style={{ fontSize: '11px', resize: 'none' }}
              />
              <button type="submit" className="btn btn-primary" style={{ alignSelf: 'flex-end', fontSize: '11px' }}>
                Ask System
              </button>
            </form>

            {askSubmitted && (
              <div style={{
                borderTop: '1px solid var(--border)',
                paddingTop: '10px',
                fontSize: '11px',
                lineHeight: 1.4,
                color: 'var(--text-secondary)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--accent)', fontWeight: 600, marginBottom: '4px' }}>
                  <Sparkles size={11} />
                  <span>AI Agent:</span>
                </div>
                {aiAnswer}
              </div>
            )}
          </div>

          <div style={{
            border: '1px solid var(--border)',
            borderRadius: '8px',
            backgroundColor: 'var(--bg-surface)',
            padding: '16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px'
          }}>
            <span style={{ fontSize: '12px', fontWeight: 600 }}>My Smart Daily Agenda Tips</span>
            <ul style={{ paddingLeft: '16px', fontSize: '11px', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <li>Complete task validations early.</li>
              <li>Keep ticket updates synchronized for continuous async status visibility.</li>
              <li>If blocked, update status to "Blocked" to alert your project manager.</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}

// ==========================================
// 2. MANAGER DASHBOARD
// ==========================================
function ManagerDashboard({ state, dispatch, navigate }) {
  const { currentUser, projects, tasks, escalations, users } = state;
  const { showToast } = useToast();

  const openEscalations = escalations.filter(e => e.status !== 'Resolved');
  const teamMembers = users.filter(u => u.role === 'user');
  const blockedTasks = tasks.filter(t => t.status === 'Blocked');

  const handleNotifyPendingWork = (member) => {
    const memberPendingTasks = tasks.filter(t => t.assigneeId === member.id && t.status !== 'Completed');
    if (memberPendingTasks.length === 0) {
      showToast(`${member.name} has no pending tasks!`, 'info');
      return;
    }

    dispatch({
      type: 'ADD_NOTIFICATION',
      payload: {
        type: 'deadline',
        title: `Pending Work Reminder`,
        message: `${currentUser.name} (Manager) sent a reminder to check your pending tasks: ${memberPendingTasks.map(t => t.title).join(', ')}.`,
        projectId: memberPendingTasks[0].projectId || null,
        timestamp: new Date().toISOString(),
        priority: 'High',
        read: false,
        recipientId: member.id,
        navigateTo: '/daily-plan'
      }
    });

    dispatch({
      type: 'ADD_AUDIT_LOG',
      payload: {
        action: 'SEND_REMINDER',
        entity: 'USER',
        entityId: member.id,
        detail: `Manager ${currentUser.name} notified ${member.name} about pending tasks.`
      }
    });

    showToast(`Notification sent to ${member.name}!`, 'success');
  };

  const handleResolveEscalation = (escId) => {
    dispatch({ type: 'RESOLVE_ESCALATION', payload: escId });
    dispatch({
      type: 'ADD_AUDIT_LOG',
      payload: {
        action: 'RESOLVE_ESCALATION',
        entity: 'ESCALATION',
        entityId: escId,
        detail: `Manager resolved escalation ${escId}`
      }
    });
  };

  const handleAcknowledgeEscalation = (escId) => {
    dispatch({ 
      type: 'UPDATE_ESCALATION', 
      payload: { id: escId, status: 'Acknowledged' } 
    });
    dispatch({
      type: 'ADD_AUDIT_LOG',
      payload: {
        action: 'ACKNOWLEDGE_ESCALATION',
        entity: 'ESCALATION',
        entityId: escId,
        detail: `Manager acknowledged escalation ${escId}`
      }
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div>
        <h1 style={{ fontSize: '18px', fontWeight: 600, letterSpacing: '-0.02em' }}>Manager Command Portal</h1>
        <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>
          Portfolio health, capacity monitoring, and SLA escalations for {currentUser.name}
        </p>
      </div>

      <div className="grid-4">
        <SpotlightCard className="metric-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-label">Managed Portfolios</span>
            <FolderKanban size={16} style={{ color: 'var(--brand-primary)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
            <span className="metric-value">{projects.length}</span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>initiatives</span>
          </div>
          <div className="metric-progress-track">
            <div className="metric-progress-fill" style={{ width: `${Math.min(100, projects.length * 20)}%`, background: 'var(--brand-primary)' }} />
          </div>
        </SpotlightCard>

        <SpotlightCard className="metric-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-label">Team Task Backlog</span>
            <Activity size={16} style={{ color: 'var(--brand-primary)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
            <span className="metric-value">{tasks.length}</span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>tasks tracked</span>
          </div>
          <div className="metric-progress-track">
            <div className="metric-progress-fill" style={{ width: `${Math.min(100, tasks.length * 10)}%`, background: 'var(--brand-primary)' }} />
          </div>
        </SpotlightCard>

        <SpotlightCard className="metric-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-label">Open Escalations</span>
            <Zap size={16} style={{ color: openEscalations.length > 0 ? 'var(--warning)' : 'var(--text-muted)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
            <span className="metric-value" style={{ color: openEscalations.length > 0 ? 'var(--warning)' : 'inherit' }}>
              {openEscalations.length}
            </span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              {openEscalations.length > 0 ? 'requires triage' : 'all clear'}
            </span>
          </div>
          <div className="metric-progress-track">
            <div className="metric-progress-fill" style={{ 
              width: `${Math.min(100, openEscalations.length * 33)}%`, 
              background: openEscalations.length > 0 ? 'var(--warning)' : 'var(--success)' 
            }} />
          </div>
        </SpotlightCard>

        <SpotlightCard className="metric-card cursor-pointer" onClick={() => navigate('/silent-monitor')}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-label">Blocked Tasks</span>
            <AlertTriangle size={16} style={{ color: blockedTasks.length > 0 ? 'var(--danger)' : 'var(--text-muted)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
            <span className="metric-value" style={{ color: blockedTasks.length > 0 ? 'var(--danger)' : 'inherit' }}>
              {blockedTasks.length}
            </span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              {blockedTasks.length > 0 ? 'SLA monitor' : 'none'}
            </span>
          </div>
          <div className="metric-progress-track">
            <div className="metric-progress-fill" style={{ 
              width: `${tasks.length > 0 ? Math.round((blockedTasks.length / tasks.length) * 100) : 0}%`, 
              background: blockedTasks.length > 0 ? 'var(--danger)' : 'var(--success)' 
            }} />
          </div>
        </SpotlightCard>
      </div>

      {/* AI Silent Monitor Alert Banner */}
      {state.silentMonitorAlerts && state.silentMonitorAlerts.length > 0 && (
        <div
          onClick={() => navigate('/silent-monitor')}
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '12px 16px', borderRadius: '8px', cursor: 'pointer',
            backgroundColor: 'var(--bg-elevated)',
            border: '1px solid var(--border)',
            transition: 'background 0.2s'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span style={{ fontSize: '14px' }}>👁️</span>
            <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>
              AI Silent Monitor:
            </span>
            <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
              {state.silentMonitorAlerts.filter(a => a.classification === 'Critical Stall').length > 0 &&
                `${state.silentMonitorAlerts.filter(a => a.classification === 'Critical Stall').length} Critical Stall${state.silentMonitorAlerts.filter(a => a.classification === 'Critical Stall').length !== 1 ? 's' : ''} · `
              }
              {state.silentMonitorAlerts.length} task{state.silentMonitorAlerts.length !== 1 ? 's' : ''} flagged as silent or stalled
            </span>
          </div>
          <span style={{ fontSize: '11px', color: 'var(--accent-cyan)', fontWeight: 600 }}>View Monitor →</span>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '20px' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <h2 style={{ fontSize: '13px', fontWeight: 600 }}>My Managed Projects</h2>
            <div className="table-container">
              <table className="table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Project Name</th>
                    <th>Progress</th>
                    <th>Delay Risk</th>
                    <th>Health</th>
                  </tr>
                </thead>
                <tbody>
                  {projects.map(p => {
                    const projTasks = tasks.filter(t => t.projectId === p.id);
                    const delay = predictProjectDelay(p, projTasks);
                    return (
                      <tr key={p.id} onClick={() => navigate(`/projects/${p.id}`)} style={{ cursor: 'pointer' }}>
                        <td onClick={(e) => e.stopPropagation()}>
                          <HoverCard openDelay={200} closeDelay={100}>
                            <HoverCardTrigger asChild>
                              <span 
                                style={{ 
                                  fontFamily: 'var(--font-mono)', 
                                  cursor: 'pointer', 
                                  textDecoration: 'underline', 
                                  textDecorationStyle: 'dashed', 
                                  textDecorationColor: 'var(--border)',
                                  color: 'var(--text-primary)'
                                }}
                                onClick={() => navigate(`/projects/${p.id}`)}
                              >
                                {p.code}
                              </span>
                            </HoverCardTrigger>
                            <HoverCardContent className="w-80" onClick={(e) => e.stopPropagation()}>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '4px', textAlign: 'left' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                                  <div>
                                    <h4 style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)', margin: 0 }}>{p.name}</h4>
                                    <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Client: {p.clientName || 'N/A'}</span>
                                  </div>
                                  <span className={`badge ${p.health === 'On Track' ? 'badge-success' : p.health === 'At Risk' ? 'badge-warning' : 'badge-danger'}`} style={{ fontSize: '9px' }}>
                                    {p.health}
                                  </span>
                                </div>
                                
                                <p style={{ fontSize: '11px', color: 'var(--text-secondary)', margin: 0, lineHeight: '1.4' }}>
                                  {p.description || 'No description provided.'}
                                </p>

                                <div style={{ borderTop: '1px solid var(--border)', paddingTop: '8px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px' }}>
                                    <span style={{ color: 'var(--text-muted)' }}>Manager:</span>
                                    <span style={{ fontWeight: 500, color: 'var(--text-primary)' }}>
                                      {users.find(u => u.id === p.managerId)?.name || 'Unassigned'}
                                    </span>
                                  </div>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px' }}>
                                    <span style={{ color: 'var(--text-muted)' }}>Budget Status:</span>
                                    <span style={{ fontWeight: 500, color: 'var(--text-primary)' }}>
                                      {formatRupees(p.spent, { unit: 'lakh' })} / {formatRupees(p.budget, { unit: 'lakh' })} ({Math.round((p.spent / p.budget) * 100)}%)
                                    </span>
                                  </div>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px' }}>
                                    <span style={{ color: 'var(--text-muted)' }}>Timeline:</span>
                                    <span style={{ fontWeight: 500, color: 'var(--text-primary)' }}>
                                      {p.startDate} to {p.endDate}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </HoverCardContent>
                          </HoverCard>
                        </td>
                        <td style={{ fontWeight: 500, color: 'var(--text-primary)' }}>{p.name}</td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span style={{ fontSize: '10px', fontFamily: 'var(--font-mono)' }}>{p.progress}%</span>
                            <div className="progress-bar" style={{ width: '80px' }}>
                              <div className="progress-fill" style={{ width: `${p.progress}%` }} />
                            </div>
                          </div>
                        </td>
                        <td style={{ fontFamily: 'var(--font-mono)' }}>{delay}%</td>
                        <td>
                          <span className={`badge ${p.health === 'On Track' ? 'badge-success' : p.health === 'At Risk' ? 'badge-warning' : 'badge-danger'}`}>
                            {p.health}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <h2 style={{ fontSize: '13px', fontWeight: 600 }}>Escalation Backlog (Assigned to Me)</h2>
            {openEscalations.length === 0 ? (
              <div style={{
                border: '1px dashed var(--border)',
                borderRadius: '8px',
                padding: '20px',
                textAlign: 'center',
                color: 'var(--text-secondary)',
                fontSize: '12px'
              }}>
                No pending escalations. All SLA boundaries are clear!
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {openEscalations.map(esc => {
                  const proj = projects.find(p => p.id === esc.projectId);
                  return (
                    <div key={esc.id} style={{
                      border: '1px solid var(--border)',
                      borderRadius: '8px',
                      padding: '12px',
                      backgroundColor: 'var(--bg-surface)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center'
                    }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span className="badge badge-danger" style={{ fontSize: '8px' }}>{esc.priority}</span>
                          <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)' }}>{esc.title}</span>
                          {proj && <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>({proj.code})</span>}
                        </div>
                        <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                          Status: <strong>{esc.status}</strong> · Level: {esc.level}
                        </span>
                      </div>

                      <div style={{ display: 'flex', gap: '8px' }}>
                        {esc.status !== 'Acknowledged' && (
                          <button 
                            className="btn btn-ghost" 
                            style={{ fontSize: '10px', padding: '4px 8px' }}
                            onClick={() => handleAcknowledgeEscalation(esc.id)}
                          >
                            Acknowledge
                          </button>
                        )}
                        <button 
                          className="btn btn-primary" 
                          style={{ fontSize: '10px', padding: '4px 8px' }}
                          onClick={() => handleResolveEscalation(esc.id)}
                        >
                          Resolve
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <h2 style={{ fontSize: '13px', fontWeight: 600 }}>Team Capacity & Workload</h2>
            <div style={{
              border: '1px solid var(--border)',
              borderRadius: '8px',
              backgroundColor: 'var(--bg-surface)',
              padding: '16px',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px'
            }}>
              {teamMembers.map(member => (
                <div key={member.id} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '11px' }}>
                    <span style={{ fontWeight: 500, color: 'var(--text-primary)' }}>{member.name}</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span style={{ color: member.workload >= 85 ? 'var(--danger)' : 'var(--text-secondary)' }}>
                        {member.workload}% load
                      </span>
                      <button 
                        className="btn btn-ghost" 
                        title="Notify of pending work"
                        style={{ fontSize: '9px', padding: '1px 5px', height: '18px', display: 'flex', alignItems: 'center', gap: '3px' }}
                        onClick={() => handleNotifyPendingWork(member)}
                      >
                        <Bell size={10} /> Notify
                      </button>
                    </div>
                  </div>
                  <div className="progress-bar" style={{ height: '4px' }}>
                    <div 
                      className="progress-fill" 
                      style={{ 
                        width: `${member.workload}%`,
                        backgroundColor: member.workload >= 85 ? 'var(--danger)' : member.workload >= 60 ? 'var(--warning)' : 'var(--success)'
                      }} 
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <h2 style={{ fontSize: '13px', fontWeight: 600 }}>Blocked Tasks Alerts</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {blockedTasks.length === 0 ? (
                <div style={{
                  border: '1px dashed var(--border)',
                  borderRadius: '8px',
                  padding: '12px',
                  textAlign: 'center',
                  fontSize: '11px',
                  color: 'var(--text-secondary)'
                }}>
                  Zero blockages in team boards.
                </div>
              ) : (
                blockedTasks.map(t => {
                  const assignee = users.find(u => u.id === t.assigneeId);
                  return (
                    <div key={t.id} style={{
                      border: '1px solid var(--border)',
                      borderRadius: '6px',
                      padding: '10px',
                      backgroundColor: 'var(--bg-elevated)',
                      fontSize: '11px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '4px'
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                        <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{t.title}</span>
                        <span style={{ color: 'var(--danger)', fontWeight: 600 }}>BLOCKED</span>
                      </div>
                      <span style={{ color: 'var(--text-secondary)' }}>
                        Assignee: {assignee ? assignee.name : 'Unassigned'}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ==========================================
// 3. LEADERSHIP DASHBOARD
// ==========================================
function LeadershipDashboard({ state, _navigate }) {
  const { currentUser, projects, tasks, risks, escalations, users, taskCompletionHistory = [] } = state;
  const [selectedInsight, setSelectedInsight] = useState(null);

  const metrics = getPortfolioMetrics(projects, tasks, risks, escalations, users);
  const insights = generateAIInsights(projects, tasks, risks, escalations, users);
  const executiveInsights = getExecutiveInsights(projects, tasks, users, taskCompletionHistory, risks, escalations);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', height: '100%' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1 style={{ fontSize: '18px', fontWeight: 600, letterSpacing: '-0.02em' }}>Executive Briefing Terminal</h1>
          <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>
            High-level metrics and AI advisory for {currentUser.name}
          </p>
        </div>
      </div>

      <div className="grid-4">
        <SpotlightCard className="metric-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-label">Portfolio Health Index</span>
            <Sparkles size={16} style={{ color: 'var(--brand-primary)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
            <span className="metric-value" style={{ color: 'var(--brand-primary)' }}>{metrics.avgHealth}%</span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>target: 90%</span>
          </div>
          <div className="metric-progress-track">
            <div className="metric-progress-fill" style={{ width: `${Math.min(100, metrics.avgHealth)}%`, background: 'var(--brand-primary)' }} />
          </div>
        </SpotlightCard>

        <SpotlightCard className="metric-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-label">Active Initiatives</span>
            <FolderKanban size={16} style={{ color: 'var(--brand-primary)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
            <span className="metric-value">{projects.length}</span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>initiatives</span>
          </div>
          <div className="metric-progress-track">
            <div className="metric-progress-fill" style={{ width: `${Math.min(100, projects.length * 25)}%`, background: 'var(--brand-primary)' }} />
          </div>
        </SpotlightCard>

        <SpotlightCard className="metric-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-label">Strategic Risks Flags</span>
            <ShieldAlert size={16} style={{ color: metrics.highRisks > 0 ? 'var(--danger)' : 'var(--text-muted)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
            <span className="metric-value" style={{ color: metrics.highRisks > 0 ? 'var(--danger)' : 'inherit' }}>
              {metrics.highRisks}
            </span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              {metrics.highRisks > 0 ? 'immediate escalation' : 'risk mitigated'}
            </span>
          </div>
          <div className="metric-progress-track">
            <div className="metric-progress-fill" style={{ 
              width: `${Math.min(100, metrics.highRisks * 33)}%`, 
              background: metrics.highRisks > 0 ? 'var(--danger)' : 'var(--success)' 
            }} />
          </div>
        </SpotlightCard>

        {ENABLE_FINANCIAL_METRICS ? (
          <SpotlightCard className="metric-card">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span className="metric-label">Financial Utilization</span>
              <IndianRupee size={16} style={{ color: 'var(--ai-accent)' }} />
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
              <span className="metric-value" style={{ color: 'var(--ai-accent)' }}>{metrics.budgetPct}%</span>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>budget spent</span>
            </div>
            <div className="metric-progress-track">
              <div className="metric-progress-fill" style={{ width: `${Math.min(100, metrics.budgetPct)}%`, background: 'var(--ai-accent)' }} />
            </div>
          </SpotlightCard>
        ) : (
          <SpotlightCard className="metric-card">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span className="metric-label">Open Escalations</span>
              <Zap size={16} style={{ color: metrics.openEsc > 0 ? 'var(--warning)' : 'var(--text-muted)' }} />
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
              <span className="metric-value" style={{ color: metrics.openEsc > 0 ? 'var(--warning)' : 'inherit' }}>
                {metrics.openEsc}
              </span>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                {metrics.openEsc > 0 ? 'pending sign-off' : 'none'}
              </span>
            </div>
            <div className="metric-progress-track">
              <div className="metric-progress-fill" style={{ 
                width: `${Math.min(100, metrics.openEsc * 33)}%`, 
                background: metrics.openEsc > 0 ? 'var(--warning)' : 'var(--success)' 
              }} />
            </div>
          </SpotlightCard>
        )}
      </div>

      {/* AI Performance Insights Row */}
      <div style={{
        display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px',
        border: '1px solid var(--border)', borderRadius: '12px', padding: '14px 20px',
        background: 'var(--bg-card)',
        boxShadow: '0 2px 8px rgba(0, 0, 0, 0.04)',
        alignItems: 'center'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <Sparkles size={16} style={{ color: 'var(--accent)' }} />
          <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-primary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>AI Learning Engine Insights:</span>
        </div>
        <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
          Estimation Accuracy: <strong style={{ color: 'var(--brand-primary)' }}>{executiveInsights.avgEstimationAccuracy}%</strong>
        </div>
        <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
          Highest Estimate Agreement: <strong style={{ color: 'var(--success)' }}>{executiveInsights.mostEfficientTeam}</strong>
        </div>
        <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
          Forecast Reliability: <strong style={{ color: 'var(--brand-primary)' }}>{executiveInsights.forecastAccuracy == null ? 'Not measured' : executiveInsights.forecastAccuracy + '%'}</strong>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: '20px', minHeight: '450px' }}>
        <div style={{ 
          border: '1px solid var(--border)', 
          borderRadius: '8px', 
          backgroundColor: 'var(--bg-surface)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden'
        }}>
          <div style={{ 
            padding: '12px 16px', 
            borderBottom: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            backgroundColor: 'var(--bg-elevated)'
          }}>
            <Sparkles size={14} style={{ color: 'var(--accent)' }} />
            <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)' }}>
              Interactive AI Briefing Assistant (OpenRouter AI)
            </span>
          </div>
          <div style={{ flex: 1, minHeight: '380px' }}>
            <PMOAIAgent embedded={true} />
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {ENABLE_FINANCIAL_METRICS && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <h2 style={{ fontSize: '13px', fontWeight: 600 }}>Financial Outlays (₹ lakh)</h2>
              <div style={{
                border: '1px solid var(--border)',
                borderRadius: '8px',
                backgroundColor: 'var(--bg-surface)',
                padding: '16px',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px'
              }}>
                {projects.map(p => {
                  const spentPct = Math.round((p.spent / p.budget) * 100);
                  return (
                    <div key={p.id} style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px' }}>
                        <span style={{ fontWeight: 500, color: 'var(--text-primary)' }}>{p.code} — {p.name}</span>
                        <span style={{ color: 'var(--text-secondary)' }}>
                          {p.spent / 100000}L spent ({spentPct})
                        </span>
                      </div>
                      <div className="progress-bar" style={{ height: '5px' }}>
                        <div 
                          className="progress-fill" 
                          style={{ 
                            width: `${spentPct}%`,
                            backgroundColor: spentPct > 80 ? 'var(--danger)' : spentPct > 60 ? 'var(--warning)' : 'var(--success)'
                          }} 
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <h2 style={{ fontSize: '13px', fontWeight: 600 }}>Strategic Advisory Warnings</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {insights.slice(0, 3).map((ins, idx) => (
                <div key={idx} style={{
                  border: '1px solid var(--border)',
                  borderRadius: '6px',
                  padding: '12px',
                  backgroundColor: 'var(--bg-elevated)',
                  fontSize: '11px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '6px'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{ins.title}</span>
                    <span style={{ 
                      fontSize: '8px', 
                      padding: '1px 4px', 
                      borderRadius: '4px',
                      backgroundColor: ins.priority === 'Critical' ? 'var(--danger-dim)' : 'var(--warning-dim)',
                      color: ins.priority === 'Critical' ? 'var(--danger)' : 'var(--warning)'
                    }}>
                      {ins.priority}
                    </span>
                  </div>
                  <span style={{ color: 'var(--text-secondary)', lineHeight: 1.3 }}>{ins.detail}</span>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '4px', paddingTop: '6px', borderTop: '1px solid var(--border)' }}>
                    <span style={{ fontSize: '10px', fontFamily: 'var(--font-mono)', color: 'var(--accent)' }}>
                      Mitigate: {ins.action}
                    </span>
                    <button
                      className="btn btn-ghost"
                      style={{ fontSize: '10px', padding: '2px 8px', color: ins.priority === 'Critical' ? 'var(--danger)' : 'var(--accent-cyan)', fontWeight: 600 }}
                      onClick={() => setSelectedInsight(ins)}
                    >
                      {ins.actionType === 'reassign_task' ? 'Reassign Task →' :
                       ins.actionType === 'offload_resource' ? 'Offload Workload →' :
                       ins.actionType === 'expedite_escalation' ? 'Expedite Escalation →' :
                       'Take Action →'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      <AIActionModal
        isOpen={!!selectedInsight}
        onClose={() => setSelectedInsight(null)}
        insight={selectedInsight}
      />
    </div>
  );
}

// ==========================================
// 4. PMO / ADMIN DASHBOARD
// ==========================================
function PmoDashboard({ state, navigate }) {
  const { projects, tasks, risks, escalations, users, activityFeed, taskCompletionHistory = [] } = state;
  const [selectedInsight, setSelectedInsight] = useState(null);
  const metrics = getPortfolioMetrics(projects, tasks, risks, escalations, users);
  const insights = generateAIInsights(projects, tasks, risks, escalations, users);
  const executiveInsights = getExecutiveInsights(projects, tasks, users, taskCompletionHistory, risks, escalations);

  const getHealthBadge = (health) => {
    switch (health) {
      case 'On Track': return <span className="badge badge-success">On Track</span>;
      case 'At Risk': return <span className="badge badge-warning">At Risk</span>;
      default: return <span className="badge badge-danger">Delayed</span>;
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1 style={{ fontSize: '18px', fontWeight: 600, letterSpacing: '-0.02em' }}>Portfolio Control Center</h1>
          <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>Real-time health audits across commercial banking projects</p>
        </div>
      </div>

      {/* AI Silent Monitor Alert Banner */}
      {state.silentMonitorAlerts && state.silentMonitorAlerts.length > 0 && (
        <div
          onClick={() => navigate('/silent-monitor')}
          style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            padding: '12px 18px', borderRadius: '8px', cursor: 'pointer',
            backgroundColor: 'var(--bg-elevated)',
            border: '1px solid var(--border)',
            backdropFilter: 'blur(8px)',
            boxShadow: 'none'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span style={{ fontSize: '14px' }}>👁️</span>
            <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)' }}>AI Silent Monitor:</span>
            <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
              {state.silentMonitorAlerts.filter(a => a.classification === 'Critical Stall').length > 0 &&
                `${state.silentMonitorAlerts.filter(a => a.classification === 'Critical Stall').length} Critical Stall${state.silentMonitorAlerts.filter(a => a.classification === 'Critical Stall').length !== 1 ? 's' : ''} · `
              }
              {state.silentMonitorAlerts.length} task{state.silentMonitorAlerts.length !== 1 ? 's' : ''} flagged as silent or stalled
            </span>
          </div>
          <span style={{ fontSize: '11px', color: 'var(--text-primary)', fontWeight: 600 }}>View Monitor →</span>
        </div>
      )}

      <div className="grid-5">
        <SpotlightCard className="metric-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-label">Active Projects</span>
            <FolderKanban size={16} style={{ color: 'var(--brand-primary)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
            <span className="metric-value">{metrics.totalProjects}</span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>initiatives</span>
          </div>
          <div className="metric-progress-track">
            <div className="metric-progress-fill" style={{ width: `${Math.min(100, metrics.totalProjects * 20)}%`, background: 'var(--brand-primary)' }} />
          </div>
        </SpotlightCard>

        <SpotlightCard className="metric-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-label">Projects At Risk</span>
            <AlertTriangle size={16} style={{ color: metrics.atRisk > 0 ? 'var(--warning)' : 'var(--text-muted)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
            <span className="metric-value" style={{ color: metrics.atRisk > 0 ? 'var(--warning)' : 'inherit' }}>
              {metrics.atRisk}
            </span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              {metrics.atRisk > 0 ? 'requires review' : 'all healthy'}
            </span>
          </div>
          <div className="metric-progress-track">
            <div className="metric-progress-fill" style={{ 
              width: `${metrics.totalProjects > 0 ? Math.round((metrics.atRisk / metrics.totalProjects) * 100) : 0}%`, 
              background: metrics.atRisk > 0 ? 'var(--warning)' : 'var(--success)' 
            }} />
          </div>
        </SpotlightCard>

        <SpotlightCard className="metric-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-label">Overdue Tasks</span>
            <CheckSquare size={16} style={{ color: metrics.overdueTasks > 0 ? 'var(--danger)' : 'var(--text-muted)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
            <span className="metric-value" style={{ color: metrics.overdueTasks > 0 ? 'var(--danger)' : 'inherit' }}>
              {metrics.overdueTasks}
            </span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              {metrics.overdueTasks > 0 ? 'SLA breach' : 'on schedule'}
            </span>
          </div>
          <div className="metric-progress-track">
            <div className="metric-progress-fill" style={{ 
              width: `${metrics.totalTasks > 0 ? Math.min(100, Math.round((metrics.overdueTasks / metrics.totalTasks) * 100)) : 0}%`, 
              background: metrics.overdueTasks > 0 ? 'var(--danger)' : 'var(--success)' 
            }} />
          </div>
        </SpotlightCard>

        <SpotlightCard className="metric-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-label">Open Escalations</span>
            <Zap size={16} style={{ color: metrics.openEsc > 0 ? 'var(--danger)' : 'var(--text-muted)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
            <span className="metric-value" style={{ color: metrics.openEsc > 0 ? 'var(--danger)' : 'inherit' }}>
              {metrics.openEsc}
            </span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              {metrics.blockedTasks} blocked
            </span>
          </div>
          <div className="metric-progress-track">
            <div className="metric-progress-fill" style={{ 
              width: `${Math.min(100, metrics.openEsc * 33)}%`, 
              background: metrics.openEsc > 0 ? 'var(--danger)' : 'var(--success)' 
            }} />
          </div>
        </SpotlightCard>

        <SpotlightCard className="metric-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-label">Portfolio Health Index</span>
            <Sparkles size={16} style={{ color: 'var(--brand-primary)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
            <span className="metric-value" style={{ color: 'var(--brand-primary)' }}>{metrics.avgHealth}%</span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>target: 90%</span>
          </div>
          <div className="metric-progress-track">
            <div className="metric-progress-fill" style={{ width: `${Math.min(100, metrics.avgHealth)}%`, background: 'var(--brand-primary)' }} />
          </div>
        </SpotlightCard>
      </div>

      {/* AI Performance Insights Row */}
      <div style={{
        display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '16px',
        border: '1px solid var(--border)', borderRadius: '12px', padding: '14px 20px',
        background: 'var(--bg-card)',
        boxShadow: '0 2px 8px rgba(0, 0, 0, 0.04)',
        alignItems: 'center'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <Sparkles size={16} style={{ color: 'var(--accent)' }} />
          <span style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-primary)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>AI Learning Engine Insights:</span>
        </div>
        <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
          Estimation Accuracy: <strong style={{ color: 'var(--brand-primary)' }}>{executiveInsights.avgEstimationAccuracy}%</strong>
        </div>
        <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
          Highest Estimate Agreement: <strong style={{ color: 'var(--success)' }}>{executiveInsights.mostEfficientTeam}</strong>
        </div>
        <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
          Forecast Reliability: <strong style={{ color: 'var(--brand-primary)' }}>{executiveInsights.forecastAccuracy == null ? 'Not measured' : executiveInsights.forecastAccuracy + '%'}</strong>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '20px' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ fontSize: '13px', fontWeight: 600 }}>Project Deliverables Health</h2>
            <button className="btn btn-ghost" onClick={() => navigate('/projects')} style={{ padding: '2px 8px', fontSize: '11px' }}>
              View all projects <ArrowRight size={12} />
            </button>
          </div>
          
          <div className="table-container">
            <table className="table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Project Name</th>
                  <th>Status</th>
                  <th>Progress</th>
                  <th>Delay Forecast</th>
                  <th>Score</th>
                </tr>
              </thead>
              <tbody>
                {projects.map(p => {
                  const projTasks = tasks.filter(t => t.projectId === p.id);
                  const delay = predictProjectDelay(p, projTasks);
                  const score = getProjectHealthScore(p, projTasks);
                  return (
                    <tr key={p.id} onClick={() => navigate(`/projects/${p.id}`)} style={{ cursor: 'pointer' }}>
                      <td onClick={(e) => e.stopPropagation()}>
                        <HoverCard openDelay={200} closeDelay={100}>
                          <HoverCardTrigger asChild>
                            <span 
                              style={{ 
                                fontFamily: 'var(--font-mono)', 
                                cursor: 'pointer', 
                                textDecoration: 'underline', 
                                textDecorationStyle: 'dashed', 
                                textDecorationColor: 'var(--border)',
                                color: 'var(--text-primary)'
                              }}
                              onClick={() => navigate(`/projects/${p.id}`)}
                            >
                              {p.code}
                            </span>
                          </HoverCardTrigger>
                          <HoverCardContent className="w-80" onClick={(e) => e.stopPropagation()}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '4px', textAlign: 'left' }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                                <div>
                                  <h4 style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)', margin: 0 }}>{p.name}</h4>
                                  <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Client: {p.clientName || 'N/A'}</span>
                                </div>
                                <span className={`badge ${p.health === 'On Track' ? 'badge-success' : p.health === 'At Risk' ? 'badge-warning' : 'badge-danger'}`} style={{ fontSize: '9px' }}>
                                  {p.health}
                                </span>
                              </div>
                              
                              <p style={{ fontSize: '11px', color: 'var(--text-secondary)', margin: 0, lineHeight: '1.4' }}>
                                {p.description || 'No description provided.'}
                              </p>

                              <div style={{ borderTop: '1px solid var(--border)', paddingTop: '8px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px' }}>
                                  <span style={{ color: 'var(--text-muted)' }}>Manager:</span>
                                  <span style={{ fontWeight: 500, color: 'var(--text-primary)' }}>
                                    {users.find(u => u.id === p.managerId)?.name || 'Unassigned'}
                                  </span>
                                </div>
                                {ENABLE_FINANCIAL_METRICS && (
                                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px' }}>
                                    <span style={{ color: 'var(--text-muted)' }}>Budget Status:</span>
                                    <span style={{ fontWeight: 500, color: 'var(--text-primary)' }}>
                                      {formatRupees(p.spent, { unit: 'lakh' })} / {formatRupees(p.budget, { unit: 'lakh' })} ({Math.round((p.spent / p.budget) * 100)}%)
                                    </span>
                                  </div>
                                )}
                                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px' }}>
                                  <span style={{ color: 'var(--text-muted)' }}>Timeline:</span>
                                  <span style={{ fontWeight: 500, color: 'var(--text-primary)' }}>
                                    {p.startDate} to {p.endDate}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </HoverCardContent>
                        </HoverCard>
                      </td>
                      <td style={{ fontWeight: 500, color: 'var(--text-primary)' }}>{p.name}</td>
                      <td>{getHealthBadge(p.health)}</td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: '100px' }}>
                          <span style={{ fontSize: '10px', fontFamily: 'var(--font-mono)' }}>{p.progress}%</span>
                          <div className="progress-bar">
                            <div className="progress-fill" style={{ width: `${p.progress}%` }} />
                          </div>
                        </div>
                      </td>
                      <td style={{ fontFamily: 'var(--font-mono)' }}>{delay}%</td>
                      <td>
                        <span style={{ 
                          fontWeight: 600, 
                          color: score > 75 ? 'var(--success)' : score > 50 ? 'var(--warning)' : 'var(--danger)'
                        }}>
                          {score}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ fontSize: '13px', fontWeight: 600 }}>Active Agent Advisory</h2>
            <button className="btn btn-ghost" onClick={() => navigate('/agent')} style={{ padding: '2px 8px', fontSize: '11px' }}>
              Launch CLI
            </button>
          </div>
          
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {insights.slice(0, 3).map((ins, index) => (
              <div key={index} style={{
                border: '1px solid var(--border)',
                borderRadius: '6px',
                padding: '12px',
                backgroundColor: 'var(--bg-elevated)',
                display: 'flex',
                flexDirection: 'column',
                gap: '6px'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-primary)' }}>
                    {ins.title}
                  </span>
                  <span style={{ 
                    fontSize: '9px', 
                    padding: '1px 6px',
                    borderRadius: '4px',
                    backgroundColor: ins.priority === 'Critical' ? 'var(--danger-dim)' : 'var(--warning-dim)',
                    color: ins.priority === 'Critical' ? 'var(--danger)' : 'var(--warning)'
                  }}>
                    {ins.priority}
                  </span>
                </div>
                <span style={{ fontSize: '11px', color: 'var(--text-secondary)', lineHeight: 1.3 }}>
                  {ins.detail}
                </span>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '6px', paddingTop: '6px', borderTop: '1px solid var(--border)', gap: '8px' }}>
                  <span style={{ 
                    fontSize: '10px', 
                    fontFamily: 'var(--font-mono)', 
                    color: 'var(--accent)',
                    flex: 1
                  }}>
                    Mitigate: {ins.action}
                  </span>
                  <button
                    className={`btn ${ins.priority === 'Critical' ? 'btn-danger' : 'btn-primary'}`}
                    style={{ fontSize: '10px', padding: '3px 8px', whiteSpace: 'nowrap', fontWeight: 600, flexShrink: 0 }}
                    onClick={() => setSelectedInsight(ins)}
                  >
                    {ins.actionType === 'reassign_task' ? 'Reassign & Mitigate' :
                     ins.actionType === 'offload_resource' ? 'Offload Workload' :
                     ins.actionType === 'expedite_escalation' ? 'Expedite Escalation' :
                     'Approve Action'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className={ENABLE_FINANCIAL_METRICS ? "grid-2" : "grid-1"}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <h2 style={{ fontSize: '13px', fontWeight: 600 }}>Activity Ledger</h2>
          <div style={{
            border: '1px solid var(--border)',
            borderRadius: '8px',
            backgroundColor: 'var(--bg-surface)',
            padding: '16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px'
          }}>
            {activityFeed.slice(0, 4).map((act, index) => (
              <div key={index} style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '12px',
                fontSize: '12px',
                borderBottom: index === 3 ? 'none' : '1px solid var(--border)',
                paddingBottom: index === 3 ? '0' : '12px'
              }}>
                <div className="avatar" style={{ width: '22px', height: '22px', fontSize: '9px' }}>
                  {(act.userName || 'System Alert').split(' ').map(n => n[0]).join('')}
                </div>
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  <div style={{ color: 'var(--text-secondary)' }}>
                    <strong style={{ color: 'var(--text-primary)' }}>{act.userName || 'System Alert'}</strong> {act.action} <span style={{ color: 'var(--text-primary)', fontWeight: 500 }}>{act.target}</span>
                  </div>
                  <div style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                    {act.detail}
                  </div>
                </div>
                <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                  {new Date(act.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>
            ))}
          </div>
        </div>

        {ENABLE_FINANCIAL_METRICS && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <h2 style={{ fontSize: '13px', fontWeight: 600 }}>Financial Utilization (₹)</h2>
            <div style={{
              border: '1px solid var(--border)',
              borderRadius: '8px',
              backgroundColor: 'var(--bg-surface)',
              padding: '16px',
              display: 'flex',
              flexDirection: 'column',
              gap: '14px'
            }}>
              {projects.map(p => {
                const spentPct = Math.round((p.spent / p.budget) * 100);
                return (
                  <div key={p.id} style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px' }}>
                      <span style={{ fontWeight: 500, color: 'var(--text-primary)' }}>{p.code} — {p.name}</span>
                      <span style={{ color: 'var(--text-secondary)' }}>
                        {formatRupees(p.spent, { unit: 'lakh' })} / {formatRupees(p.budget, { unit: 'lakh' })} ({spentPct}%)
                      </span>
                    </div>
                    <div className="progress-bar" style={{ height: '5px' }}>
                      <div 
                        className="progress-fill" 
                        style={{ 
                          width: `${spentPct}%`,
                          backgroundColor: spentPct > 80 ? 'var(--danger)' : spentPct > 60 ? 'var(--warning)' : 'var(--success)'
                        }} 
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <AIActionModal
        isOpen={!!selectedInsight}
        onClose={() => setSelectedInsight(null)}
        insight={selectedInsight}
      />
    </div>
  );
}

// ==========================================
// MAIN DASHBOARD ROUTER Component
// ==========================================
export default function Dashboard() {
  const { state, dispatch } = useApp();
  const navigate = useNavigate();
  const { currentUser } = state;

  if (!currentUser) return null;
  if (String(currentUser.role || '').toLowerCase() === 'pmo') return <PMOOperationalDashboard />;

  let dashboard;
  switch (String(currentUser.role || '').toLowerCase()) {
    case 'team member':
    case 'user':
      dashboard = <EmployeeDashboard state={state} dispatch={dispatch} navigate={navigate} />; break;
    case 'manager':
      dashboard = <ManagerDashboard state={state} dispatch={dispatch} navigate={navigate} />; break;
    case 'leadership':
      dashboard = <LeadershipDashboard state={state} navigate={navigate} />; break;
    case 'pmo':
    default:
      dashboard = <PmoDashboard state={state} navigate={navigate} />;
  }
  return <><DailyAgendaSummary workspaceId={state.activeWorkspaceId} currentUser={currentUser} navigate={navigate} />{dashboard}</>;
}
