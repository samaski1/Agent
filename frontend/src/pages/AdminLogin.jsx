import { useEffect, useState } from 'react';
import { ArrowRight, Cpu, ShieldCheck } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { api } from '../services/api';

export default function AdminLogin() {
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
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '24px',
      backgroundColor: '#09090b',
      color: '#fafafa'
    }}>
      <div style={{
        width: '100%',
        maxWidth: '460px',
        padding: '34px 30px',
        borderRadius: '16px',
        border: '1px solid #27272a',
        backgroundColor: '#111116',
        boxShadow: '0 24px 70px rgba(0, 0, 0, 0.55)'
      }}>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '18px' }}>
          <div style={{
            width: '46px',
            height: '46px',
            borderRadius: '12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            border: '1px solid #3f3f46',
            backgroundColor: '#18181b'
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
            color: '#a8d34f',
            fontSize: '11px',
            fontWeight: 700,
            letterSpacing: '0.04em'
          }}>
            <ShieldCheck size={13} />
            LOCAL ACCESS ADMIN
          </div>
          <h1 style={{ margin: 0, fontSize: '24px', fontWeight: 800 }}>Deloitte PMO Admin</h1>
          <p style={{ margin: '10px 0 0', color: '#a1a1aa', fontSize: '13px', lineHeight: 1.5 }}>
            Review and approve account requests in the dedicated administration portal.
          </p>
        </div>

        {errorMessage && <p role="alert" style={{ margin: '0 0 18px', padding: '11px 13px', borderRadius: '9px', border: '1px solid #854348', background: '#2c171b', color: '#ffb9bf', fontSize: '12px', lineHeight: 1.5 }}>{errorMessage}</p>}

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
            backgroundColor: isAvailable === true ? '#86bc25' : '#27272a',
            color: isAvailable === true ? '#09090b' : '#71717a',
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
            color: '#a1a1aa',
            cursor: 'pointer',
            fontSize: '12px'
          }}
        >
          Return to standard sign-in
        </button>

        <p style={{ margin: '18px 0 0', color: '#52525b', fontSize: '11px', lineHeight: 1.45, textAlign: 'center' }}>
          Available only on this computer while local development access is enabled.
        </p>
      </div>
    </div>
  );
}
