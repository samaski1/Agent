import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { generateDailyPlan } from '../data/mockData';
import {
  Sparkles, Trash2, Plus, Edit2, Check, X, Calendar,
  ClipboardList, Video, RefreshCw, Loader2, Link2, Clock,
  Zap, Target, TrendingUp, Play, CheckCircle2, ChevronDown, ChevronRight
} from 'lucide-react';
import MicrosoftLoginModal from '../components/MicrosoftLoginModal';

const PRIORITY_CONFIG = {
  Critical: { color: '#f85149', bg: 'rgba(248,81,73,0.12)', border: 'rgba(248,81,73,0.35)', label: 'CRITICAL' },
  High:     { color: '#ff8c00', bg: 'rgba(255,140,0,0.12)', border: 'rgba(255,140,0,0.35)', label: 'HIGH' },
  Medium:   { color: '#f6c23e', bg: 'rgba(246,194,62,0.12)', border: 'rgba(246,194,62,0.35)', label: 'MEDIUM' },
  Low:      { color: '#38c172', bg: 'rgba(56,193,114,0.12)', border: 'rgba(56,193,114,0.35)', label: 'LOW' },
};

function PriorityPill({ priority }) {
  const cfg = PRIORITY_CONFIG[priority] || PRIORITY_CONFIG.Low;
  return (
    <span style={{
      fontSize: '11px', fontWeight: 700, fontFamily: 'var(--font-mono)',
      padding: '3px 9px', borderRadius: '5px',
      color: cfg.color, backgroundColor: cfg.bg,
      border: `1px solid ${cfg.border}`,
      letterSpacing: '0.04em', flexShrink: 0,
      whiteSpace: 'nowrap',
    }}>
      {cfg.label}
    </span>
  );
}

function SectionHeader({ icon: Icon, title, iconColor, count }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
        <div style={{
          width: '34px', height: '34px', borderRadius: '8px',
          backgroundColor: `${iconColor}18`, border: `1px solid ${iconColor}35`,
          display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
        }}>
          <Icon size={17} style={{ color: iconColor }} />
        </div>
        <span style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.01em' }}>
          {title}
        </span>
      </div>
      {count !== undefined && (
        <span style={{
          fontSize: '12px', fontWeight: 700, fontFamily: 'var(--font-mono)',
          padding: '3px 10px', borderRadius: '10px',
          backgroundColor: 'var(--bg-page)',
          border: '1px solid var(--border)',
          color: 'var(--text-secondary)',
        }}>
          {count}
        </span>
      )}
    </div>
  );
}

