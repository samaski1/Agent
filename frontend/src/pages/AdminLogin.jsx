import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { 
  ShieldCheck, 
  Lock, 
  Mail, 
  ArrowRight, 
  AlertCircle, 
  Cpu, 
  KeyRound, 
  UserCheck, 
  ExternalLink,
  Sparkles,
  Check
} from 'lucide-react';
import { api } from '../services/api';

export default function AdminLogin() {
  const { dispatch } = useApp();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState('quick'); // 'quick' | 'credentials'
  const [selectedAdminId, setSelectedAdminId] = useState('u1');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);

  const adminRoles = [
    {
      id: 'u1',
      name: 'PMO Lead',
      userName: 'Thrishin Anchan',
      email: 'thrishin.anchan@gmail.com',
      role: 'PMO',
      avatar: 'TA',
      desc: 'Master portfolio governance, security controls & role provisioning'
    },
    {
      id: 'u2',
      name: 'Delivery Manager',
      userName: 'Pratik Deshmukh',
      email: 'pratik.deshmukh@gmail.com',
      role: 'Manager',
      avatar: 'PD',
      desc: 'Engineering execution, sprint governance & resource approvals'
    }
  ];

  const performAdminLogin = async (userObj) => {
    // Validate role permissions
    if (userObj.role !== 'PMO' && userObj.role !== 'Manager' && userObj.role !== 'Leadership') {
      setErrorMessage(`Access Denied: Account "${userObj.name}" (${userObj.role}) lacks administrative governance privileges. Required role: PMO or Manager.`);
      return false;
    }

    try {
      const res = await api.post('/auth/login', {
        email: userObj.email,
        password: password || undefined
      });

      const finalUser = (res && res.user) ? res.user : userObj;
      const STORAGE_KEY_USER = 'pmo_user_linear_v2';
      sessionStorage.setItem(STORAGE_KEY_USER, JSON.stringify(finalUser));
      localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(finalUser));

      dispatch({
        type: 'SET_USER_DIRECT',
        payload: finalUser
      });

      navigate('/admin');
      return true;
    } catch (err) {
      console.warn('[AdminLogin Fallback]:', err.message);
      // Fallback for mock session
      const STORAGE_KEY_USER = 'pmo_user_linear_v2';
      sessionStorage.setItem(STORAGE_KEY_USER, JSON.stringify(userObj));
      localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(userObj));

      dispatch({
        type: 'SET_USER_DIRECT',
        payload: userObj
      });

      navigate('/admin');
      return true;
    }
  };

  const handleQuickAdminLogin = async () => {
    const target = adminRoles.find(a => a.id === selectedAdminId);
    if (!target || isSubmitting) return;

    setIsSubmitting(true);
    setErrorMessage(null);
    await performAdminLogin(target);
    setIsSubmitting(false);
  };

  const handleCredentialsLogin = async (e) => {
    e.preventDefault();
    if (!email || !password || isSubmitting) return;

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const res = await api.post('/auth/login', {
        email: email.trim(),
        password: password
      });

      if (res && res.success && res.user) {
        if (res.user.role !== 'PMO' && res.user.role !== 'Manager' && res.user.role !== 'Leadership') {
          setErrorMessage(`Access Denied: Role "${res.user.role}" does not have administrative rights to the Admin Portal.`);
          setIsSubmitting(false);
          return;
        }

        const STORAGE_KEY_USER = 'pmo_user_linear_v2';
        sessionStorage.setItem(STORAGE_KEY_USER, JSON.stringify(res.user));
        localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(res.user));

        dispatch({
          type: 'SET_USER_DIRECT',
          payload: res.user
        });

        navigate('/admin');
      } else {
        setErrorMessage(res?.error || 'Invalid administrator email or password.');
      }
    } catch (err) {
      setErrorMessage(err.message || 'Authentication failed. Please verify credentials.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div style={{
      minHeight: '100vh',
      width: '100vw',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: '#07090e',
      backgroundImage: 'radial-gradient(ellipse 80% 50% at 50% -20%, rgba(134, 188, 37, 0.12), transparent 70%)',
      padding: '24px',
      fontFamily: 'var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif)'
    }}>
      <div style={{
        width: '100%',
        maxWidth: '490px',
        backgroundColor: '#10141d',
        border: '1px solid rgba(134, 188, 37, 0.3)',
        borderRadius: '16px',
        padding: '32px 28px',
        boxShadow: '0 20px 60px rgba(0, 0, 0, 0.4), 0 0 30px rgba(134, 188, 37, 0.05)',
        display: 'flex',
        flexDirection: 'column',
        gap: '20px'
      }}>
        {/* Admin Header */}
        <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '3px 10px',
            borderRadius: '999px',
            backgroundColor: 'rgba(134, 188, 37, 0.12)',
            border: '1px solid rgba(134, 188, 37, 0.3)',
            marginBottom: '2px'
          }}>
            <ShieldCheck size={13} style={{ color: '#86BC25' }} />
            <span style={{ fontSize: '11px', fontWeight: 700, color: '#86BC25', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
              Security & Governance Console
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{
              width: '38px',
              height: '38px',
              borderRadius: '10px',
              backgroundColor: 'rgba(134, 188, 37, 0.15)',
              border: '1px solid rgba(134, 188, 37, 0.3)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <Cpu size={22} style={{ color: '#86BC25' }} />
            </div>
            <span style={{ fontSize: '22px', fontWeight: 800, letterSpacing: '-0.02em', color: '#fafafa' }}>
              Deloitte<span style={{ color: '#86BC25' }}>.</span> PMO Admin
            </span>
          </div>
          
          <p style={{ fontSize: '12.5px', color: '#a1a1aa', margin: 0 }}>
            Dedicated Portal for User Access Approval & Role Provisioning
          </p>
        </div>

        {/* Tab Switcher */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(2, 1fr)',
          gap: '4px',
          backgroundColor: '#181e2b',
          padding: '3px',
          borderRadius: '8px',
          border: '1px solid #273142'
        }}>
          <button
            type="button"
            onClick={() => { setActiveTab('quick'); setErrorMessage(null); }}
            style={{
              padding: '7px 10px',
              borderRadius: '6px',
              border: 'none',
              fontSize: '12px',
              fontWeight: activeTab === 'quick' ? 700 : 500,
              backgroundColor: activeTab === 'quick' ? '#222b3d' : 'transparent',
              color: activeTab === 'quick' ? '#ffffff' : '#94a3b8',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              transition: 'all 0.15s ease'
            }}
          >
            <Sparkles size={13} style={{ color: activeTab === 'quick' ? '#86BC25' : '#94a3b8' }} />
            <span>Quick Admin Role</span>
          </button>

          <button
            type="button"
            onClick={() => { setActiveTab('credentials'); setErrorMessage(null); }}
            style={{
              padding: '7px 10px',
              borderRadius: '6px',
              border: 'none',
              fontSize: '12px',
              fontWeight: activeTab === 'credentials' ? 700 : 500,
              backgroundColor: activeTab === 'credentials' ? '#222b3d' : 'transparent',
              color: activeTab === 'credentials' ? '#ffffff' : '#94a3b8',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              transition: 'all 0.15s ease'
            }}
          >
            <Lock size={13} style={{ color: activeTab === 'credentials' ? '#86BC25' : '#94a3b8' }} />
            <span>Admin Credentials</span>
          </button>
        </div>

        {/* Error Alert */}
        {errorMessage && (
          <div style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: '8px',
            padding: '10px 12px',
            borderRadius: '8px',
            backgroundColor: 'rgba(239, 68, 68, 0.1)',
            border: '1px solid rgba(239, 68, 68, 0.3)',
            color: '#f87171',
            fontSize: '12px'
          }}>
            <AlertCircle size={15} style={{ flexShrink: 0, marginTop: '2px' }} />
            <div style={{ lineHeight: 1.4 }}>{errorMessage}</div>
          </div>
        )}

        {/* TAB 1: QUICK ADMIN ROLES */}
        {activeTab === 'quick' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ fontSize: '11.5px', color: '#94a3b8', marginBottom: '2px' }}>
              Select an authorized Administrator profile to access the governance console:
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {adminRoles.map(role => {
                const isSelected = selectedAdminId === role.id;
                return (
                  <div
                    key={role.id}
                    onClick={() => setSelectedAdminId(role.id)}
                    onDoubleClick={() => performAdminLogin(role)}
                    style={{
                      padding: '12px 14px',
                      borderRadius: '8px',
                      backgroundColor: isSelected ? 'rgba(134, 188, 37, 0.08)' : '#181e2b',
                      border: isSelected ? '1.5px solid #86BC25' : '1px solid #273142',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                      <div style={{
                        width: '36px',
                        height: '36px',
                        borderRadius: '8px',
                        backgroundColor: 'rgba(134, 188, 37, 0.15)',
                        border: '1px solid rgba(134, 188, 37, 0.3)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 700,
                        fontSize: '12px',
                        color: '#86BC25'
                      }}>
                        {role.avatar}
                      </div>

                      <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span style={{ fontSize: '13px', fontWeight: 700, color: '#f4f4f5' }}>{role.name}</span>
                          <span style={{
                            fontSize: '10px',
                            fontWeight: 600,
                            padding: '1px 6px',
                            borderRadius: '4px',
                            backgroundColor: '#273142',
                            color: '#a1a1aa'
                          }}>
                            {role.role}
                          </span>
                        </div>
                        <div style={{ fontSize: '11px', color: '#94a3b8' }}>
                          {role.userName} • {role.email}
                        </div>
                      </div>
                    </div>

                    {isSelected && (
                      <div style={{
                        width: '18px',
                        height: '18px',
                        borderRadius: '50%',
                        backgroundColor: '#86BC25',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: '#000000'
                      }}>
                        <Check size={11} strokeWidth={3} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              disabled={isSubmitting}
              onClick={handleQuickAdminLogin}
              style={{
                width: '100%',
                padding: '11px',
                backgroundColor: '#86BC25',
                color: '#000000',
                fontWeight: 700,
                fontSize: '13px',
                borderRadius: '8px',
                border: 'none',
                cursor: isSubmitting ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                marginTop: '4px'
              }}
            >
              {isSubmitting ? (
                'Verifying Admin Clearance...'
              ) : (
                <>
                  <ShieldCheck size={15} />
                  <span>Launch Admin Portal as {adminRoles.find(r => r.id === selectedAdminId)?.name}</span>
                  <ArrowRight size={14} />
                </>
              )}
            </button>
          </div>
        )}

        {/* TAB 2: CREDENTIALS */}
        {activeTab === 'credentials' && (
          <form onSubmit={handleCredentialsLogin} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 600, color: '#a1a1aa', marginBottom: '6px' }}>
                Admin Email Address
              </label>
              <div style={{ position: 'relative' }}>
                <Mail size={14} style={{ position: 'absolute', left: '12px', top: '10px', color: '#71717a' }} />
                <input
                  type="email"
                  required
                  placeholder="admin@deloitte.com"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 12px 8px 36px',
                    backgroundColor: '#181e2b',
                    border: '1px solid #273142',
                    borderRadius: '8px',
                    color: '#fafafa',
                    fontSize: '13px',
                    outline: 'none'
                  }}
                />
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 600, color: '#a1a1aa', marginBottom: '6px' }}>
                Admin Master Password
              </label>
              <div style={{ position: 'relative' }}>
                <KeyRound size={14} style={{ position: 'absolute', left: '12px', top: '10px', color: '#71717a' }} />
                <input
                  type="password"
                  required
                  placeholder="••••••••••••"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 12px 8px 36px',
                    backgroundColor: '#181e2b',
                    border: '1px solid #273142',
                    borderRadius: '8px',
                    color: '#fafafa',
                    fontSize: '13px',
                    outline: 'none'
                  }}
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              style={{
                width: '100%',
                padding: '11px',
                backgroundColor: '#86BC25',
                color: '#000000',
                fontWeight: 700,
                fontSize: '13px',
                borderRadius: '8px',
                border: 'none',
                cursor: isSubmitting ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                marginTop: '4px'
              }}
            >
              {isSubmitting ? 'Authenticating...' : (
                <>
                  <Lock size={14} />
                  <span>Verify Credentials & Enter Console</span>
                </>
              )}
            </button>
          </form>
        )}

        {/* Footer / Navigation to Public App */}
        <div style={{
          borderTop: '1px solid #273142',
          paddingTop: '16px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: '11.5px'
        }}>
          <span style={{ color: '#71717a' }}>Regular user?</span>
          <button
            type="button"
            onClick={() => navigate('/login')}
            style={{
              background: 'none',
              border: 'none',
              color: '#86BC25',
              cursor: 'pointer',
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              padding: 0
            }}
          >
            <span>Go to Standard PMO Login</span>
            <ExternalLink size={12} />
          </button>
        </div>
      </div>
    </div>
  );
}
