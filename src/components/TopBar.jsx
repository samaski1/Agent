import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { Search, Bell, Bot, HelpCircle, Sun, Moon, Sparkles, Video } from 'lucide-react';

export default function TopBar() {
  const { state, dispatch } = useApp();
  const navigate = useNavigate();
  const { notifications, currentUser, meetings = [], integrations = { teamsConnected: false, outlookConnected: false } } = state;

  const hasUnread = notifications.some(n => !n.read);

  // Check if there is an active meeting reminder starting soon
  const getActiveMeetingAlert = () => {
    if (!currentUser || !meetings || meetings.length === 0) return null;
    
    // Calendar must be connected
    const { outlookConnected, teamsConnected } = integrations;
    if (!outlookConnected && !teamsConnected) return null;

    // Scan for relevant synced meetings for this user that are not dismissed
    return meetings.find(m => {
      const isUserAttendee = m.attendees?.some(name => name === currentUser.name) || m.organizer === currentUser.name;
      return isUserAttendee && m.synced && !m.reminderResolved;
    });
  };

  const activeMeeting = getActiveMeetingAlert();

  return (
    <div className="topbar" style={{ height: '52px' }}>
      <div style={{ display: 'flex', alignItems: 'center', flex: 1 }}>
        <div className="topbar-search-wrapper" onClick={() => navigate('/settings')} style={{ width: '240px' }}>
          <Search size={16} className="text-secondary" />
          <input 
            type="text" 
            placeholder="Search workspace..." 
            className="topbar-search-input"
            readOnly
          />
          <span className="shortcut-badge">⌘K</span>
        </div>

        {/* Sync Alert HUD Banner */}
        {activeMeeting && (
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            backgroundColor: activeMeeting.platform === 'Teams' ? 'rgba(70, 36, 70, 0.12)' : 'rgba(0, 120, 212, 0.12)',
            border: `1px solid ${activeMeeting.platform === 'Teams' ? 'rgba(198, 180, 198, 0.25)' : 'rgba(143, 178, 255, 0.25)'}`,
            borderRadius: '4px',
            padding: '4px 10px',
            fontSize: '11px',
            marginLeft: '16px',
            maxWidth: '360px',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap'
          }}>
            <span style={{ 
              width: '6px', 
              height: '6px', 
              backgroundColor: activeMeeting.platform === 'Teams' ? '#c8b4c8' : '#0078d4', 
              borderRadius: '50%',
              display: 'inline-block' 
            }} />
            <span style={{ color: 'var(--text-secondary)' }}>
              <strong>{activeMeeting.platform} Alert:</strong> "{activeMeeting.subject}" ({activeMeeting.startTime})
            </span>
            <div style={{ display: 'flex', gap: '6px', marginLeft: '6px' }}>
              {activeMeeting.link && (
                <button 
                  onClick={() => window.open(activeMeeting.link, '_blank')}
                  className="btn btn-primary"
                  style={{ padding: '1px 6px', fontSize: '9px', display: 'flex', alignItems: 'center', gap: '3px' }}
                >
                  <Video size={10} /> Join Call
                </button>
              )}
              <button 
                onClick={() => dispatch({ type: 'UPDATE_MEETING', payload: { id: activeMeeting.id, reminderResolved: true } })}
                className="btn btn-ghost"
                style={{ padding: '1px 6px', fontSize: '9px', color: 'var(--text-muted)' }}
              >
                Dismiss
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="topbar-actions">
        {currentUser && (
          <button 
            className="btn btn-ghost" 
            onClick={() => navigate('/daily-plan')}
            title="My Smart Daily Plan"
            style={{ 
              display: 'flex', 
              alignItems: 'center', 
              gap: '6px',
              fontSize: '11px', 
              padding: '4px 10px',
              border: '1px solid var(--border)',
              borderRadius: '4px',
              backgroundColor: 'var(--bg-elevated)',
              color: 'var(--text-primary)',
              marginRight: '8px'
            }}
          >
            <Sparkles size={15} style={{ color: 'var(--accent)', marginRight: '2px' }} />
            <span>Daily Plan</span>
          </button>
        )}
        <button 
          className="btn btn-ghost btn-icon" 
          onClick={() => navigate('/notifications')}
          title="Notifications"
          style={{ position: 'relative' }}
        >
          <Bell size={18} />
          {hasUnread && (
            <span style={{
              position: 'absolute',
              top: '7px',
              right: '7px',
              width: '6px',
              height: '6px',
              backgroundColor: 'var(--danger)',
              borderRadius: '50%'
            }} />
          )}
        </button>

        <button 
          className="btn btn-ghost btn-icon" 
          onClick={() => dispatch({ type: 'TOGGLE_AI_ADVISOR' })}
          title="Toggle AI Advisor Drawer"
        >
          <Bot size={18} />
        </button>

        <button 
          className="btn btn-ghost btn-icon" 
          onClick={() => navigate('/settings')}
          title="Help"
        >
          <HelpCircle size={18} />
        </button>

        <button 
          className="btn btn-ghost btn-icon" 
          onClick={() => dispatch({ type: 'TOGGLE_THEME' })}
          title={`Switch to ${state.theme === 'light' ? 'dark' : 'light'} mode`}
        >
          {state.theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
        </button>

        <div style={{ 
          height: '16px', 
          width: '1px', 
          backgroundColor: 'var(--border)',
          margin: '0 4px'
        }} />

        <span style={{ 
          fontSize: '11px', 
          fontWeight: 500, 
          color: 'var(--text-secondary)',
          fontFamily: 'var(--font-mono)' 
        }}>
          indus_sandbox_v2
        </span>
      </div>
    </div>
  );
}
