import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { 
  Cpu, 
  Shield, 
  Briefcase, 
  Code, 
  Crown, 
  ArrowRight, 
  CheckCircle2, 
  Mail, 
  Lock, 
  User, 
  KeyRound, 
  AlertCircle, 
  Sparkles,
  ExternalLink,
  Send,
  Check,
  ChevronRight,
  UserPlus
} from 'lucide-react';
import { api } from '../services/api';
import { Spotlight } from '../components/ui/spotlight';
import { SparklesCore } from '../components/ui/sparkles';

export default function Login({ mode }) {
  const { state, dispatch } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const { users } = state;

  // Active Tab: 'roles' (Quick 4 Logins) | 'signin' (Email/Pass) | 'request' (Request Access) | 'forgot' | 'reset'
  const [authTab, setAuthTab] = useState(mode === 'reset-password' ? 'reset' : 'roles');

  // Role selector state (Tab 1)
  const [selectedRoleId, setSelectedRoleId] = useState('u1');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState(null);
  const [errorMessage, setErrorMessage] = useState(null);

  // Email / Link preview helpers
  const [activePreviewUrl, setActivePreviewUrl] = useState(null);
  const [activeSetupLink, setActiveSetupLink] = useState(null);

  // Form states
  const [signInForm, setSignInForm] = useState({
    email: '',
    password: ''
  });

  const [requestForm, setRequestForm] = useState({
    name: '',
    email: '',
    roleRequested: 'Team Member',
    reason: ''
  });

  const [resetForm, setResetForm] = useState({
    email: '',
    newPassword: '',
    confirmPassword: ''
  });

  // The 4 Quick Role profiles (Preserved exactly as requested)
  const rolesConfig = [
    { 
      id: 'u1', 
      name: 'PMO Lead', 
      title: 'Portfolio Governance & AI', 
      userName: 'Thrishin Anchan',
      email: 'thrishin.anchan@gmail.com',
      avatar: 'TA',
      icon: Shield, 
      accentColor: '#fafafa',
      glowColor: 'rgba(255, 255, 255, 0.05)',
      description: 'Portfolio orchestration, multi-program RAID controls & executive governance'
    },
    { 
      id: 'u2', 
      name: 'Delivery Mgr', 
      title: 'Engineering & Sprints', 
      userName: 'Pratik Deshmukh',
      email: 'pratik.deshmukh@gmail.com',
      avatar: 'PD',
      icon: Briefcase, 
      accentColor: '#e4e4e7',
      glowColor: 'rgba(255, 255, 255, 0.05)',
      description: 'Sprint planning, resource allocations, team velocity & milestone gates'
    },
    { 
      id: 'u3', 
      name: 'Team Member', 
      title: 'Full Stack & Execution', 
      userName: 'Sachin Maski',
      email: 'sachin.maski@gmail.com',
      avatar: 'SM',
      icon: Code, 
      accentColor: '#d4d4d8',
      glowColor: 'rgba(255, 255, 255, 0.05)',
      description: 'Task execution, Kanban board, daily sprint sync & code delivery'
    },
    { 
      id: 'u5', 
      name: 'Executive', 
      title: 'Executive Committee (C-Suite)', 
      userName: 'Pritish Naik',
      email: 'pritish.naik@gmail.com',
      avatar: 'PN',
      icon: Crown, 
      accentColor: '#ffffff',
      glowColor: 'rgba(255, 255, 255, 0.05)',
      description: 'Strategic portfolio ROI, enterprise capital allocation & board oversight'
    }
  ];

  const defaultUsersMap = {
    u1: { id: 'u1', name: 'Thrishin Anchan', role: 'PMO', avatar: 'TA', email: 'thrishin.anchan@gmail.com', department: 'PMO', skills: ['Portfolio Management', 'Risk Auditing', 'Budget Optimization'], workload: 72, available: true },
    u2: { id: 'u2', name: 'Pratik Deshmukh', role: 'Manager', avatar: 'PD', email: 'pratik.deshmukh@gmail.com', department: 'Engineering', skills: ['Backend Architecture', 'Node.js', 'Core Banking Systems'], workload: 85, available: true },
    u3: { id: 'u3', name: 'Sachin Maski', role: 'Team Member', avatar: 'SM', email: 'sachin.maski@gmail.com', department: 'Engineering', skills: ['React', 'TypeScript', 'Tailwind', 'REST APIs'], workload: 60, available: true },
    u5: { id: 'u5', name: 'Pritish Naik', role: 'Leadership', avatar: 'PN', email: 'pritish.naik@gmail.com', department: 'C-Suite', skills: ['Strategy', 'Capital Allocations', 'Risk Acceptance'], workload: 30, available: true }
  };

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (params.get('token') || mode === 'reset-password') {
      setAuthTab('reset');
    }
  }, [location.search, mode]);

  const performLogin = async (userObj, authenticated = false) => {
    try {
      const res = authenticated ? { user: await api.get('/auth/me') } : await api.post('/auth/login', {
        email: userObj.email
      });

      if (!res?.user || res.user.id !== userObj.id) throw new Error('Could not verify the selected account. Please sign in again.');
      const result = await dispatch({
        type: 'SET_USER_DIRECT',
        payload: res.user
      });
      if (!result?.success) throw new Error(result?.error || 'Could not start your session.');
      navigate('/');
    } catch (err) {
      setErrorMessage(err.message || 'Sign in failed. Please retry.');
    }
  };

  // Quick 1-Click Role Login Handler
  const handleRoleLogin = async (roleIdToUse) => {
    const targetId = roleIdToUse || selectedRoleId;
    if (!targetId || isSubmitting) return;

    setIsSubmitting(true);
    setErrorMessage(null);
    const targetUser = (users && users.length > 0 ? users.find(u => u.id === targetId) : null) || defaultUsersMap[targetId];

    if (targetUser) {
      await performLogin(targetUser);
    }
    setIsSubmitting(false);
  };

  // Email + Password Sign In Handler
  const handleSignIn = async (e) => {
    e.preventDefault();
    if (!signInForm.email || !signInForm.password || isSubmitting) return;

    setIsSubmitting(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const res = await api.post('/auth/login', {
        email: signInForm.email.trim(),
        password: signInForm.password
      });

      if (res && res.user) {
        await performLogin(res.user, true);
      } else {
        setErrorMessage('Authentication failed. Please check your email and password.');
      }
    } catch (err) {
      setErrorMessage(err.message || 'Invalid email or password');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Access Request Submission Handler
  const handleRequestAccess = async (e) => {
    e.preventDefault();
    if (!requestForm.name || !requestForm.email || isSubmitting) return;

    setIsSubmitting(true);
    setErrorMessage(null);
    setStatusMessage(null);
    setActivePreviewUrl(null);
    setActiveSetupLink(null);

    try {
      const res = await api.post('/auth/request-access', {
        name: requestForm.name.trim(),
        email: requestForm.email.trim(),
        roleRequested: requestForm.roleRequested,
        reason: requestForm.reason.trim()
      });

      setStatusMessage(res.message || 'Your access request has been sent for review.');
      setRequestForm({ name: '', email: '', roleRequested: 'Team Member', reason: '' });
    } catch (err) {
      setErrorMessage(err.message || 'Failed to submit access request.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Forgot Password Handler
  const handleForgotPassword = async (e) => {
    e.preventDefault();
    if (!resetForm.email || isSubmitting) return;

    setIsSubmitting(true);
    setErrorMessage(null);
    setStatusMessage(null);
    setActivePreviewUrl(null);

    try {
      const res = await api.post('/auth/forgot-password', {
        email: resetForm.email.trim()
      });
      setStatusMessage(res.message || 'If this email is registered, you will receive a reset link.');
      if (res.previewUrl) setActivePreviewUrl(res.previewUrl);
      if (res.resetLink) setActiveSetupLink(res.resetLink);
    } catch (err) {
      setStatusMessage('If this email is registered, you will receive a reset link.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Reset Password Handler
  const handleResetPassword = async (e) => {
    e.preventDefault();
    const params = new URLSearchParams(location.search);
    const token = params.get('token');

    if (!token) {
      setErrorMessage('Reset token is missing from URL.');
      return;
    }

    if (resetForm.newPassword !== resetForm.confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const res = await api.post('/auth/reset-password', {
        token,
        newPassword: resetForm.newPassword,
        confirmPassword: resetForm.confirmPassword
      });

      setStatusMessage(res.message || 'Password reset successfully! Please sign in.');
      setAuthTab('signin');
      setResetForm({ email: '', newPassword: '', confirmPassword: '' });
    } catch (err) {
      setErrorMessage(err.message || 'Failed to reset password.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const selectedRole = rolesConfig.find(r => r.id === selectedRoleId);

  return (
    <div style={{
      minHeight: '100vh',
      width: '100vw',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'var(--bg-page)',
      padding: '24px',
      position: 'relative',
      overflow: 'hidden'
    }}>
      {/* Background Sparkles & Ambient Spotlight */}
      <SparklesCore
        id="login-sparkles"
        background="transparent"
        minSize={0.5}
        maxSize={1.4}
        particleDensity={35}
        className="w-full h-full absolute inset-0 z-0 pointer-events-none"
      />
      <Spotlight className="-top-40 left-0 md:left-60 md:-top-20 pointer-events-none" fill="var(--text-primary)" />

      <div style={{
        width: '100%',
        maxWidth: '540px',
        background: 'var(--bg-card)',
        border: '1px solid var(--border)',
        borderRadius: '16px',
        padding: '34px 32px',
        boxShadow: '0 24px 64px -8px rgba(0, 0, 0, 0.4)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        display: 'flex',
        flexDirection: 'column',
        gap: '20px',
        position: 'relative',
        zIndex: 10
      }}>
        {/* Brand Header */}
        <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: '3px 10px',
            borderRadius: '999px',
            backgroundColor: 'var(--bg-subtle)',
            border: '1px solid var(--border)',
            marginBottom: '2px'
          }}>
            <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: 'var(--text-primary)' }} />
            <span style={{ fontSize: '10.5px', fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
              Deloitte PMO Workspace
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{
              width: '38px',
              height: '38px',
              borderRadius: '10px',
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <Cpu size={22} style={{ color: 'var(--text-primary)' }} />
            </div>
            <span style={{ fontSize: '22px', fontWeight: 800, letterSpacing: '-0.02em', color: 'var(--text-primary)' }}>
              Deloitte PMO
            </span>
          </div>

          <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', margin: 0 }}>
            Portfolio Governance & Execution System
          </p>
        </div>

        {/* Global Feedback Banners */}
        {statusMessage && (
          <div style={{
            padding: '12px 14px',
            borderRadius: '8px',
            backgroundColor: 'var(--bg-elevated)',
            border: '1px solid var(--border)',
            color: 'var(--text-primary)',
            fontSize: '12.5px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}>
            <CheckCircle2 size={16} style={{ flexShrink: 0 }} />
            <span>{statusMessage}</span>
          </div>
        )}

        {errorMessage && (
          <div style={{
            padding: '12px 14px',
            borderRadius: '8px',
            backgroundColor: 'var(--bg-elevated)',
            border: '1px solid var(--border)',
            color: 'var(--text-primary)',
            fontSize: '12.5px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}>
            <AlertCircle size={16} style={{ flexShrink: 0 }} />
            <span>{errorMessage}</span>
          </div>
        )}

        {activePreviewUrl && (
          <div style={{
            padding: '10px 14px',
            borderRadius: '8px',
            backgroundColor: 'var(--bg-elevated)',
            border: '1px solid var(--border)',
            fontSize: '12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between'
          }}>
            <span style={{ color: 'var(--text-primary)' }}>Dev Sandbox Preview Available:</span>
            <a
              href={activePreviewUrl}
              target="_blank"
              rel="noreferrer"
              style={{ color: 'var(--text-primary)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '4px' }}
            >
              <span>View Mail</span>
              <ExternalLink size={12} />
            </a>
          </div>
        )}

        {/* ── 3 PRIMARY AUTH TABS ── */}
        {authTab !== 'reset' && (
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gap: '4px',
            backgroundColor: 'var(--bg-elevated)',
            padding: '3px',
            borderRadius: '10px',
            border: '1px solid var(--border)'
          }}>
            <button
              type="button"
              onClick={() => { setAuthTab('roles'); setErrorMessage(null); setStatusMessage(null); }}
              style={{
                padding: '8px 10px',
                borderRadius: '8px',
                border: 'none',
                fontSize: '12px',
                fontWeight: authTab === 'roles' ? 700 : 500,
                backgroundColor: authTab === 'roles' ? 'var(--bg-surface)' : 'transparent',
                color: authTab === 'roles' ? 'var(--text-primary)' : 'var(--text-muted)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '5px',
                transition: 'all 0.15s ease'
              }}
            >
              <Sparkles size={13} style={{ color: 'inherit' }} />
              <span>Quick Roles</span>
            </button>

            <button
              type="button"
              onClick={() => { setAuthTab('signin'); setErrorMessage(null); setStatusMessage(null); }}
              style={{
                padding: '8px 10px',
                borderRadius: '8px',
                border: 'none',
                fontSize: '12px',
                fontWeight: authTab === 'signin' ? 700 : 500,
                backgroundColor: authTab === 'signin' ? 'var(--bg-surface)' : 'transparent',
                color: authTab === 'signin' ? 'var(--text-primary)' : 'var(--text-muted)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '5px',
                transition: 'all 0.15s ease'
              }}
            >
              <Lock size={13} />
              <span>Sign In</span>
            </button>

            <button
              type="button"
              onClick={() => { setAuthTab('request'); setErrorMessage(null); setStatusMessage(null); }}
              style={{
                padding: '8px 10px',
                borderRadius: '8px',
                border: 'none',
                fontSize: '12px',
                fontWeight: authTab === 'request' ? 700 : 500,
                backgroundColor: authTab === 'request' ? 'var(--bg-surface)' : 'transparent',
                color: authTab === 'request' ? 'var(--text-primary)' : 'var(--text-muted)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '5px',
                transition: 'all 0.15s ease'
              }}
            >
              <UserPlus size={13} />
              <span>Request Access</span>
            </button>
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════════════════════ */}
        {/* ⚡ TAB 1: QUICK ROLE ACCESS (4 ROLES - PRESERVED)                       */}
        {/* ═══════════════════════════════════════════════════════════════════════ */}
        {authTab === 'roles' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '10px' }}>
              {rolesConfig.map(role => {
                const isSelected = selectedRoleId === role.id;
                const IconComponent = role.icon;

                return (
                  <div
                    key={role.id}
                    onClick={() => setSelectedRoleId(role.id)}
                    onDoubleClick={() => handleRoleLogin(role.id)}
                    style={{
                      padding: '14px',
                      borderRadius: '10px',
                      backgroundColor: isSelected ? 'var(--brand-dim)' : 'var(--bg-elevated)',
                      border: `1px solid ${isSelected ? 'var(--brand-primary)' : 'var(--border)'}`,
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                      position: 'relative',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <div style={{
                        width: '32px',
                        height: '32px',
                        borderRadius: '8px',
                        backgroundColor: isSelected ? 'var(--brand-dim)' : 'var(--bg-surface)',
                        border: `1px solid ${isSelected ? 'var(--brand-border)' : 'var(--border)'}`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}>
                        <IconComponent size={16} style={{ color: isSelected ? 'var(--brand-primary)' : 'var(--text-secondary)' }} />
                      </div>

                      {isSelected && (
                        <div style={{
                          width: '18px',
                          height: '18px',
                          borderRadius: '50%',
                          backgroundColor: 'var(--text-primary)',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: 'var(--bg-page)'
                        }}>
                          <Check size={11} strokeWidth={3} />
                        </div>
                      )}
                    </div>

                    <div>
                      <div style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)' }}>
                        {role.name}
                      </div>
                      <div style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                        {role.userName}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => handleRoleLogin()}
              style={{
                width: '100%',
                padding: '12px',
                backgroundColor: 'var(--text-primary)',
                color: 'var(--bg-page)',
                fontWeight: 700,
                fontSize: '13.5px',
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
                'Authenticating Session...'
              ) : (
                <>
                  <span>Sign In as {selectedRole?.name || 'Selected Role'}</span>
                  <ArrowRight size={15} />
                </>
              )}
            </button>

            <div style={{ textAlign: 'center', fontSize: '11px', color: 'var(--text-muted)' }}>
              Double-click any role card to sign in instantly.
            </div>
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════════════════════ */}
        {/* 🏢 TAB 2: SIGN IN (EMAIL + PASSWORD)                                    */}
        {/* ═══════════════════════════════════════════════════════════════════════ */}
        {authTab === 'signin' && (
          <form onSubmit={handleSignIn} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                Email Address
              </label>
              <div style={{ position: 'relative' }}>
                <Mail size={15} style={{ position: 'absolute', left: '12px', top: '11px', color: 'var(--text-muted)' }} />
                <input
                  type="email"
                  required
                  placeholder="name@company.com"
                  value={signInForm.email}
                  onChange={e => setSignInForm({ ...signInForm, email: e.target.value })}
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

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <label style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)' }}>Password</label>
                <button
                  type="button"
                  onClick={() => { setAuthTab('forgot'); setErrorMessage(null); setStatusMessage(null); }}
                  style={{ background: 'none', border: 'none', color: 'var(--text-primary)', fontSize: '11.5px', cursor: 'pointer', padding: 0, fontWeight: 500 }}
                >
                  Forgot password?
                </button>
              </div>
              <div style={{ position: 'relative' }}>
                <Lock size={15} style={{ position: 'absolute', left: '12px', top: '11px', color: 'var(--text-muted)' }} />
                <input
                  type="password"
                  required
                  placeholder="••••••••••••"
                  value={signInForm.password}
                  onChange={e => setSignInForm({ ...signInForm, password: e.target.value })}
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
                backgroundColor: 'var(--text-primary)',
                color: 'var(--bg-page)',
                fontWeight: 700,
                fontSize: '13.5px',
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
              {isSubmitting ? 'Authenticating...' : 'Sign In'}
            </button>

            <div style={{ textAlign: 'center', fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>
              Don't have an account yet?{' '}
              <button
                type="button"
                onClick={() => { setAuthTab('request'); setErrorMessage(null); setStatusMessage(null); }}
                style={{ background: 'none', border: 'none', color: 'var(--text-primary)', fontWeight: 600, cursor: 'pointer', padding: 0 }}
              >
                Request Access
              </button>
            </div>
          </form>
        )}

        {/* ═══════════════════════════════════════════════════════════════════════ */}
        {/* 📝 TAB 3: REQUEST ACCESS (PUBLIC APPLICATION FORM)                      */}
        {/* ═══════════════════════════════════════════════════════════════════════ */}
        {authTab === 'request' && (
          <form onSubmit={handleRequestAccess} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                Full Name
              </label>
              <div style={{ position: 'relative' }}>
                <User size={15} style={{ position: 'absolute', left: '12px', top: '11px', color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  required
                  placeholder="e.g. Alex Morgan"
                  value={requestForm.name}
                  onChange={e => setRequestForm({ ...requestForm, name: e.target.value })}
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

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                Work Email Address
              </label>
              <div style={{ position: 'relative' }}>
                <Mail size={15} style={{ position: 'absolute', left: '12px', top: '11px', color: 'var(--text-muted)' }} />
                <input
                  type="email"
                  required
                  placeholder="name@gmail.com or name@company.com"
                  value={requestForm.email}
                  onChange={e => setRequestForm({ ...requestForm, email: e.target.value })}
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

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                Role Needed
              </label>
              <select
                value={requestForm.roleRequested}
                onChange={e => setRequestForm({ ...requestForm, roleRequested: e.target.value })}
                style={{
                  width: '100%',
                  padding: '9px 12px',
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border)',
                  borderRadius: '8px',
                  color: 'var(--text-primary)',
                  fontSize: '13px',
                  outline: 'none'
                }}
              >
                <option value="Team Member">Team Member (Tasks, Kanban & Daily Sprints)</option>
                <option value="Manager">Delivery Manager (Sprints, Resources & Milestones)</option>
                <option value="PMO">PMO Lead (Full Portfolio Governance & AI)</option>
                <option value="Leadership">Leadership (Executive Committee & C-Suite)</option>
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                Why do you need access? (Optional)
              </label>
              <textarea
                rows={2}
                placeholder="e.g. Joining the Core Banking transformation sprint team..."
                value={requestForm.reason}
                onChange={e => setRequestForm({ ...requestForm, reason: e.target.value })}
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border)',
                  borderRadius: '8px',
                  color: 'var(--text-primary)',
                  fontSize: '12.5px',
                  outline: 'none',
                  resize: 'vertical'
                }}
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              style={{
                width: '100%',
                padding: '12px',
                backgroundColor: 'var(--text-primary)',
                color: 'var(--bg-page)',
                fontWeight: 700,
                fontSize: '13.5px',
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
                'Submitting Request...'
              ) : (
                <>
                  <span>Submit Access Request</span>
                  <Send size={14} />
                </>
              )}
            </button>

            <div style={{ textAlign: 'center', fontSize: '11.5px', color: 'var(--text-muted)' }}>
              An administrator will review your request and email your account setup link upon approval.
            </div>
          </form>
        )}

        {/* ═══════════════════════════════════════════════════════════════════════ */}
        {/* 🔑 FORGOT PASSWORD SUB-VIEW                                             */}
        {/* ═══════════════════════════════════════════════════════════════════════ */}
        {authTab === 'forgot' && (
          <form onSubmit={handleForgotPassword} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', margin: 0 }}>
              Enter your registered email address and we'll send you a link to reset your password.
            </p>

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                Account Email
              </label>
              <div style={{ position: 'relative' }}>
                <Mail size={15} style={{ position: 'absolute', left: '12px', top: '11px', color: 'var(--text-muted)' }} />
                <input
                  type="email"
                  required
                  placeholder="name@company.com"
                  value={resetForm.email}
                  onChange={e => setResetForm({ ...resetForm, email: e.target.value })}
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
                backgroundColor: 'var(--text-primary)',
                color: 'var(--bg-page)',
                fontWeight: 700,
                fontSize: '13px',
                borderRadius: '8px',
                border: 'none',
                cursor: isSubmitting ? 'not-allowed' : 'pointer'
              }}
            >
              {isSubmitting ? 'Sending Link...' : 'Send Reset Link'}
            </button>

            <button
              type="button"
              onClick={() => { setAuthTab('signin'); setErrorMessage(null); setStatusMessage(null); }}
              className="btn btn-secondary"
              style={{ fontSize: '12px', textAlign: 'center' }}
            >
              Back to Sign In
            </button>
          </form>
        )}

        {/* ═══════════════════════════════════════════════════════════════════════ */}
        {/* 🔑 RESET PASSWORD VIEW                                                  */}
        {/* ═══════════════════════════════════════════════════════════════════════ */}
        {authTab === 'reset' && (
          <form onSubmit={handleResetPassword} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', margin: 0 }}>
              Create a new secure password for your PMO account.
            </p>

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                New Password
              </label>
              <input
                type="password"
                required
                placeholder="At least 8 characters"
                value={resetForm.newPassword}
                onChange={e => setResetForm({ ...resetForm, newPassword: e.target.value })}
                style={{
                  width: '100%',
                  padding: '9px 12px',
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border)',
                  borderRadius: '8px',
                  color: 'var(--text-primary)',
                  fontSize: '13px',
                  outline: 'none'
                }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                Confirm New Password
              </label>
              <input
                type="password"
                required
                placeholder="Repeat new password"
                value={resetForm.confirmPassword}
                onChange={e => setResetForm({ ...resetForm, confirmPassword: e.target.value })}
                style={{
                  width: '100%',
                  padding: '9px 12px',
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border)',
                  borderRadius: '8px',
                  color: 'var(--text-primary)',
                  fontSize: '13px',
                  outline: 'none'
                }}
              />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              style={{
                width: '100%',
                padding: '12px',
                backgroundColor: 'var(--text-primary)',
                color: 'var(--bg-page)',
                fontWeight: 700,
                fontSize: '13px',
                borderRadius: '8px',
                border: 'none',
                cursor: isSubmitting ? 'not-allowed' : 'pointer'
              }}
            >
              {isSubmitting ? 'Updating Password...' : 'Save New Password & Sign In'}
            </button>
          </form>
        )}

        {/* Footer Admin Portal Link */}
        <div style={{
          borderTop: '1px solid var(--border)',
          paddingTop: '14px',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          fontSize: '11.5px',
          marginTop: '4px'
        }}>
          <button
            type="button"
            onClick={() => navigate('/admin/login')}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--text-muted)',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              padding: 0,
              fontSize: '11.5px',
              transition: 'color 0.15s ease'
            }}
            onMouseEnter={e => e.currentTarget.style.color = 'var(--text-primary)'}
            onMouseLeave={e => e.currentTarget.style.color = 'var(--text-muted)'}
          >
            <Shield size={13} style={{ color: 'var(--text-muted)' }} />
            <span>PMO Governance & Security Admin Portal</span>
          </button>
        </div>
      </div>
    </div>
  );
}
