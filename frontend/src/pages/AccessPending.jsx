import { useState, useEffect, useCallback } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { api, tabFetch } from '../services/api';
import { Clock, RefreshCw, LogOut, ShieldX, UserCheck } from 'lucide-react';

const ROLE_LABELS = {
  user: 'Team Member',
  manager: 'Delivery Mgr',
  pmo: 'PMO Lead',
  leadership: 'Executive'
};

export default function AccessPending() {
  const { state, dispatch } = useApp();
  const navigate = useNavigate();
  const { currentUser } = state;

  const [isChecking, setIsChecking] = useState(false);
  const [userProfile, setUserProfile] = useState(currentUser || null);
  const [statusNote, setStatusNote] = useState(null);

  const fetchProfile = useCallback(async () => {
    setIsChecking(true);
    setStatusNote(null);
    try {
      const res = await api.get('/me');
      if (res) {
        setUserProfile(res);
        dispatch({ type: 'SET_USER_DIRECT', payload: res });

        if (res.status === 'active') {
          if (res.role === 'access_admin') {
            navigate('/admin/account-requests');
          } else {
            navigate('/');
          }
        } else if (res.status === 'declined') {
          setStatusNote('Access was not granted.');
        } else if (res.status === 'pending') {
          if (res.requested_role) {
            setStatusNote('Waiting for approval from an access admin.');
          } else {
            setStatusNote(null);
          }
        }
      }
    } catch (err) {
      console.error('[AccessPending] Check error:', err);
      setStatusNote('Unable to refresh status. Please retry.');
    } finally {
      setIsChecking(false);
    }
  }, [dispatch, navigate]);

  useEffect(() => {
    if (!currentUser) {
      fetchProfile();
    } else if (currentUser.status === 'active') {
      if (currentUser.role === 'access_admin') {
        navigate('/admin/account-requests');
      } else {
        navigate('/');
      }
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

  const isDeclined = userProfile?.status === 'declined';
  const hasRequest = Boolean(userProfile?.requested_role);
  const requestedRoleLabel = userProfile?.requested_role ? (ROLE_LABELS[userProfile.requested_role] || userProfile.requested_role) : null;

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
        border: `1px solid ${isDeclined ? 'rgba(239, 68, 68, 0.2)' : 'rgba(255, 255, 255, 0.08)'}`,
        padding: '36px 32px',
        boxShadow: '0 20px 40px rgba(0,0,0,0.4)',
        textAlign: 'center'
      }}>
        {/* Status Icon */}
        <div style={{
          width: '64px',
          height: '64px',
          borderRadius: '50%',
          backgroundColor: isDeclined ? 'rgba(239, 68, 68, 0.12)' : (hasRequest ? 'rgba(234, 179, 8, 0.12)' : 'rgba(134, 188, 37, 0.12)'),
          border: `1px solid ${isDeclined ? 'rgba(239, 68, 68, 0.3)' : (hasRequest ? 'rgba(234, 179, 8, 0.3)' : 'rgba(134, 188, 37, 0.3)')}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          margin: '0 auto 20px auto'
        }}>
          {isDeclined ? (
            <ShieldX size={32} color="#ef4444" />
          ) : hasRequest ? (
            <Clock size={32} color="#eab308" />
          ) : (
            <UserCheck size={32} color="#86bc25" />
          )}
        </div>

        {/* Heading */}
        <h1 style={{
          fontSize: '22px',
          fontWeight: 700,
          color: '#ffffff',
          marginBottom: '8px'
        }}>
          {isDeclined
            ? 'Access not granted.'
            : hasRequest
              ? 'Waiting for approval from an access admin.'
              : 'No access request yet.'}
        </h1>

        <p style={{
          fontSize: '14px',
          color: '#a1a1aa',
          lineHeight: '1.5',
          marginBottom: '24px'
        }}>
          {isDeclined
            ? 'Your request for access has been reviewed and declined. Please contact your administrator.'
            : hasRequest
              ? 'Waiting for approval from an access admin.'
              : (
                <span>
                  No access request yet. Please{' '}
                  <Link to="/request-access" style={{ color: '#86bc25', textDecoration: 'underline' }}>
                    request a role
                  </Link>{' '}
                  to request a role.
                </span>
              )}
        </p>

        {/* User Card: Shows Name, Email, Requested role (when set). Never shows note or reason! */}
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
            <div style={{ fontSize: '13px', color: isDeclined ? '#ef4444' : '#86bc25', marginTop: '2px', wordBreak: 'break-all' }}>
              {userProfile.email}
            </div>
            {hasRequest ? (
              <div style={{ fontSize: '13px', color: '#f4f4f5', marginTop: '10px', paddingTop: '8px', borderTop: '1px solid rgba(255, 255, 255, 0.06)' }}>
                <span style={{ color: '#a1a1aa' }}>Requested role: </span>
                <span style={{ fontWeight: 600, color: '#ffffff' }}>{requestedRoleLabel}</span>
              </div>
            ) : !isDeclined ? (
              <div style={{ fontSize: '13px', color: '#a1a1aa', marginTop: '10px', paddingTop: '8px', borderTop: '1px solid rgba(255, 255, 255, 0.06)' }}>
                <span>No access request yet. </span>
                <Link to="/request-access" style={{ color: '#86bc25', fontWeight: 600, textDecoration: 'underline' }}>
                  Request a role
                </Link>
              </div>
            ) : null}
          </div>
        )}

        {statusNote && (
          <div style={{
            fontSize: '13px',
            color: isDeclined ? '#ef4444' : '#eab308',
            marginBottom: '16px',
            padding: '8px 12px',
            borderRadius: '6px',
            backgroundColor: isDeclined ? 'rgba(239, 68, 68, 0.08)' : 'rgba(234, 179, 8, 0.08)'
          }}>
            {statusNote}
          </div>
        )}

        {/* Actions: Check again, Sign out */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <button
            id="access-pending-check-btn"
            onClick={fetchProfile}
            disabled={isChecking}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              padding: '12px 20px',
              backgroundColor: '#86bc25',
              color: '#000000',
              fontWeight: 600,
              fontSize: '14px',
              borderRadius: '8px',
              border: 'none',
              cursor: isChecking ? 'not-allowed' : 'pointer',
              opacity: isChecking ? 0.7 : 1,
              transition: 'all 0.2s ease'
            }}
          >
            <RefreshCw size={16} className={isChecking ? 'animate-spin' : ''} />
            {isChecking ? 'Checking status...' : 'Check again'}
          </button>

          <button
            id="access-pending-signout-btn"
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
      </div>
    </div>
  );
}
