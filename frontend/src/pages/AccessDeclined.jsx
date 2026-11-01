import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { api, tabFetch, beginTabLogin } from '../services/api';
import { ShieldX, RefreshCw, LogOut } from 'lucide-react';

export default function AccessDeclined() {
  const { state, dispatch } = useApp();
  const navigate = useNavigate();
  const { currentUser } = state;

  const [isChecking, setIsChecking] = useState(false);
  const [userProfile, setUserProfile] = useState(currentUser || null);
  const [statusNote, setStatusNote] = useState(null);
  const [quickLoginEnabled, setQuickLoginEnabled] = useState(false);

  useEffect(() => {
    let active = true;
    api.get('/auth/config')
      .then(config => { if (active) setQuickLoginEnabled(config?.devLoginEnabled === true); })
      .catch(() => { if (active) setQuickLoginEnabled(false); });
    return () => { active = false; };
  }, []);

  const fetchProfile = useCallback(async () => {
    setIsChecking(true);
    setStatusNote(null);
    try {
      const res = await api.get('/me');
      if (res) {
        setUserProfile(res);
        dispatch({ type: 'SET_USER_DIRECT', payload: res });

        if (res.status === 'active') {
          navigate('/');
        } else if (res.status === 'pending') {
          navigate('/access-pending');
        } else {
          setStatusNote('Access decision has not changed.');
        }
      }
    } catch (err) {
      console.error('[AccessDeclined] Check error:', err);
      setStatusNote('Unable to check status. Please retry.');
    } finally {
      setIsChecking(false);
    }
  }, [dispatch, navigate]);

  useEffect(() => {
    if (!currentUser) {
      fetchProfile();
    } else if (currentUser.status === 'active') {
      navigate('/');
    } else if (currentUser.status === 'pending') {
      navigate('/access-pending');
    }
  }, [currentUser, fetchProfile, navigate]);

  const handleSignOut = async () => {
    try {
      await tabFetch('/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Origin': window.location.origin,
          'Content-Type': 'application/json'
        }
      });
    } catch (e) {
      // Ignore logout errors
    }
    dispatch({ type: 'LOGOUT' });
    navigate('/login');
  };

  return (
    <div style={{
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: '#0c0c14',
      color: '#f4f4f5',
      padding: '24px',
      fontFamily: 'Inter, -apple-system, sans-serif'
    }}>
      <div style={{
        maxWidth: '480px',
        width: '100%',
        backgroundColor: '#151521',
        borderRadius: '12px',
        border: '1px solid rgba(239, 68, 68, 0.15)',
        padding: '36px 32px',
        boxShadow: '0 20px 40px rgba(0,0,0,0.4)',
        textAlign: 'center'
      }}>
        {/* Status Icon */}
        <div style={{
          width: '64px',
          height: '64px',
          borderRadius: '50%',
          backgroundColor: 'rgba(239, 68, 68, 0.1)',
          border: '1px solid rgba(239, 68, 68, 0.3)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          margin: '0 auto 20px auto'
        }}>
          <ShieldX size={32} color="#ef4444" />
        </div>

        {/* Heading */}
        <h1 style={{
          fontSize: '22px',
          fontWeight: 700,
          color: '#ffffff',
          marginBottom: '8px'
        }}>
          Access not granted. Contact PMO.
        </h1>

        <p style={{
          fontSize: '14px',
          color: '#a1a1aa',
          lineHeight: '1.5',
          marginBottom: '24px'
        }}>
          Your request for access has been reviewed by the PMO administrator and was not approved. Please reach out to your PMO team for further assistance.
        </p>

        {/* User Card - NO DECISION REASON SHOWN */}
        {userProfile && (
          <div style={{
            backgroundColor: 'rgba(255, 255, 255, 0.03)',
            border: '1px solid rgba(255, 255, 255, 0.06)',
            borderRadius: '8px',
            padding: '16px',
            marginBottom: '24px',
            textAlign: 'left'
          }}>
            <div style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.05em', color: '#71717a', marginBottom: '4px' }}>
              Authenticated Account
            </div>
            <div style={{ fontSize: '15px', fontWeight: 600, color: '#f4f4f5' }}>
              {userProfile.name}
            </div>
            <div style={{ fontSize: '13px', color: '#ef4444', marginTop: '2px', wordBreak: 'break-all' }}>
              {userProfile.email}
            </div>
          </div>
        )}

        {statusNote && (
          <div style={{
            fontSize: '13px',
            color: '#a1a1aa',
            marginBottom: '16px',
            padding: '8px 12px',
            borderRadius: '6px',
            backgroundColor: 'rgba(255, 255, 255, 0.04)'
          }}>
            {statusNote}
          </div>
        )}

        {/* Actions */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <button
            onClick={fetchProfile}
            disabled={isChecking}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              padding: '12px 20px',
              backgroundColor: '#27272a',
              color: '#ffffff',
              fontWeight: 600,
              fontSize: '14px',
              borderRadius: '8px',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              cursor: isChecking ? 'not-allowed' : 'pointer',
              opacity: isChecking ? 0.7 : 1,
              transition: 'all 0.2s ease'
            }}
          >
            <RefreshCw size={16} className={isChecking ? 'animate-spin' : ''} />
            {isChecking ? 'Checking status...' : 'Check again'}
          </button>

          <button
            onClick={handleSignOut}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              padding: '12px 20px',
              backgroundColor: 'transparent',
              color: '#a1a1aa',
              fontWeight: 500,
              fontSize: '14px',
              borderRadius: '8px',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              cursor: 'pointer',
              transition: 'all 0.2s ease'
            }}
          >
            <LogOut size={16} />
            Sign out
          </button>
        </div>

        {/* Show Quick Login only when the backend enables it for this request. */}
        {import.meta.env.DEV && quickLoginEnabled && (
          <div style={{
            marginTop: '24px',
            paddingTop: '20px',
            borderTop: '1px solid rgba(255, 255, 255, 0.08)'
          }}>
            <div style={{
              fontSize: '11px',
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              color: '#71717a',
              marginBottom: '12px',
              textAlign: 'center',
              fontWeight: 600
            }}>
              Development Quick Logins
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              <button
                type="button"
                onClick={async () => window.location.assign(`/auth/dev-login?role=pmo&tabId=${encodeURIComponent(await beginTabLogin() || '')}`)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  padding: '9px 10px',
                  backgroundColor: 'rgba(234, 179, 8, 0.1)',
                  border: '1px solid rgba(234, 179, 8, 0.3)',
                  borderRadius: '6px',
                  color: '#facc15',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Quick login: PMO
              </button>
              <button
                type="button"
                onClick={async () => window.location.assign(`/auth/dev-login?role=manager&tabId=${encodeURIComponent(await beginTabLogin() || '')}`)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  padding: '9px 10px',
                  backgroundColor: 'rgba(56, 189, 248, 0.1)',
                  border: '1px solid rgba(56, 189, 248, 0.3)',
                  borderRadius: '6px',
                  color: '#38bdf8',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Quick login: Manager
              </button>
              <button
                type="button"
                onClick={async () => window.location.assign(`/auth/dev-login?role=user&tabId=${encodeURIComponent(await beginTabLogin() || '')}`)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  padding: '9px 10px',
                  backgroundColor: 'rgba(134, 188, 37, 0.1)',
                  border: '1px solid rgba(134, 188, 37, 0.3)',
                  borderRadius: '6px',
                  color: '#86bc25',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Quick login: User
              </button>
              <button
                type="button"
                onClick={async () => window.location.assign(`/auth/dev-login?role=leadership&tabId=${encodeURIComponent(await beginTabLogin() || '')}`)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  padding: '9px 10px',
                  backgroundColor: 'rgba(168, 85, 247, 0.1)',
                  border: '1px solid rgba(168, 85, 247, 0.3)',
                  borderRadius: '6px',
                  color: '#c084fc',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Quick login: Leadership
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
