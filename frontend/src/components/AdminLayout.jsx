import { useCallback, useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import { openVisibleEventStream } from '../services/liveEvents';
import { 
  Bell,
  ShieldCheck, 
  Cpu, 
  LogOut
} from 'lucide-react';

export default function AdminLayout({ children }) {
  const { state } = useApp();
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
    <div style={{
      minHeight: '100vh',
      width: '100vw',
      backgroundColor: '#09090b',
      color: '#fafafa',
      fontFamily: 'var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif)',
      display: 'flex',
      flexDirection: 'column'
    }}>
      {/* Admin Top Navigation Header */}
      <header style={{
        height: '56px',
        backgroundColor: 'rgba(9, 9, 11, 0.85)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        borderBottom: '1px solid #27272a',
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
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <Cpu size={16} style={{ color: 'var(--text-primary)' }} />
            </div>
            <span style={{ fontSize: '15px', fontWeight: 800, letterSpacing: '-0.02em', color: 'var(--text-primary)' }}>
              Deloitte PMO
            </span>
          </div>

          <div style={{ width: '1px', height: '18px', backgroundColor: 'var(--border)' }} />

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <ShieldCheck size={15} style={{ color: 'var(--text-primary)' }} />
            <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-secondary)', letterSpacing: '-0.01em' }}>
              Governance & Access Admin Console
            </span>
            <span style={{
              fontSize: '10px',
              fontWeight: 700,
              padding: '1px 6px',
              borderRadius: '4px',
              backgroundColor: 'var(--bg-subtle)',
              color: 'var(--text-primary)',
              border: '1px solid var(--border)',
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
              style={{ display: 'flex', alignItems: 'center', gap: 7, background: '#18181b', color: '#fafafa', border: '1px solid #3f3f46', borderRadius: 8, padding: '7px 10px', cursor: 'pointer' }}>
              <Bell size={16} /> Notifications {unread > 0 && <span style={{ background: '#86bc25', color: '#111', borderRadius: 12, padding: '1px 6px', fontSize: 11, fontWeight: 700 }}>{unread}</span>}
            </button>
            {showNotifications && <div role="region" aria-label="Admin notifications" style={{ position: 'absolute', right: 0, top: 42, width: 'min(360px, calc(100vw - 40px))', maxHeight: 390, overflowY: 'auto', background: '#18181b', border: '1px solid #3f3f46', borderRadius: 10, boxShadow: '0 16px 40px #0009', zIndex: 100, padding: 8 }}>
              <strong style={{ display: 'block', padding: '8px 10px', fontSize: 13 }}>Account notifications</strong>
              {notifications.length ? notifications.slice(0, 30).map(item => <button type="button" key={item.id} onClick={() => void openNotification(item)}
                style={{ width: '100%', textAlign: 'left', display: 'grid', gap: 4, padding: 10, border: 0, borderRadius: 7, color: '#fafafa', background: item.read ? 'transparent' : '#252c1b', cursor: 'pointer' }}>
                <strong style={{ fontSize: 12 }}>{item.title}</strong><span style={{ color: '#a1a1aa', fontSize: 11 }}>{item.message}</span>
              </button>) : <p style={{ color: '#a1a1aa', padding: 10, fontSize: 12 }}>No notifications yet.</p>}
            </div>}
          </div>
          {currentUser && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <div style={{
                width: '28px',
                height: '28px',
                borderRadius: '6px',
                backgroundColor: '#27272a',
                border: '1px solid #3f3f46',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '11px',
                fontWeight: 700,
                color: '#fafafa'
              }}>
                {currentUser.avatar || 'AD'}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <span style={{ fontSize: '12px', fontWeight: 600, color: '#fafafa', lineHeight: 1.2 }}>
                  {currentUser.name}
                </span>
                <span style={{ fontSize: '10px', color: '#a1a1aa', fontWeight: 600, lineHeight: 1.2 }}>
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
              border: '1px solid #27272a',
              color: '#a1a1aa',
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
        padding: '24px 32px',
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
