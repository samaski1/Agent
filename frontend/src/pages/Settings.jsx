import { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { useToast } from '../components/Toast';
import { api } from '../services/api';
import { 
  User, Shield, Bell, Link2, RefreshCw,
  Moon, Sun, Database, Check, Save, Sparkles, Sliders
} from 'lucide-react';

export default function Settings() {
  const { state, dispatch } = useApp();
  const { currentUser, theme = 'dark' } = state;
  const { showToast } = useToast();
  
  const [activeTab, setActiveTab] = useState('Profile');

  // Profile Edit Form State
  const [profileName, setProfileName] = useState(currentUser?.name || '');
  const [profileDepartment, setProfileDepartment] = useState(currentUser?.department || '');
  const [profileEmail, setProfileEmail] = useState(currentUser?.email || '');
  const [profileSkills, setProfileSkills] = useState(currentUser?.skills ? currentUser.skills.join(', ') : '');
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // Notification Preferences State
  const [notifEscalations, setNotifEscalations] = useState(true);
  const [notifDailyPlan, setNotifDailyPlan] = useState(true);
  const [notifOverdue, setNotifOverdue] = useState(true);
  const [notifCCB, setNotifCCB] = useState(true);
  const [emailImmediate, setEmailImmediate] = useState(true);
  const [outlookStatus, setOutlookStatus] = useState(null);
  const [savingPreferences, setSavingPreferences] = useState(false);
  useEffect(() => {
    const prefs = currentUser?.notificationPreferences || {};
    setNotifEscalations(prefs.escalations !== false);
    setNotifDailyPlan(prefs.dailyPlan !== false);
    setNotifOverdue(prefs.overdue !== false);
    setNotifCCB(prefs.ccb !== false);
    setEmailImmediate(prefs.emailImmediate !== false);
  }, [currentUser?.notificationPreferences]);
  useEffect(() => {
    if (activeTab !== 'Integrations') return;
    let active = true;
    api.get('/outlook/status').then(value => { if (active) setOutlookStatus(value); }).catch(() => { if (active) setOutlookStatus(null); });
    return () => { active = false; };
  }, [activeTab]);
  const saveNotificationPreference = async (key, value) => {
    setSavingPreferences(true);
    try {
      const result = await dispatch({ type: 'UPDATE_USER_PROFILE', payload: { notificationPreferences: { [key]: value } } });
      showToast(result?.success ? 'Notification preference saved.' : result?.error || 'Preference could not be saved.', result?.success ? 'success' : 'error');
    } finally { setSavingPreferences(false); }
  };

  useEffect(() => {
    if (currentUser) {
      setProfileName(currentUser.name || '');
      setProfileEmail(currentUser.email || '');
      setProfileDepartment(currentUser.department || '');
      setProfileSkills(currentUser.skills ? currentUser.skills.join(', ') : '');
    }
  }, [currentUser]);

  if (!currentUser) return null;

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setIsSavingProfile(true);

    const skillsArray = profileSkills
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);

    const updatedData = {
      name: profileName,

      department: profileDepartment,
      skills: skillsArray.length > 0 ? skillsArray : currentUser.skills,
      avatar: profileName.split(' ').map(n => n[0]).join('').toUpperCase().substring(0, 2)
    };

    const saved = await dispatch({ type: 'UPDATE_USER_PROFILE', payload: updatedData });
    setIsSavingProfile(false);
    if (saved?.success === false) return;
    dispatch({
      type: 'ADD_AUDIT_LOG',
      payload: {
        action: 'UPDATE_PROFILE',
        entity: 'USER',
        entityId: currentUser.id,
        detail: `User ${profileName} updated their profile settings.`
      }
    });

    setTimeout(() => {
      setIsSavingProfile(false);
      showToast('Profile updated successfully!', 'success');
    }, 400);
  };

  const handleThemeChange = (newTheme) => {
    if (theme !== newTheme) {
      dispatch({ type: 'TOGGLE_THEME' });
      showToast(`Switched to ${newTheme === 'dark' ? 'Dark Mode (Zinc)' : 'Light Mode (Clean)'}`, 'info');
    }
  };

  const tabsConfig = [
    { id: 'Profile', label: 'User Profile', icon: User },
    { id: 'Preferences', label: 'Preferences & Theme', icon: Sliders },
    { id: 'Notifications', label: 'Notification Alerts', icon: Bell },
    { id: 'Integrations', label: 'Integrations', icon: Link2 },
    { id: 'Security', label: 'Database & Security', icon: Database },
    { id: 'About', label: 'System Specs', icon: Shield }
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', paddingBottom: '40px' }}>
      
      {/* Header Banner */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <h1 style={{ fontSize: '20px', fontWeight: 800, letterSpacing: '-0.02em', color: 'var(--text-primary)' }}>
              Settings & Configuration
            </h1>
            <span style={{ 
              fontSize: '10px', 
              fontWeight: 800, 
              color: 'var(--text-primary)', 
              backgroundColor: 'var(--bg-elevated)', 
              padding: '2px 8px', 
              borderRadius: '999px',
              border: '1px solid var(--border)' 
            }}>
              Deloitte. PMO Enterprise
            </span>
          </div>
          <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>
            Manage user profile, system display theme, alert triggers, Microsoft integrations, and PostgreSQL security policies.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            fontSize: '11px',
            padding: '6px 12px',
            borderRadius: '999px',
            backgroundColor: 'var(--bg-elevated)',
            border: '1px solid var(--border)',
            color: 'var(--text-secondary)'
          }}>
            <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#86bc25', boxShadow: '0 0 8px #86bc25', display: 'inline-block' }} />
            PostgreSQL Cluster Connected
          </span>
        </div>
      </div>

      {/* Tabs Bar */}
      <div className="tabs-container">
        <div className="tabs">
          {tabsConfig.map(t => {
            const Icon = t.icon;
            const isActive = activeTab === t.id;
            return (
              <div 
                key={t.id}
                className={`tab ${isActive ? 'active' : ''}`}
                onClick={() => setActiveTab(t.id)}
                style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
              >
                <Icon size={14} style={{ color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)' }} />
                <span>{t.label}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Tab Panels */}

      {/* 1. USER PROFILE TAB */}
      {activeTab === 'Profile' && (
        <div style={{ maxWidth: '520px' }}>
          <form className="card" onSubmit={handleSaveProfile} style={{ gap: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span className="card-title" style={{ fontSize: '14px', fontWeight: 700 }}>Personal Information</span>
              <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                Employee ID: {currentUser.employee_id || 'Awaiting verification'}
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '16px', padding: '12px', backgroundColor: 'var(--bg-elevated)', borderRadius: '8px', border: '1px solid var(--border)' }}>
              <div className="avatar" style={{ width: '54px', height: '54px', fontSize: '20px', backgroundColor: '#27272a', color: '#ffffff', border: '1px solid #3f3f46', fontWeight: 800 }}>
                {profileName.split(' ').map(n => n[0]).join('').toUpperCase().substring(0, 2) || currentUser.avatar}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <span style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-primary)' }}>{profileName || currentUser.name}</span>
                <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>{currentUser.role} · {profileDepartment || currentUser.department}</span>
                <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 600 }}>Role Authority Level Active</span>
              </div>
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Full Display Name</label>
              <input 
                type="text" 
                className="form-input" 
                value={profileName} 
                onChange={(e) => setProfileName(e.target.value)}
                placeholder="Enter full name"
                required
              />
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Email Address</label>
              <input 
                type="email" 
                className="form-input" 
                value={profileEmail}
                  disabled
                onChange={(e) => setProfileEmail(e.target.value)}
                placeholder="e.g. name@outlook.com or corporate email"
                required
              />
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Department / Division</label>
              <input 
                type="text" 
                className="form-input" 
                value={profileDepartment} 
                onChange={(e) => setProfileDepartment(e.target.value)}
                placeholder="e.g. Engineering, PMO, C-Suite"
                required
              />
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Competencies & Skills (Comma Separated)</label>
              <input 
                type="text" 
                className="form-input" 
                value={profileSkills} 
                onChange={(e) => setProfileSkills(e.target.value)}
                placeholder="React, Architecture, Portfolio Management"
              />
            </div>

            <button 
              type="submit" 
              className="btn btn-primary" 
              disabled={isSavingProfile}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', marginTop: '8px' }}
            >
              {isSavingProfile ? <RefreshCw size={14} className="spin" /> : <Save size={14} />}
              <span>Save Profile Changes</span>
            </button>
          </form>

        </div>
      )}

      {/* 2. PREFERENCES & THEME TAB */}
      {activeTab === 'Preferences' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(300px, 520px) minmax(280px, 360px)', gap: '20px', alignItems: 'start' }}>
          <div className="card" style={{ gap: '16px' }}>
            <span className="card-title" style={{ fontSize: '14px', fontWeight: 700 }}>System Theme & Interface</span>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <label className="form-label">Theme Paradigm</label>
              
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                {/* Dark Option */}
                <div 
                  onClick={() => handleThemeChange('dark')}
                  style={{
                    padding: '14px',
                    borderRadius: '12px',
                    border: `2px solid ${theme === 'dark' ? '#86bc25' : 'var(--border)'}`,
                    backgroundColor: 'var(--bg-card)',
                    color: '#ffffff',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                    boxShadow: theme === 'dark' ? '0 0 16px rgba(134, 188, 37, 0.15)' : 'none',
                    transition: 'all 0.2s ease'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Moon size={18} style={{ color: theme === 'dark' ? '#86bc25' : 'var(--text-primary)' }} />
                    {theme === 'dark' && <Check size={16} style={{ color: '#86bc25' }} />}
                  </div>
                  <span style={{ fontSize: '13px', fontWeight: 700 }}>Dark Mode (Obsidian)</span>
                  <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>High-contrast Canvas UI dark glass styling</span>
                </div>

                {/* Light Option */}
                <div 
                  onClick={() => handleThemeChange('light')}
                  style={{
                    padding: '14px',
                    borderRadius: '12px',
                    border: `2px solid ${theme === 'light' ? '#86bc25' : 'var(--border)'}`,
                    backgroundColor: 'var(--bg-elevated)',
                    color: 'var(--text-primary)',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                    boxShadow: theme === 'light' ? '0 0 16px rgba(134, 188, 37, 0.15)' : 'none',
                    transition: 'all 0.2s ease'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Sun size={18} style={{ color: theme === 'light' ? '#86bc25' : 'var(--text-primary)' }} />
                    {theme === 'light' && <Check size={16} style={{ color: '#86bc25' }} />}
                  </div>
                  <span style={{ fontSize: '13px', fontWeight: 700 }}>Light Mode (Clean)</span>
                  <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>Clean white executive interface</span>
                </div>
              </div>
            </div>

            <div style={{ paddingTop: '12px', borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <span style={{ fontSize: '12px', fontWeight: 600, display: 'block' }}>Keyboard Command Palette</span>
                  <span style={{ fontSize: '10px', color: 'var(--text-secondary)' }}>Shortcut to trigger global search and actions</span>
                </div>
                <kbd style={{ padding: '4px 8px', borderRadius: '4px', backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)', fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--brand-primary)' }}>
                  Ctrl+K / ⌘K
                </kbd>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <span style={{ fontSize: '12px', fontWeight: 600, display: 'block' }}>AI Assistant Floating Drawer</span>
                  <span style={{ fontSize: '10px', color: 'var(--text-secondary)' }}>Fast access to PMO AI Advisor panel</span>
                </div>
                <button 
                  className="btn btn-ghost"
                  onClick={() => dispatch({ type: 'TOGGLE_AI_ADVISOR' })}
                  style={{ fontSize: '11px', display: 'flex', alignItems: 'center', gap: '4px', color: 'var(--brand-primary)' }}
                >
                  <Sparkles size={12} style={{ color: 'var(--brand-primary)' }} /> Toggle Drawer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. NOTIFICATION ALERTS TAB */}
      {activeTab === 'Notifications' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(300px, 520px)', gap: '20px' }}>
          <div className="card" style={{ gap: '16px' }}>
            <span className="card-title" style={{ fontSize: '14px', fontWeight: 700 }}>Live popup alerts</span>
            <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Choose which updates appear as popups. Decisions and assigned work still appear in Notifications.</span>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', padding: '10px', borderRadius: '6px', backgroundColor: 'var(--bg-elevated)' }}>
                <input 
                  type="checkbox" 
                  checked={notifEscalations} 
                  disabled={savingPreferences}
                  onChange={e => void saveNotificationPreference('escalations', e.target.checked)}
                  style={{ marginTop: '3px' }}
                />
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>Critical Escalation Alarms</span>
                  <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Show popups for escalations and RAID changes assigned to you.</span>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', padding: '10px', borderRadius: '6px', backgroundColor: 'var(--bg-elevated)' }}>
                <input 
                  type="checkbox" 
                  checked={notifDailyPlan} 
                  disabled={savingPreferences}
                  onChange={e => void saveNotificationPreference('dailyPlan', e.target.checked)}
                  style={{ marginTop: '3px' }}
                />
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>Daily Plan Generation</span>
                  <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Show popups when a daily plan update is available.</span>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', padding: '10px', borderRadius: '6px', backgroundColor: 'var(--bg-elevated)' }}>
                <input 
                  type="checkbox" 
                  checked={notifOverdue} 
                  disabled={savingPreferences}
                  onChange={e => void saveNotificationPreference('overdue', e.target.checked)}
                  style={{ marginTop: '3px' }}
                />
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>Overdue Milestone Warnings</span>
                  <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Show popups for overdue and deadline alerts.</span>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', padding: '10px', borderRadius: '6px', backgroundColor: 'var(--bg-elevated)' }}>
                <input 
                  type="checkbox" 
                  checked={notifCCB} 
                  disabled={savingPreferences}
                  onChange={e => void saveNotificationPreference('ccb', e.target.checked)}
                  style={{ marginTop: '3px' }}
                />
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                  <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>Change Request Authority Dispatches</span>
                  <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Show popups for Change Control review and decision updates.</span>
                </div>
              </div>
            </div>
          </div>
          <div className="card" style={{ gap: '14px' }}>
            <span className="card-title" style={{ fontSize: '14px', fontWeight: 700 }}>Outlook email</span>
            <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Email delivery starts when an Outlook sender is connected by an administrator. In-app notifications continue independently.</span>
            <label style={{ display: 'flex', alignItems: 'center', gap: '10px', fontSize: '13px' }}><input type="checkbox" checked={emailImmediate} disabled={savingPreferences} onChange={e => void saveNotificationPreference('emailImmediate', e.target.checked)} /> Major work alerts as they happen</label>
          </div>
        </div>
      )}

      {/* 4. INTEGRATIONS TAB */}
      {activeTab === 'Integrations' && (
        <div style={{ display: 'grid', gap: '14px', maxWidth: '720px' }}>
          <div>
            <h2 style={{ fontSize: '17px', margin: 0 }}>Microsoft delivery</h2>
            <p style={{ color: 'var(--text-secondary)', fontSize: '12px' }}>An access administrator connects the personal Outlook sender for this local pilot. Microsoft sign-in is separate.</p>
          </div>
          <div className="card" style={{ padding: '18px', gap: '10px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
              <strong>Outlook email</strong><span className={outlookStatus?.notificationEmailEnabled ? 'badge badge-success' : 'badge'}>{outlookStatus?.notificationEmailEnabled ? 'Notifications connected' : outlookStatus?.emailEnabled ? 'Limited delivery' : 'Not connected'}</span>
            </div>
            <span style={{ color: 'var(--text-secondary)', fontSize: '12px' }}>{outlookStatus?.deliveryMode === 'personal_full' ? 'The personal Outlook sender delivers major alerts and approved report PDFs. Queued mail waits if the sender disconnects.' : 'Major work alerts and approved PMO report PDFs send through the organization mailbox when configured.'}</span>
            {outlookStatus?.queued != null && <span style={{ fontSize: '12px' }}>{outlookStatus.queued} queued deliveries</span>}
            {String(currentUser.role).toLowerCase() === 'pmo' && outlookStatus?.deliveryIssues && (
              <div style={{ borderTop: '1px solid var(--border)', paddingTop: '10px', display: 'grid', gap: '8px' }}>
                <strong style={{ fontSize: '12px' }}>Deliveries to review</strong>
                {outlookStatus.deliveryIssues.length === 0
                  ? <span style={{ color: 'var(--text-secondary)', fontSize: '12px' }}>No failed or uncertain deliveries in your workspaces.</span>
                  : outlookStatus.deliveryIssues.map(item => <div key={item.id} style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                    <strong style={{ color: item.status === 'failed' ? 'var(--danger)' : 'var(--text-primary)' }}>{item.status}</strong>
                    {' · '}{item.kind.replaceAll('_', ' ')}{' · '}{item.recipientName}
                    {item.errorCode ? ` · ${item.errorCode}` : ''}
                  </div>)}
                <span style={{ color: 'var(--text-secondary)', fontSize: '11px' }}>Check Sent Items before acting on an uncertain outcome.</span>
              </div>
            )}
          </div>
          <div className="card" style={{ padding: '18px', gap: '10px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
              <strong>PMO Action Intake</strong><span className={outlookStatus?.intakeEnabled ? 'badge badge-success' : 'badge'}>{outlookStatus?.intakeEnabled ? 'Enabled' : 'Not configured'}</span>
            </div>
            <span style={{ color: 'var(--text-secondary)', fontSize: '12px' }}>Mail in the dedicated Outlook folder appears in Reports for PMO review before it becomes a task.</span>
            {outlookStatus?.lastIntakeAt && <span style={{ fontSize: '12px' }}>Last checked: {new Date(outlookStatus.lastIntakeAt).toLocaleString()}</span>}
          </div>
          <div className="card" style={{ padding: '18px', gap: '8px' }}>
            <strong>Microsoft Teams</strong>
            <span style={{ color: 'var(--text-secondary)', fontSize: '12px' }}>Teams alerts are planned for a later phase. No Teams delivery is active yet.</span>
          </div>
        </div>
      )}
      {/* 5. DATABASE & SECURITY TAB */}
      {activeTab === 'Security' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(300px, 520px)', gap: '20px' }}>
          <div className="card" style={{ gap: '16px' }}>
            <span className="card-title" style={{ fontSize: '14px', fontWeight: 700 }}>Database Infrastructure & Security</span>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', fontSize: '12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px', backgroundColor: 'var(--bg-elevated)', borderRadius: '6px', border: '1px solid var(--border)' }}>
                <div>
                  <span style={{ fontWeight: 700, color: 'var(--text-primary)', display: 'block' }}>Primary Database Storage</span>
                  <span style={{ fontSize: '10px', color: 'var(--text-secondary)' }}>Supabase PostgreSQL · records and attachments saved in the database</span>
                </div>
                <span className="badge badge-success" style={{ height: 'fit-content' }}>ONLINE</span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px', backgroundColor: 'var(--bg-elevated)', borderRadius: '6px', border: '1px solid var(--border)' }}>
                <div>
                  <span style={{ fontWeight: 700, color: 'var(--text-primary)', display: 'block' }}>Session Verification</span>
                  <span style={{ fontSize: '10px', color: 'var(--text-secondary)' }}>Server-verified session with HttpOnly cookies</span>
                </div>
                <span className="badge badge-success" style={{ height: 'fit-content' }}>ENABLED</span>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', padding: '10px', backgroundColor: 'var(--bg-elevated)', borderRadius: '6px', border: '1px solid var(--border)' }}>
                <div>
                  <span style={{ fontWeight: 700, color: 'var(--text-primary)', display: 'block' }}>Session Security Tokens</span>
                  <span style={{ fontSize: '10px', color: 'var(--text-secondary)' }}>HTTP-Only Signed JWT Cookies</span>
                </div>
                <span className="badge badge-success" style={{ height: 'fit-content' }}>SECURE</span>
              </div>
            </div>

            <div style={{ fontSize: '11px', fontFamily: 'monospace', color: 'var(--text-primary)', backgroundColor: 'var(--bg-elevated)', padding: '10px', borderRadius: '6px', border: '1px solid var(--border)' }}>
              &gt; [AUTH_GATE] Express middleware active on port 5000.<br/>
              &gt; [SESSION_GUARD] 0 cross-tab collisions detected.
            </div>
          </div>
        </div>
      )}

      {/* 6. ABOUT TAB */}
      {activeTab === 'About' && (
        <div className="card" style={{ maxWidth: '500px', gap: '14px' }}>
          <span className="card-title" style={{ fontSize: '14px', fontWeight: 700 }}>Deloitte PMO Specifications</span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', fontSize: '11px', fontFamily: 'monospace', color: 'var(--text-secondary)' }}>
            <span>Platform Version: Deloitte PMO v2.5.0-Enterprise</span>
            <span>Design Language: Deloitte Clean & Zinc Paradigm</span>
            <span>AI Orchestrator: NVIDIA Nemotron</span>
            <span>Database Backend: Express + Supabase PostgreSQL</span>
            <span>Governance Framework: RAID, CCB Gating, SOW Contracts, Benefits Realization</span>
          </div>
        </div>
      )}

    </div>
  );
}
