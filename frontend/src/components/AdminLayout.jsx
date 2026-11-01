import { useCallback, useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import { openVisibleEventStream } from '../services/liveEvents';
import { 
  Bell,
  ShieldCheck, 
  Cpu, 
  LogOut,
  Moon,
  Sun
} from 'lucide-react';
import './AdminLayout.css';

export default function AdminLayout({ children }) {
  const { state, dispatch } = useApp();
  const { currentUser } = state;
  const [notifications, setNotifications] = useState([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const loadNotifications = useCallback(async () => {
    try {
      const records = await api.get('/notifications');
      if (Array.isArray(records)) setNotifications(records);
    } catch { /* The account request screen handles expired admin sessions. */ }
  }, []);

  useEffect(() => {
    if (!currentUser?.id) return undefined;
    void loadNotifications();
    const onNotification = () => { void loadNotifications(); window.dispatchEvent(new Event('pmo-admin-requests-changed')); };
    const source = openVisibleEventStream(`${import.meta.env.VITE_API_URL || '/api'}/data/events`, {
      onNotification,
      onReconnect: onNotification
    });
    const onVisible = () => { if (document.visibilityState === 'visible') onNotification(); };
    document.addEventListener('visibilitychange', onVisible);
    const fallback = window.setInterval(() => {
      if (document.visibilityState === 'visible' && source.readyState !== 1) void loadNotifications();
    }, 60000);
    return () => { source.close(); window.clearInterval(fallback); document.removeEventListener('visibilitychange', onVisible); };
  }, [currentUser?.id, loadNotifications]);

  const openNotification = async item => {
    if (!item.read) {
      try { await api.put(`/notifications/${item.id}/read`); } catch { /* The inbox remains usable. */ }
      void loadNotifications();
    }
    setShowNotifications(false);
    window.dispatchEvent(new Event('pmo-admin-requests-changed'));
  };
  const unread = notifications.filter(item => !item.read).length;

  const handleAdminLogout = async () => {
    try {
      await api.post('/auth/admin/logout');
    } catch {
      // A session may already have expired; leave the admin portal anyway.
    } finally {
      window.location.replace('/admin/login');
    }
  };

  return (
    <div className="admin-portal" style={{
      height: '100dvh',
      width: '100%',
      overflowY: 'auto',
      overflowX: 'hidden',
      backgroundColor: 'var(--admin-bg)',
      color: 'var(--admin-text)',
      fontFamily: 'var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif)',
      display: 'flex',
      flexDirection: 'column'
    }}>
      {/* Admin Top Navigation Header */}
      <header style={{
        height: '56px',
        flexShrink: 0,
        backgroundColor: 'var(--admin-header)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        borderBottom: '1px solid var(--admin-border)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 24px',
        position: 'sticky',
        top: 0,
        zIndex: 50
      }}>
        {/* Brand & Portal Name */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div style={{
              width: '28px',
              height: '28px',
              borderRadius: '7px',
              backgroundColor: 'var(--admin-button)',
              border: '1px solid var(--admin-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <Cpu size={16} style={{ color: 'var(--admin-heading)' }} />
            </div>
            <span style={{ fontSize: '15px', fontWeight: 800, letterSpacing: '-0.02em', color: 'var(--admin-heading)' }}>
              Deloitte PMO
            </span>
          </div>

          <div style={{ width: '1px', height: '18px', backgroundColor: 'var(--admin-border)' }} />

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <ShieldCheck size={15} style={{ color: 'var(--admin-accent)' }} />
            <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--admin-soft)', letterSpacing: '-0.01em' }}>
              Governance & Access Admin Console
            </span>
            <span style={{
              fontSize: '10px',
              fontWeight: 700,
              padding: '1px 6px',
              borderRadius: '4px',
              backgroundColor: 'var(--admin-button)',
              color: 'var(--admin-heading)',
              border: '1px solid var(--admin-border)',
              marginLeft: '4px'
            }}>
              ADMIN
            </span>
          </div>
        </div>

        {/* Admin Actions & User Profile */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div style={{ position: 'relative' }}>
            <button type="button" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} aria-expanded={showNotifications}
              onClick={() => setShowNotifications(value => !value)}
              style={{ display: 'flex', alignItems: 'center', gap: 7, background: 'var(--admin-nav)', color: 'var(--admin-text)', border: '1px solid var(--admin-border)', borderRadius: 8, padding: '7px 10px', cursor: 'pointer' }}>
              <Bell size={16} /> Notifications {unread > 0 && <span style={{ background: '#86bc25', color: '#111', borderRadius: 12, padding: '1px 6px', fontSize: 11, fontWeight: 700 }}>{unread}</span>}
            </button>
            {showNotifications && <div role="region" aria-label="Admin notifications" style={{ position: 'absolute', right: 0, top: 42, width: 'min(360px, calc(100vw - 40px))', maxHeight: 390, overflowY: 'auto', background: 'var(--admin-surface)', border: '1px solid var(--admin-border)', borderRadius: 10, boxShadow: '0 16px 40px #0009', zIndex: 100, padding: 8 }}>
              <strong style={{ display: 'block', padding: '8px 10px', fontSize: 13 }}>Account notifications</strong>
              {notifications.length ? notifications.slice(0, 30).map(item => <button type="button" key={item.id} onClick={() => void openNotification(item)}
                style={{ width: '100%', textAlign: 'left', display: 'grid', gap: 4, padding: 10, border: 0, borderRadius: 7, color: 'var(--admin-text)', background: item.read ? 'transparent' : 'var(--admin-button)', cursor: 'pointer' }}>
                <strong style={{ fontSize: 12 }}>{item.title}</strong><span style={{ color: 'var(--admin-muted)', fontSize: 11 }}>{item.message}</span>
              </button>) : <p style={{ color: 'var(--admin-muted)', padding: 10, fontSize: 12 }}>No notifications yet.</p>}
            </div>}
          </div>
          <button type="button" onClick={() => dispatch({ type: 'TOGGLE_THEME' })}
            aria-label={`Switch to ${state.theme === 'light' ? 'dark' : 'light'} theme`}
            title={`Switch to ${state.theme === 'light' ? 'dark' : 'light'} theme`}
            style={{ display: 'grid', placeItems: 'center', width: 36, height: 36, background: 'var(--admin-nav)', color: 'var(--admin-text)', border: '1px solid var(--admin-border)', borderRadius: 8, cursor: 'pointer' }}>
            {state.theme === 'light' ? <Moon size={17} /> : <Sun size={17} />}
          </button>
          {currentUser && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <div style={{
                width: '28px',
                height: '28px',
                borderRadius: '6px',
                backgroundColor: 'var(--admin-button)',
                border: '1px solid var(--admin-border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '11px',
                fontWeight: 700,
                color: 'var(--admin-heading)'
              }}>
                {currentUser.avatar || 'AD'}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--admin-heading)', lineHeight: 1.2 }}>
                  {currentUser.name}
                </span>
                <span style={{ fontSize: '10px', color: 'var(--admin-muted)', fontWeight: 600, lineHeight: 1.2 }}>
                  {currentUser.role}
                </span>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={handleAdminLogout}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '5px',
              fontSize: '11.5px',
              fontWeight: 500,
              padding: '5px 10px',
              borderRadius: '6px',
              backgroundColor: 'transparent',
              border: '1px solid var(--admin-border)',
              color: 'var(--admin-muted)',
              cursor: 'pointer',
              transition: 'all 0.15s ease'
            }}
            title="Sign out of Admin Portal"
          >
            <LogOut size={13} />
            <span>Exit Admin</span>
          </button>
        </div>
      </header>

      {/* Main Admin Content Canvas */}
      <main style={{
        flex: 1,
        padding: '20px clamp(16px, 2vw, 32px)',
        maxWidth: '1380px',
        width: '100%',
        margin: '0 auto',
        boxSizing: 'border-box'
      }}>
        {children}
      </main>
    </div>
  );
}
