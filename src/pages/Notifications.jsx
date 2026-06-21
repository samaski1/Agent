import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { Bell, AlertTriangle, CheckCircle, Zap, DollarSign, Check } from 'lucide-react';

export default function Notifications() {
  const { state, dispatch } = useApp();
  const { notifications, projects } = state;
  const [filter, setFilter] = useState('All');

  const handleMarkRead = (id) => {
    dispatch({
      type: 'MARK_NOTIFICATION_READ',
      payload: id
    });
  };

  const handleMarkAllRead = () => {
    dispatch({ type: 'MARK_ALL_NOTIFICATIONS_READ' });
  };

  const filtered = notifications.filter(n => {
    if (filter === 'All') return true;
    if (filter === 'Unread') return !n.read;
    return n.priority === 'Critical' || n.priority === 'High';
  });

  const getNotificationIcon = (type) => {
    switch (type) {
      case 'escalation': return <Zap size={14} style={{ color: 'var(--danger)' }} />;
      case 'deadline': return <AlertTriangle size={14} style={{ color: 'var(--warning)' }} />;
      case 'task_update': return <CheckCircle size={14} style={{ color: 'var(--success)' }} />;
      case 'budget': return <DollarSign size={14} style={{ color: 'var(--info)' }} />;
      default: return <Bell size={14} style={{ color: 'var(--text-secondary)' }} />;
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1 style={{ fontSize: '18px', fontWeight: 600, letterSpacing: '-0.02em' }}>Notifications</h1>
          <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>Real-time workspace alerts and AI insights.</p>
        </div>
        {notifications.some(n => !n.read) && (
          <button className="btn" onClick={handleMarkAllRead} style={{ fontSize: '11px' }}>
            <Check size={12} /> Mark all read
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="tabs-container">
        <div className="tabs">
          {['All', 'Unread', 'Critical'].map(t => (
            <div 
              key={t}
              className={`tab ${filter === t ? 'active' : ''}`}
              onClick={() => setFilter(t)}
            >
              {t}
            </div>
          ))}
        </div>
      </div>

      {/* Notifications List */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
        {filtered.length === 0 ? (
          <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '12px' }}>
            No notifications in this filter.
          </div>
        ) : (
          filtered.map(notif => {
            const proj = projects.find(p => p.id === notif.projectId);
            return (
              <div 
                key={notif.id}
                onClick={() => handleMarkRead(notif.id)}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '12px',
                  padding: '12px 16px',
                  border: '1px solid var(--border)',
                  borderRadius: '6px',
                  backgroundColor: notif.read ? 'var(--bg-surface)' : 'var(--bg-elevated)',
                  cursor: 'pointer',
                  transition: 'border-color 0.15s ease',
                  borderLeft: notif.read ? '1px solid var(--border)' : '3px solid var(--accent)'
                }}
              >
                <div style={{
                  padding: '6px',
                  borderRadius: '4px',
                  backgroundColor: 'var(--bg-page)',
                  border: '1px solid var(--border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0
                }}>
                  {getNotificationIcon(notif.type)}
                </div>

                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '3px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '12px', fontWeight: 600, color: notif.read ? 'var(--text-secondary)' : 'var(--text-primary)' }}>
                      {notif.title}
                    </span>
                    <span style={{ fontSize: '9px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                      {new Date(notif.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <span style={{ fontSize: '11px', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                    {notif.message}
                  </span>
                  {proj && (
                    <span style={{ 
                      fontSize: '9px', 
                      fontFamily: 'var(--font-mono)', 
                      color: 'var(--text-muted)',
                      marginTop: '4px' 
                    }}>
                      PROJECT: {proj.code} — {proj.name}
                    </span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
