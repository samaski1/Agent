import { useEffect, useState } from 'react';
import { ArrowRight, Cpu, Moon, ShieldCheck, Sun } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { api } from '../services/api';
import { useApp } from '../context/AppContext';
import '../components/AdminLayout.css';

export default function AdminLogin() {
  const { state, dispatch } = useApp();
  const [isAvailable, setIsAvailable] = useState(null);
  const location = useLocation();
  const errorCode = new URLSearchParams(location.search).get('error');
  const errorMessage = errorCode === 'admin_unconfigured'
    ? 'The local access administrator is not configured. Ask the app owner to restore the local admin account.'
    : errorCode === 'admin_unavailable' ? 'The admin portal is temporarily unavailable. Please try again.' : null;

  useEffect(() => {
    let active = true;
    api.get('/auth/config')
      .then(config => {
        if (active) setIsAvailable(config?.devLoginEnabled === true);
      })
      .catch(() => {
        if (active) setIsAvailable(false);
      });
    return () => { active = false; };
  }, []);

  const openAdminPortal = () => {
    window.location.assign('/auth/dev-admin-login');
  };

  return (
    <div className="admin-login" style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '24px',
      backgroundColor: 'var(--admin-bg)',
      color: 'var(--admin-text)'
    }}>
      <div style={{
        width: '100%',
        maxWidth: '460px',
        padding: '34px 30px',
        borderRadius: '16px',
        border: '1px solid var(--admin-border)',
        backgroundColor: 'var(--admin-panel)',
        boxShadow: '0 24px 70px rgba(0, 0, 0, 0.55)'
      }}>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: '8px' }}>
          <button type="button" onClick={() => dispatch({ type: 'TOGGLE_THEME' })}
            aria-label={`Switch to ${state.theme === 'light' ? 'dark' : 'light'} theme`}
            style={{ display: 'grid', placeItems: 'center', width: 34, height: 34, borderRadius: 8,
              background: 'var(--admin-button)', border: '1px solid var(--admin-border)',
              color: 'var(--admin-text)', cursor: 'pointer' }}>
            {state.theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
          </button>
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '18px' }}>
          <div style={{
            width: '46px',
            height: '46px',
            borderRadius: '12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            border: '1px solid var(--admin-border)',
            backgroundColor: 'var(--admin-button)'
          }}>
            <Cpu size={24} />
          </div>
        </div>

        <div style={{ textAlign: 'center', marginBottom: '26px' }}>
          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            marginBottom: '12px',
            padding: '4px 9px',
            borderRadius: '999px',
            backgroundColor: 'rgba(134, 188, 37, 0.12)',
            color: 'var(--admin-accent)',
            fontSize: '11px',
            fontWeight: 700,
            letterSpacing: '0.04em'
          }}>
            <ShieldCheck size={13} />
            LOCAL ACCESS ADMIN
          </div>
          <h1 style={{ margin: 0, fontSize: '24px', fontWeight: 800 }}>Deloitte PMO Admin</h1>
          <p style={{ margin: '10px 0 0', color: 'var(--admin-muted)', fontSize: '13px', lineHeight: 1.5 }}>
            Review and approve account requests in the dedicated administration portal.
          </p>
        </div>

        {errorMessage && <p role="alert" style={{ margin: '0 0 18px', padding: '11px 13px', borderRadius: '9px', border: '1px solid var(--admin-danger)', background: 'var(--admin-danger-bg)', color: 'var(--admin-danger)', fontSize: '12px', lineHeight: 1.5 }}>{errorMessage}</p>}

        <button
          type="button"
          onClick={openAdminPortal}
          disabled={isAvailable !== true}
          style={{
            width: '100%',
            minHeight: '46px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '9px',
            border: 0,
            borderRadius: '9px',
            backgroundColor: isAvailable === true ? '#86bc25' : 'var(--admin-button)',
            color: isAvailable === true ? '#09090b' : 'var(--admin-muted)',
            fontSize: '14px',
            fontWeight: 750,
            cursor: isAvailable === true ? 'pointer' : 'not-allowed'
          }}
        >
          {isAvailable === null ? 'Checking local admin access…' : isAvailable ? 'Open Admin Portal' : 'Local admin access is disabled'}
          {isAvailable === true && <ArrowRight size={16} />}
        </button>

        <button
          type="button"
          onClick={() => window.location.assign('/login')}
          style={{
            width: '100%',
            marginTop: '12px',
            padding: '10px',
            border: 0,
            background: 'transparent',
            color: 'var(--admin-muted)',
            cursor: 'pointer',
            fontSize: '12px'
          }}
        >
          Return to standard sign-in
        </button>

        <p style={{ margin: '18px 0 0', color: 'var(--admin-muted)', fontSize: '11px', lineHeight: 1.45, textAlign: 'center' }}>
          Available only on this computer while local development access is enabled.
        </p>
      </div>
    </div>
  );
}
