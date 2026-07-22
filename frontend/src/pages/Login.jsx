import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { Cpu, Shield, Briefcase, Code, Crown } from 'lucide-react';
import { PublicClientApplication } from "@azure/msal-browser";
import { msalConfig, loginRequest } from "../authConfig";
import { api } from '../services/api';

export default function Login() {
  const { state, dispatch } = useApp();
  const navigate = useNavigate();
  const { users } = state;
  const [selectedRole, setSelectedRole] = useState(null);
  const [isTeamsAuthenticating, setIsTeamsAuthenticating] = useState(false);
  const [teamsStep, setTeamsStep] = useState(0);

  const rolesConfig = [
    { name: 'PMO', id: 'u1', icon: Shield, title: 'Portfolio Management Office' },
    { name: 'Manager', id: 'u2', icon: Briefcase, title: 'Engineering Delivery Manager' },
    { name: 'Team Member', id: 'u3', icon: Code, title: 'Frontend Developer' },
    { name: 'Leadership', id: 'u5', icon: Crown, title: 'Executive Committee (C-Suite)' }
  ];

  const defaultUsersMap = {
    u1: { id: 'u1', name: 'Thrishin Anchan', role: 'PMO', avatar: 'TA', email: 'thrishin.anchan@gmail.com', department: 'PMO', skills: ['Portfolio Management', 'Risk Auditing', 'Budget Optimization'], workload: 72, available: true },
    u2: { id: 'u2', name: 'Pratik Deshmukh', role: 'Manager', avatar: 'PD', email: 'pratik.deshmukh@gmail.com', department: 'Engineering', skills: ['Backend Architecture', 'Node.js', 'Core Banking Systems'], workload: 85, available: true },
    u3: { id: 'u3', name: 'Sachin Maski', role: 'Team Member', avatar: 'SM', email: 'sachin.maski@gmail.com', department: 'Engineering', skills: ['React', 'TypeScript', 'Tailwind', 'REST APIs'], workload: 60, available: true },
    u5: { id: 'u5', name: 'Pritish Naik', role: 'Leadership', avatar: 'PN', email: 'pritish.naik@gmail.com', department: 'C-Suite', skills: ['Strategy', 'Capital Allocations', 'Risk Acceptance'], workload: 30, available: true }
  };

  const handleLogin = () => {
    if (!selectedRole) return;
    const targetUser = (users && users.length > 0 ? users.find(u => u.id === selectedRole.id) : null) || defaultUsersMap[selectedRole.id];
    if (targetUser) {
      performLogin(targetUser, 'PROFILE_SELECT');
    }
  };

  const performLogin = async (user, method) => {
    try {
      let activeUser = user;
      try {
        const res = await api.post('/auth/login', { email: user.email });
        if (res && res.success && res.user) {
          activeUser = res.user;
        }
      } catch (authErr) {
        console.warn('Backend auth check fallback:', authErr);
      }

      dispatch({
        type: 'SET_USER_DIRECT',
        payload: activeUser
      });

      dispatch({
        type: 'ADD_AUDIT_LOG',
        payload: {
          actionType: 'LOGIN',
          entity: 'Session',
          detail: `User ${activeUser.name} signed in via ${method} as ${activeUser.role}.`,
          ipAddress: '192.168.10.12'
        }
      });

      navigate('/');
    } catch (err) {
      console.error('Login error:', err);
    }
  };

  const handleTeamsLogin = async () => {
    setIsTeamsAuthenticating(true);
    setTeamsStep(1);

    try {
      // Step 1: Instantiate and initialize PublicClientApplication directly
      const pca = new PublicClientApplication(msalConfig);
      await pca.initialize();

      // Step 2: Trigger Microsoft Sign-In popup window
      const loginResponse = await pca.loginPopup(loginRequest);
      const account = loginResponse.account;
      
      setTeamsStep(2);

      // Step 3: Register/Login the user on the backend
      const res = await api.post('/auth/microsoft-login', {
        email: account.username,
        name: account.name,
        localAccountId: account.localAccountId
      });

      if (res && res.success) {
        setTeamsStep(3);
        
        setTimeout(() => {
          // Perform local state setup directly without double api call
          dispatch({
            type: 'SET_USER_DIRECT',
            payload: res.user
          });
          
          dispatch({
            type: 'ADD_AUDIT_LOG',
            payload: {
              actionType: 'LOGIN',
              entity: 'Session',
              detail: `User ${res.user.name} signed in via MICROSOFT_TEAMS_SSO as ${res.user.role}.`,
              ipAddress: '192.168.10.12'
            }
          });

          navigate('/');
        }, 1000);
      } else {
        throw new Error("Backend authentication failed.");
      }

    } catch (error) {
      console.error("Microsoft Teams SSO login failed:", error);
      setIsTeamsAuthenticating(false);
    }
  };

  return (
    <div className="login-container" style={{ display: 'flex', flexDirection: 'column', gap: '20px', padding: '20px' }}>
      
      {/* Title Header */}
      <div className="login-title-group">
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '4px' }}>
          <Cpu size={28} style={{ color: '#86bc25' }} />
          <span style={{ fontSize: '24px', fontWeight: 900, letterSpacing: '-0.02em', color: 'var(--text-primary)' }}>
            Deloitte<span style={{ color: '#86bc25' }}>.</span> <span style={{ fontWeight: 300 }}>PMO Enterprise</span>
          </span>
        </div>
        <span className="login-subtitle">Authenticate via role profile or corporate SSO gateway</span>
      </div>

      <div style={{
        display: 'flex',
        flexDirection: 'row',
        width: '100%',
        maxWidth: '780px',
        border: '1px solid var(--border)',
        borderRadius: '12px',
        backgroundColor: 'var(--bg-surface)',
        overflow: 'hidden',
        boxShadow: '0 20px 40px rgba(0,0,0,0.3)',
        flexWrap: 'wrap'
      }}>
        
        {/* Left Column: Quick Profile SELECT */}
        <div style={{
          flex: 1,
          minWidth: '320px',
          padding: '32px',
          display: 'flex',
          flexDirection: 'column',
          gap: '20px',
          borderRight: '1px solid var(--border)'
        }}>
          <div>
            <h3 style={{ fontSize: '15px', fontWeight: 700, margin: '0 0 6px 0', color: 'var(--text-primary)' }}>Quick Role Access</h3>
            <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Select developer or leadership profile to bypass SSO</span>
          </div>

          <div className="login-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '10px' }}>
            {rolesConfig.map(role => {
              const Icon = role.icon;
              const isSelected = selectedRole?.id === role.id;
              const matchedUser = (users && users.length > 0 ? users.find(u => u.id === role.id) : null) || defaultUsersMap[role.id];
              return (
                <div 
                  key={role.id}
                  className={`login-role-btn ${isSelected ? 'selected' : ''}`}
                  onClick={() => setSelectedRole(role)}
                  style={{
                    border: isSelected ? '1px solid var(--accent)' : '1px solid var(--border)',
                    backgroundColor: isSelected ? 'rgba(134,188,37,0.06)' : 'var(--bg-page)',
                    borderRadius: '8px',
                    padding: '12px',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '8px',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <Icon size={20} style={{ color: isSelected ? '#86bc25' : 'var(--text-secondary)' }} />
                  <span className="login-role-name" style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)' }}>{role.name}</span>
                  <span className="login-role-user" style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{matchedUser?.name || 'User'}</span>
                </div>
              );
            })}
          </div>

          {selectedRole && (
            <div style={{ fontSize: '11px', color: 'var(--text-secondary)', textAlign: 'center' }}>
              Access Privilege: <strong>{selectedRole.title}</strong>
            </div>
          )}

          <button 
            className="btn btn-primary" 
            disabled={!selectedRole}
            onClick={handleLogin}
            style={{ width: '100%', padding: '10px', fontWeight: 600 }}
          >
            Authenticate Profile
          </button>
        </div>

        {/* Right Column: Microsoft Teams SSO integration */}
        <div style={{
          flex: 1,
          minWidth: '320px',
          padding: '32px',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          gap: '24px',
          position: 'relative',
          backgroundColor: 'var(--bg-elevated)'
        }}>
          
          {/* Teams Simulation Overlay */}
          {isTeamsAuthenticating && (
            <div style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              backgroundColor: 'rgba(21, 21, 33, 0.95)',
              backdropFilter: 'blur(4px)',
              zIndex: 10,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '24px',
              textAlign: 'center',
              gap: '16px'
            }}>
              {/* Spinner */}
              <div style={{
                width: '32px',
                height: '32px',
                border: '3px solid rgba(98, 100, 167, 0.2)',
                borderTop: '3px solid #6264A7',
                borderRadius: '50%',
                animation: 'spin 1s linear infinite'
              }} />
              
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <span style={{ fontSize: '13px', fontWeight: 700, color: 'white' }}>
                  {teamsStep === 1 && "Connecting to Microsoft Live accounts..."}
                  {teamsStep === 2 && "Authorizing sachin.maski@gmail.com..."}
                  {teamsStep === 3 && "Workspace provisioned! Starting session..."}
                </span>
                <span style={{ fontSize: '10px', color: '#8b8dbe' }}>Deloitte Corporate SSO Gateway</span>
              </div>
            </div>
          )}

          <div style={{ textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
            {/* Custom Teams SVG Icon */}
            <div style={{
              width: '48px',
              height: '48px',
              borderRadius: '10px',
              backgroundColor: 'rgba(98, 100, 167, 0.12)',
              border: '1px solid rgba(98, 100, 167, 0.25)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: '4px'
            }}>
              <svg width="26" height="26" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M12 2C6.48 2 2 6.48 2 12C2 17.52 6.48 22 12 22C17.52 22 22 17.52 22 12C22 6.48 17.52 2 12 2ZM16 13H13V16H11V13H8V11H11V8H13V11H16V13Z" fill="#6264A7" />
              </svg>
            </div>
            <h3 style={{ fontSize: '15px', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>Microsoft Teams Sync</h3>
            <p style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: 1.6, margin: 0, padding: '0 12px' }}>
              Sign in with your organization Microsoft Teams credentials to sync calendar invites, team messages, and notifications live.
            </p>
          </div>

          <button 
            onClick={handleTeamsLogin}
            style={{
              width: '100%',
              padding: '12px',
              borderRadius: '8px',
              backgroundColor: '#6264A7',
              color: 'white',
              border: 'none',
              fontWeight: 600,
              fontSize: '13px',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '10px',
              transition: 'all 0.15s ease',
              boxShadow: '0 4px 12px rgba(98, 100, 167, 0.25)'
            }}
            onMouseEnter={e => {
              e.currentTarget.style.backgroundColor = '#505291';
              e.currentTarget.style.boxShadow = '0 6px 16px rgba(98, 100, 167, 0.4)';
            }}
            onMouseLeave={e => {
              e.currentTarget.style.backgroundColor = '#6264A7';
              e.currentTarget.style.boxShadow = '0 4px 12px rgba(98, 100, 167, 0.25)';
            }}
          >
            {/* Microsoft Logo Inline SVG */}
            <svg width="16" height="16" viewBox="0 0 23 23" fill="none" xmlns="http://www.w3.org/2000/svg">
              <path d="M0 0H11V11H0V0Z" fill="#F25022"/>
              <path d="M12 0H23V11H12V0Z" fill="#7FBA00"/>
              <path d="M0 12H11V23H0V12Z" fill="#00A4EF"/>
              <path d="M12 12H23V23H12V12Z" fill="#FFB900"/>
            </svg>
            Sign in with Teams SSO
          </button>

          <span style={{ fontSize: '10px', color: 'var(--text-muted)', textAlign: 'center' }}>
            Requires Active Directory tenant access privileges.
          </span>
        </div>

      </div>
    </div>
  );
}
