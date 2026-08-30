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
  ChevronRight
} from 'lucide-react';
import { api } from '../services/api';

export default function Login({ mode }) {
  const { state, dispatch } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const { users } = state;

  // Tabs: 'roles' (Default Quick Access) | 'org_auth'
  const [authTab, setAuthTab] = useState('roles');
  // Org Auth Sub-modes: 'signin' | 'register' | 'forgot' | 'reset'
  const [orgMode, setOrgMode] = useState(mode === 'reset-password' ? 'reset' : 'signin');

  // Role selector state
  const [selectedRoleId, setSelectedRoleId] = useState('u1');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState(null);
  const [errorMessage, setErrorMessage] = useState(null);

  // Verification & Email Link Helpers
  const [activeVerificationLink, setActiveVerificationLink] = useState(null);
  const [activePreviewUrl, setActivePreviewUrl] = useState(null);

  // Org Auth form state
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
    role: 'Team Member'
  });

  const rolesConfig = [
    { 
      id: 'u1', 
      name: 'PMO Lead', 
      title: 'Portfolio Governance & AI', 
      userName: 'Thrishin Anchan',
      email: 'thrishin.anchan@gmail.com',
      avatar: 'TA',
      icon: Shield, 
      accentColor: '#38bdf8', // Apple Cyan
      glowColor: 'rgba(56, 189, 248, 0.35)',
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
      accentColor: '#c084fc', // Apple Purple
      glowColor: 'rgba(192, 132, 252, 0.35)',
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
      accentColor: '#86bc24', // Deloitte Lime
      glowColor: 'rgba(134, 188, 36, 0.35)',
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
      accentColor: '#f472b6', // Apple Pink
      glowColor: 'rgba(244, 114, 182, 0.35)',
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
    if (params.get('verified') === 'true') {
      const verifiedEmail = params.get('email');
      setStatusMessage('Email verified successfully! Your account is activated. Sign in to continue.');
      setAuthTab('org_auth');
      setOrgMode('signin');
      if (verifiedEmail) {
        setFormData(prev => ({ ...prev, email: decodeURIComponent(verifiedEmail) }));
      }
    } else if (params.get('token') || mode === 'reset-password') {
      setAuthTab('org_auth');
      setOrgMode('reset');
    }
  }, [location.search, mode]);

  // Password strength calculation
  const calculatePasswordStrength = (pass) => {
    if (!pass) return { score: 0, label: '', color: 'rgba(255,255,255,0.1)' };
    let score = 0;
    if (pass.length >= 8) score += 1;
    if (/[A-Z]/.test(pass)) score += 1;
    if (/[a-z]/.test(pass)) score += 1;
    if (/\d/.test(pass)) score += 1;
    if (/[!@#$%^&*(),.?":{}|<>]/.test(pass)) score += 1;

    if (score <= 2) return { score, label: 'Weak', color: '#f87171' };
    if (score <= 4) return { score, label: 'Good', color: '#fbbf24' };
    return { score, label: 'Strong (Apple Secure)', color: '#86bc24' };
  };

  const passwordStrength = calculatePasswordStrength(formData.password);

  // Quick Role Access Login Handler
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

  // Custom Org Sign In Handler
  const handleOrgSignIn = async (e) => {
    e.preventDefault();
    if (!formData.email || !formData.password || isSubmitting) return;

    setIsSubmitting(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const res = await api.post('/auth/login', {
        email: formData.email.trim(),
        password: formData.password
      });

      if (res && res.user) {
        await performLogin(res.user);
      } else {
        setErrorMessage('Authentication failed. Please check your credentials.');
      }
    } catch (err) {
      setErrorMessage(err.message || 'Invalid email or password');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Custom Org Registration Handler (Verify-First Workflow)
  const handleOrgRegister = async (e) => {
    e.preventDefault();
    if (!formData.name || !formData.email || !formData.password || isSubmitting) return;

    if (formData.password !== formData.confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);
    setStatusMessage(null);
    setActiveVerificationLink(null);
    setActivePreviewUrl(null);

    try {
      const res = await api.post('/auth/register', {
        name: formData.name.trim(),
        email: formData.email.trim(),
        password: formData.password,
        confirmPassword: formData.confirmPassword,
        role: formData.role
      });

      setStatusMessage(res.message || `Verification link sent to ${formData.email}. Click link in email to activate.`);
      if (res.verificationLink) setActiveVerificationLink(res.verificationLink);
      if (res.previewUrl) setActivePreviewUrl(res.previewUrl);

      setOrgMode('signin');
      setFormData(prev => ({ ...prev, password: '', confirmPassword: '' }));
    } catch (err) {
      setErrorMessage(err.message || 'Registration failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Resend Verification Email Handler
  const handleResendVerification = async () => {
    if (!formData.email || isSubmitting) return;
    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      const res = await api.post('/auth/resend-verification', { email: formData.email.trim() });
      setStatusMessage(res.message || 'Verification link generated!');
      if (res.verificationLink) setActiveVerificationLink(res.verificationLink);
      if (res.previewUrl) setActivePreviewUrl(res.previewUrl);
    } catch (err) {
      setErrorMessage(err.message || 'Failed to resend verification link.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Forgot Password Handler
  const handleForgotPassword = async (e) => {
    e.preventDefault();
    if (!formData.email || isSubmitting) return;

    setIsSubmitting(true);
    setErrorMessage(null);
    setStatusMessage(null);
    setActiveVerificationLink(null);
    setActivePreviewUrl(null);

    try {
      const res = await api.post('/auth/forgot-password', {
        email: formData.email.trim()
      });
      setStatusMessage(res.message || 'If this email is registered, you will receive a reset link.');
      if (res.resetLink) setActiveVerificationLink(res.resetLink);
      if (res.previewUrl) setActivePreviewUrl(res.previewUrl);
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
      setErrorMessage('Reset token is missing or invalid.');
      return;
    }

    if (formData.password !== formData.confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const res = await api.post('/auth/reset-password', {
        token,
        newPassword: formData.password,
        confirmPassword: formData.confirmPassword
      });

      setStatusMessage(res.message || 'Password reset successful. Please sign in.');
      setOrgMode('signin');
    } catch (err) {
      setErrorMessage(err.message || 'Failed to reset password.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Shared state session committer
  const performLogin = async (user) => {
    try {
      const STORAGE_KEY_USER = 'pmo_user_linear_v2';
      sessionStorage.setItem(STORAGE_KEY_USER, JSON.stringify(user));
      localStorage.setItem(STORAGE_KEY_USER, JSON.stringify(user));

      dispatch({
        type: 'SET_USER_DIRECT',
        payload: user
      });

      dispatch({
        type: 'ADD_AUDIT_LOG',
        payload: {
          actionType: 'LOGIN',
          entity: 'Session',
          detail: `User ${user.name} signed in as ${user.role}.`,
          ipAddress: '192.168.10.12'
        }
      });

      navigate('/');
    } catch (err) {
      console.error('Login error:', err);
    }
  };

  const selectedRole = rolesConfig.find(r => r.id === selectedRoleId) || rolesConfig[0];

  return (
    <div style={{ 
      minHeight: '100vh', 
      width: '100vw', 
      display: 'flex', 
      flexDirection: 'column', 
      alignItems: 'center', 
      justifyContent: 'center', 
      backgroundColor: '#06080e', 
      position: 'relative',
      overflow: 'hidden',
      padding: '24px',
      fontFamily: '-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", "Segoe UI", Roboto, sans-serif'
    }}>
      
      {/* ========================================================================= */}
      {/* 🔮 APPLE AMBIENT FLOATING BUBBLES & LIQUID MESH GRADIENT GLOWS            */}
      {/* ========================================================================= */}
      <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none', zIndex: 0 }}>
        
        {/* Bubble 1: Vibrant Emerald/Deloitte Lime Orb */}
        <div style={{
          position: 'absolute',
          top: '12%',
          left: '18%',
          width: '420px',
          height: '420px',
          borderRadius: '50%',
          background: 'radial-gradient(circle at 40% 40%, rgba(134, 188, 36, 0.45) 0%, rgba(16, 185, 129, 0.2) 50%, rgba(0,0,0,0) 80%)',
          filter: 'blur(70px)',
          animation: 'appleFloat1 18s ease-in-out infinite alternate',
          opacity: 0.8
        }} />

        {/* Bubble 2: Electric Cyan/Sapphire Orb */}
        <div style={{
          position: 'absolute',
          bottom: '15%',
          right: '16%',
          width: '480px',
          height: '480px',
          borderRadius: '50%',
          background: 'radial-gradient(circle at 40% 40%, rgba(56, 189, 248, 0.4) 0%, rgba(99, 102, 241, 0.2) 55%, rgba(0,0,0,0) 80%)',
          filter: 'blur(80px)',
          animation: 'appleFloat2 22s ease-in-out infinite alternate',
          opacity: 0.75
        }} />

        {/* Bubble 3: Radiant Purple/Rose Orb */}
        <div style={{
          position: 'absolute',
          top: '45%',
          right: '32%',
          width: '380px',
          height: '380px',
          borderRadius: '50%',
          background: 'radial-gradient(circle at 50% 50%, rgba(192, 132, 252, 0.3) 0%, rgba(244, 114, 182, 0.15) 50%, rgba(0,0,0,0) 80%)',
          filter: 'blur(75px)',
          animation: 'appleFloat3 16s ease-in-out infinite alternate',
          opacity: 0.7
        }} />

        {/* Subtle Apple Glass Grid Overlay */}
        <div style={{
          position: 'absolute',
          inset: 0,
          backgroundImage: 'radial-gradient(rgba(255, 255, 255, 0.04) 1px, transparent 1px)',
          backgroundSize: '32px 32px',
          opacity: 0.6
        }} />
      </div>

      {/* ========================================================================= */}
      {/* 💎 APPLE PREMIUM FROSTED GLASS CONTAINER                                 */}
      {/* ========================================================================= */}
      <div style={{
        width: '100%',
        maxWidth: '560px',
        position: 'relative',
        zIndex: 1,
        borderRadius: '28px',
        backgroundColor: 'rgba(15, 18, 28, 0.68)',
        backdropFilter: 'blur(36px) saturate(200%)',
        WebkitBackdropFilter: 'blur(36px) saturate(200%)',
        border: '1px solid rgba(255, 255, 255, 0.12)',
        boxShadow: `
          0 40px 100px -20px rgba(0, 0, 0, 0.8),
          0 0 0 1px rgba(255, 255, 255, 0.08),
          inset 0 1px 1px 0 rgba(255, 255, 255, 0.25),
          inset 0 -1px 1px 0 rgba(0, 0, 0, 0.4)
        `,
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        gap: '22px',
        padding: '36px 34px',
        transition: 'all 0.3s cubic-bezier(0.16, 1, 0.3, 1)'
      }}>

        {/* Top Specular Shimmer Line */}
        <div style={{
          position: 'absolute',
          top: 0,
          left: '10%',
          right: '10%',
          height: '1px',
          background: 'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.4) 50%, rgba(255,255,255,0) 100%)',
          pointerEvents: 'none'
        }} />

        {/* Dynamic Island Header */}
        <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
          
          {/* Dynamic Island Pill Badge */}
          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            padding: '6px 14px',
            borderRadius: '999px',
            backgroundColor: 'rgba(0, 0, 0, 0.55)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.15), 0 4px 12px rgba(0,0,0,0.3)',
            marginBottom: '2px'
          }}>
            <span style={{
              width: '7px',
              height: '7px',
              borderRadius: '50%',
              backgroundColor: '#86bc24',
              boxShadow: '0 0 10px #86bc24',
              animation: 'pulseDot 2s ease-in-out infinite'
            }} />
            <span style={{ fontSize: '11px', fontWeight: 600, color: '#e2e8f0', letterSpacing: '0.04em', textTransform: 'uppercase' }}>
              Deloitte Enterprise Cloud
            </span>
          </div>

          {/* Logo Title */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{
              width: '42px',
              height: '42px',
              borderRadius: '14px',
              background: 'linear-gradient(135deg, rgba(134, 188, 36, 0.25) 0%, rgba(16, 185, 129, 0.1) 100%)',
              border: '1px solid rgba(134, 188, 36, 0.4)',
              boxShadow: '0 8px 24px rgba(134, 188, 36, 0.25), inset 0 1px 0 rgba(255, 255, 255, 0.4)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <Cpu size={24} style={{ color: '#86bc24' }} />
            </div>
            <span style={{ fontSize: '26px', fontWeight: 800, letterSpacing: '-0.03em', color: '#ffffff' }}>
              Deloitte<span style={{ color: '#86bc24' }}>.</span> <span style={{ fontWeight: 400, color: 'rgba(255, 255, 255, 0.7)' }}>PMO</span>
            </span>
          </div>

          <p style={{ fontSize: '13px', color: 'rgba(255, 255, 255, 0.55)', margin: 0, fontWeight: 400, letterSpacing: '-0.01em' }}>
            Agentic AI-Powered PMO Workspace & Governance Platform
          </p>
        </div>

        {/* Global Feedback Banners (Apple Glass Bubble Pill) */}
        {statusMessage && (
          <div style={{
            padding: '14px 16px',
            backgroundColor: 'rgba(134, 188, 36, 0.12)',
            border: '1px solid rgba(134, 188, 36, 0.35)',
            borderRadius: '16px',
            backdropFilter: 'blur(20px)',
            color: '#a3e635',
            fontSize: '13px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
            boxShadow: '0 8px 24px rgba(134, 188, 36, 0.15)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <CheckCircle2 size={18} style={{ flexShrink: 0, color: '#86bc24' }} />
              <span style={{ fontWeight: 500, lineHeight: 1.4 }}>{statusMessage}</span>
            </div>

            {/* Actionable Verification Links */}
            {(activeVerificationLink || activePreviewUrl) && (
              <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', paddingTop: '2px' }}>
                {activeVerificationLink && (
                  <a
                    href={activeVerificationLink}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '8px 16px',
                      backgroundColor: '#86bc24',
                      color: '#000000',
                      borderRadius: '999px',
                      fontSize: '12px',
                      fontWeight: 700,
                      textDecoration: 'none',
                      boxShadow: '0 4px 14px rgba(134, 188, 36, 0.4)',
                      transition: 'transform 0.15s ease'
                    }}
                  >
                    <span>⚡ Verify & Create Account Now</span>
                  </a>
                )}
                {activePreviewUrl && (
                  <a
                    href={activePreviewUrl}
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '8px 14px',
                      backgroundColor: 'rgba(255, 255, 255, 0.08)',
                      border: '1px solid rgba(255, 255, 255, 0.15)',
                      color: '#60a5fa',
                      borderRadius: '999px',
                      fontSize: '12px',
                      fontWeight: 600,
                      textDecoration: 'none'
                    }}
                  >
                    <span>🌐 View Sent Email in Test Inbox</span>
                    <ExternalLink size={12} />
                  </a>
                )}
              </div>
            )}
          </div>
        )}

        {errorMessage && (
          <div style={{
            padding: '14px 16px',
            backgroundColor: 'rgba(239, 68, 68, 0.12)',
            border: '1px solid rgba(239, 68, 68, 0.35)',
            borderRadius: '16px',
            backdropFilter: 'blur(20px)',
            color: '#fca5a5',
            fontSize: '13px',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
            boxShadow: '0 8px 24px rgba(239, 68, 68, 0.15)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <AlertCircle size={18} style={{ flexShrink: 0, color: '#f87171' }} />
              <span style={{ fontWeight: 500 }}>{errorMessage}</span>
            </div>

            {errorMessage.includes('verify your organisation email') && (
              <div style={{ marginTop: '2px' }}>
                <button
                  type="button"
                  onClick={handleResendVerification}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#60a5fa',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    padding: 0,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '5px'
                  }}
                >
                  <Send size={12} />
                  <span>Resend verification email to {formData.email || 'your address'}</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* 🎛️ APPLE SEGMENTED CAPSULE SWITCHER                                       */}
        {/* ========================================================================= */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr',
          padding: '5px',
          backgroundColor: 'rgba(0, 0, 0, 0.45)',
          border: '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: '999px',
          gap: '4px',
          boxShadow: 'inset 0 2px 4px rgba(0,0,0,0.5)'
        }}>
          <button
            type="button"
            onClick={() => { setAuthTab('roles'); setErrorMessage(null); }}
            style={{
              padding: '10px 16px',
              fontSize: '13px',
              fontWeight: 600,
              borderRadius: '999px',
              border: 'none',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              backgroundColor: authTab === 'roles' ? 'rgba(255, 255, 255, 0.12)' : 'transparent',
              color: authTab === 'roles' ? '#ffffff' : 'rgba(255, 255, 255, 0.55)',
              boxShadow: authTab === 'roles' ? '0 4px 16px rgba(0, 0, 0, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.25)' : 'none',
              backdropFilter: authTab === 'roles' ? 'blur(16px)' : 'none',
              transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)'
            }}
          >
            <Sparkles size={14} style={{ color: authTab === 'roles' ? '#86bc24' : 'inherit' }} />
            <span>Quick Role Access</span>
          </button>

          <button
            type="button"
            onClick={() => { setAuthTab('org_auth'); setErrorMessage(null); }}
            style={{
              padding: '10px 16px',
              fontSize: '13px',
              fontWeight: 600,
              borderRadius: '999px',
              border: 'none',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              backgroundColor: authTab === 'org_auth' ? 'rgba(255, 255, 255, 0.12)' : 'transparent',
              color: authTab === 'org_auth' ? '#ffffff' : 'rgba(255, 255, 255, 0.55)',
              boxShadow: authTab === 'org_auth' ? '0 4px 16px rgba(0, 0, 0, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.25)' : 'none',
              backdropFilter: authTab === 'org_auth' ? 'blur(16px)' : 'none',
              transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)'
            }}
          >
            <Mail size={14} style={{ color: authTab === 'org_auth' ? '#38bdf8' : 'inherit' }} />
            <span>Organisation Auth</span>
          </button>
        </div>

        {/* ========================================================================= */}
        {/* ⚡ TAB 1: APPLE GLASS BUBBLE QUICK ROLE SELECTOR (4 LOGINS)               */}
        {/* ========================================================================= */}
        {authTab === 'roles' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            
            {/* 4 Floating Glass Role Bubbles */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '14px' }}>
              {rolesConfig.map(role => {
                const Icon = role.icon;
                const isSelected = selectedRoleId === role.id;
                const matchedUser = (users && users.length > 0 ? users.find(u => u.id === role.id) : null) || defaultUsersMap[role.id];

                return (
                  <div 
                    key={role.id}
                    onClick={() => setSelectedRoleId(role.id)}
                    onDoubleClick={() => handleRoleLogin(role.id)}
                    style={{
                      border: isSelected ? `2px solid ${role.accentColor}` : '1px solid rgba(255, 255, 255, 0.08)',
                      backgroundColor: isSelected 
                        ? 'rgba(255, 255, 255, 0.08)' 
                        : 'rgba(255, 255, 255, 0.03)',
                      borderRadius: '20px',
                      padding: '18px 16px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '12px',
                      cursor: 'pointer',
                      transition: 'all 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
                      position: 'relative',
                      boxShadow: isSelected 
                        ? `0 16px 36px -8px ${role.glowColor}, inset 0 1px 0 rgba(255, 255, 255, 0.3)` 
                        : 'inset 0 1px 0 rgba(255, 255, 255, 0.05)',
                      transform: isSelected ? 'translateY(-2px)' : 'none',
                      backdropFilter: 'blur(20px)'
                    }}
                  >
                    {/* Header inside Bubble Card */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div style={{
                        width: '38px',
                        height: '38px',
                        borderRadius: '12px',
                        backgroundColor: isSelected ? role.accentColor : `${role.accentColor}20`,
                        border: `1px solid ${role.accentColor}40`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        boxShadow: isSelected ? `0 6px 16px ${role.glowColor}` : 'none',
                        transition: 'all 0.2s ease'
                      }}>
                        <Icon size={19} style={{ color: isSelected ? '#000000' : role.accentColor }} />
                      </div>

                      {isSelected && (
                        <div style={{
                          width: '22px',
                          height: '22px',
                          borderRadius: '50%',
                          backgroundColor: role.accentColor,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          boxShadow: `0 2px 10px ${role.glowColor}`
                        }}>
                          <Check size={13} style={{ color: '#000000', strokeWidth: 3 }} />
                        </div>
                      )}
                    </div>

                    {/* Role & Name Typography */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                      <span style={{ fontSize: '15px', fontWeight: 700, color: '#ffffff', letterSpacing: '-0.02em' }}>
                        {role.name}
                      </span>
                      <span style={{ fontSize: '12.5px', fontWeight: 500, color: 'rgba(255, 255, 255, 0.75)' }}>
                        {matchedUser?.name || role.userName}
                      </span>
                      <span style={{ fontSize: '11px', color: 'rgba(255, 255, 255, 0.45)', marginTop: '2px' }}>
                        {role.title}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Selected Role Privilege Pill */}
            {selectedRole && (
              <div style={{
                padding: '14px 16px',
                backgroundColor: 'rgba(255, 255, 255, 0.04)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                borderRadius: '16px',
                fontSize: '12.5px',
                color: 'rgba(255, 255, 255, 0.65)',
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                backdropFilter: 'blur(20px)'
              }}>
                <span style={{
                  width: '9px',
                  height: '9px',
                  borderRadius: '50%',
                  backgroundColor: selectedRole.accentColor,
                  boxShadow: `0 0 10px ${selectedRole.accentColor}`,
                  display: 'inline-block',
                  flexShrink: 0
                }} />
                <span>
                  <strong style={{ color: '#ffffff' }}>{selectedRole.name}:</strong> {selectedRole.description}
                </span>
              </div>
            )}

            {/* Apple Luxury Primary Action Button */}
            <button 
              className="apple-button"
              disabled={!selectedRoleId || isSubmitting}
              onClick={() => handleRoleLogin(selectedRoleId)}
              style={{ 
                width: '100%', 
                padding: '15px 24px', 
                fontWeight: 700, 
                fontSize: '15px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                borderRadius: '16px',
                backgroundColor: '#86bc24',
                color: '#000000',
                border: 'none',
                cursor: isSubmitting ? 'not-allowed' : 'pointer',
                boxShadow: '0 12px 30px rgba(134, 188, 36, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.6)',
                transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
                letterSpacing: '-0.01em'
              }}
            >
              {isSubmitting ? (
                'Authenticating Session...'
              ) : (
                <>
                  <span>Sign In as {selectedRole?.name || 'Selected Role'}</span>
                  <ArrowRight size={17} />
                </>
              )}
            </button>

            <div style={{ textAlign: 'center', fontSize: '11.5px', color: 'rgba(255, 255, 255, 0.45)' }}>
              Tip: You can double-click any role bubble to sign in instantly.
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* 🏢 TAB 2: ORGANISATION EMAIL & PASSWORD AUTHENTICATION                    */}
        {/* ========================================================================= */}
        {authTab === 'org_auth' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            
            {/* SUB-VIEW 1: SIGN IN */}
            {orgMode === 'signin' && (
              <form onSubmit={handleOrgSignIn} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'rgba(255, 255, 255, 0.75)', marginBottom: '6px' }}>
                    Organisation Email
                  </label>
                  <div style={{ position: 'relative' }}>
                    <Mail size={16} style={{ position: 'absolute', left: '14px', top: '14px', color: 'rgba(255, 255, 255, 0.4)' }} />
                    <input
                      type="email"
                      required
                      placeholder="name@yourcompany.com"
                      value={formData.email}
                      onChange={e => setFormData({ ...formData, email: e.target.value })}
                      style={{
                        width: '100%',
                        padding: '12px 14px 12px 42px',
                        backgroundColor: 'rgba(0, 0, 0, 0.4)',
                        border: '1px solid rgba(255, 255, 255, 0.1)',
                        borderRadius: '14px',
                        color: '#ffffff',
                        fontSize: '14px',
                        outline: 'none',
                        transition: 'all 0.2s ease'
                      }}
                      onFocus={e => {
                        e.target.style.borderColor = '#86bc24';
                        e.target.style.boxShadow = '0 0 0 3px rgba(134, 188, 36, 0.25)';
                      }}
                      onBlur={e => {
                        e.target.style.borderColor = 'rgba(255, 255, 255, 0.1)';
                        e.target.style.boxShadow = 'none';
                      }}
                    />
                  </div>
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                    <label style={{ fontSize: '12px', fontWeight: 600, color: 'rgba(255, 255, 255, 0.75)' }}>Password</label>
                    <button
                      type="button"
                      onClick={() => { setOrgMode('forgot'); setErrorMessage(null); setStatusMessage(null); }}
                      style={{ background: 'none', border: 'none', color: '#38bdf8', fontSize: '12px', cursor: 'pointer', padding: 0, fontWeight: 500 }}
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div style={{ position: 'relative' }}>
                    <Lock size={16} style={{ position: 'absolute', left: '14px', top: '14px', color: 'rgba(255, 255, 255, 0.4)' }} />
                    <input
                      type="password"
                      required
                      placeholder="••••••••••••"
                      value={formData.password}
                      onChange={e => setFormData({ ...formData, password: e.target.value })}
                      style={{
                        width: '100%',
                        padding: '12px 14px 12px 42px',
                        backgroundColor: 'rgba(0, 0, 0, 0.4)',
                        border: '1px solid rgba(255, 255, 255, 0.1)',
                        borderRadius: '14px',
                        color: '#ffffff',
                        fontSize: '14px',
                        outline: 'none',
                        transition: 'all 0.2s ease'
                      }}
                      onFocus={e => {
                        e.target.style.borderColor = '#86bc24';
                        e.target.style.boxShadow = '0 0 0 3px rgba(134, 188, 36, 0.25)';
                      }}
                      onBlur={e => {
                        e.target.style.borderColor = 'rgba(255, 255, 255, 0.1)';
                        e.target.style.boxShadow = 'none';
                      }}
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  style={{
                    width: '100%',
                    padding: '14px',
                    fontWeight: 700,
                    fontSize: '15px',
                    borderRadius: '16px',
                    backgroundColor: '#86bc24',
                    color: '#000000',
                    border: 'none',
                    cursor: isSubmitting ? 'not-allowed' : 'pointer',
                    boxShadow: '0 12px 30px rgba(134, 188, 36, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.6)',
                    transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
                    marginTop: '4px'
                  }}
                >
                  {isSubmitting ? 'Verifying Credentials...' : 'Sign In with Organisation Email'}
                </button>

                <div style={{ textAlign: 'center', fontSize: '13px', color: 'rgba(255, 255, 255, 0.6)', marginTop: '4px' }}>
                  Don't have an account?{' '}
                  <button
                    type="button"
                    onClick={() => { setOrgMode('register'); setErrorMessage(null); setStatusMessage(null); }}
                    style={{ background: 'none', border: 'none', color: '#38bdf8', fontWeight: 600, cursor: 'pointer', padding: 0 }}
                  >
                    Register new account
                  </button>
                </div>
              </form>
            )}

            {/* SUB-VIEW 2: REGISTER (VERIFY-FIRST WORKFLOW) */}
            {orgMode === 'register' && (
              <form onSubmit={handleOrgRegister} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <div style={{ fontSize: '12.5px', color: 'rgba(255, 255, 255, 0.6)', lineHeight: 1.4 }}>
                  Enter your details to receive an organisation verification link. Your account will be created once verified.
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'rgba(255, 255, 255, 0.75)', marginBottom: '5px' }}>
                    Full Name
                  </label>
                  <div style={{ position: 'relative' }}>
                    <User size={15} style={{ position: 'absolute', left: '14px', top: '13px', color: 'rgba(255, 255, 255, 0.4)' }} />
                    <input
                      type="text"
                      required
                      placeholder="e.g. Alex Morgan"
                      value={formData.name}
                      onChange={e => setFormData({ ...formData, name: e.target.value })}
                      style={{
                        width: '100%',
                        padding: '11px 14px 11px 40px',
                        backgroundColor: 'rgba(0, 0, 0, 0.4)',
                        border: '1px solid rgba(255, 255, 255, 0.1)',
                        borderRadius: '14px',
                        color: '#ffffff',
                        fontSize: '13.5px',
                        outline: 'none'
                      }}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'rgba(255, 255, 255, 0.75)', marginBottom: '5px' }}>
                    Organisation Email
                  </label>
                  <div style={{ position: 'relative' }}>
                    <Mail size={15} style={{ position: 'absolute', left: '14px', top: '13px', color: 'rgba(255, 255, 255, 0.4)' }} />
                    <input
                      type="email"
                      required
                      placeholder="alex.morgan@yourcompany.com"
                      value={formData.email}
                      onChange={e => setFormData({ ...formData, email: e.target.value })}
                      style={{
                        width: '100%',
                        padding: '11px 14px 11px 40px',
                        backgroundColor: 'rgba(0, 0, 0, 0.4)',
                        border: '1px solid rgba(255, 255, 255, 0.1)',
                        borderRadius: '14px',
                        color: '#ffffff',
                        fontSize: '13.5px',
                        outline: 'none'
                      }}
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'rgba(255, 255, 255, 0.75)', marginBottom: '5px' }}>
                      Password
                    </label>
                    <input
                      type="password"
                      required
                      placeholder="Min 8 chars"
                      value={formData.password}
                      onChange={e => setFormData({ ...formData, password: e.target.value })}
                      style={{
                        width: '100%',
                        padding: '11px 14px',
                        backgroundColor: 'rgba(0, 0, 0, 0.4)',
                        border: '1px solid rgba(255, 255, 255, 0.1)',
                        borderRadius: '14px',
                        color: '#ffffff',
                        fontSize: '13.5px',
                        outline: 'none'
                      }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'rgba(255, 255, 255, 0.75)', marginBottom: '5px' }}>
                      Confirm Password
                    </label>
                    <input
                      type="password"
                      required
                      placeholder="Repeat password"
                      value={formData.confirmPassword}
                      onChange={e => setFormData({ ...formData, confirmPassword: e.target.value })}
                      style={{
                        width: '100%',
                        padding: '11px 14px',
                        backgroundColor: 'rgba(0, 0, 0, 0.4)',
                        border: '1px solid rgba(255, 255, 255, 0.1)',
                        borderRadius: '14px',
                        color: '#ffffff',
                        fontSize: '13.5px',
                        outline: 'none'
                      }}
                    />
                  </div>
                </div>

                {/* Apple Battery Style Password Strength Meter */}
                {formData.password && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11.5px' }}>
                      <span style={{ color: 'rgba(255, 255, 255, 0.5)' }}>Password Security</span>
                      <span style={{ color: passwordStrength.color, fontWeight: 600 }}>{passwordStrength.label}</span>
                    </div>
                    <div style={{ height: '5px', width: '100%', backgroundColor: 'rgba(255, 255, 255, 0.08)', borderRadius: '999px', overflow: 'hidden' }}>
                      <div style={{
                        height: '100%',
                        width: `${(passwordStrength.score / 5) * 100}%`,
                        backgroundColor: passwordStrength.color,
                        boxShadow: `0 0 8px ${passwordStrength.color}`,
                        transition: 'all 0.25s ease'
                      }} />
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting}
                  style={{
                    width: '100%',
                    padding: '14px',
                    fontWeight: 700,
                    fontSize: '15px',
                    borderRadius: '16px',
                    backgroundColor: '#86bc24',
                    color: '#000000',
                    border: 'none',
                    cursor: isSubmitting ? 'not-allowed' : 'pointer',
                    boxShadow: '0 12px 30px rgba(134, 188, 36, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.6)',
                    transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
                    marginTop: '4px'
                  }}
                >
                  {isSubmitting ? 'Dispatching Link...' : 'Send Verification Link & Register'}
                </button>

                <div style={{ textAlign: 'center', fontSize: '13px', color: 'rgba(255, 255, 255, 0.6)' }}>
                  Already have an account?{' '}
                  <button
                    type="button"
                    onClick={() => { setOrgMode('signin'); setErrorMessage(null); setStatusMessage(null); }}
                    style={{ background: 'none', border: 'none', color: '#38bdf8', fontWeight: 600, cursor: 'pointer', padding: 0 }}
                  >
                    Sign in
                  </button>
                </div>
              </form>
            )}

            {/* SUB-VIEW 3: FORGOT PASSWORD */}
            {orgMode === 'forgot' && (
              <form onSubmit={handleForgotPassword} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div style={{ fontSize: '13px', color: 'rgba(255, 255, 255, 0.6)', lineHeight: 1.5 }}>
                  Enter your registered organisation email. We will send a secure one-time password reset link to your inbox.
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'rgba(255, 255, 255, 0.75)', marginBottom: '6px' }}>
                    Organisation Email
                  </label>
                  <div style={{ position: 'relative' }}>
                    <Mail size={16} style={{ position: 'absolute', left: '14px', top: '14px', color: 'rgba(255, 255, 255, 0.4)' }} />
                    <input
                      type="email"
                      required
                      placeholder="name@yourcompany.com"
                      value={formData.email}
                      onChange={e => setFormData({ ...formData, email: e.target.value })}
                      style={{
                        width: '100%',
                        padding: '12px 14px 12px 42px',
                        backgroundColor: 'rgba(0, 0, 0, 0.4)',
                        border: '1px solid rgba(255, 255, 255, 0.1)',
                        borderRadius: '14px',
                        color: '#ffffff',
                        fontSize: '14px',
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
                    padding: '14px',
                    fontWeight: 700,
                    fontSize: '15px',
                    borderRadius: '16px',
                    backgroundColor: '#86bc24',
                    color: '#000000',
                    border: 'none',
                    cursor: isSubmitting ? 'not-allowed' : 'pointer',
                    boxShadow: '0 12px 30px rgba(134, 188, 36, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.6)'
                  }}
                >
                  {isSubmitting ? 'Sending Request...' : 'Send Secure Reset Link'}
                </button>

                <div style={{ textAlign: 'center', fontSize: '13px', color: 'rgba(255, 255, 255, 0.6)' }}>
                  Remembered your password?{' '}
                  <button
                    type="button"
                    onClick={() => { setOrgMode('signin'); setErrorMessage(null); }}
                    style={{ background: 'none', border: 'none', color: '#38bdf8', fontWeight: 600, cursor: 'pointer', padding: 0 }}
                  >
                    Back to Sign In
                  </button>
                </div>
              </form>
            )}

            {/* SUB-VIEW 4: RESET PASSWORD */}
            {orgMode === 'reset' && (
              <form onSubmit={handleResetPassword} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div style={{ fontSize: '13px', color: 'rgba(255, 255, 255, 0.6)', lineHeight: 1.5 }}>
                  Set a new secure password for your PMO organisation account.
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'rgba(255, 255, 255, 0.75)', marginBottom: '6px' }}>
                    New Password
                  </label>
                  <div style={{ position: 'relative' }}>
                    <Lock size={16} style={{ position: 'absolute', left: '14px', top: '14px', color: 'rgba(255, 255, 255, 0.4)' }} />
                    <input
                      type="password"
                      required
                      placeholder="Min 8 chars, 1 uppercase, 1 symbol"
                      value={formData.password}
                      onChange={e => setFormData({ ...formData, password: e.target.value })}
                      style={{
                        width: '100%',
                        padding: '12px 14px 12px 42px',
                        backgroundColor: 'rgba(0, 0, 0, 0.4)',
                        border: '1px solid rgba(255, 255, 255, 0.1)',
                        borderRadius: '14px',
                        color: '#ffffff',
                        fontSize: '14px',
                        outline: 'none'
                      }}
                    />
                  </div>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'rgba(255, 255, 255, 0.75)', marginBottom: '6px' }}>
                    Confirm New Password
                  </label>
                  <div style={{ position: 'relative' }}>
                    <KeyRound size={16} style={{ position: 'absolute', left: '14px', top: '14px', color: 'rgba(255, 255, 255, 0.4)' }} />
                    <input
                      type="password"
                      required
                      placeholder="Repeat new password"
                      value={formData.confirmPassword}
                      onChange={e => setFormData({ ...formData, confirmPassword: e.target.value })}
                      style={{
                        width: '100%',
                        padding: '12px 14px 12px 42px',
                        backgroundColor: 'rgba(0, 0, 0, 0.4)',
                        border: '1px solid rgba(255, 255, 255, 0.1)',
                        borderRadius: '14px',
                        color: '#ffffff',
                        fontSize: '14px',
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
                    padding: '14px',
                    fontWeight: 700,
                    fontSize: '15px',
                    borderRadius: '16px',
                    backgroundColor: '#86bc24',
                    color: '#000000',
                    border: 'none',
                    cursor: isSubmitting ? 'not-allowed' : 'pointer',
                    boxShadow: '0 12px 30px rgba(134, 188, 36, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.6)'
                  }}
                >
                  {isSubmitting ? 'Updating Password...' : 'Save New Password & Sign In'}
                </button>
              </form>
            )}

          </div>
        )}

      </div>

      {/* Apple Luxury Watermark */}
      <div style={{ 
        marginTop: '20px', 
        fontSize: '11px', 
        fontFamily: 'monospace', 
        color: 'rgba(255, 255, 255, 0.35)', 
        display: 'flex', 
        alignItems: 'center', 
        gap: '10px',
        zIndex: 1
      }}>
        <span>build.sam,0.0.1</span>
        <span>•</span>
        <span>Deloitte PMO Glass OS</span>
        <span>•</span>
        <span style={{ color: '#86bc24', fontWeight: 600 }}>Independent Auth v1.0</span>
      </div>

      {/* Global Style Tags for Smooth Apple Keyframe Animations */}
      <style>{`
        @keyframes appleFloat1 {
          0% { transform: translate(0px, 0px) scale(1); }
          50% { transform: translate(60px, 40px) scale(1.1); }
          100% { transform: translate(-30px, 80px) scale(0.95); }
        }
        @keyframes appleFloat2 {
          0% { transform: translate(0px, 0px) scale(1); }
          50% { transform: translate(-50px, -60px) scale(1.08); }
          100% { transform: translate(40px, -30px) scale(0.92); }
        }
        @keyframes appleFloat3 {
          0% { transform: translate(0px, 0px) scale(1); }
          50% { transform: translate(-40px, 50px) scale(1.12); }
          100% { transform: translate(50px, -40px) scale(0.9); }
        }
        @keyframes pulseDot {
          0%, 100% { transform: scale(1); opacity: 1; }
          50% { transform: scale(1.3); opacity: 0.7; }
        }
      `}</style>
    </div>
  );
}
