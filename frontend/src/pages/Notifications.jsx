import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { 
  Bell, AlertTriangle, CheckCircle, Zap, DollarSign, Check, 
  Send, Clock, User, AlertOctagon, Info, Sparkles, Trash2, Eye,
  ExternalLink, ArrowRight, X, FolderKanban, CheckSquare, Shield, Building2
} from 'lucide-react';
import SendReminderModal from '../components/SendReminderModal';
import { useToast } from '../components/Toast';

export default function Notifications() {
  const { state, dispatch } = useApp();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { notifications = [], projects = [], tasks = [], currentUser } = state;
  const [filter, setFilter] = useState('All');
  const [showReminderModal, setShowReminderModal] = useState(false);
  const [selectedNotif, setSelectedNotif] = useState(null);

  const isManager = currentUser?.role === 'Manager';

  const handleMarkRead = (id, title) => {
    dispatch({ type: 'MARK_NOTIFICATION_READ', payload: id });
    showToast(`Marked "${title}" as read`, 'info');
  };

  const handleDeleteNotif = (id, title) => {
    dispatch({ type: 'DELETE_NOTIFICATION', payload: id });
    showToast(`Deleted notification "${title}"`, 'info');
    if (selectedNotif?.id === id) {
      setSelectedNotif(null);
    }
  };

  const handleMarkAllRead = () => {
    dispatch({ type: 'MARK_ALL_NOTIFICATIONS_READ' });
    showToast('All notifications marked as read', 'success');
  };

  // Reminders sent by this manager (for history tab)
  const sentReminders = isManager
    ? notifications.filter(n => n.type === 'reminder' && n.senderId === currentUser.id)
    : [];

  const unreadCount = notifications.filter(n => !n.read).length;
  const criticalCount = notifications.filter(n => n.priority === 'Critical' && !n.read).length;
  const highCount = notifications.filter(n => n.priority === 'High' && !n.read).length;

  const filtered = notifications.filter(n => {
    if (filter === 'Sent Reminders') return n.type === 'reminder' && n.senderId === currentUser?.id;
    if (filter === 'All') return true;
    if (filter === 'Unread') return !n.read;
    return n.priority === 'Critical' || n.priority === 'High';
  });

  const getNotificationIcon = (type) => {
    switch (type) {
      case 'escalation': 
        return <AlertOctagon size={16} style={{ color: '#f85149' }} />;
      case 'deadline': 
        return <AlertTriangle size={16} style={{ color: '#ff8c00' }} />;
      case 'task_update': 
        return <CheckCircle size={16} style={{ color: '#38c172' }} />;
      case 'budget': 
        return <DollarSign size={16} style={{ color: '#818cf8' }} />;
      case 'reminder': 
        return <Bell size={16} style={{ color: '#c084fc' }} />;
      default: 
        return <Bell size={16} style={{ color: 'var(--text-muted)' }} />;
    }
  };

  const getPriorityConfig = (priority) => {
    switch (priority) {
      case 'Critical': 
        return { color: '#f85149', bg: 'rgba(248,81,73,0.12)', border: 'rgba(248,81,73,0.3)' };
      case 'High': 
        return { color: '#ff8c00', bg: 'rgba(255,140,0,0.12)', border: 'rgba(255,140,0,0.3)' };
      case 'Medium': 
        return { color: '#f6c23e', bg: 'rgba(246,194,62,0.12)', border: 'rgba(246,194,62,0.3)' };
      case 'Low': 
        return { color: '#38c172', bg: 'rgba(56,193,114,0.12)', border: 'rgba(56,193,114,0.3)' };
      default: 
        return { color: 'var(--text-muted)', bg: 'var(--bg-page)', border: 'var(--border)' };
    }
  };

  const resolveNotificationRoute = (notif) => {
    let path = notif.navigateTo;
    let tId = notif.taskId;

    const title = notif.title ? notif.title.toLowerCase() : '';
    const message = notif.message ? notif.message.toLowerCase() : '';

    // 1. Workspace Access Requests
    if (notif.type === 'workspace_request' || title.includes('workspace') || notif.navigateTo?.startsWith('/workspaces')) {
      if (notif.navigateTo) {
        return notif.navigateTo.includes('tab=') ? notif.navigateTo : `${notif.navigateTo}?tab=requests`;
      }
      return '/workspaces';
    }

    // Override if it is about a task approval or request
    if (title.includes('approval') || title.includes('request') || message.includes('requested focus task') || message.includes('approval')) {
      path = '/activity-requests';
    }

    if (!path || path === '/notifications') {
      const type = notif.type;

      if (type === 'escalation' || title.includes('escalation') || title.includes('blocker') || title.includes('failure')) {
        path = '/escalations';
      } else if (type === 'budget' || title.includes('budget') || title.includes('allocations') || title.includes('spending')) {
        path = '/budget';
      } else if (type === 'deadline' || title.includes('due') || title.includes('overdue') || title.includes('deadline')) {
        path = '/tasks';
      } else if (type === 'reminder' || title.includes('reminder') || title.includes('nudge')) {
        path = '/daily-plan';
      } else if (type === 'milestone' || title.includes('milestone') || title.includes('project provisioned')) {
        path = '/projects';
      } else if (type === 'task_update' || title.includes('task') || message.includes('assigned task') || title.includes('assign') || message.includes('assigned to task')) {
        path = '/tasks';
      } else {
        path = '/daily-plan';
      }
    }

    if (!tId) {
      const messageLower = notif.message ? notif.message.toLowerCase() : '';
      const titleLower = notif.title ? notif.title.toLowerCase() : '';
      const matchedTask = tasks.find(t => {
        if (!t.title) return false;
        const tTitle = t.title.toLowerCase();
        return messageLower.includes(tTitle) || tTitle.includes(messageLower) || messageLower.includes(t.id.toLowerCase()) || titleLower.includes(tTitle);
      });
      if (matchedTask) {
        tId = matchedTask.id;
      }
    }

    // Role-based path safety
    if (currentUser?.role === 'Team Member') {
      const blockedPaths = ['/resources', '/dependencies', '/risks', '/escalations', '/budget', '/reports', '/audit-log', '/analytics', '/board-deck', '/projects'];
      const basePath = path.split('?')[0];
      if (blockedPaths.includes(basePath)) {
        path = '/tasks';
      }
    }

    // Append query parameter if task ID is resolved
    if (tId && !path.includes('taskId=')) {
      path = `${path}${path.includes('?') ? '&' : '?'}taskId=${tId}`;
    }

    return path;
  };

  const getRouteLabel = (resolvedPath) => {
    if (!resolvedPath) return 'View Details';
    const route = resolvedPath.split('?')[0];
    const labels = {
      '/daily-plan': 'Daily Plan',
      '/tasks': 'Task Board',
      '/escalations': 'Escalations',
      '/dependencies': 'Dependencies',
      '/budget': 'Budget',
      '/projects': 'Projects',
      '/settings': 'Settings',
      '/notifications': 'Notifications',
      '/collaboration': 'Collaboration',
      '/resources': 'Resources',
      '/workspaces': 'Workspaces',
    };
    if (route.startsWith('/workspaces')) return 'Workspace Requests';
    return labels[route] || route.replace('/', '').replace(/-/g, ' ');
  };
  const handleNavigate = (resolvedPath, notif) => {
    if (!notif.read) {
      dispatch({ type: 'MARK_NOTIFICATION_READ', payload: notif.id });
    }
    if (resolvedPath) {
      const basePath = resolvedPath.split('?')[0];
      if (basePath === '/notifications') {
        setSelectedNotif(notif);
      } else {
        showToast(`Navigating to ${getRouteLabel(resolvedPath)}...`, 'info');
        navigate(resolvedPath);
      }
    } else {
      setSelectedNotif(notif);
    }
  };

  const tabs = isManager
    ? ['All', 'Unread', 'Critical', 'Sent Reminders']
    : ['All', 'Unread', 'Critical'];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      
      {/* Page Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '16px' }}>
        <div>
          <h1 style={{ fontSize: '22px', fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--text-primary)' }}>Notification Center</h1>
          <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginTop: '4px' }}>
            Real-time workspace alerts, compliance updates, and autonomous agency reports (Synced to Supabase Cloud).
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
          {isManager && (
            <button
              className="btn btn-primary"
              onClick={() => setShowReminderModal(true)}
              style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              <Send size={14} /> Send Team Nudge
            </button>
          )}

          {unreadCount > 0 && (
            <button
              className="btn btn-secondary"
              onClick={handleMarkAllRead}
              style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              <Check size={14} /> Mark All Read ({unreadCount})
            </button>
          )}
        </div>
      </div>

      {/* Overview Stat Badges */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
        gap: '12px'
      }}>
        <div style={{
          padding: '16px',
          borderRadius: '10px',
          border: '1px solid var(--border)',
          backgroundColor: 'var(--bg-surface)',
          display: 'flex',
          alignItems: 'center',
          gap: '14px'
        }}>
          <div style={{
            width: '40px',
            height: '40px',
            borderRadius: '8px',
            backgroundColor: 'rgba(134, 188, 37, 0.12)',
            border: '1px solid rgba(134, 188, 37, 0.3)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#86bc25'
          }}>
            <Bell size={20} />
          </div>
          <div>
            <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--text-primary)' }}>{notifications.length}</div>
            <div style={{ fontSize: '11px', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Total System Alerts</div>
          </div>
        </div>

        <div style={{
          padding: '16px',
          borderRadius: '10px',
          border: '1px solid var(--border)',
          backgroundColor: 'var(--bg-surface)',
          display: 'flex',
          alignItems: 'center',
          gap: '14px'
        }}>
          <div style={{
            width: '40px',
            height: '40px',
            borderRadius: '8px',
            backgroundColor: unreadCount > 0 ? 'rgba(255, 140, 0, 0.12)' : 'var(--bg-page)',
            border: `1px solid ${unreadCount > 0 ? 'rgba(255, 140, 0, 0.3)' : 'var(--border)'}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: unreadCount > 0 ? '#ff8c00' : 'var(--text-muted)'
          }}>
            <Zap size={20} />
          </div>
          <div>
            <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--text-primary)' }}>{unreadCount}</div>
            <div style={{ fontSize: '11px', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>Unread Alerts</div>
          </div>
        </div>

        <div style={{
          padding: '16px',
          borderRadius: '10px',
          border: '1px solid var(--border)',
          backgroundColor: 'var(--bg-surface)',
          display: 'flex',
          alignItems: 'center',
          gap: '14px'
        }}>
          <div style={{
            width: '40px',
            height: '40px',
            borderRadius: '8px',
            backgroundColor: criticalCount > 0 ? 'rgba(248, 81, 73, 0.12)' : 'var(--bg-page)',
            border: `1px solid ${criticalCount > 0 ? 'rgba(248, 81, 73, 0.3)' : 'var(--border)'}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: criticalCount > 0 ? '#f85149' : 'var(--text-muted)'
          }}>
            <AlertOctagon size={20} />
          </div>
          <div>
            <div style={{ fontSize: '20px', fontWeight: 800, color: 'var(--text-primary)' }}>{criticalCount + highCount}</div>
            <div style={{ fontSize: '11px', color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>High Priority Blockers</div>
          </div>
        </div>
      </div>

      {/* Tabs Filter */}
      <div style={{ display: 'flex', gap: '8px', borderBottom: '1px solid var(--border)', paddingBottom: '8px' }}>
        {tabs.map(t => (
          <button
            key={t}
            onClick={() => setFilter(t)}
            style={{
              padding: '6px 14px',
              borderRadius: '6px',
              border: 'none',
              backgroundColor: filter === t ? 'var(--bg-elevated)' : 'transparent',
              color: filter === t ? 'var(--text-primary)' : 'var(--text-secondary)',
              fontSize: '12px',
              fontWeight: filter === t ? 600 : 400,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px'
            }}
          >
            {t}
            {t === 'Unread' && unreadCount > 0 && (
              <span style={{
                backgroundColor: '#ff8c00',
                color: 'white',
                fontSize: '10px',
                fontWeight: 700,
                padding: '0 6px',
                borderRadius: '10px'
              }}>
                {unreadCount}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Feed Container */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {filtered.length === 0 ? (
          <div style={{
            padding: '48px',
            textAlign: 'center',
            color: 'var(--text-muted)',
            fontSize: '13px',
            border: '1px dashed var(--border)',
            borderRadius: '12px',
            backgroundColor: 'var(--bg-surface)'
          }}>
            <Bell size={24} style={{ margin: '0 auto 12px', opacity: 0.3 }} />
            <div>No notifications found in this category.</div>
          </div>
        ) : (
          filtered.map(notif => {
            const rawProjects = rawState.projects || [];
            const rawWorkspaces = rawState.workspaces || [];
            const proj = rawProjects.find(p => p.id === notif.projectId);
            const notifWs = rawWorkspaces.find(w => w.id === notif.workspace_id || w.id === proj?.workspace_id);
            const workspaceName = notif.workspaceName || notifWs?.name || null;

            const isSentReminder = notif.type === 'reminder' && notif.senderId === currentUser?.id;
            const pConfig = getPriorityConfig(notif.priority);
            const resolvedPath = resolveNotificationRoute(notif);

            return (
              <div
                key={notif.id}
                onClick={() => {
                  if (!notif.read) {
                    dispatch({ type: 'MARK_NOTIFICATION_READ', payload: notif.id });
                  }
                  setSelectedNotif(notif);
                }}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '16px',
                  padding: '18px 20px',
                  border: '1px solid var(--border)',
                  borderRadius: '10px',
                  backgroundColor: notif.read ? 'var(--bg-surface)' : 'var(--bg-elevated)',
                  transition: 'all 0.15s ease',
                  borderLeft: `4px solid ${notif.read ? 'var(--border)' : pConfig.color}`,
                  boxShadow: notif.read ? 'none' : '0 4px 12px rgba(0,0,0,0.08)',
                  cursor: 'pointer'
                }}
                onMouseEnter={e => {
                  e.currentTarget.style.borderColor = 'var(--accent)';
                }}
                onMouseLeave={e => {
                  e.currentTarget.style.borderColor = 'var(--border)';
                }}
              >
                {/* Visual Icon Badge */}
                <div style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '8px',
                  backgroundColor: notif.read ? 'var(--bg-page)' : pConfig.bg,
                  border: `1px solid ${notif.read ? 'var(--border)' : pConfig.border}`,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}>
                  {getNotificationIcon(notif.type)}
                </div>

                {/* Content Area */}
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '6px', minWidth: 0 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <span style={{ 
                        fontSize: '14px', 
                        fontWeight: notif.read ? 600 : 700, 
                        color: notif.read ? 'var(--text-secondary)' : 'var(--text-primary)' 
                      }}>
                        {notif.title}
                      </span>
                      {notif.priority && (
                        <span style={{
                          fontSize: '10px',
                          fontWeight: 700,
                          fontFamily: 'var(--font-mono)',
                          padding: '2px 8px',
                          borderRadius: '4px',
                          color: pConfig.color,
                          backgroundColor: pConfig.bg,
                          border: `1px solid ${pConfig.border}`
                        }}>
                          {notif.priority.toUpperCase()}
                        </span>
                      )}
                    </div>
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <Clock size={11} />
                      {new Date(notif.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>

                  <p style={{ 
                    fontSize: '13px', 
                    color: 'var(--text-secondary)', 
                    lineHeight: 1.5, 
                    margin: 0 
                  }}>
                    {notif.message}
                  </p>

                  {/* Metadata labels */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '4px', flexWrap: 'wrap' }}>
                    {workspaceName && (
                      <span style={{ 
                        fontSize: '10px', 
                        fontWeight: 700,
                        color: 'var(--accent)',
                        display: 'flex', 
                        alignItems: 'center', 
                        gap: '4px',
                        backgroundColor: 'rgba(134, 188, 37, 0.1)',
                        padding: '2px 8px',
                        borderRadius: '4px',
                        border: '1px solid rgba(134, 188, 37, 0.25)',
                        letterSpacing: '0.03em'
                      }}>
                        <Building2 size={10} />
                        {workspaceName.toUpperCase()}
                      </span>
                    )}

                    {notif.type === 'reminder' && notif.senderName && (
                      <span style={{ 
                        fontSize: '10.5px', 
                        color: 'var(--text-muted)', 
                        display: 'flex', 
                        alignItems: 'center', 
                        gap: '4px',
                        backgroundColor: 'var(--bg-page)',
                        padding: '2px 8px',
                        borderRadius: '4px',
                        border: '1px solid var(--border)'
                      }}>
                        <User size={10} />
                        {isSentReminder ? 'SENT BY YOU' : `FROM: ${notif.senderName.toUpperCase()}`}
                      </span>
                    )}

                    {proj && (
                      <span style={{ 
                        fontSize: '10.5px', 
                        fontFamily: 'var(--font-mono)', 
                        color: 'var(--text-muted)',
                        backgroundColor: 'var(--bg-page)',
                        padding: '2px 8px',
                        borderRadius: '4px',
                        border: '1px solid var(--border)'
                      }}>
                        PROJECT: {proj.code} — {proj.name}
                      </span>
                    )}
                    {/* Navigation route pill */}
                    {resolvedPath && (
                      <button
                        onClick={(e) => { e.stopPropagation(); handleNavigate(resolvedPath, notif); }}
                        style={{
                          fontSize: '10px',
                          fontWeight: 600,
                          fontFamily: 'var(--font-mono)',
                          padding: '2px 8px',
                          borderRadius: '4px',
                          color: 'var(--accent)',
                          backgroundColor: 'rgba(129,140,248,0.1)',
                          border: '1px solid rgba(129,140,248,0.2)',
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '4px',
                          transition: 'all 0.15s ease'
                        }}
                        onMouseEnter={e => {
                          e.currentTarget.style.backgroundColor = 'rgba(129,140,248,0.2)';
                        }}
                        onMouseLeave={e => {
                          e.currentTarget.style.backgroundColor = 'rgba(129,140,248,0.1)';
                        }}
                      >
                        <ExternalLink size={9} />
                        {getRouteLabel(resolvedPath)}
                      </button>
                    )}
                  </div>
                </div>

                {/* Action Buttons */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', alignSelf: 'center', flexShrink: 0 }}>
                  {/* Navigate Button */}
                  <button 
                    onClick={(e) => { e.stopPropagation(); handleNavigate(resolvedPath, notif); }}
                    title={`Open in ${getRouteLabel(resolvedPath)}`}
                    style={{
                      padding: '6px 14px',
                      borderRadius: '6px',
                      border: '1px solid var(--accent)',
                      backgroundColor: 'var(--accent)',
                      color: 'white',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      fontSize: '11px',
                      fontWeight: 600,
                      transition: 'all 0.15s ease',
                      whiteSpace: 'nowrap'
                    }}
                    onMouseEnter={e => {
                      e.currentTarget.style.opacity = 0.9;
                    }}
                    onMouseLeave={e => {
                      e.currentTarget.style.opacity = 1;
                    }}
                  >
                    View <ArrowRight size={12} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Interactive Notification Detail Modal */}
      {selectedNotif && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0,0,0,0.65)',
          backdropFilter: 'blur(4px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 9999,
          padding: '16px'
        }}>
          <div style={{
            width: '100%',
            maxWidth: '520px',
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            borderRadius: '12px',
            boxShadow: '0 20px 40px rgba(0,0,0,0.4)',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column'
          }}>
            {/* Header */}
            <div style={{
              padding: '18px 24px',
              borderBottom: '1px solid var(--border)',
              display: 'flex',
              justify: 'space-between',
              alignItems: 'center',
              backgroundColor: 'var(--bg-elevated)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{
                  width: '32px',
                  height: '32px',
                  borderRadius: '6px',
                  backgroundColor: getPriorityConfig(selectedNotif.priority).bg,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}>
                  {getNotificationIcon(selectedNotif.type)}
                </div>
                <div>
                  <h3 style={{ fontSize: '15px', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>Notification Inspection</h3>
                  <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Synced from Supabase Cloud</span>
                </div>
              </div>
              <button 
                onClick={() => setSelectedNotif(null)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  padding: '4px'
                }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Body */}
            <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
                <span style={{ fontSize: '16px', fontWeight: 700, color: 'var(--text-primary)' }}>
                  {selectedNotif.title}
                </span>
                {selectedNotif.priority && (
                  <span style={{
                    fontSize: '10px',
                    fontWeight: 700,
                    padding: '3px 10px',
                    borderRadius: '4px',
                    color: getPriorityConfig(selectedNotif.priority).color,
                    backgroundColor: getPriorityConfig(selectedNotif.priority).bg,
                    border: `1px solid ${getPriorityConfig(selectedNotif.priority).border}`
                  }}>
                    {selectedNotif.priority.toUpperCase()}
                  </span>
                )}
              </div>

              <div style={{
                padding: '14px',
                borderRadius: '8px',
                backgroundColor: 'var(--bg-page)',
                border: '1px solid var(--border)',
                fontSize: '13px',
                color: 'var(--text-secondary)',
                lineHeight: 1.6
              }}>
                {selectedNotif.message}
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', fontSize: '12px', color: 'var(--text-secondary)' }}>
                <div>
                  <strong>Category:</strong> <span style={{ textTransform: 'capitalize' }}>{selectedNotif.type}</span>
                </div>
                <div>
                  <strong>Timestamp:</strong> {new Date(selectedNotif.timestamp).toLocaleString()}
                </div>
                {selectedNotif.projectId && (
                  <div style={{ gridColumn: 'span 2' }}>
                    <strong>Project ID:</strong> {selectedNotif.projectId}
                  </div>
                )}
              </div>
            </div>

            {/* Footer */}
            <div style={{
              padding: '16px 24px',
              borderTop: '1px solid var(--border)',
              display: 'flex',
              justify: 'flex-end',
              alignItems: 'center',
              backgroundColor: 'var(--bg-elevated)',
              gap: '10px'
            }}>
              <button
                className="btn btn-ghost"
                onClick={() => setSelectedNotif(null)}
              >
                Close
              </button>

              {resolveNotificationRoute(selectedNotif) && resolveNotificationRoute(selectedNotif).split('?')[0] !== '/notifications' && (
                <button
                  className="btn btn-primary"
                  onClick={() => {
                    const path = resolveNotificationRoute(selectedNotif);
                    setSelectedNotif(null);
                    handleNavigate(path, selectedNotif);
                  }}
                  style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  Open in {getRouteLabel(resolveNotificationRoute(selectedNotif))} <ArrowRight size={14} />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Broadcast Reminder Modal */}
      {showReminderModal && (
        <SendReminderModal onClose={() => setShowReminderModal(false)} />
      )}
    </div>
  );
}
