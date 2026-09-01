import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { 
  ShieldCheck, 
  Cpu, 
  LogOut, 
  ExternalLink, 
  ArrowLeft,
  UserCheck
} from 'lucide-react';

export default function AdminLayout({ children }) {
  const { state, dispatch } = useApp();
  const { currentUser } = state;
  const navigate = useNavigate();

  const handleAdminLogout = () => {
    dispatch({ type: 'LOGOUT' });
    navigate('/admin/login');
  };

  return (
    <div style={{
      minHeight: '100vh',
      width: '100vw',
      backgroundColor: '#07090e',
      color: '#fafafa',
      fontFamily: 'var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif)',
      display: 'flex',
      flexDirection: 'column'
    }}>
      {/* Admin Top Navigation Header */}
      <header style={{
        height: '56px',
        backgroundColor: '#0f131c',
        borderBottom: '1px solid #1e2638',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 24px',
        position: 'sticky',
        top: 0,
        zIndex: 50
      }}>
        {/* Brand & Portal Name */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div style={{
              width: '28px',
              height: '28px',
              borderRadius: '7px',
              backgroundColor: 'rgba(134, 188, 37, 0.15)',
              border: '1px solid rgba(134, 188, 37, 0.3)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}>
              <Cpu size={16} style={{ color: '#86BC25' }} />
            </div>
            <span style={{ fontSize: '16px', fontWeight: 800, letterSpacing: '-0.02em', color: '#fafafa' }}>
              Deloitte<span style={{ color: '#86BC25' }}>.</span>
            </span>
          </div>

          <div style={{ width: '1px', height: '18px', backgroundColor: '#273142' }} />

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <ShieldCheck size={15} style={{ color: '#86BC25' }} />
            <span style={{ fontSize: '13px', fontWeight: 700, color: '#e4e4e7', letterSpacing: '-0.01em' }}>
              Governance & Access Admin Console
            </span>
            <span style={{
              fontSize: '10px',
              fontWeight: 700,
              padding: '1px 6px',
              borderRadius: '4px',
              backgroundColor: 'rgba(134, 188, 37, 0.15)',
              color: '#86BC25',
              border: '1px solid rgba(134, 188, 37, 0.3)',
              marginLeft: '4px'
            }}>
              ADMIN
            </span>
          </div>
        </div>

        {/* Admin Actions & User Profile */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <button
            type="button"
            onClick={() => navigate('/')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '11.5px',
              fontWeight: 600,
              padding: '5px 10px',
              borderRadius: '6px',
              backgroundColor: '#181e2b',
              border: '1px solid #273142',
              color: '#d4d4d8',
              cursor: 'pointer',
              transition: 'all 0.15s ease'
            }}
            title="Switch to standard PMO project workspace"
          >
            <ExternalLink size={13} style={{ color: '#86BC25' }} />
            <span>Open PMO Workspace</span>
          </button>

          <div style={{ width: '1px', height: '18px', backgroundColor: '#273142' }} />

          {currentUser && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <div style={{
                width: '28px',
                height: '28px',
                borderRadius: '6px',
                backgroundColor: 'rgba(134, 188, 37, 0.2)',
                border: '1px solid rgba(134, 188, 37, 0.4)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '11px',
                fontWeight: 700,
                color: '#86BC25'
              }}>
                {currentUser.avatar || 'AD'}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <span style={{ fontSize: '12px', fontWeight: 600, color: '#fafafa', lineHeight: 1.2 }}>
                  {currentUser.name}
                </span>
                <span style={{ fontSize: '10px', color: '#86BC25', fontWeight: 600, lineHeight: 1.2 }}>
                  {currentUser.role}
                </span>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={handleAdminLogout}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '5px',
              fontSize: '11.5px',
              fontWeight: 500,
              padding: '5px 10px',
              borderRadius: '6px',
              backgroundColor: 'transparent',
              border: '1px solid rgba(239, 68, 68, 0.25)',
              color: '#f87171',
              cursor: 'pointer',
              transition: 'all 0.15s ease'
            }}
            title="Sign out of Admin Portal"
          >
            <LogOut size={13} />
            <span>Exit Admin</span>
          </button>
        </div>
      </header>

      {/* Main Admin Content Canvas */}
      <main style={{
        flex: 1,
        padding: '24px 32px',
        maxWidth: '1380px',
        width: '100%',
        margin: '0 auto',
        boxSizing: 'border-box'
      }}>
        {children}
      </main>
    </div>
  );
}
