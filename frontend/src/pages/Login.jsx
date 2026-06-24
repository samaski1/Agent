import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { Cpu, Shield, Briefcase, Code, Crown } from 'lucide-react';

export default function Login() {
  const { state, dispatch } = useApp();
  const navigate = useNavigate();
  const { users } = state;
  const [selectedRole, setSelectedRole] = useState(null);

  const rolesConfig = [
    { name: 'PMO', id: 'u1', icon: Shield, title: 'Portfolio Management Office' },
    { name: 'Manager', id: 'u2', icon: Briefcase, title: 'Engineering Delivery Manager' },
    { name: 'Team Member', id: 'u3', icon: Code, title: 'Frontend Developer' },
    { name: 'Leadership', id: 'u5', icon: Crown, title: 'Executive Committee (C-Suite)' }
  ];

  const handleLogin = () => {
    if (!selectedRole) return;
    const targetUser = users.find(u => u.id === selectedRole.id);
    if (targetUser) {
      dispatch({
        type: 'SET_USER',
        payload: targetUser
      });

      dispatch({
        type: 'ADD_AUDIT_LOG',
        payload: {
          actionType: 'LOGIN',
          entity: 'Session',
          detail: `User ${targetUser.name} signed in as ${targetUser.role}.`,
          ipAddress: '192.168.10.12'
        }
      });

      navigate('/');
    }
  };

  return (
    <div className="login-container">
      <div className="login-card">
        <div className="login-title-group">
          <div style={{ display: 'flex', alignItems: 'center', justifySelf: 'center', gap: '8px', marginBottom: '8px' }}>
            <Cpu size={24} style={{ color: 'var(--text-primary)' }} />
            <span style={{ fontSize: '18px', fontWeight: 700, letterSpacing: '-0.02em' }}>NEXUS PMO</span>
          </div>
          <span className="login-subtitle">Select your enterprise role profile to continue</span>
        </div>

        <div className="login-grid">
          {rolesConfig.map(role => {
            const Icon = role.icon;
            const isSelected = selectedRole?.id === role.id;
            const matchedUser = users.find(u => u.id === role.id);
            return (
              <div 
                key={role.id}
                className={`login-role-btn ${isSelected ? 'selected' : ''}`}
                onClick={() => setSelectedRole(role)}
              >
                <Icon size={20} />
                <span className="login-role-name">{role.name}</span>
                <span className="login-role-user">{matchedUser?.name || 'User'}</span>
              </div>
            );
          })}
        </div>

        {selectedRole && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', textAlign: 'center', padding: '0 8px' }}>
            <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
              Access Level: <strong>{selectedRole.title}</strong>
            </span>
          </div>
        )}

        <button 
          className="btn btn-primary" 
          disabled={!selectedRole}
          onClick={handleLogin}
          style={{ width: '100%', padding: '8px 16px' }}
        >
          Authenticate session
        </button>
      </div>
    </div>
  );
}
