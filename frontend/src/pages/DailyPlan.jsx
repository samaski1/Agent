import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { generateDailyPlan } from '../data/mockData';
import {
  Sparkles, Trash2, Plus, Edit2, Check, X, Calendar,
  ClipboardList, Video, RefreshCw, Loader2, Link2, Clock,
  Zap, Target, TrendingUp, AlertTriangle, Info, XCircle
} from 'lucide-react';
import MicrosoftLoginModal from '../components/MicrosoftLoginModal';
import { useToast } from '../components/Toast';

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
  const { state, rawState, dispatch } = useApp();
  const { showToast } = useToast();
  const {
    currentUser, projects, escalations,
    meetings = [],
    integrations = { teamsConnected: false, outlookConnected: false },
    lastSyncTime
  } = state;

  const [selectedUserId, setSelectedUserId] = useState(currentUser?.id);

  const [newItemTitle, setNewItemTitle] = useState('');
  const [newItemPriority, setNewItemPriority] = useState('Medium');
  const [editingItemId, setEditingItemId] = useState(null);
  const [editingTitleText, setEditingTitleText] = useState('');
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [authPlatform, setAuthPlatform] = useState('both');
  const [isSyncing, setIsSyncing] = useState(false);
  const [expandedMeetingId, setExpandedMeetingId] = useState(null);

  // States for Adding Focus Task
  const [newFocusTitle, setNewFocusTitle] = useState('');
  const [newFocusProject, setNewFocusProject] = useState('');
  const [newFocusPriority, setNewFocusPriority] = useState('Medium');
  const [newFocusDeadline, setNewFocusDeadline] = useState('');
  const [newFocusEstimate, setNewFocusEstimate] = useState('');
  const [isAddingFocusTask, setIsAddingFocusTask] = useState(false);

  if (!currentUser) return null;

  const allUsers = rawState.users || [];
  const selectedUser = allUsers.find(u => u.id === selectedUserId) || currentUser;

  const plan = generateDailyPlan(selectedUserId, rawState.tasks || [], rawState.projects || [], rawState.escalations || []);
  const isConnected = integrations.teamsConnected || integrations.outlookConnected;
  
  const myTasks = (rawState.tasks || []).filter(t => t.assigneeId === selectedUserId);
  const dailyPlanItems = (rawState.dailyPlanItems || []).filter(item => item.userId === selectedUserId);

  const pendingTasks = myTasks.filter(t => t.status !== 'Completed' && t.approvalStatus !== 'Rejected');
  const pendingCustom = dailyPlanItems.filter(i => i.status !== 'Completed');
  const completedToday = myTasks.filter(t => t.status === 'Completed' && t.approvalStatus !== 'Rejected').length + dailyPlanItems.filter(i => i.status === 'Completed').length;
  const totalItems = myTasks.length + dailyPlanItems.length;
  const completionPct = totalItems > 0 ? Math.round((completedToday / totalItems) * 100) : 0;

  const todayStr = new Date().toLocaleDateString('en-IN', {
    weekday: 'long', day: '2-digit', month: 'long', year: 'numeric'
  });

  const handleAddCustomItem = (e) => {
    e.preventDefault();
    if (!newItemTitle.trim()) return;
    dispatch({ type: 'ADD_PLAN_ITEM', payload: { id: `pi_${Date.now()}`, userId: selectedUserId, title: newItemTitle.trim(), priority: newItemPriority, status: 'To Do' } });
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
      dispatch({ type: 'ADD_NOTIFICATION', payload: { id: `notif_${Date.now()}`, type: 'task_update', priority: 'Normal', title: 'Calendar Synchronized', message: 'Retrieved latest Microsoft meetings.', timestamp: new Date().toISOString(), read: false } });
    }, 1200);
  };

  const handleConnectClick = (platform) => { setAuthPlatform(platform); setIsAuthOpen(true); };
  const handleAuthAccept = (platform) => dispatch({ type: 'CONNECT_INTEGRATION', payload: platform });

  const handleImportActionItem = (meeting, actionItem) => {
    dispatch({ type: 'ADD_PLAN_ITEM', payload: { id: `pi_${Date.now()}`, userId: selectedUserId, title: `[${meeting.platform}] ${actionItem.title}`, priority: 'High', status: 'To Do' } });
  };

  const handleAddFocusTask = (e) => {
    e.preventDefault();
    if (!newFocusTitle.trim() || !newFocusProject) return;

    const isManagerOrPMO = ['Manager', 'PMO'].includes(currentUser.role);
    const newTaskId = `t_focus_${Date.now()}`;
    
    const newTask = {
      id: newTaskId,
      projectId: newFocusProject,
      title: newFocusTitle.trim(),
      description: `Added by ${currentUser.name} via Daily Plan`,
      status: 'To Do',
      priority: newFocusPriority,
      assigneeId: selectedUserId,
      deadline: newFocusDeadline,
      progress: 0,
      estimatedHours: parseInt(newFocusEstimate) || 0,
      loggedHours: 0,
      approvalStatus: isManagerOrPMO ? 'Approved' : 'Pending'
    };

    dispatch({ type: 'ADD_TASK', payload: newTask });

    // Send notification/audit log
    if (!isManagerOrPMO) {
      // Create an Activity Request so it appears in Activity Requests page for manager review
      const proj = projects.find(p => p.id === newFocusProject);
      dispatch({
        type: 'ADD_ACTIVITY_REQUEST',
        payload: {
          id: `ar_${Date.now()}`,
          title: newFocusTitle.trim(),
          description: `Focus task requested via Daily Plan under project "${proj?.name || newFocusProject}"`,
          category: 'Small Enhancement',
          relatedTaskId: null,
          relatedTaskTitle: null,
          projectId: newFocusProject,
          estimatedHours: parseInt(newFocusEstimate) || 0,
          requestedBy: currentUser.id,
          requestedByName: currentUser.name,
          requestedAt: new Date().toISOString(),
          status: 'Pending',
          reviewedBy: null,
          reviewedByName: null,
          reviewedAt: null,
          rejectReason: null,
          convertedTaskId: newTaskId
        }
      });

      // Notify managers
      const managers = allUsers.filter(u => u.role === 'Manager' || u.role === 'PMO');
      managers.forEach(mgr => {
        dispatch({
          type: 'ADD_NOTIFICATION',
          payload: {
            id: `n_${Date.now()}_${mgr.id}`,
            type: 'task_update',
            priority: 'Normal',
            title: 'Focus Task Approval Required',
            message: `${currentUser.name} requested focus task: "${newFocusTitle.trim()}"`,
            timestamp: new Date().toISOString(),
            read: false,
            projectId: newFocusProject,
            navigateTo: '/activity-requests'
          }
        });
      });

      dispatch({
        type: 'ADD_AUDIT_LOG',
        payload: {
          actionType: 'FOCUS_TASK_REQUESTED',
          entity: `Task (${newTaskId})`,
          detail: `${currentUser.name} requested focus task: "${newFocusTitle.trim()}"`,
          ipAddress: '127.0.0.1'
        }
      });
      
      showToast('Focus task submitted to manager for approval.', 'info');
    } else {
      // Auto-approved since manager added it
      dispatch({
        type: 'ADD_AUDIT_LOG',
        payload: {
          actionType: 'FOCUS_TASK_ADDED_BY_MANAGER',
          entity: `Task (${newTaskId})`,
          detail: `Manager ${currentUser.name} added focus task: "${newFocusTitle.trim()}" directly for user ${selectedUser.name}`,
          ipAddress: '127.0.0.1'
        }
      });

      if (selectedUserId !== currentUser.id) {
        dispatch({
          type: 'ADD_NOTIFICATION',
          payload: {
            id: `n_${Date.now()}_assigned`,
            type: 'task_update',
            priority: 'Normal',
            title: 'New Focus Task Assigned',
            message: `Manager ${currentUser.name} added task "${newFocusTitle.trim()}" directly to your focus list.`,
            timestamp: new Date().toISOString(),
            read: false,
            projectId: newFocusProject,
            navigateTo: '/daily-plan'
          }
        });
      }
      
      showToast('Focus task added to plan.', 'success');
    }

    setNewFocusTitle('');
    setNewFocusPriority('Medium');
    setNewFocusEstimate('');
    setIsAddingFocusTask(false);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>

      {/* ── Page Header ── */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '20px', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <h1 style={{ fontSize: '22px', fontWeight: 700, letterSpacing: '-0.03em', color: 'var(--text-primary)', margin: 0 }}>
              Smart Daily Plan
            </h1>
            {/* User Selector Dropdown for Managers/PMO */}
            {['Manager', 'PMO'].includes(currentUser.role) && (
              <div style={{
                display: 'flex', alignItems: 'center', gap: '8px',
                backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border)',
                borderRadius: '8px', padding: '4px 10px'
              }}>
                <span style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 600 }}>Viewing:</span>
                <select
                  value={selectedUserId}
                  onChange={(e) => setSelectedUserId(e.target.value)}
                  style={{
                    backgroundColor: 'transparent', color: 'var(--text-primary)',
                    border: 'none', fontSize: '12px', fontWeight: 700,
                    outline: 'none', cursor: 'pointer', fontFamily: 'inherit'
                  }}
                >
                  {allUsers.map(u => (
                    <option key={u.id} value={u.id} style={{ backgroundColor: 'var(--bg-surface)' }}>
                      {u.name} ({u.role})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
          <p style={{ fontSize: '13px', color: 'var(--text-secondary)', margin: 0 }}>
            Focus plan for <strong style={{ color: 'var(--text-primary)' }}>{selectedUser.name}</strong> ({selectedUser.role}).
          </p>
          <p style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.06em', margin: 0 }}>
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

          {/* Section 1 — Assigned Project Tasks */}
          <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '12px', padding: '22px' }}>
            <SectionHeader icon={Sparkles} title="Assigned Focus Tasks" iconColor="#818cf8" count={myTasks.length} />

            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '14px' }}>
              {myTasks.length === 0 ? (
                <div style={{ padding: '28px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px', borderRadius: '8px', border: '1px dashed var(--border)' }}>
                  No active project tasks allocated for today.
                </div>
              ) : (
                myTasks.map(t => {
                  const proj = projects.find(p => p.id === t.projectId);
                  const isDone = t.status === 'Completed';
                  const isBlocked = t.status === 'Blocked';
                  const isPendingApproval = t.approvalStatus === 'Pending';
                  const isOnHold = t.approvalStatus === 'Hold';
                  const isRejected = t.approvalStatus === 'Rejected';
                  
                  // Disable checking off unless approved
                  const checkboxDisabled = isPendingApproval || isOnHold || isRejected;

                  // Border and background styles
                  let cardBg = isDone ? 'var(--bg-page)' : 'var(--bg-elevated)';
                  let cardBorder = isBlocked ? 'rgba(248,81,73,0.3)' : 'var(--border)';
                  let cardBorderLeftColor = isDone ? 'var(--border)' : isBlocked ? '#f85149' : '#818cf8';

                  if (isPendingApproval) {
                    cardBg = 'rgba(255, 140, 0, 0.03)';
                    cardBorder = '1px dashed rgba(255, 140, 0, 0.4)';
                    cardBorderLeftColor = '#ff8c00';
                  } else if (isOnHold) {
                    cardBg = 'rgba(246, 194, 62, 0.03)';
                    cardBorder = '1px dashed rgba(246, 194, 62, 0.4)';
                    cardBorderLeftColor = '#f6c23e';
                  } else if (isRejected) {
                    cardBg = 'rgba(248, 81, 73, 0.02)';
                    cardBorder = '1px solid rgba(248, 81, 73, 0.2)';
                    cardBorderLeftColor = '#f85149';
                  }

                  return (
                    <div key={t.id} style={{
                      display: 'flex', flexDirection: 'column', gap: '10px',
                      padding: '14px 16px', borderRadius: '10px',
                      backgroundColor: cardBg,
                      border: `1px solid ${cardBorder}`,
                      borderLeft: `4px solid ${cardBorderLeftColor}`,
                      opacity: isDone ? 0.65 : 1,
                      transition: 'all 0.2s ease',
                    }}>
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '14px' }}>
                        {/* Checkbox button */}
                        <button
                          onClick={() => {
                            if (checkboxDisabled) {
                              showToast('This task is locked until manager approval.', 'warning');
                              return;
                            }
                            handleToggleTask(t);
                          }}
                          disabled={checkboxDisabled}
                          title={checkboxDisabled ? 'Locked (Requires approval)' : isDone ? 'Mark incomplete' : 'Mark complete'}
                          style={{
                            width: '22px', height: '22px', borderRadius: '6px', flexShrink: 0, marginTop: '2px',
                            border: `2px solid ${isDone ? '#38c172' : checkboxDisabled ? 'rgba(255,255,255,0.1)' : 'var(--border)'}`,
                            backgroundColor: isDone ? '#38c172' : 'transparent',
                            cursor: checkboxDisabled ? 'not-allowed' : 'pointer', 
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            transition: 'all 0.15s', padding: 0,
                            opacity: checkboxDisabled ? 0.5 : 1
                          }}
                        >
                          {isDone ? (
                            <Check size={13} color="white" strokeWidth={3} />
                          ) : checkboxDisabled ? (
                            <Clock size={11} style={{ color: 'var(--text-muted)' }} />
                          ) : null}
                        </button>

                        <div style={{ flex: 1, minWidth: 0 }}>
                          {/* Title row */}
                          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px', marginBottom: '6px' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                              <span style={{
                                fontSize: '14px', fontWeight: 600, lineHeight: 1.4,
                                color: isDone ? 'var(--text-muted)' : 'var(--text-primary)',
                                textDecoration: isDone ? 'line-through' : 'none',
                              }}>
                                {t.title}
                              </span>
                              {/* Task Approval Badges */}
                              {isPendingApproval && (
                                <span style={{ fontSize: '10px', color: '#ff8c00', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '4px' }}>
                                  <AlertTriangle size={11} /> PENDING MANAGER APPROVAL
                                </span>
                              )}
                              {isOnHold && (
                                <span style={{ fontSize: '10px', color: '#f6c23e', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '4px' }}>
                                  <Info size={11} /> ON HOLD
                                </span>
                              )}
                              {isRejected && (
                                <span style={{ fontSize: '10px', color: '#f85149', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '4px' }}>
                                  <XCircle size={11} /> REJECTED BY MANAGER
                                </span>
                              )}
                            </div>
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
                            {t.estimatedHours > 0 && (
                              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                                Est: {t.estimatedHours}h
                              </span>
                            )}
                          </div>

                          {/* Progress bar */}
                          {!isPendingApproval && !isRejected && (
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
                          )}
                        </div>
                      </div>

                      {/* Manager Decision Console inside task card */}
                      {['Manager', 'PMO'].includes(currentUser.role) && (isPendingApproval || isOnHold || isRejected) && (
                        <div style={{
                          display: 'flex', alignItems: 'center', gap: '8px',
                          marginTop: '4px', paddingTop: '8px', borderTop: '1px solid var(--border)',
                          justifyContent: 'flex-end'
                        }}>
                          <span style={{ fontSize: '11px', color: 'var(--text-secondary)', marginRight: 'auto', fontWeight: 600 }}>
                            Manager Actions:
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              dispatch({ type: 'UPDATE_TASK', payload: { id: t.id, approvalStatus: 'Approved' } });
                              showToast('Task approved successfully.', 'success');
                            }}
                            style={{
                              padding: '4px 10px', borderRadius: '5px', border: 'none',
                              backgroundColor: 'rgba(56, 193, 114, 0.15)', color: '#38c172',
                              fontSize: '11px', fontWeight: 600, cursor: 'pointer'
                            }}
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              dispatch({ type: 'UPDATE_TASK', payload: { id: t.id, approvalStatus: 'Hold' } });
                              showToast('Task placed on hold.', 'info');
                            }}
                            style={{
                              padding: '4px 10px', borderRadius: '5px', border: 'none',
                              backgroundColor: 'rgba(246, 194, 62, 0.15)', color: '#f6c23e',
                              fontSize: '11px', fontWeight: 600, cursor: 'pointer'
                            }}
                          >
                            Hold
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              dispatch({ type: 'UPDATE_TASK', payload: { id: t.id, approvalStatus: 'Rejected' } });
                              showToast('Task request rejected.', 'error');
                            }}
                            style={{
                              padding: '4px 10px', borderRadius: '5px', border: 'none',
                              backgroundColor: 'rgba(248, 81, 73, 0.15)', color: '#f85149',
                              fontSize: '11px', fontWeight: 600, cursor: 'pointer'
                            }}
                          >
                            Reject
                          </button>
                          {isRejected && (
                            <button
                              type="button"
                              onClick={() => {
                                dispatch({ type: 'DELETE_TASK', payload: t.id });
                                showToast('Rejected task deleted.', 'success');
                              }}
                              style={{
                                padding: '4px 10px', borderRadius: '5px', border: 'none',
                                backgroundColor: 'transparent', color: '#f85149',
                                fontSize: '11px', fontWeight: 600, cursor: 'pointer'
                              }}
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Request/Add Focus Task Form inside Section 1 */}
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: '16px', marginTop: '16px' }}>
              {isAddingFocusTask ? (
                <form onSubmit={handleAddFocusTask} style={{
                  padding: '16px', borderRadius: '10px',
                  backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)',
                  display: 'flex', flexDirection: 'column', gap: '12px'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)' }}>
                      {currentUser.role === 'Team Member' ? 'Request Focus Task' : 'Add Focus Task'}
                    </span>
                    <button type="button" onClick={() => setIsAddingFocusTask(false)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center' }}>
                      <X size={16} style={{ color: 'var(--text-muted)' }} />
                    </button>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <label style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 600 }}>TASK TITLE</label>
                    <input
                      type="text"
                      placeholder="e.g. Sub-task for Sun Dharma"
                      value={newFocusTitle}
                      onChange={e => setNewFocusTitle(e.target.value)}
                      required
                      style={{
                        padding: '8px 12px', borderRadius: '6px', fontSize: '13px',
                        border: '1px solid var(--border)', backgroundColor: 'var(--bg-surface)',
                        color: 'var(--text-primary)', outline: 'none'
                      }}
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <label style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 600 }}>PROJECT</label>
                      <select
                        value={newFocusProject}
                        onChange={e => setNewFocusProject(e.target.value)}
                        required
                        style={{
                          padding: '8px 10px', borderRadius: '6px', fontSize: '13px',
                          border: '1px solid var(--border)', backgroundColor: 'var(--bg-surface)',
                          color: 'var(--text-primary)', outline: 'none'
                        }}
                      >
                        <option value="">Select Project</option>
                        {projects.map(p => (
                          <option key={p.id} value={p.id}>{p.code} - {p.name}</option>
                        ))}
                      </select>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <label style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 600 }}>PRIORITY</label>
                      <select
                        value={newFocusPriority}
                        onChange={e => setNewFocusPriority(e.target.value)}
                        style={{
                          padding: '8px 10px', borderRadius: '6px', fontSize: '13px',
                          border: '1px solid var(--border)', backgroundColor: 'var(--bg-surface)',
                          color: 'var(--text-primary)', outline: 'none'
                        }}
                      >
                        {['Critical', 'High', 'Medium', 'Low'].map(p => (
                          <option key={p} value={p}>{p}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <label style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 600 }}>DEADLINE</label>
                      <input
                        type="date"
                        value={newFocusDeadline}
                        onChange={e => setNewFocusDeadline(e.target.value)}
                        required
                        style={{
                          padding: '8px 12px', borderRadius: '6px', fontSize: '13px',
                          border: '1px solid var(--border)', backgroundColor: 'var(--bg-surface)',
                          color: 'var(--text-primary)', outline: 'none'
                        }}
                      />
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <label style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 600 }}>EST. HOURS</label>
                      <input
                        type="number"
                        placeholder="e.g. 4"
                        value={newFocusEstimate}
                        onChange={e => setNewFocusEstimate(e.target.value)}
                        style={{
                          padding: '8px 12px', borderRadius: '6px', fontSize: '13px',
                          border: '1px solid var(--border)', backgroundColor: 'var(--bg-surface)',
                          color: 'var(--text-primary)', outline: 'none'
                        }}
                      />
                    </div>
                  </div>

                  <button type="submit" style={{
                    padding: '8px 16px', borderRadius: '6px', border: 'none',
                    backgroundColor: '#818cf8', color: 'white', fontSize: '13px',
                    fontWeight: 600, cursor: 'pointer', transition: 'all 0.15s',
                    marginTop: '4px'
                  }}>
                    {currentUser.role === 'Team Member' ? 'Submit for Approval' : 'Add Task'}
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setIsAddingFocusTask(true);
                    if (projects.length > 0) setNewFocusProject(projects[0].id);
                    setNewFocusDeadline(new Date(Date.now() + 86400000).toISOString().substring(0, 10)); // tomorrow
                  }}
                  style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
                    padding: '10px 14px', borderRadius: '8px', border: '1px dashed var(--border)',
                    backgroundColor: 'var(--bg-page)', color: 'var(--text-secondary)',
                    fontSize: '13px', fontWeight: 600, cursor: 'pointer', width: '100%',
                    transition: 'all 0.25s'
                  }}
                >
                  <Plus size={15} />
                  {currentUser.role === 'Team Member' ? 'Request focus task...' : 'Add focus task to plan...'}
                </button>
              )}
            </div>
          </div>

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

      <MicrosoftLoginModal isOpen={isAuthOpen} onClose={() => setIsAuthOpen(false)} onAccept={handleAuthAccept} platform={authPlatform} />
    </div>
  );
}
