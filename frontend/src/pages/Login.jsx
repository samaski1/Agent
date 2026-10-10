import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { 
  Cpu, 
  Shield, 
  Briefcase, 
  Code, 
  Crown, 
  ArrowRight, 
  CheckCircle2, 
  AlertCircle,
  Sparkles,
  Check
} from 'lucide-react';
import { api } from '../services/api';
import { Spotlight } from '../components/ui/spotlight';
import { SparklesCore } from '../components/ui/sparkles';

export default function Login() {
  const { state, dispatch } = useApp();
  const navigate = useNavigate();
  const location = useLocation();
  const { users } = state;

  const [selectedRoleId, setSelectedRoleId] = useState('u1');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);

  // The 4 Quick Role profiles (Development Only)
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
    if (params.get('error') === 'signin_failed') {
      setErrorMessage("Sign-in didn't complete. Try again, or contact PMO.");
    }
  }, [location.search]);

  // Primary Microsoft Sign-In
  const handleMicrosoftSignIn = () => {
    window.location.assign('/auth/microsoft');
  };

  const performLogin = async (userObj) => {
    try {
      const res = await api.post('/auth/login', {
        email: userObj.email
      });

      if (res?.redirect && res.redirect !== '/') {
        navigate(res.redirect);
        return;
      }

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

  // Quick 1-Click Role Login Handler (Development Mode)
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

  const selectedRole = rolesConfig.find(r => r.id === selectedRoleId) || rolesConfig[0];

  return (
    <div style={{
      position: 'relative',
      minHeight: '100vh',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'var(--bg-page)',
      padding: '24px',
      overflow: 'hidden',
      color: 'var(--text-primary)'
    }}>
      {/* Background Decorative Spotlight */}
      <Spotlight className="-top-40 left-0 md:left-60 md:-top-20" fill="#86bc25" />

      {/* Sparkles Particle Layer */}
      <div style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 0 }}>
        <SparklesCore
          id="tsparticlesfullpage"
          background="transparent"
          minSize={0.6}
          maxSize={1.4}
          particleDensity={40}
          className="w-full h-full"
          particleColor="#86bc25"
        />
      </div>

      {/* Login Card */}
      <div style={{
        position: 'relative',
        zIndex: 10,
        width: '100%',
        maxWidth: '480px',
        backgroundColor: 'var(--bg-surface)',
        borderRadius: '16px',
        border: '1px solid var(--border)',
        boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
        padding: '36px 32px',
        display: 'flex',
        flexDirection: 'column',
        gap: '20px'
      }}>
        {/* Brand Header */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px', textAlign: 'center' }}>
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

        {/* Feedback Banner */}
        {errorMessage && (
          <div style={{
            padding: '12px 14px',
            borderRadius: '8px',
            backgroundColor: 'rgba(239, 68, 68, 0.1)',
            border: '1px solid rgba(239, 68, 68, 0.3)',
            color: '#ef4444',
            fontSize: '12.5px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}>
            <AlertCircle size={16} style={{ flexShrink: 0 }} />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* ── PROMINENT MICROSOFT SSO BUTTON ── */}
        <div style={{ marginTop: '2px' }}>
          <button
            id="microsoft-signin-btn"
            type="button"
            onClick={handleMicrosoftSignIn}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '12px',
              padding: '13px 20px',
              backgroundColor: '#ffffff',
              color: '#1b1b1b',
              fontWeight: 600,
              fontSize: '14px',
              borderRadius: '8px',
              border: 'none',
              cursor: 'pointer',
              boxShadow: '0 4px 14px rgba(0, 0, 0, 0.25)',
              transition: 'all 0.2s ease'
            }}
          >
            {/* Microsoft 4-square Logo */}
            <svg width="21" height="21" viewBox="0 0 21 21" xmlns="http://www.w3.org/2000/svg">
              <rect x="0" y="0" width="10" height="10" fill="#f25022" />
              <rect x="11" y="0" width="10" height="10" fill="#7fba00" />
              <rect x="0" y="11" width="10" height="10" fill="#00a4ef" />
              <rect x="11" y="11" width="10" height="10" fill="#ffb900" />
            </svg>
            Sign in with Microsoft
          </button>
        </div>

        {/* Helper Line */}
        <p style={{
          fontSize: '12.5px',
          color: 'var(--text-secondary, #a1a1aa)',
          textAlign: 'center',
          margin: '0',
          lineHeight: '1.45'
        }}>
          Use your work Microsoft account.
        </p>

        {/* Text link below the button */}
        <div style={{ textAlign: 'center', marginTop: '-6px' }}>
          <Link
            to="/sign-up"
            style={{
              fontSize: '12.5px',
              color: 'var(--text-secondary, #a1a1aa)',
              textDecoration: 'none',
              transition: 'color 0.15s ease'
            }}
            onMouseOver={(e) => e.target.style.color = '#86bc25'}
            onMouseOut={(e) => e.target.style.color = 'var(--text-secondary, #a1a1aa)'}
          >
            New to Deloitte PMO? Sign up
          </Link>
        </div>


        {/* ── QUICK ROLES (DEVELOPMENT ONLY - 4 BUTTONS) ── */}
        {import.meta.env.DEV && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginTop: '4px' }}>
            {/* Divider */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              margin: '4px 0'
            }}>
              <div style={{ flex: 1, height: '1px', backgroundColor: 'var(--border)' }} />
              <span style={{ fontSize: '10.5px', textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--text-muted)', fontWeight: 600 }}>
                Quick Roles (Development Only)
              </span>
              <div style={{ flex: 1, height: '1px', backgroundColor: 'var(--border)' }} />
            </div>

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
                      backgroundColor: isSelected ? 'var(--brand-dim, rgba(134, 188, 37, 0.08))' : 'var(--bg-elevated)',
                      border: `1px solid ${isSelected ? '#86bc25' : 'var(--border)'}`,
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
                        backgroundColor: isSelected ? 'rgba(134, 188, 37, 0.15)' : 'var(--bg-surface)',
                        border: `1px solid ${isSelected ? '#86bc25' : 'var(--border)'}`,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}>
                        <IconComponent size={16} style={{ color: isSelected ? '#86bc25' : 'var(--text-secondary)' }} />
                      </div>

                      {isSelected && (
                        <div style={{
                          width: '18px',
                          height: '18px',
                          borderRadius: '50%',
                          backgroundColor: '#86bc25',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          color: '#000000'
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
          </div>
        )}
      </div>
    </div>
  );
}
