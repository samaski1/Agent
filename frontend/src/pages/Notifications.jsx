import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { 
  Bell, AlertTriangle, CheckCircle, Zap, DollarSign, Check, 
  Send, Clock, User, AlertOctagon, Info, Sparkles, Trash2, Eye,
  ExternalLink, ArrowRight
} from 'lucide-react';
import SendReminderModal from '../components/SendReminderModal';
import { useToast } from '../components/Toast';

export default function Notifications() {
  const { state, dispatch } = useApp();
  const navigate = useNavigate();
  const { showToast } = useToast();
  const { notifications, projects, tasks = [], currentUser } = state;
  const [filter, setFilter] = useState('All');
  const [showReminderModal, setShowReminderModal] = useState(false);

  const isManager = currentUser?.role === 'Manager';

  const handleMarkRead = (id, title) => {
    dispatch({ type: 'MARK_NOTIFICATION_READ', payload: id });
    showToast(`Marked "${title}" as read`, 'info');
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

    if (!path) {
      const type = notif.type;
      const title = notif.title ? notif.title.toLowerCase() : '';
      const message = notif.message ? notif.message.toLowerCase() : '';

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

    // Role-based path overriding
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
    if (!resolvedPath) return null;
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
    };
    return labels[route] || route.replace('/', '').replace(/-/g, ' ');
  };

  const handleNavigate = (resolvedPath, notif) => {
    if (resolvedPath) {
      if (!notif.read) {
        dispatch({ type: 'MARK_NOTIFICATION_READ', payload: notif.id });
      }
      navigate(resolvedPath);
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
            Real-time workspace alerts, compliance updates, and autonomous agency reports.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
          {isManager && (
            <button
              className="btn btn-primary"
              onClick={() => setShowReminderModal(true)}
              style={{ fontSize: '12px', display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 16px' }}
            >
              <Send size={13} />
              Send Reminder
            </button>
          )}
          {unreadCount > 0 && (
            <button 
              className="btn" 
              onClick={handleMarkAllRead} 
              style={{ fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px', padding: '10px 16px', backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)' }}
            >
              <Check size={14} /> Mark all read
            </button>
          )}
        </div>
      </div>

      {/* Metrics board */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '14px' }}>
        {[
          { label: 'Unread Alerts', value: unreadCount, sub: 'Needs attention', color: unreadCount > 0 ? '#818cf8' : 'var(--text-muted)' },
          { label: 'Critical Paths', value: criticalCount, sub: 'Milestone delays', color: criticalCount > 0 ? '#f85149' : 'var(--text-muted)' },
          { label: 'High Priority', value: highCount, sub: 'Action required', color: highCount > 0 ? '#ff8c00' : 'var(--text-muted)' },
          { label: 'Broadcasts', value: notifications.length, sub: 'Telemetry feed', color: 'var(--accent)' }
        ].map((m, idx) => (
          <div key={idx} style={{
            padding: '16px 20px',
            borderRadius: '12px',
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px'
          }}>
            <span style={{ fontSize: '10.5px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              {m.label}
            </span>
            <span style={{ fontSize: '28px', fontWeight: 800, fontFamily: 'var(--font-mono)', color: m.color, lineHeight: 1 }}>
              {m.value}
            </span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{m.sub}</span>
          </div>
        ))}
      </div>

      {/* Manager quick announcement helper */}
      {isManager && (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
          padding: '14px 18px',
          borderRadius: '10px',
          backgroundColor: 'rgba(129,140,248,0.06)',
          border: '1px solid rgba(129,140,248,0.18)',
        }}>
          <Sparkles size={16} style={{ color: '#818cf8', flexShrink: 0 }} />
          <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.5 }}>
            You are logged in as a <strong>Manager</strong>. You have administrative access to broadcast reminder nudges. 
            {sentReminders.length > 0 && (
              <span> You have sent <strong style={{ color: '#818cf8' }}>{sentReminders.length} reminder(s)</strong> to team members.</span>
            )}
          </p>
        </div>
      )}

      {/* Tab Switcher */}
      <div className="tabs-container" style={{ borderBottom: '1px solid var(--border)', paddingBottom: '1px' }}>
        <div className="tabs" style={{ display: 'flex', gap: '8px' }}>
          {tabs.map(t => (
            <button
              key={t}
              className={`tab ${filter === t ? 'active' : ''}`}
              onClick={() => setFilter(t)}
              style={{
                padding: '10px 18px',
                fontSize: '13px',
                fontWeight: 600,
                border: 'none',
                background: 'transparent',
                color: filter === t ? 'var(--text-primary)' : 'var(--text-muted)',
                borderBottom: filter === t ? '2px solid var(--accent)' : '2px solid transparent',
                cursor: 'pointer',
                transition: 'all 0.15s ease',
                display: 'flex',
                alignItems: 'center',
                gap: '8px'
              }}
            >
              {t}
              {t === 'Sent Reminders' && sentReminders.length > 0 && (
                <span style={{
                  fontSize: '10px',
                  fontWeight: 700,
                  padding: '2px 8px',
                  borderRadius: '10px',
                  backgroundColor: 'rgba(129,140,248,0.15)',
                  color: '#818cf8',
                  fontFamily: 'var(--font-mono)'
                }}>
                  {sentReminders.length}
                </span>
              )}
            </button>
          ))}
        </div>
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
            const proj = projects.find(p => p.id === notif.projectId);
            const isSentReminder = notif.type === 'reminder' && notif.senderId === currentUser?.id;
            const pConfig = getPriorityConfig(notif.priority);
            const resolvedPath = resolveNotificationRoute(notif);

            return (
              <div
                key={notif.id}
                onClick={() => {
                  if (resolvedPath) {
                    handleNavigate(resolvedPath, notif);
                  }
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
                  cursor: resolvedPath ? 'pointer' : 'default'
                }}
                onMouseEnter={e => {
                  if (resolvedPath) {
                    e.currentTarget.style.borderColor = 'var(--accent)';
                  }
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
                  <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginTop: '4px', flexWrap: 'wrap' }}>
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
                  {resolvedPath && (
                    <button 
                      onClick={(e) => { e.stopPropagation(); handleNavigate(resolvedPath, notif); }}
                      title={`Open in ${getRouteLabel(resolvedPath)}`}
                      style={{
                        padding: '6px 12px',
                        borderRadius: '6px',
                        border: '1px solid var(--accent)',
                        backgroundColor: 'transparent',
                        color: 'var(--accent)',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px',
                        fontSize: '11px',
                        fontWeight: 600,
                        transition: 'all 0.15s ease',
                        whiteSpace: 'nowrap'
                      }}
                      onMouseEnter={e => {
                        e.currentTarget.style.backgroundColor = 'var(--accent)';
                        e.currentTarget.style.color = 'white';
                      }}
                      onMouseLeave={e => {
                        e.currentTarget.style.backgroundColor = 'transparent';
                        e.currentTarget.style.color = 'var(--accent)';
                      }}
                    >
                      View <ArrowRight size={12} />
                    </button>
                  )}

                  {/* Mark Read Button */}
                  {!notif.read && !isSentReminder && (
                    <button 
                      onClick={(e) => { e.stopPropagation(); handleMarkRead(notif.id, notif.title); }}
                      title="Mark as Read"
                      style={{
                        padding: '6px',
                        borderRadius: '6px',
                        border: 'none',
                        backgroundColor: 'transparent',
                        color: 'var(--text-muted)',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        transition: 'all 0.15s ease'
                      }}
                      onMouseEnter={e => {
                        e.currentTarget.style.backgroundColor = 'var(--bg-page)';
                        e.currentTarget.style.color = 'var(--accent)';
                      }}
                      onMouseLeave={e => {
                        e.currentTarget.style.backgroundColor = 'transparent';
                        e.currentTarget.style.color = 'var(--text-muted)';
                      }}
                    >
                      <Check size={14} />
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Broadcast Reminder Modal */}
      {showReminderModal && (
        <SendReminderModal onClose={() => setShowReminderModal(false)} />
      )}
    </div>
  );
}