export default function DailyPlan() {
  const { state, dispatch } = useApp();
  const {
    currentUser, tasks, projects, escalations, users,
    dailyPlanItems = [], meetings = [],
    integrations = { teamsConnected: false, outlookConnected: false },
    lastSyncTime
  } = state;

  const [newItemTitle, setNewItemTitle] = useState('');
  const [newItemPriority, setNewItemPriority] = useState('Medium');
  const [editingItemId, setEditingItemId] = useState(null);
  const [editingTitleText, setEditingTitleText] = useState('');
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [authPlatform, setAuthPlatform] = useState('both');
  const [isSyncing, setIsSyncing] = useState(false);
  const [expandedMeetingId, setExpandedMeetingId] = useState(null);

  // Interactive controls for progress updates & notes
  const [taskControls, setTaskControls] = useState({});

  // Search & Filter states for Manager/PMO roles
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [selectedTask, setSelectedTask] = useState(null);
  const [teamTrackerOpen, setTeamTrackerOpen] = useState(true);

  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const queryTaskId = params.get('taskId');
    if (queryTaskId) {
      const targetTask = tasks.find(t => t.id === queryTaskId);
      if (targetTask) {
        setSelectedTask(targetTask);
      }
    } else {
      setSelectedTask(null);
    }
  }, [location.search, tasks]);

  const handleCloseModal = () => {
    navigate(location.pathname, { replace: true });
  };

  const handleStartTask = (taskId) => {
    dispatch({
      type: 'START_TASK',
      payload: { taskId, assigneeName: currentUser.name }
    });
  };

  const handlePauseTask = (taskId) => {
    dispatch({
      type: 'PAUSE_TASK',
      payload: { taskId, assigneeName: currentUser.name }
    });
  };

  const handleResumeTask = (taskId) => {
    dispatch({
      type: 'RESUME_TASK',
      payload: { taskId, assigneeName: currentUser.name }
    });
  };

  const handleUpdateProgress = (taskId, progress, note) => {
    dispatch({
      type: 'UPDATE_TASK_PROGRESS_WITH_NOTE',
      payload: { taskId, progress, note, assigneeName: currentUser.name }
    });
    // Clear note text and close slider after update
    setTaskControls(prev => ({
      ...prev,
      [taskId]: { ...prev[taskId], note: '', showSlider: false }
    }));
  };

  const handleCompleteTask = (taskId) => {
    dispatch({
      type: 'COMPLETE_TASK',
      payload: { taskId, assigneeName: currentUser.name }
    });
  };

  if (!currentUser) return null;

  const isManagerOrPMO = currentUser.role === 'Manager' || currentUser.role === 'PMO';

  const plan = generateDailyPlan(currentUser.id, tasks, projects, escalations);
  const isConnected = integrations.teamsConnected || integrations.outlookConnected;
  const myTasks = tasks.filter(t => t.assigneeId === currentUser.id);

  // Filter tasks for Manager/PMO
  const filteredTeamTasks = tasks.filter(t => {
    const assignee = users.find(u => u.id === t.assigneeId);
    const assigneeName = assignee ? assignee.name.toLowerCase() : 'unassigned';
    const taskTitle = t.title.toLowerCase();
    const matchesSearch = taskTitle.includes(searchTerm.toLowerCase()) || assigneeName.includes(searchTerm.toLowerCase());
    
    if (statusFilter === 'All') return matchesSearch;
    if (statusFilter === 'Not Started') return matchesSearch && (t.status === 'To Do' || t.status === 'Not Started' || !t.status);
    return matchesSearch && t.status === statusFilter;
  });

  const displayTasksCount = isManagerOrPMO ? filteredTeamTasks.length : myTasks.length;

  const pendingTasks = myTasks.filter(t => t.status !== 'Completed');
  const pendingCustom = dailyPlanItems.filter(i => i.status !== 'Completed');
  const completedToday = myTasks.filter(t => t.status === 'Completed').length + dailyPlanItems.filter(i => i.status === 'Completed').length;
  const totalItems = myTasks.length + dailyPlanItems.length;
  const completionPct = totalItems > 0 ? Math.round((completedToday / totalItems) * 100) : 0;

  const todayStr = new Date().toLocaleDateString('en-IN', {
    weekday: 'long', day: '2-digit', month: 'long', year: 'numeric'
  });

  const handleAddCustomItem = (e) => {
    e.preventDefault();
    if (!newItemTitle.trim()) return;
    dispatch({ type: 'ADD_PLAN_ITEM', payload: { id: `pi_${Date.now()}`, userId: currentUser.id, title: newItemTitle.trim(), priority: newItemPriority, status: 'To Do' } });
    setNewItemTitle('');
  };

  const handleToggleCustomItem = (item) => {
    dispatch({ type: 'UPDATE_PLAN_ITEM', payload: { id: item.id, status: item.status === 'Completed' ? 'To Do' : 'Completed' } });
  };

  const handleStartEdit = (item) => { setEditingItemId(item.id); setEditingTitleText(item.title); };
  const handleSaveEdit = (id) => {
    if (!editingTitleText.trim()) return;
    dispatch({ type: 'UPDATE_PLAN_ITEM', payload: { id, title: editingTitleText.trim() } });
    setEditingItemId(null); setEditingTitleText('');
  };
  const handleDeleteCustomItem = (id) => dispatch({ type: 'DELETE_PLAN_ITEM', payload: id });

  const handleToggleTask = (task) => {
    dispatch({ type: 'UPDATE_TASK_STATUS', payload: { id: task.id, status: task.status === 'Completed' ? 'In Progress' : 'Completed' } });
  };

  const handleSyncClick = () => {
    setIsSyncing(true);
    setTimeout(() => {
      dispatch({ type: 'SYNC_EXTERNAL_CALENDAR' });
      setIsSyncing(false);
      dispatch({ type: 'ADD_NOTIFICATION', payload: { id: `notif_${Date.now()}`, type: 'task_update', priority: 'Normal', title: 'Calendar Synchronized', message: 'Retrieved latest Microsoft meetings.', timestamp: new Date().toISOString(), read: false, navigateTo: '/daily-plan' } });
    }, 1200);
  };

  const handleConnectClick = (platform) => { setAuthPlatform(platform); setIsAuthOpen(true); };
  const handleAuthAccept = (platform) => dispatch({ type: 'CONNECT_INTEGRATION', payload: platform });

  const handleImportActionItem = (meeting, actionItem) => {
    dispatch({ type: 'ADD_PLAN_ITEM', payload: { id: `pi_${Date.now()}`, userId: currentUser.id, title: `[${meeting.platform}] ${actionItem.title}`, priority: 'High', status: 'To Do' } });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>

      {/* ── Page Header ── */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '20px', flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ fontSize: '22px', fontWeight: 700, letterSpacing: '-0.03em', color: 'var(--text-primary)', marginBottom: '6px' }}>
            Smart Daily Plan
          </h1>
          <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '3px' }}>
            Good morning, <strong style={{ color: 'var(--text-primary)' }}>{currentUser.name}</strong>. Your AI-orchestrated focus plan for today.
          </p>
          <p style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
            {todayStr}
          </p>
        </div>

        {/* Completion Ring */}
        <div style={{
          flexShrink: 0, display: 'flex', alignItems: 'center', gap: '16px',
          padding: '16px 22px', borderRadius: '12px',
          backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border)',
        }}>
          <div style={{ position: 'relative', width: '64px', height: '64px' }}>
            <svg width="64" height="64" viewBox="0 0 64 64">
              <circle cx="32" cy="32" r="26" fill="none" stroke="var(--border)" strokeWidth="6" />
              <circle cx="32" cy="32" r="26" fill="none"
                stroke={completionPct >= 80 ? '#38c172' : completionPct >= 40 ? '#f6c23e' : '#818cf8'}
                strokeWidth="6"
                strokeDasharray={`${2 * Math.PI * 26}`}
                strokeDashoffset={`${2 * Math.PI * 26 * (1 - completionPct / 100)}`}
                strokeLinecap="round"
                transform="rotate(-90 32 32)"
                style={{ transition: 'stroke-dashoffset 0.6s ease' }}
              />
            </svg>
            <span style={{
              position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: '13px', fontWeight: 800, fontFamily: 'var(--font-mono)',
              color: 'var(--text-primary)'
            }}>
              {completionPct}%
            </span>
          </div>
          <div>
            <div style={{ fontSize: '16px', fontWeight: 800, color: 'var(--text-primary)', fontFamily: 'var(--font-mono)' }}>{completedToday} / {totalItems}</div>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>Tasks done today</div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
              {pendingTasks.length + pendingCustom.length} remaining
            </div>
          </div>
        </div>
      </div>

      {/* ── Stat Cards ── */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '14px' }}>
        {[
          { label: 'Project Tasks', value: myTasks.length, sub: `${pendingTasks.length} pending`, icon: Target, color: '#818cf8' },
          { label: 'Custom Actions', value: dailyPlanItems.length, sub: `${pendingCustom.length} pending`, icon: ClipboardList, color: '#38c172' },
          { label: 'Escalations', value: plan.escalations.length, sub: plan.escalations.length > 0 ? 'needs attention' : 'all clear', icon: Zap, color: plan.escalations.length > 0 ? '#f85149' : '#38c172' },
          { label: 'Workload', value: `${currentUser.workload}%`, sub: currentUser.workload > 80 ? 'overloaded' : 'healthy', icon: TrendingUp, color: currentUser.workload > 80 ? '#f85149' : '#38c172' },
        ].map((stat, i) => (
          <div key={i} style={{
            padding: '18px 20px', borderRadius: '12px',
            backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border)',
            display: 'flex', flexDirection: 'column', gap: '10px',
          }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                {stat.label}
              </span>
              <stat.icon size={16} style={{ color: stat.color }} />
            </div>
            <div style={{ fontSize: '28px', fontWeight: 800, fontFamily: 'var(--font-mono)', color: 'var(--text-primary)', lineHeight: 1 }}>
              {stat.value}
            </div>
            <div style={{ fontSize: '12px', color: stat.color, fontWeight: 600 }}>{stat.sub}</div>
          </div>
        ))}
      </div>

      {/* ── Main Layout ── */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 380px', gap: '20px', alignItems: 'start' }}>

        {/* ═══ LEFT COLUMN ═══ */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>

          {/* Section 1 — Team Tracker (only for Manager/PMO) */}
          {/* Section 1 — Team Tracker (only for Manager/PMO) */}
          {isManagerOrPMO && (
            <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '12px', padding: '22px' }}>
              <div 
                onClick={() => setTeamTrackerOpen(!teamTrackerOpen)}
                style={{ 
                  cursor: 'pointer', 
                  display: 'flex', 
                  alignItems: 'center', 
                  justifyContent: 'space-between',
                  marginBottom: teamTrackerOpen ? '16px' : '0',
                  userSelect: 'none'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div style={{
                    width: '34px', height: '34px', borderRadius: '8px',
                    backgroundColor: 'rgba(129,140,248,0.1)', border: '1px solid rgba(129,140,248,0.2)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
                  }}>
                    <Sparkles size={17} style={{ color: '#818cf8' }} />
                  </div>
                  <span style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.01em' }}>
                    Team Task Progress Tracker
                  </span>
                  <span style={{
                    fontSize: '12px', fontWeight: 700, fontFamily: 'var(--font-mono)',
                    padding: '3px 10px', borderRadius: '10px',
                    backgroundColor: 'var(--bg-page)',
                    border: '1px solid var(--border)',
                    color: 'var(--text-secondary)',
                  }}>
                    {filteredTeamTasks.length}
                  </span>
                </div>
                <div style={{ color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                  {teamTrackerOpen ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                </div>
              </div>

              {teamTrackerOpen && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                  {/* Manager & PMO Progress Tracker Table */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                    {/* Search/Filters */}
                    <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', marginBottom: '8px' }}>
                      <input 
                        type="text"
                        className="form-input"
                        placeholder="Search task or developer..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        style={{ width: '180px', padding: '4px 8px', fontSize: '11px' }}
                      />
                      <select
                        className="form-select"
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                        style={{ width: '120px', padding: '4px 8px', fontSize: '11px' }}
                      >
                        <option value="All">All Statuses</option>
                        <option value="Not Started">Not Started</option>
                        <option value="In Progress">In Progress</option>
                        <option value="Paused">Paused</option>
                        <option value="Blocked">Blocked</option>
                        <option value="Completed">Completed</option>
                      </select>
                    </div>

                    <div className="table-container">
                      <table className="table">
                        <thead>
                          <tr>
                            <th>Task Name</th>
                            <th>Assigned To</th>
                            <th>Status</th>
                            <th>Progress</th>
                            <th>Start Time</th>
                            <th>Due Date</th>
                            <th>Last Updated</th>
                            <th>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredTeamTasks.length === 0 ? (
                            <tr>
                              <td colSpan={8} style={{ textAlign: 'center', color: 'var(--text-secondary)', fontSize: '11px', padding: '16px' }}>
                                No team tasks found matching current filters.
                              </td>
                            </tr>
                          ) : (
                            filteredTeamTasks.map(t => {
                              const assignee = users.find(u => u.id === t.assigneeId);
                              const statusLabel = (t.status === 'To Do' || !t.status) ? 'Not Started' : t.status;
                              const getStatusBadgeClass = (status) => {
                                switch (status) {
                                  case 'In Progress': return 'badge-success';
                                  case 'Paused': return 'badge-warning';
                                  case 'Completed': return 'badge-info';
                                  case 'Blocked': return 'badge-danger';
                                  case 'Review': return 'badge-purple';
                                  default: return 'badge-ghost';
                                }
                              };
                              return (
                                <tr key={t.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`${location.pathname}?taskId=${t.id}`)}>
                                  <td style={{ fontWeight: 500, color: 'var(--text-primary)' }}>{t.title}</td>
                                  <td>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                      <span className="avatar" style={{
                                        width: '18px', height: '18px', borderRadius: '50%',
                                        display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '9px', fontWeight: 600
                                      }}>
                                        {assignee ? assignee.avatar : 'UA'}
                                      </span>
                                      <span style={{ fontSize: '11px' }}>{assignee ? assignee.name : 'Unassigned'}</span>
                                    </div>
                                  </td>
                                  <td>
                                    <span className={`badge ${getStatusBadgeClass(t.status)}`} style={{ fontSize: '9px' }}>
                                      {statusLabel}
                                    </span>
                                  </td>
                                  <td>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                      <span style={{ fontSize: '10px', fontFamily: 'var(--font-mono)' }}>{t.progress || 0}%</span>
                                      <div className="progress-bar" style={{ width: '60px', height: '4px' }}>
                                        <div className="progress-fill" style={{ width: `${t.progress || 0}%`, backgroundColor: t.status === 'Completed' ? 'var(--success)' : 'var(--accent)' }} />
                                      </div>
                                    </div>
                                  </td>
                                  <td style={{ fontSize: '10px', color: 'var(--text-secondary)' }}>
                                    {t.startedAt ? new Date(t.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'}
                                  </td>
                                  <td style={{ fontSize: '10px' }}>{t.deadline}</td>
                                  <td style={{ fontSize: '10px', color: 'var(--text-secondary)' }}>
                                    {t.lastUpdated ? new Date(t.lastUpdated).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '—'}
                                  </td>
                                  <td>
                                    <button 
                                      className="btn btn-ghost" 
                                      style={{ fontSize: '9px', padding: '2px 6px', height: '20px' }}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        navigate(`${location.pathname}?taskId=${t.id}`);
                                      }}
                                    >
                                      Details
                                    </button>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Section 2 — Assigned Focus Tasks (shown for all user roles) */}
          {true && (
            <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '12px', padding: '22px' }}>
              <SectionHeader 
                icon={Target} 
                title="Your Assigned Focus Tasks" 
                iconColor="#818cf8" 
                count={myTasks.length} 
              />

              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {myTasks.length === 0 ? (
                  <div style={{ padding: '28px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px', borderRadius: '8px', border: '1px dashed var(--border)' }}>
                    No personal project tasks allocated for today.
                  </div>
                ) : (
                  myTasks.map(t => {
                    const proj = projects.find(p => p.id === t.projectId);
                    const isDone = t.status === 'Completed';
                    const isBlocked = t.status === 'Blocked';

                    // Set up default controls state values for each card
                    const currentControls = taskControls[t.id] || { progress: t.progress || 0, note: '', showSlider: false };
                    const setProgress = (val) => setTaskControls(prev => ({
                      ...prev,
                      [t.id]: { ...currentControls, progress: val }
                    }));
                    const setNote = (val) => setTaskControls(prev => ({
                      ...prev,
                      [t.id]: { ...currentControls, note: val }
                    }));
                    const toggleSlider = () => setTaskControls(prev => ({
                      ...prev,
                      [t.id]: { ...currentControls, showSlider: !currentControls.showSlider }
                    }));

                    return (
                      <div key={t.id} style={{
                        display: 'flex', alignItems: 'flex-start', gap: '14px',
                        padding: '14px 16px', borderRadius: '10px',
                        backgroundColor: isDone ? 'var(--bg-page)' : 'var(--bg-elevated)',
                        border: `1px solid ${isBlocked ? 'rgba(248,81,73,0.3)' : 'var(--border)'}`,
                        borderLeft: `4px solid ${isDone ? 'var(--border)' : isBlocked ? '#f85149' : '#818cf8'}`,
                        opacity: isDone ? 0.65 : 1,
                        transition: 'all 0.2s ease',
                      }}>
                        {/* Interactive Status Indicator (Checkbox) */}
                        <button
                          onClick={() => {
                            if (isDone) {
                              dispatch({
                                type: 'UPDATE_TASK_STATUS',
                                payload: { id: t.id, status: 'In Progress' }
                              });
                            } else {
                              handleCompleteTask(t.id);
                            }
                          }}
                          title={isDone ? 'Mark incomplete' : 'Mark complete'}
                          style={{
                            width: '20px', height: '20px', borderRadius: '50%', flexShrink: 0, marginTop: '2px',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            border: `2px solid ${isDone ? '#38c172' : isBlocked ? '#f85149' : t.status === 'In Progress' ? '#818cf8' : 'var(--border)'}`,
                            backgroundColor: isDone ? '#38c172' : 'transparent',
                            cursor: 'pointer',
                            padding: 0,
                            outline: 'none',
                            transition: 'all 0.15s'
                          }}
                        >
                          {isDone && <Check size={11} color="white" strokeWidth={3} />}
                        </button>

                        <div style={{ flex: 1, minWidth: 0 }}>
                          {/* Title row */}
                          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px', marginBottom: '6px' }}>
                            <span style={{
                              fontSize: '14px', fontWeight: 600, lineHeight: 1.4,
                              color: isDone ? 'var(--text-muted)' : 'var(--text-primary)',
                              textDecoration: isDone ? 'line-through' : 'none',
                            }}>
                              {t.title}
                            </span>
                            <PriorityPill priority={t.priority} />
                          </div>

                          {/* Meta row */}
                          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap', marginBottom: '8px' }}>
                            {proj && (
                              <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                                {proj.code}
                              </span>
                            )}
                            <span style={{
                              fontSize: '12px', fontWeight: 600,
                              color: isBlocked ? '#f85149' : isDone ? '#38c172' : 'var(--text-secondary)',
                            }}>
                              {t.status}
                            </span>
                            <span style={{ fontSize: '12px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                              <Clock size={12} style={{ flexShrink: 0 }} />
                              {t.deadline}
                            </span>
                          </div>

                          {/* Progress bar */}
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <div style={{ flex: 1, height: '5px', borderRadius: '3px', backgroundColor: 'var(--border)' }}>
                              <div style={{
                                height: '100%', borderRadius: '3px',
                                width: `${t.progress}%`,
                                backgroundColor: isDone ? '#38c172' : isBlocked ? '#f85149' : '#818cf8',
                                transition: 'width 0.4s ease',
                              }} />
                            </div>
                            <span style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)', flexShrink: 0, minWidth: '30px' }}>
                              {t.progress}%
                            </span>
                          </div>

                          {/* Interactive Task Controls */}
                          {!isDone && (
                            <div style={{ 
                              display: 'flex', 
                              flexDirection: 'column', 
                              gap: '12px', 
                              marginTop: '12px',
                              paddingTop: '12px',
                              borderTop: '1px solid var(--border)'
                            }}>
                              {/* Buttons Row */}
                              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                                {(t.status === 'To Do' || t.status === 'Not Started' || !t.status) && (
                                  <button 
                                    className="btn btn-primary" 
                                    style={{ fontSize: '11px', display: 'flex', alignItems: 'center', gap: '4px', padding: '6px 12px', height: '32px' }}
                                    onClick={() => handleStartTask(t.id)}
                                  >
                                    <Play size={11} fill="currentColor" /> Start Task
                                  </button>
                                )}

                                {t.status === 'In Progress' && (
                                  <>
                                    <button 
                                      className="btn btn-secondary" 
                                      style={{ fontSize: '11px', padding: '6px 12px', height: '32px', border: '1px solid var(--border)', backgroundColor: 'transparent', color: 'var(--text-primary)' }}
                                      onClick={() => handlePauseTask(t.id)}
                                    >
                                      Pause Work
                                    </button>
                                    <button 
                                      className="btn btn-secondary" 
                                      style={{ fontSize: '11px', padding: '6px 12px', height: '32px', border: '1px solid var(--border)', backgroundColor: 'transparent', color: 'var(--text-primary)' }}
                                      onClick={toggleSlider}
                                    >
                                      {currentControls.showSlider ? 'Close Progress' : 'Change Progress'}
                                    </button>
                                    <button 
                                      className="btn btn-primary" 
                                      style={{ fontSize: '11px', display: 'flex', alignItems: 'center', gap: '4px', padding: '6px 12px', height: '32px' }}
                                      onClick={() => handleCompleteTask(t.id)}
                                    >
                                      <Check size={11} /> Mark Completed
                                    </button>
                                  </>
                                )}

                                {t.status === 'Paused' && (
                                  <>
                                    <button 
                                      className="btn btn-primary" 
                                      style={{ fontSize: '11px', padding: '6px 12px', height: '32px' }}
                                      onClick={() => handleResumeTask(t.id)}
                                    >
                                      Resume Work
                                    </button>
                                    <button 
                                      className="btn btn-secondary" 
                                      style={{ fontSize: '11px', padding: '6px 12px', height: '32px', border: '1px solid var(--border)', backgroundColor: 'transparent', color: 'var(--text-primary)' }}
                                      onClick={toggleSlider}
                                    >
                                      {currentControls.showSlider ? 'Close Progress' : 'Change Progress'}
                                    </button>
                                    <button 
                                      className="btn btn-secondary" 
                                      style={{ fontSize: '11px', padding: '6px 12px', height: '32px', border: '1px solid var(--border)', backgroundColor: 'transparent', color: 'var(--text-primary)' }}
                                      onClick={() => handleCompleteTask(t.id)}
                                    >
                                      Mark Completed
                                    </button>
                                  </>
                                )}

                                {t.status === 'Blocked' && (
                                  <>
                                    <button 
                                      className="btn btn-primary" 
                                      style={{ fontSize: '11px', padding: '6px 12px', height: '32px' }}
                                      onClick={() => handleStartTask(t.id)}
                                    >
                                      Start Work
                                    </button>
                                    <button 
                                      className="btn btn-secondary" 
                                      style={{ fontSize: '11px', padding: '6px 12px', height: '32px', border: '1px solid var(--border)', backgroundColor: 'transparent', color: 'var(--text-primary)' }}
                                      onClick={toggleSlider}
                                    >
                                      {currentControls.showSlider ? 'Close Progress' : 'Change Progress'}
                                    </button>
                                    <button 
                                      className="btn btn-secondary" 
                                      style={{ fontSize: '11px', padding: '6px 12px', height: '32px', border: '1px solid var(--border)', backgroundColor: 'transparent', color: 'var(--text-primary)' }}
                                      onClick={() => handleCompleteTask(t.id)}
                                    >
                                      Mark Completed
                                    </button>
                                  </>
                                )}
                              </div>

                              {/* Progress Slider & Note Update */}
                              {t.status && t.status !== 'To Do' && t.status !== 'Not Started' && t.status !== 'Completed' && currentControls.showSlider && (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', backgroundColor: 'var(--bg-page)', padding: '12px', borderRadius: '8px', border: '1px solid var(--border)' }}>
                                  
                                  {/* Slider */}
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: 'var(--text-secondary)' }}>
                                      <span>Current Progress:</span>
                                      <span style={{ fontWeight: 600, color: 'var(--accent)' }}>{currentControls.progress}%</span>
                                    </div>
                                    <input 
                                      type="range"
                                      min="0"
                                      max="99"
                                      value={currentControls.progress}
                                      onChange={(e) => setProgress(parseInt(e.target.value))}
                                      style={{ 
                                        width: '100%', 
                                        height: '6px', 
                                        borderRadius: '3px',
                                        cursor: 'pointer',
                                        accentColor: 'var(--accent)'
                                      }}
                                    />
                                  </div>

                                  {/* Note & Save */}
                                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginTop: '4px' }}>
                                    <input 
                                      type="text"
                                      className="form-input"
                                      placeholder="Add progress update/note..."
                                      value={currentControls.note}
                                      onChange={(e) => setNote(e.target.value)}
                                      style={{ 
                                        flex: 1, 
                                        padding: '6px 10px', 
                                        fontSize: '12px',
                                        borderRadius: '6px',
                                        border: '1px solid var(--border)',
                                        backgroundColor: 'var(--bg-surface)',
                                        color: 'var(--text-primary)',
                                        outline: 'none'
                                      }}
                                    />
                                    <button 
                                      className="btn btn-ghost"
                                      style={{ 
                                        fontSize: '11px', 
                                        fontWeight: 600, 
                                        padding: '6px 12px', 
                                        height: '30px', 
                                        border: '1px solid var(--border)',
                                        borderRadius: '6px',
                                        backgroundColor: 'var(--bg-surface)',
                                        cursor: 'pointer'
                                      }}
                                      onClick={() => handleUpdateProgress(t.id, currentControls.progress, currentControls.note)}
                                    >
                                      Save Note
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* Section 2 — Custom Checklist */}
          <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '12px', padding: '22px' }}>
            <SectionHeader icon={ClipboardList} title="Custom Daily Checklist" iconColor="#38c172" count={dailyPlanItems.length} />

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {dailyPlanItems.length === 0 ? (
                <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px', borderRadius: '8px', border: '1px dashed var(--border)' }}>
                  No custom items yet. Add one below.
                </div>
              ) : (
                dailyPlanItems.map(item => {
                  const isEditing = editingItemId === item.id;
                  const isDone = item.status === 'Completed';
                  return (
                    <div key={item.id} style={{
                      display: 'flex', alignItems: 'center', gap: '14px',
                      padding: '12px 16px', borderRadius: '10px',
                      backgroundColor: isDone ? 'var(--bg-page)' : 'var(--bg-elevated)',
                      border: '1px solid var(--border)',
                      opacity: isDone ? 0.65 : 1,
                      transition: 'all 0.2s ease',
                    }}>
                      <button
                        onClick={() => handleToggleCustomItem(item)}
                        style={{
                          width: '22px', height: '22px', borderRadius: '6px', flexShrink: 0,
                          border: `2px solid ${isDone ? '#38c172' : 'var(--border)'}`,
                          backgroundColor: isDone ? '#38c172' : 'transparent',
                          cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                          transition: 'all 0.15s', padding: 0,
                        }}
                      >
                        {isDone && <Check size={13} color="white" strokeWidth={3} />}
                      </button>

                      {isEditing ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1 }}>
                          <input
                            type="text"
                            value={editingTitleText}
                            onChange={e => setEditingTitleText(e.target.value)}
                            onKeyDown={e => e.key === 'Enter' && handleSaveEdit(item.id)}
                            autoFocus
                            style={{
                              flex: 1, padding: '6px 12px', borderRadius: '6px', fontSize: '13px',
                              border: '1px solid var(--accent)', backgroundColor: 'var(--bg-surface)',
                              color: 'var(--text-primary)', outline: 'none', fontFamily: 'inherit',
                            }}
                          />
                          <button onClick={() => handleSaveEdit(item.id)} title="Save" style={{ padding: '6px', border: 'none', background: 'transparent', cursor: 'pointer' }}>
                            <Check size={16} style={{ color: '#38c172' }} />
                          </button>
                          <button onClick={() => setEditingItemId(null)} title="Cancel" style={{ padding: '6px', border: 'none', background: 'transparent', cursor: 'pointer' }}>
                            <X size={16} style={{ color: '#f85149' }} />
                          </button>
                        </div>
                      ) : (
                        <>
                          <span style={{
                            flex: 1, fontSize: '14px', fontWeight: 500,
                            color: isDone ? 'var(--text-muted)' : 'var(--text-primary)',
                            textDecoration: isDone ? 'line-through' : 'none', lineHeight: 1.4,
                          }}>
                            {item.title}
                          </span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexShrink: 0 }}>
                            <PriorityPill priority={item.priority} />
                            <button onClick={() => handleStartEdit(item)} title="Edit" style={{ padding: '5px', border: 'none', background: 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center' }}>
                              <Edit2 size={15} style={{ color: 'var(--text-muted)' }} />
                            </button>
                            <button onClick={() => handleDeleteCustomItem(item.id)} title="Delete" style={{ padding: '5px', border: 'none', background: 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center' }}>
                              <Trash2 size={15} style={{ color: '#f85149' }} />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })
              )}

              {/* Add form */}
              <form onSubmit={handleAddCustomItem} style={{
                display: 'flex', gap: '10px', alignItems: 'center',
                marginTop: '6px', padding: '12px 14px',
                borderRadius: '10px', border: '1px dashed var(--border)',
                backgroundColor: 'var(--bg-page)',
              }}>
                <Plus size={16} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                <input
                  type="text"
                  placeholder="Add a custom daily action..."
                  value={newItemTitle}
                  onChange={e => setNewItemTitle(e.target.value)}
                  style={{
                    flex: 1, padding: '6px 0', fontSize: '13px',
                    border: 'none', background: 'transparent',
                    color: 'var(--text-primary)', outline: 'none', fontFamily: 'inherit',
                  }}
                />
                <select
                  value={newItemPriority}
                  onChange={e => setNewItemPriority(e.target.value)}
                  style={{
                    padding: '6px 10px', borderRadius: '6px', fontSize: '12px',
                    border: '1px solid var(--border)', backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-primary)', outline: 'none', fontFamily: 'inherit',
                  }}
                >
                  {['Critical', 'High', 'Medium', 'Low'].map(p => <option key={p} value={p}>{p}</option>)}
                </select>
                <button type="submit" disabled={!newItemTitle.trim()} style={{
                  padding: '7px 18px', borderRadius: '7px', border: 'none',
                  backgroundColor: newItemTitle.trim() ? '#818cf8' : 'var(--bg-surface)',
                  color: newItemTitle.trim() ? 'white' : 'var(--text-muted)',
                  fontSize: '13px', fontWeight: 600, cursor: newItemTitle.trim() ? 'pointer' : 'not-allowed',
                  fontFamily: 'inherit', transition: 'all 0.15s',
                }}>
                  Add
                </button>
              </form>
            </div>
          </div>

          {/* Section 3 — Escalations */}
          {plan.escalations.length > 0 && (
            <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid rgba(248,81,73,0.25)', borderRadius: '12px', padding: '22px' }}>
              <SectionHeader icon={Zap} title="Pending Escalations" iconColor="#f85149" count={plan.escalations.length} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {plan.escalations.map(esc => (
                  <div key={esc.id} style={{
                    padding: '14px 16px', borderRadius: '10px',
                    backgroundColor: 'rgba(248,81,73,0.07)',
                    border: '1px solid rgba(248,81,73,0.2)',
                    borderLeft: '4px solid #f85149',
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', gap: '10px' }}>
                      <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>{esc.title}</span>
                      <span style={{
                        fontSize: '11px', fontWeight: 700, padding: '3px 9px', borderRadius: '5px',
                        backgroundColor: 'rgba(248,81,73,0.12)', color: '#f85149',
                        border: '1px solid rgba(248,81,73,0.3)', flexShrink: 0, fontFamily: 'var(--font-mono)'
                      }}>
                        {esc.priority?.toUpperCase()}
                      </span>
                    </div>
                    <span style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                      Status: <strong style={{ color: 'var(--text-primary)' }}>{esc.status}</strong>
                      {esc.raisedBy && <> · Raised by {esc.raisedBy}</>}
                      {esc.dueDate && <> · Due: {esc.dueDate}</>}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* ═══ RIGHT COLUMN ═══ */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>

          {/* Personal Console */}
          <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '12px', padding: '20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '18px' }}>
              <div style={{
                width: '48px', height: '48px', borderRadius: '12px',
                backgroundColor: 'rgba(99,102,241,0.15)', border: '1px solid rgba(99,102,241,0.3)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: '16px', fontWeight: 800, color: '#818cf8', fontFamily: 'var(--font-mono)',
                flexShrink: 0,
              }}>
                {currentUser.avatar}
              </div>
              <div>
                <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-primary)' }}>{currentUser.name}</div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>{currentUser.role} · {currentUser.department}</div>
              </div>
            </div>

            {/* Workload bar */}
            <div style={{ marginBottom: '18px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', alignItems: 'center' }}>
                <span style={{ fontSize: '12px', color: 'var(--text-secondary)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Workload Capacity</span>
                <span style={{ fontSize: '14px', fontFamily: 'var(--font-mono)', fontWeight: 800, color: currentUser.workload > 80 ? '#f85149' : '#38c172' }}>
                  {currentUser.workload}%
                </span>
              </div>
              <div style={{ height: '8px', borderRadius: '4px', backgroundColor: 'var(--border)' }}>
                <div style={{
                  height: '100%', borderRadius: '4px',
                  width: `${currentUser.workload}%`,
                  backgroundColor: currentUser.workload > 80 ? '#f85149' : currentUser.workload > 60 ? '#f6c23e' : '#38c172',
                  transition: 'width 0.6s ease',
                }} />
              </div>
            </div>

            {/* Stat grid */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', borderTop: '1px solid var(--border)', paddingTop: '16px' }}>
              {[
                { label: 'Project Tasks', value: myTasks.length, color: '#818cf8' },
                { label: 'Completed', value: completedToday, color: '#38c172' },
                { label: 'Pending', value: pendingTasks.length + pendingCustom.length, color: '#f6c23e' },
                { label: 'Custom Items', value: dailyPlanItems.length, color: '#38c172' },
              ].map((s, i) => (
                <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600 }}>{s.label}</span>
                  <span style={{ fontSize: '24px', fontWeight: 800, fontFamily: 'var(--font-mono)', color: s.color, lineHeight: 1.1 }}>{s.value}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Synced Calendar */}
          <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '12px', padding: '20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <Calendar size={18} style={{ color: '#818cf8' }} />
                <span style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-primary)' }}>Synced Calendar</span>
              </div>
              <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', padding: '3px 8px', border: '1px solid var(--border)', borderRadius: '5px', fontWeight: 600 }}>
                M365
              </span>
            </div>

            {!isConnected ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <p style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.6, textAlign: 'center' }}>
                  Sync Microsoft Outlook & Teams meetings with your daily workspace checklist.
                </p>
                <button className="btn btn-primary" onClick={() => handleConnectClick('both')} style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', padding: '10px', fontSize: '13px' }}>
                  <Link2 size={15} /> Connect Microsoft Suite
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                    Last sync: {lastSyncTime ? new Date(lastSyncTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Never'}
                  </span>
                  <button className="btn btn-ghost" onClick={handleSyncClick} disabled={isSyncing} style={{ padding: '5px 12px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    {isSyncing ? <Loader2 size={13} style={{ animation: 'spin 1s linear infinite' }} /> : <RefreshCw size={13} />}
                    Sync Now
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '380px', overflowY: 'auto' }}>
                  {meetings.length === 0 ? (
                    <div style={{ fontSize: '13px', color: 'var(--text-muted)', textAlign: 'center', padding: '20px 0' }}>
                      No synced events scheduled for today.
                    </div>
                  ) : (
                    meetings.map(m => {
                      const isExpanded = expandedMeetingId === m.id;
                      const isTeams = m.platform === 'Teams';
                      return (
                        <div key={m.id} style={{
                          borderRadius: '10px', overflow: 'hidden',
                          border: `1px solid ${isTeams ? 'rgba(98,100,167,0.35)' : 'rgba(0,120,212,0.35)'}`,
                          backgroundColor: 'var(--bg-elevated)',
                        }}>
                          <div style={{
                            padding: '12px 14px',
                            borderLeft: `4px solid ${isTeams ? '#6264a7' : '#0078d4'}`,
                          }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '4px', lineHeight: 1.35 }}>
                                  {m.subject}
                                </div>
                                <div style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '5px' }}>
                                  <Clock size={12} />
                                  {m.startTime} – {m.endTime}
                                </div>
                              </div>
                              <span style={{
                                fontSize: '10px', fontWeight: 700, flexShrink: 0,
                                padding: '3px 8px', borderRadius: '5px', fontFamily: 'var(--font-mono)',
                                backgroundColor: isTeams ? 'rgba(98,100,167,0.18)' : 'rgba(0,120,212,0.18)',
                                color: isTeams ? '#9b9be8' : '#8fb2ff',
                                border: `1px solid ${isTeams ? 'rgba(98,100,167,0.3)' : 'rgba(0,120,212,0.3)'}`,
                              }}>
                                {m.platform.toUpperCase()}
                              </span>
                            </div>

                            <div style={{ display: 'flex', gap: '8px', marginTop: '10px' }}>
                              {isTeams && m.link && (
                                <a href={m.link} target="_blank" rel="noreferrer" style={{
                                  padding: '5px 12px', borderRadius: '6px', textDecoration: 'none',
                                  backgroundColor: '#6264a7', color: 'white', fontSize: '12px',
                                  fontWeight: 600, display: 'flex', alignItems: 'center', gap: '5px',
                                }}>
                                  <Video size={13} /> Join Call
                                </a>
                              )}
                              <button onClick={() => setExpandedMeetingId(isExpanded ? null : m.id)} style={{
                                padding: '5px 12px', borderRadius: '6px', border: '1px solid var(--border)',
                                backgroundColor: 'transparent', color: 'var(--text-secondary)', fontSize: '12px',
                                cursor: 'pointer', fontFamily: 'inherit', fontWeight: 500,
                              }}>
                                {isExpanded ? 'Hide Details' : 'Action Items'}
                              </button>
                            </div>
                          </div>

                          {isExpanded && (
                            <div style={{ padding: '12px 14px', borderTop: '1px solid var(--border)', backgroundColor: 'var(--bg-page)' }}>
                              {m.description && (
                                <p style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: 1.6, marginBottom: '10px' }}>
                                  {m.description}
                                </p>
                              )}
                              {m.actionItems && m.actionItems.length > 0 && (
                                <div>
                                  <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '8px' }}>
                                    Action Items
                                  </div>
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                    {m.actionItems.map(item => (
                                      <div key={item.id} style={{
                                        display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px',
                                        padding: '7px 10px', borderRadius: '7px',
                                        backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border)',
                                      }}>
                                        <span style={{ fontSize: '12px', color: 'var(--text-primary)', lineHeight: 1.4 }}>{item.title}</span>
                                        <button onClick={() => handleImportActionItem(m, item)} style={{
                                          padding: '4px 10px', borderRadius: '5px', border: 'none', flexShrink: 0,
                                          backgroundColor: '#818cf8', color: 'white', fontSize: '11px',
                                          fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px', fontFamily: 'inherit',
                                        }}>
                                          <Plus size={11} /> Add
                                        </button>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                <div style={{ borderTop: '1px solid var(--border)', paddingTop: '10px', fontSize: '11px', color: 'var(--text-muted)', textAlign: 'center' }}>
                  Manage integrations in <span style={{ color: 'var(--accent)', cursor: 'pointer', fontWeight: 600 }}>Settings</span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Details Modal Overlay */}
      {selectedTask && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000
        }}>
          <div style={{
            backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '8px',
            width: '450px', padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px', position: 'relative'
          }}>
            <button 
              style={{ position: 'absolute', top: '12px', right: '12px', background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
              onClick={handleCloseModal}
            >
              <X size={16} />
            </button>

            <div>
              <span style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>Task Details</span>
              <h3 style={{ fontSize: '15px', fontWeight: 600, color: '#fff', marginTop: '2px' }}>{selectedTask.title}</h3>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', fontSize: '11px', borderBottom: '1px solid var(--border)', paddingBottom: '12px' }}>
              <div>
                <span style={{ color: 'var(--text-secondary)' }}>Assignee:</span>
                <div style={{ fontWeight: 500, color: '#fff', marginTop: '2px' }}>
                  {users.find(u => u.id === selectedTask.assigneeId)?.name || 'Unassigned'}
                </div>
              </div>
              <div>
                <span style={{ color: 'var(--text-secondary)' }}>Status:</span>
                <div style={{ marginTop: '2px' }}>
                  <span className={`badge ${selectedTask.status === 'In Progress' ? 'badge-success' : selectedTask.status === 'Paused' ? 'badge-warning' : selectedTask.status === 'Completed' ? 'badge-info' : selectedTask.status === 'Blocked' ? 'badge-danger' : 'badge-ghost'}`}>
                    {(selectedTask.status === 'To Do' || !selectedTask.status) ? 'Not Started' : selectedTask.status}
                  </span>
                </div>
              </div>
              <div>
                <span style={{ color: 'var(--text-secondary)' }}>Start Time:</span>
                <div style={{ fontWeight: 500, color: '#fff', marginTop: '2px' }}>
                  {selectedTask.startedAt ? new Date(selectedTask.startedAt).toLocaleString() : 'Not Started'}
                </div>
              </div>
              <div>
                <span style={{ color: 'var(--text-secondary)' }}>Progress:</span>
                <div style={{ fontWeight: 500, color: '#fff', marginTop: '2px' }}>
                  {selectedTask.progress || 0}%
                </div>
              </div>
              <div>
                <span style={{ color: 'var(--text-secondary)' }}>Deadline:</span>
                <div style={{ fontWeight: 500, color: '#fff', marginTop: '2px' }}>
                  {selectedTask.deadline}
                </div>
              </div>
              <div>
                <span style={{ color: 'var(--text-secondary)' }}>Remaining Time:</span>
                <div style={{ fontWeight: 500, color: 'var(--accent)', marginTop: '2px' }}>
                  {(() => {
                    if (!selectedTask.deadline) return 'No deadline';
                    const deadline = new Date(selectedTask.deadline);
                    const now = new Date();
                    const diffTime = deadline - now;
                    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
                    if (diffDays < 0) return `${Math.abs(diffDays)} days overdue`;
                    if (diffDays === 0) return 'Due today';
                    return `${diffDays} days remaining`;
                  })()}
                </div>
              </div>
            </div>

            <div style={{ fontSize: '11px' }}>
              <span style={{ color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>Task Description:</span>
              <p style={{ margin: 0, color: 'var(--text-primary)', lineHeight: 1.4 }}>
                {selectedTask.description || 'No description provided.'}
              </p>
            </div>

            <div style={{ fontSize: '11px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>Progress Logs & Notes:</span>
              <div style={{
                maxHeight: '150px', overflowY: 'auto', border: '1px solid var(--border)', borderRadius: '6px',
                padding: '10px', backgroundColor: 'var(--bg-elevated)', display: 'flex', flexDirection: 'column', gap: '8px'
              }}>
                {!selectedTask.progressNotes || selectedTask.progressNotes.length === 0 ? (
                  <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>No progress logs recorded yet.</span>
                ) : (
                  selectedTask.progressNotes.map((note, index) => (
                    <div key={index} style={{ borderBottom: index < selectedTask.progressNotes.length - 1 ? '1px solid rgba(255,255,255,0.05)' : 'none', paddingBottom: '6px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)', fontSize: '9.5px', marginBottom: '2px' }}>
                        <span>Progress: <strong>{note.progress}%</strong></span>
                        <span>{new Date(note.timestamp).toLocaleString()}</span>
                      </div>
                      <span style={{ color: '#fff', lineHeight: 1.3 }}>{note.note}</span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '4px' }}>
              <button type="button" className="btn btn-ghost" onClick={handleCloseModal}>Close</button>
            </div>
          </div>
        </div>
      )}

      <MicrosoftLoginModal isOpen={isAuthOpen} onClose={() => setIsAuthOpen(false)} onAccept={handleAuthAccept} platform={authPlatform} />
    </div>
  );
}
