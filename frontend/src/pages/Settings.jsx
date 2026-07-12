import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { User, Shield, Bell, HelpCircle, Link2, Calendar, Video, RefreshCw } from 'lucide-react';
import MicrosoftLoginModal from '../components/MicrosoftLoginModal';

export default function Settings() {
  const { state, dispatch } = useApp();
  const { currentUser, integrations = { teamsConnected: false, outlookConnected: false }, lastSyncTime } = state;
  const [activeTab, setActiveTab] = useState('Profile');
  
  // Microsoft OAuth modal state
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [authPlatform, setAuthPlatform] = useState('both');

  if (!currentUser) return null;

  const handleConnectClick = (platform) => {
    setAuthPlatform(platform);
    setIsAuthOpen(true);
  };

  const handleDisconnectClick = (platform) => {
    dispatch({ type: 'DISCONNECT_INTEGRATION', payload: platform });
    dispatch({
      type: 'ADD_AUDIT_LOG',
      payload: {
        action: 'INTEGRATION_DISCONNECT',
        entity: 'USER',
        entityId: currentUser.id,
        detail: `User disconnected Microsoft ${platform} integration.`
      }
    });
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
    dispatch({
      type: 'ADD_NOTIFICATION',
      payload: {
        id: `notif_${Date.now()}`,
        type: 'ai_insight',
        priority: 'Normal',
        title: `Microsoft ${platform === 'teams' ? 'Teams' : 'Outlook'} connected`,
        message: `Your account has been synced. Calendar events and meeting links are now active.`,
        timestamp: new Date().toISOString(),
        read: false,
        navigateTo: '/settings'
      }
    });
  };

  const handleSyncNow = () => {
    dispatch({ type: 'SYNC_EXTERNAL_CALENDAR' });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div>
        <h1 style={{ fontSize: '18px', fontWeight: 600, letterSpacing: '-0.02em' }}>Settings</h1>
        <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>Manage your profile settings, system preferences, and authentication logs.</p>
      </div>

      {/* Tabs */}
      <div className="tabs-container">
        <div className="tabs">
          {['Profile', 'Preferences', 'Notifications', 'Integrations', 'About'].map(tab => (
            <div 
              key={tab}
              className={`tab ${activeTab === tab ? 'active' : ''}`}
              onClick={() => setActiveTab(tab)}
            >
              {tab}
            </div>
          ))}
        </div>
      </div>

      {/* Panels */}
      {activeTab === 'Profile' && (
        <div className="card" style={{ maxWidth: '500px', gap: '16px' }}>
          <span className="card-title">User Profile</span>
          
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', paddingBottom: '16px', borderBottom: '1px solid var(--border)' }}>
            <div className="avatar" style={{ width: '48px', height: '48px', fontSize: '18px' }}>
              {currentUser.avatar}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>{currentUser.name}</span>
              <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>{currentUser.role} · {currentUser.department}</span>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>EMAIL ADDRESS</span>
              <span style={{ fontSize: '12px', color: 'var(--text-primary)' }}>{currentUser.email}</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>DEPARTMENT DIRECTORY</span>
              <span style={{ fontSize: '12px', color: 'var(--text-primary)' }}>{currentUser.department} Division</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
              <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>SKILLS / COMPETENCY REGISTER</span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginTop: '4px' }}>
                {currentUser.skills.map((skill, sIdx) => (
                  <span key={sIdx} className="badge" style={{ fontSize: '9px' }}>{skill}</span>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'Preferences' && (
        <div className="card" style={{ maxWidth: '500px', gap: '12px' }}>
          <span className="card-title">System Preferences</span>
          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label">Theme Paradigm</label>
            <select className="form-select" disabled>
              <option value="dark">Linear Dark Mode (Zinc)</option>
            </select>
          </div>
          <div className="form-group" style={{ margin: 0 }}>
            <label className="form-label">Keyboard Command bar shortcut</label>
            <input type="text" className="form-input" disabled value="⌘K / Ctrl+K" />
          </div>
        </div>
      )}

      {activeTab === 'Notifications' && (
        <div className="card" style={{ maxWidth: '500px', gap: '12px' }}>
          <span className="card-title">Alert Triggers</span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <input type="checkbox" defaultChecked />
              <span style={{ fontSize: '12px' }}>Trigger alarms when critical escalations are raised.</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <input type="checkbox" defaultChecked />
              <span style={{ fontSize: '12px' }}>Enable automated daily plan generation at 8:00 AM.</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <input type="checkbox" defaultChecked />
              <span style={{ fontSize: '12px' }}>Trigger browser push warnings for overdue tasks.</span>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'Integrations' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', maxWidth: '600px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <span className="card-title" style={{ display: 'block', fontSize: '14px', fontWeight: 600 }}>External Integrations</span>
              <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Connect third-party enterprise tools to sync calendar, mail, and meetings.</span>
            </div>
            {(integrations.outlookConnected || integrations.teamsConnected) && (
              <button className="btn btn-ghost" onClick={handleSyncNow} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <RefreshCw size={12} /> Sync Calendars
              </button>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '16px' }}>
            
            {/* Outlook Card */}
            <div className="card" style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: '20px' }}>
              <div style={{ display: 'flex', gap: '14px', alignItems: 'flex-start' }}>
                <div style={{ 
                  backgroundColor: '#0078d4', 
                  color: '#ffffff', 
                  padding: '10px', 
                  borderRadius: '6px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}>
                  <Calendar size={24} />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>Microsoft Outlook Calendar</span>
                    {integrations.outlookConnected ? (
                      <span className="badge badge-success" style={{ fontSize: '9px' }}>ACTIVE SYNC</span>
                    ) : (
                      <span className="badge" style={{ fontSize: '9px' }}>OFFLINE</span>
                    )}
                  </div>
                  <span style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: '1.4' }}>
                    Synchronize Outlook events, meetings, and push action-item reminders directly to the Daily Plan.
                  </span>
                  {integrations.outlookConnected && (
                    <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                      Last sync: {lastSyncTime ? new Date(lastSyncTime).toLocaleTimeString() : 'Not synced'} · Connected as sachin@corp-pmo.com
                    </span>
                  )}
                </div>
              </div>
              <div>
                {integrations.outlookConnected ? (
                  <button className="btn btn-danger" onClick={() => handleDisconnectClick('outlook')}>
                    Disconnect
                  </button>
                ) : (
                  <button className="btn btn-primary" onClick={() => handleConnectClick('outlook')}>
                    Connect
                  </button>
                )}
              </div>
            </div>

            {/* Teams Card */}
            <div className="card" style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: '20px' }}>
              <div style={{ display: 'flex', gap: '14px', alignItems: 'flex-start' }}>
                <div style={{ 
                  backgroundColor: '#462446', 
                  color: '#ffffff', 
                  padding: '10px', 
                  borderRadius: '6px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center'
                }}>
                  <Video size={24} />
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>Microsoft Teams Meetings</span>
                    {integrations.teamsConnected ? (
                      <span className="badge badge-success" style={{ fontSize: '9px' }}>CONNECTED</span>
                    ) : (
                      <span className="badge" style={{ fontSize: '9px' }}>DISCONNECTED</span>
                    )}
                  </div>
                  <span style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: '1.4' }}>
                    Schedule Microsoft Teams conference links directly from the AI chat console and join video calls.
                  </span>
                </div>
              </div>
              <div>
                {integrations.teamsConnected ? (
                  <button className="btn btn-danger" onClick={() => handleDisconnectClick('teams')}>
                    Disconnect
                  </button>
                ) : (
                  <button className="btn btn-primary" onClick={() => handleConnectClick('teams')}>
                    Connect
                  </button>
                )}
              </div>
            </div>

          </div>
        </div>
      )}

      {activeTab === 'About' && (
        <div className="card" style={{ maxWidth: '500px', gap: '12px' }}>
          <span className="card-title">System Specifications</span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)' }}>
            <span>Platform Version: 2.1.0-sandbox</span>
            <span>Design Language: Linear Aesthetic (Zinc)</span>
            <span>API Engine: OpenRouter Integration (GPT-4o-mini)</span>
            <span>DB Sandbox: In-memory Local Storage Caching</span>
            <span>OS: Windows environment compilation node</span>
          </div>
        </div>
      )}

      {/* OAuth Login Simulation Modal */}
      <MicrosoftLoginModal 
        isOpen={isAuthOpen} 
        onClose={() => setIsAuthOpen(false)}
        onAccept={handleAuthAccept}
        platform={authPlatform}
      />
    </div>
  );
}
