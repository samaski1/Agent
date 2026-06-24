import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { generateDailyPlan } from '../data/mockData';
import { 
  Sparkles, CheckSquare, AlertTriangle, Trash2, Plus, 
  Edit2, Check, X, Calendar, ClipboardList, Video, 
  RefreshCw, ExternalLink, ListTodo, Loader2, Link2 
} from 'lucide-react';
import MicrosoftLoginModal from '../components/MicrosoftLoginModal';

export default function DailyPlan() {
  const { state, dispatch } = useApp();
  const { 
    currentUser, tasks, projects, escalations, 
    dailyPlanItems = [], meetings = [], integrations = { teamsConnected: false, outlookConnected: false },
    lastSyncTime 
  } = state;

  const [newItemTitle, setNewItemTitle] = useState('');
  const [newItemPriority, setNewItemPriority] = useState('Medium');
  
  const [editingItemId, setEditingItemId] = useState(null);
  const [editingTitleText, setEditingTitleText] = useState('');

  // Microsoft OAuth modal state
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [authPlatform, setAuthPlatform] = useState('both');
  const [isSyncing, setIsSyncing] = useState(false);
  const [expandedMeetingId, setExpandedMeetingId] = useState(null);

  if (!currentUser) return null;

  // Generate core tasks daily plan
  const plan = generateDailyPlan(currentUser.id, tasks, projects, escalations);

  const getPriorityColor = (priority) => {
    switch (priority) {
      case 'Critical': return 'var(--danger)';
      case 'High': return 'var(--warning)';
      case 'Medium': return 'var(--info)';
      default: return 'var(--text-muted)';
    }
  };

  const getPriorityBadge = (priority) => {
    switch (priority) {
      case 'Critical': return <span className="badge badge-danger" style={{ fontSize: '9px' }}>CRIT</span>;
      case 'High': return <span className="badge badge-warning" style={{ fontSize: '9px' }}>HIGH</span>;
      default: return <span className="badge" style={{ fontSize: '9px' }}>{priority}</span>;
    }
  };

  // ----------------------------------------
  // Handlers for Custom Checklist items
  // ----------------------------------------
  const handleAddCustomItem = (e) => {
    e.preventDefault();
    if (!newItemTitle.trim()) return;

    dispatch({
      type: 'ADD_PLAN_ITEM',
      payload: {
        id: `pi_${Date.now()}`,
        userId: currentUser.id,
        title: newItemTitle.trim(),
        priority: newItemPriority,
        status: 'To Do'
      }
    });

    setNewItemTitle('');
  };

  const handleToggleCustomItemStatus = (item) => {
    dispatch({
      type: 'UPDATE_PLAN_ITEM',
      payload: {
        id: item.id,
        status: item.status === 'Completed' ? 'To Do' : 'Completed'
      }
    });
  };

  const handleStartEdit = (item) => {
    setEditingItemId(item.id);
    setEditingTitleText(item.title);
  };

  const handleSaveEdit = (itemId) => {
    if (!editingTitleText.trim()) return;
    dispatch({
      type: 'UPDATE_PLAN_ITEM',
      payload: {
        id: itemId,
        title: editingTitleText.trim()
      }
    });
    setEditingItemId(null);
    setEditingTitleText('');
  };

  const handleDeleteCustomItem = (itemId) => {
    dispatch({
      type: 'DELETE_PLAN_ITEM',
      payload: itemId
    });
  };

  // ----------------------------------------
  // Handlers for Assigned Project Tasks
  // ----------------------------------------
  const handleToggleTaskStatus = (task) => {
    const newStatus = task.status === 'Completed' ? 'In Progress' : 'Completed';
    dispatch({
      type: 'UPDATE_TASK_STATUS',
      payload: { id: task.id, status: newStatus }
    });
    dispatch({
      type: 'ADD_AUDIT_LOG',
      payload: {
        action: 'UPDATE_STATUS',
        entity: 'TASK',
        entityId: task.id,
        detail: `User toggled daily task "${task.title}" to ${newStatus}`
      }
    });
  };

  // ----------------------------------------
  // Handlers for Microsoft Calendar Sync
  // ----------------------------------------
  const handleSyncClick = () => {
    setIsSyncing(true);
    setTimeout(() => {
      dispatch({ type: 'SYNC_EXTERNAL_CALENDAR' });
      setIsSyncing(false);
      dispatch({
        type: 'ADD_NOTIFICATION',
        payload: {
          id: `notif_${Date.now()}`,
          type: 'ai_insight',
          priority: 'Normal',
          title: 'Calendar Synchronized',
          message: 'Retrieved latest Microsoft Teams & Outlook meetings database.',
          timestamp: new Date().toISOString(),
          read: false
        }
      });
    }, 1200);
  };

  const handleConnectClick = (platform) => {
    setAuthPlatform(platform);
    setIsAuthOpen(true);
  };

  const handleAuthAccept = (platform) => {
    dispatch({ type: 'CONNECT_INTEGRATION', payload: platform });
    dispatch({
      type: 'ADD_AUDIT_LOG',
      payload: {
        action: 'INTEGRATION_CONNECT',
        entity: 'USER',
        entityId: currentUser.id,
        detail: `User connected Microsoft ${platform} integration.`
      }
    });
  };

  const handleImportActionItem = (meeting, actionItem) => {
    dispatch({
      type: 'ADD_PLAN_ITEM',
      payload: {
        id: `pi_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
        userId: currentUser.id,
        title: `[${meeting.platform} Action] ${actionItem.title}`,
        priority: 'High',
        status: 'To Do'
      }
    });
    dispatch({
      type: 'ADD_NOTIFICATION',
      payload: {
        id: `notif_${Date.now()}`,
        type: 'task_update',
        priority: 'Normal',
        title: 'Meeting Action Imported',
        message: `Imported "${actionItem.title}" into your Custom Daily Checklist.`,
        timestamp: new Date().toISOString(),
        read: false
      }
    });
  };

  const isConnected = integrations.teamsConnected || integrations.outlookConnected;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div>
        <h1 style={{ fontSize: '18px', fontWeight: 600, letterSpacing: '-0.02em' }}>Smart Daily Plan</h1>
        <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>
          Good morning, {currentUser.name}. Here is your customized AI-orchestrated plan for Sunday, June 21, 2026.
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '20px' }}>
        
        {/* Left Side: Tasks Checklists */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          
          {/* Section 1: Assigned Project Tasks */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <h2 style={{ fontSize: '13px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Sparkles size={14} style={{ color: 'var(--accent)' }} /> Assigned Focus Tasks
            </h2>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {tasks.filter(t => t.assigneeId === currentUser.id).length === 0 ? (
                <div className="card" style={{ padding: '20px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
                  No active project tasks allocated for today.
                </div>
              ) : (
                tasks.filter(t => t.assigneeId === currentUser.id).map(t => {
                  const proj = projects.find(p => p.id === t.projectId);
                  const isCompleted = t.status === 'Completed';
                  return (
                    <div key={t.id} className="card" style={{ 
                      padding: '12px', 
                      display: 'flex', 
                      flexDirection: 'column', 
                      gap: '8px',
                      opacity: isCompleted ? 0.6 : 1,
                      textDecoration: isCompleted ? 'line-through' : 'none'
                    }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: 1 }}>
                          <input 
                            type="checkbox"
                            checked={isCompleted}
                            onChange={() => handleToggleTaskStatus(t)}
                            style={{ cursor: 'pointer', width: '14px', height: '14px' }}
                          />
                          <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)' }}>{t.title}</span>
                        </div>
                        {getPriorityBadge(t.priority)}
                      </div>
                      
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 'var(--fs-2xs)', color: 'var(--text-secondary)' }}>
                        <span>PROJECT: {proj ? proj.code : 'TASK'} — {proj ? proj.name : 'Task'}</span>
                        <span>STATUS: {t.status} · DUE: {t.deadline}</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Section 2: Custom Checklist Actions */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <h2 style={{ fontSize: '13px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
              <ClipboardList size={14} style={{ color: 'var(--accent)' }} /> Custom Daily Checklist
            </h2>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {dailyPlanItems.length === 0 ? (
                <div className="card" style={{ padding: '16px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: 'var(--fs-sm)' }}>
                  No custom checklist items added. Use the form below or ask the AI agent to append items.
                </div>
              ) : (
                dailyPlanItems.map(item => {
                  const isEditing = editingItemId === item.id;
                  const isCompleted = item.status === 'Completed';
                  return (
                    <div key={item.id} className="card" style={{ 
                      padding: '12px', 
                      display: 'flex', 
                      justifyContent: 'space-between', 
                      alignItems: 'center',
                      opacity: isCompleted ? 0.6 : 1
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: 1 }}>
                        <input 
                          type="checkbox"
                          checked={isCompleted}
                          onChange={() => handleToggleCustomItemStatus(item)}
                          style={{ cursor: 'pointer', width: '14px', height: '14px' }}
                        />
                        
                        {isEditing ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1 }}>
                            <input 
                              type="text"
                              value={editingTitleText}
                              onChange={(e) => setEditingTitleText(e.target.value)}
                              className="form-input"
                              style={{ padding: '2px 8px', fontSize: '11px', flex: 1 }}
                            />
                            <button className="btn btn-ghost btn-icon" onClick={() => handleSaveEdit(item.id)}>
                              <Check size={12} style={{ color: 'var(--success)' }} />
                            </button>
                            <button className="btn btn-ghost btn-icon" onClick={() => setEditingItemId(null)}>
                              <X size={12} style={{ color: 'var(--danger)' }} />
                            </button>
                          </div>
                        ) : (
                          <span style={{ 
                            fontSize: '12px', 
                            fontWeight: 500, 
                            color: 'var(--text-primary)',
                            textDecoration: isCompleted ? 'line-through' : 'none'
                          }}>
                            {item.title}
                          </span>
                        )}
                      </div>
                      
                      {!isEditing && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          {getPriorityBadge(item.priority)}
                          <button className="btn btn-ghost btn-icon" onClick={() => handleStartEdit(item)} title="Edit title">
                            <Edit2 size={11} />
                          </button>
                          <button className="btn btn-ghost btn-icon" onClick={() => handleDeleteCustomItem(item.id)} title="Delete item">
                            <Trash2 size={11} style={{ color: 'var(--danger)' }} />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}

              {/* Add form */}
              <form onSubmit={handleAddCustomItem} style={{ 
                display: 'flex', 
                gap: '8px', 
                alignItems: 'center',
                marginTop: '6px',
                border: '1px dashed var(--border)',
                borderRadius: '6px',
                padding: '10px',
                backgroundColor: 'var(--bg-surface)'
              }}>
                <input 
                  type="text" 
                  placeholder="Add custom daily action..." 
                  value={newItemTitle}
                  onChange={(e) => setNewItemTitle(e.target.value)}
                  className="form-input"
                  style={{ flex: 1, padding: '4px 8px', fontSize: '11px' }}
                />
                
                <select
                  value={newItemPriority}
                  onChange={(e) => setNewItemPriority(e.target.value)}
                  className="form-select"
                  style={{ width: '90px', padding: '4px 8px', fontSize: '11px' }}
                >
                  <option value="Critical">Critical</option>
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>

                <button type="submit" className="btn btn-primary" style={{ padding: '4px 10px', fontSize: '11px' }}>
                  <Plus size={12} /> Add
                </button>
              </form>
            </div>
          </div>

          {/* Section 3: Pending Escalations */}
          {plan.escalations.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <h2 style={{ fontSize: '13px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px', marginTop: '10px' }}>
                <AlertTriangle size={14} style={{ color: 'var(--danger)' }} /> Pending Escalations
              </h2>
              {plan.escalations.map(esc => (
                <div key={esc.id} className="card" style={{ 
                  padding: '12px', 
                  borderLeft: '3px solid var(--danger)',
                  gap: '6px'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '12px', fontWeight: 600 }}>{esc.title}</span>
                    <span className="badge badge-danger" style={{ fontSize: '9px' }}>{esc.priority}</span>
                  </div>
                  <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                    Escalation status: <strong>{esc.status}</strong>. Raised by {esc.raisedBy}. Due: {esc.dueDate}.
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right Side: Stats & Calendar Panels */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <h2 style={{ fontSize: '13px', fontWeight: 600 }}>Personal Console</h2>
          
          <div className="card" style={{ gap: '16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div className="avatar" style={{ width: '32px', height: '32px', fontSize: '13px' }}>
                {currentUser.avatar}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <span style={{ fontSize: '13px', fontWeight: 600 }}>{currentUser.name}</span>
                <span style={{ fontSize: 'var(--fs-2xs)', color: 'var(--text-secondary)' }}>{currentUser.role}</span>
              </div>
            </div>
 
            <div style={{ 
              display: 'grid', 
              gridTemplateColumns: 'repeat(2, 1fr)', 
              gap: '10px',
              borderTop: '1px solid var(--border)',
              paddingTop: '14px'
            }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <span style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 600 }}>PROJECT TASKS</span>
                <span style={{ fontSize: '18px', fontWeight: 700, fontFamily: 'var(--font-mono)' }}>
                  {tasks.filter(t => t.assigneeId === currentUser.id && t.status !== 'Completed').length}
                </span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <span style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 600 }}>CUSTOM ACTIONS</span>
                <span style={{ fontSize: '18px', fontWeight: 700, fontFamily: 'var(--font-mono)', color: 'var(--accent)' }}>
                  {dailyPlanItems.filter(item => item.status !== 'Completed').length}
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', borderTop: '1px solid var(--border)', paddingTop: '14px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px' }}>
                <span style={{ color: 'var(--text-secondary)' }}>Workload Capacity</span>
                <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{currentUser.workload}%</span>
              </div>
              <div className="progress-bar">
                <div 
                  className="progress-fill" 
                  style={{ 
                    width: `${currentUser.workload}%`,
                    backgroundColor: currentUser.workload > 80 ? 'var(--danger)' : 'var(--success)'
                  }} 
                  
                />
              </div>
            </div>
          </div>

          {/* Teams & Outlook Synced Calendar Card */}
          <div className="card" style={{ gap: '12px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid var(--border)', paddingBottom: '8px' }}>
              <span className="card-title" style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '13px' }}>
                <Calendar size={13} style={{ color: 'var(--accent)' }} /> Synced Calendar
              </span>
              <span style={{ fontSize: '9px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>M365 CONNECT</span>
            </div>

            {!isConnected ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', padding: '8px 0', textAlign: 'center' }}>
                <p style={{ fontSize: '11px', color: 'var(--text-secondary)', lineHeight: '1.4' }}>
                  Sync Microsoft Outlook Events and Teams Video Calls directly with your workspace checklist.
                </p>
                <button 
                  className="btn btn-primary" 
                  onClick={() => handleConnectClick('both')}
                  style={{ width: '100%', padding: '6px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
                >
                  <Link2 size={12} /> Connect Microsoft Suite
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {/* Sync controls */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '9px', color: 'var(--text-muted)' }}>
                    Last sync: {lastSyncTime ? new Date(lastSyncTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Never'}
                  </span>
                  <button 
                    className="btn btn-ghost" 
                    onClick={handleSyncClick}
                    disabled={isSyncing}
                    style={{ padding: '2px 6px', fontSize: '10px', display: 'flex', alignItems: 'center', gap: '4px' }}
                  >
                    {isSyncing ? (
                      <Loader2 size={10} className="spinner" style={{ animation: 'spin 1s linear infinite' }} />
                    ) : (
                      <RefreshCw size={10} />
                    )}
                    Sync
                  </button>
                </div>

                {/* Calendar Schedule Agenda list */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '320px', overflowY: 'auto' }}>
                  {meetings.length === 0 ? (
                    <div style={{ fontSize: '11px', color: 'var(--text-muted)', padding: '12px 0', textAlign: 'center' }}>
                      No synced events scheduled for today.
                    </div>
                  ) : (
                    meetings.map(m => {
                      const isExpanded = expandedMeetingId === m.id;
                      return (
                        <div 
                          key={m.id} 
                          className="card" 
                          style={{ 
                            padding: '10px', 
                            backgroundColor: 'var(--bg-elevated)', 
                            borderLeft: `3px solid ${m.platform === 'Teams' ? '#462446' : '#0078d4'}`,
                            gap: '6px'
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                              <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-primary)' }}>{m.subject}</span>
                              <span style={{ fontSize: '9px', color: 'var(--text-muted)' }}>
                                {m.startTime} - {m.endTime} · by {m.organizer}
                              </span>
                            </div>
                            <span 
                              className="badge" 
                              style={{ 
                                fontSize: '8px', 
                                padding: '1px 4px',
                                color: m.platform === 'Teams' ? '#c8b4c8' : '#8fb2ff',
                                borderColor: m.platform === 'Teams' ? 'rgba(198,180,198,0.2)' : 'rgba(143,178,255,0.2)',
                                backgroundColor: 'transparent'
                              }}
                            >
                              {m.platform.toUpperCase()}
                            </span>
                          </div>

                          {isExpanded && (
                            <div style={{ 
                              borderTop: '1px solid var(--border)', 
                              paddingTop: '6px', 
                              marginTop: '2px', 
                              display: 'flex', 
                              flexDirection: 'column', 
                              gap: '6px' 
                            }}>
                              <p style={{ fontSize: '10px', color: 'var(--text-secondary)', lineHeight: '1.3' }}>
                                {m.description}
                              </p>

                              {/* Action Items list inside meetings */}
                              {m.actionItems && m.actionItems.length > 0 && (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                  <span style={{ fontSize: '9px', fontWeight: 600, color: 'var(--text-muted)' }}>MEETING ACTION ITEMS</span>
                                  {m.actionItems.map(item => (
                                    <div 
                                      key={item.id} 
                                      style={{ 
                                        display: 'flex', 
                                        justifyContent: 'space-between', 
                                        alignItems: 'center', 
                                        padding: '4px 6px',
                                        backgroundColor: 'var(--bg-surface)',
                                        border: '1px solid var(--border)',
                                        borderRadius: '4px'
                                      }}
                                    >
                                      <span style={{ fontSize: '10px', color: 'var(--text-primary)' }}>{item.title}</span>
                                      <button 
                                        className="btn btn-ghost" 
                                        onClick={() => handleImportActionItem(m, item)}
                                        title="Import into Daily Plan checklist"
                                        style={{ padding: '2px 4px', fontSize: '9px', display: 'flex', alignItems: 'center', gap: '3px' }}
                                      >
                                        <Plus size={10} /> Add
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}

                          {/* Action Bar for Synced items */}
                          <div style={{ display: 'flex', gap: '6px', marginTop: '2px' }}>
                            {m.platform === 'Teams' && m.link && (
                              <a 
                                href={m.link} 
                                target="_blank" 
                                rel="noreferrer"
                                className="btn btn-primary"
                                style={{ padding: '2px 8px', fontSize: '9px', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '3px' }}
                              >
                                <Video size={10} /> Join Call
                              </a>
                            )}
                            <button 
                              className="btn btn-ghost" 
                              onClick={() => setExpandedMeetingId(isExpanded ? null : m.id)}
                              style={{ padding: '2px 8px', fontSize: '9px' }}
                            >
                              {isExpanded ? 'Hide Details' : 'View Action Items'}
                            </button>
                          </div>

                        </div>
                      );
                    })
                  )}
                </div>

                <div style={{ borderTop: '1px solid var(--border)', paddingTop: '8px', fontSize: '9px', color: 'var(--text-muted)', textAlign: 'center' }}>
                  To disconnect or manage credentials, go to <span style={{ color: 'var(--accent)', cursor: 'pointer' }}>Settings</span>.
                </div>
              </div>
            )}

          </div>
        </div>

      </div>

      {/* Microsoft Login Modal Simulation */}
      <MicrosoftLoginModal 
        isOpen={isAuthOpen} 
        onClose={() => setIsAuthOpen(false)}
        onAccept={handleAuthAccept}
        platform={authPlatform}
      />
    </div>
  );
}
