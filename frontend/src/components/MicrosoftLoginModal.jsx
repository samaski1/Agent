import React, { useState } from 'react';
import { X, Shield, Check, Loader2 } from 'lucide-react';

export default function MicrosoftLoginModal({ isOpen, onClose, onAccept, platform = 'both' }) {
  const [email, setEmail] = useState('sachin@corp-pmo.com');
  const [loading, setLoading] = useState(false);

  if (!isOpen) return null;

  const handleSignIn = (e) => {
    e.preventDefault();
    setLoading(true);
    setTimeout(() => {
      setLoading(false);
      onAccept(platform);
      onClose();
    }, 1500); // 1.5s simulated loading spinner
  };

  const getPlatformLabel = () => {
    if (platform === 'teams') return 'Microsoft Teams';
    if (platform === 'outlook') return 'Microsoft Outlook';
    return 'Microsoft Office 365';
  };

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      width: '100vw',
      height: '100vh',
      backgroundColor: 'rgba(0, 0, 0, 0.75)',
      backdropFilter: 'blur(3px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 3000
    }}>
      <div style={{
        backgroundColor: '#ffffff',
        color: '#242424',
        width: '420px',
        borderRadius: '4px',
        padding: '36px',
        boxShadow: '0 8px 32px rgba(0, 0, 0, 0.4)',
        position: 'relative',
        fontFamily: '"Segoe UI", -apple-system, sans-serif',
        display: 'flex',
        flexDirection: 'column',
        gap: '20px'
      }}>
        {/* Close Button */}
        <button 
          onClick={onClose}
          style={{
            position: 'absolute',
            top: '16px',
            right: '16px',
            background: 'transparent',
            border: 'none',
            color: '#707070',
            cursor: 'pointer'
          }}
        >
          <X size={18} />
        </button>

        {/* Microsoft Logo */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '2px', width: '22px', height: '22px' }}>
            <div style={{ backgroundColor: '#f25022', width: '10px', height: '10px' }} />
            <div style={{ backgroundColor: '#7fba00', width: '10px', height: '10px' }} />
            <div style={{ backgroundColor: '#00a4ef', width: '10px', height: '10px' }} />
            <div style={{ backgroundColor: '#ffb900', width: '10px', height: '10px' }} />
          </div>
          <span style={{ fontSize: '18px', fontWeight: '600', color: '#737373', fontFamily: 'Segoe UI' }}>Microsoft</span>
        </div>

        {loading ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '40px 0', gap: '16px' }}>
            <Loader2 size={36} className="spinner" style={{ color: '#00a4ef', animation: 'spin 1s linear infinite' }} />
            <span style={{ fontSize: '14px', color: '#505050' }}>Connecting to Microsoft Cloud services...</span>
          </div>
        ) : (
          <form onSubmit={handleSignIn} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div>
              <h2 style={{ fontSize: '20px', fontWeight: '600', color: '#1b1b1b', margin: 0 }}>Permissions requested</h2>
              <p style={{ fontSize: '13px', color: '#505050', marginTop: '6px', lineHeight: '1.4' }}>
                <strong>Nexus PMO OS</strong> needs your permission to access resources in your organization that you have access to:
              </p>
            </div>

            {/* Scopes list */}
            <div style={{ 
              backgroundColor: '#f3f3f3', 
              padding: '12px 16px', 
              borderRadius: '4px',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px'
            }}>
              <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
                <Check size={14} style={{ color: '#107c41', marginTop: '2px', flexShrink: 0 }} />
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  <span style={{ fontSize: '12px', fontWeight: '600', color: '#333333' }}>Read and write your calendars</span>
                  <span style={{ fontSize: '11px', color: '#666666' }}>Allows syncing meetings and events from Outlook Calendar.</span>
                </div>
              </div>
              
              <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
                <Check size={14} style={{ color: '#107c41', marginTop: '2px', flexShrink: 0 }} />
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  <span style={{ fontSize: '12px', fontWeight: '600', color: '#333333' }}>Create and join Teams video meetings</span>
                  <span style={{ fontSize: '11px', color: '#666666' }}>Allows scheduling Teams conference calls and retrieving call join URLs.</span>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '10px', alignItems: 'flex-start' }}>
                <Check size={14} style={{ color: '#107c41', marginTop: '2px', flexShrink: 0 }} />
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  <span style={{ fontSize: '12px', fontWeight: '600', color: '#333333' }}>Access Outlook reminders</span>
                  <span style={{ fontSize: '11px', color: '#666666' }}>Enables push notifications for upcoming appointments in your header HUD.</span>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <label style={{ fontSize: '12px', fontWeight: '600', color: '#505050' }}>Signed in as</label>
              <input 
                type="email" 
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                style={{
                  padding: '8px 10px',
                  fontSize: '13px',
                  border: '1px solid #ababab',
                  borderRadius: '2px',
                  width: '100%',
                  outline: 'none',
                  backgroundColor: '#ffffff',
                  color: '#242424'
                }}
              />
            </div>

            <div style={{ display: 'flex', gap: '8px', alignItems: 'center', fontSize: '11px', color: '#666666', borderTop: '1px solid #e5e5e5', paddingTop: '12px' }}>
              <Shield size={12} style={{ color: '#107c41' }} />
              <span>Verified application publisher: <strong>Nexus Agentic Labs</strong></span>
            </div>

            {/* Form Actions */}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '8px' }}>
              <button 
                type="button" 
                onClick={onClose}
                style={{
                  padding: '8px 24px',
                  fontSize: '14px',
                  backgroundColor: '#cccccc',
                  color: '#242424',
                  border: 'none',
                  borderRadius: '2px',
                  cursor: 'pointer',
                  fontWeight: '500'
                }}
              >
                Cancel
              </button>
              <button 
                type="submit" 
                style={{
                  padding: '8px 24px',
                  fontSize: '14px',
                  backgroundColor: '#00a4ef',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '2px',
                  cursor: 'pointer',
                  fontWeight: '600'
                }}
              >
                Accept
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
