import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { 
  Cpu, 
  ShieldCheck, 
  Lock, 
  CheckCircle2, 
  AlertCircle, 
  ArrowRight, 
  Sparkles,
  KeyRound,
  UserCheck
} from 'lucide-react';
import { api } from '../services/api';

export default function SetPassword() {
  const { dispatch } = useApp();
  const navigate = useNavigate();
  const location = useLocation();

  const [token, setToken] = useState('');
  const [tokenInfo, setTokenInfo] = useState(null);
  const [isValidating, setIsValidating] = useState(true);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const rawToken = params.get('token');
    if (!rawToken) {
      setIsValidating(false);
      setErrorMessage('No setup token was found in this link. Please request access again or use the link from your approval email.');
      return;
    }

    setToken(rawToken);
    validateToken(rawToken);
  }, [location.search]);

  const validateToken = async (rawToken) => {
    setIsValidating(true);
    setErrorMessage(null);
    try {
      const res = await api.get(`/auth/setup-token-info?token=${encodeURIComponent(rawToken)}`);
      if (res && res.valid) {
        setTokenInfo(res);
      } else {
        setErrorMessage(res?.error || 'This setup link is invalid or has already been used.');
      }
    } catch (err) {
      setErrorMessage(err.message || 'This setup link is invalid, expired, or has already been used.');
    } finally {
      setIsValidating(false);
    }
  };

  const calculatePasswordStrength = (pass) => {
    if (!pass) return { score: 0, label: '', color: 'var(--border)' };
    let score = 0;
    if (pass.length >= 8) score += 1;
    if (/[A-Z]/.test(pass)) score += 1;
    if (/[a-z]/.test(pass)) score += 1;
    if (/\d/.test(pass)) score += 1;
    if (/[!@#$%^&*(),.?":{}|<>]/.test(pass)) score += 1;

    if (score <= 2) return { score, label: 'Weak', color: '#f87171' };
    if (score <= 4) return { score, label: 'Good', color: '#fbbf24' };
    return { score, label: 'Strong (Enterprise Compliant)', color: '#86BC25' };
  };

  const strength = calculatePasswordStrength(password);

  const handleSetPassword = async (e) => {
    e.preventDefault();
    if (!password || !confirmPassword || isSubmitting) return;

    if (password !== confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    if (password.length < 8) {
      setErrorMessage('Password must be at least 8 characters long.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const res = await api.post('/auth/set-password', {
        token,
        password,
        confirmPassword
      });

      if (res && res.success && res.user) {
        setSuccessMessage('Account activated successfully! Redirecting to your workspace...');
        
        const STORAGE_KEY_USER = 'pmo_user_linear_v2';
        sessionStorage.setItem(STORAGE_KEY_USER, JSON.stringify(res.user));
        localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(res.user));

        dispatch({
          type: 'SET_USER_DIRECT',
          payload: res.user
        });

        setTimeout(() => {
          navigate('/');
        }, 1200);
      } else {
        setErrorMessage(res?.error || 'Failed to activate account.');
      }
    } catch (err) {
      setErrorMessage(err.message || 'Failed to set password and activate account.');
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
      backgroundColor: 'var(--bg-page)',
      padding: '24px'
    }}>
      <div style={{
        width: '100%',
        maxWidth: '480px',
        backgroundColor: 'var(--bg-surface)',
        border: '1px solid var(--border)',
        borderRadius: '16px',
        padding: '32px',
        boxShadow: '0 16px 48px rgba(0, 0, 0, 0.2)',
        display: 'flex',
        flexDirection: 'column',
        gap: '20px'
      }}>
        {/* Brand Header */}
        <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
          <div style={{
            width: '44px',
            height: '44px',
            borderRadius: '12px',
            backgroundColor: 'rgba(134, 188, 37, 0.15)',
            border: '1px solid rgba(134, 188, 37, 0.3)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}>
            <Cpu size={24} style={{ color: '#86BC25' }} />
          </div>

          <h1 style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-primary)', margin: 0 }}>
            Deloitte<span style={{ color: '#86BC25' }}>.</span> PMO Platform
          </h1>
          <p style={{ fontSize: '12.5px', color: 'var(--text-muted)', margin: 0 }}>
            Account Activation & Password Setup
          </p>
        </div>

        {/* Loading State */}
        {isValidating && (
          <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '13px' }}>
            Verifying your secure invitation token...
          </div>
        )}

        {/* Error State if Token is Invalid */}
        {!isValidating && errorMessage && !tokenInfo && (
          <div style={{
            padding: '16px',
            backgroundColor: 'rgba(239, 68, 68, 0.1)',
            border: '1px solid rgba(239, 68, 68, 0.25)',
            borderRadius: '10px',
            color: '#f87171',
            fontSize: '13px',
            display: 'flex',
            flexDirection: 'column',
            gap: '12px'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <AlertCircle size={16} style={{ flexShrink: 0 }} />
              <span>{errorMessage}</span>
            </div>
            <button 
              onClick={() => navigate('/login')}
              className="btn btn-secondary"
              style={{ alignSelf: 'flex-start', fontSize: '12px', padding: '6px 14px' }}
            >
              Return to Login & Request Access
            </button>
          </div>
        )}

        {/* Setup Form if Token is Valid */}
        {!isValidating && tokenInfo && (
          <>
            {/* Approval Info Pill */}
            <div style={{
              padding: '12px 16px',
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border)',
              borderRadius: '10px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <UserCheck size={18} style={{ color: '#86BC25' }} />
                <div>
                  <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>
                    {tokenInfo.name}
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                    {tokenInfo.email}
                  </div>
                </div>
              </div>
              <span style={{
                fontSize: '11px',
                fontWeight: 700,
                padding: '3px 8px',
                borderRadius: '6px',
                backgroundColor: 'rgba(134, 188, 37, 0.15)',
                color: '#86BC25',
                border: '1px solid rgba(134, 188, 37, 0.3)'
              }}>
                {tokenInfo.assignedRole}
              </span>
            </div>

            {errorMessage && (
              <div style={{
                padding: '10px 14px',
                backgroundColor: 'rgba(239, 68, 68, 0.1)',
                border: '1px solid rgba(239, 68, 68, 0.25)',
                borderRadius: '8px',
                color: '#f87171',
                fontSize: '12px',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}>
                <AlertCircle size={14} />
                <span>{errorMessage}</span>
              </div>
            )}

            {successMessage && (
              <div style={{
                padding: '10px 14px',
                backgroundColor: 'rgba(134, 188, 37, 0.15)',
                border: '1px solid rgba(134, 188, 37, 0.3)',
                borderRadius: '8px',
                color: '#86BC25',
                fontSize: '12px',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}>
                <CheckCircle2 size={14} />
                <span>{successMessage}</span>
              </div>
            )}

            <form onSubmit={handleSetPassword} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                  Create Password
                </label>
                <div style={{ position: 'relative' }}>
                  <Lock size={15} style={{ position: 'absolute', left: '12px', top: '11px', color: 'var(--text-muted)' }} />
                  <input
                    type="password"
                    required
                    placeholder="At least 8 characters"
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '9px 12px 9px 36px',
                      backgroundColor: 'var(--bg-elevated)',
                      border: '1px solid var(--border)',
                      borderRadius: '8px',
                      color: 'var(--text-primary)',
                      fontSize: '13px',
                      outline: 'none'
                    }}
                  />
                </div>

                {/* Password Strength Indicator */}
                {password && (
                  <div style={{ marginTop: '6px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: 'var(--text-muted)', marginBottom: '3px' }}>
                      <span>Strength</span>
                      <span style={{ color: strength.color, fontWeight: 600 }}>{strength.label}</span>
                    </div>
                    <div style={{ display: 'flex', gap: '3px', height: '3px' }}>
                      {[1, 2, 3, 4, 5].map((lvl) => (
                        <div
                          key={lvl}
                          style={{
                            flex: 1,
                            backgroundColor: lvl <= strength.score ? strength.color : 'var(--border)',
                            borderRadius: '2px',
                            transition: 'all 0.2s ease'
                          }}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                  Confirm Password
                </label>
                <div style={{ position: 'relative' }}>
                  <Lock size={15} style={{ position: 'absolute', left: '12px', top: '11px', color: 'var(--text-muted)' }} />
                  <input
                    type="password"
                    required
                    placeholder="Repeat your password"
                    value={confirmPassword}
                    onChange={e => setConfirmPassword(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '9px 12px 9px 36px',
                      backgroundColor: 'var(--bg-elevated)',
                      border: '1px solid var(--border)',
                      borderRadius: '8px',
                      color: 'var(--text-primary)',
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
                  padding: '12px',
                  backgroundColor: '#86BC25',
                  color: '#000000',
                  fontWeight: 700,
                  fontSize: '13.5px',
                  borderRadius: '8px',
                  border: 'none',
                  cursor: isSubmitting ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  marginTop: '8px'
                }}
              >
                {isSubmitting ? (
                  'Activating Account...'
                ) : (
                  <>
                    <span>Set Password & Activate Workspace</span>
                    <ArrowRight size={15} />
                  </>
                )}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}