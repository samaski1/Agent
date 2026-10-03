import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { useToast } from '../components/Toast';
import { api } from '../services/api';
import {
  Building2,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  ShieldCheck
} from 'lucide-react';

export default function AcceptInvite() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const navigate = useNavigate();
  const { state, dispatch } = useApp();
  const { currentUser } = state;
  const { showToast } = useToast();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(false);
  const [joinedWorkspace, setJoinedWorkspace] = useState(null);

  const handleAcceptInvite = async () => {
    if (!token) {
      setError('Invite token is missing from the link.');
      return;
    }

    try {
      setLoading(true);
      setError(null);
      const res = await api.post('/workspaces/invites/accept', { token });
      setSuccess(true);
      setJoinedWorkspace(res.workspace);
      if (dispatch) {
        dispatch({ type: 'REFRESH_WORKSPACES' });
      }
      showToast(res.message || 'Successfully joined workspace!', 'success');
    } catch (err) {
      console.error('[AcceptInvite] Error accepting invite:', err);
      setError(err.message || 'Failed to accept invitation.');
      showToast(err.message || 'Failed to accept invitation.', 'error');
    } finally {
      setLoading(false);
    }
  };

  if (!currentUser) {
    return (
      <div style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '65vh',
        padding: '24px'
      }}>
        <div className="card" style={{
          maxWidth: '460px',
          width: '100%',
          padding: '32px',
          border: '1px solid var(--border)',
          backgroundColor: 'var(--bg-card)',
          borderRadius: '12px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          gap: '20px'
        }}>
          <div style={{
            width: '56px',
            height: '56px',
            borderRadius: '50%',
            backgroundColor: 'var(--bg-elevated)',
            border: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--text-primary)'
          }}>
            <Building2 size={28} />
          </div>
          <div>
            <h2 style={{ fontSize: '20px', fontWeight: 700, margin: '0 0 8px 0', color: 'var(--text-primary)' }}>
              Authentication Required
            </h2>
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.5 }}>
              Please log in to accept this workspace invitation. You will be returned directly here after authentication.
            </p>
          </div>
          <button
            className="btn btn-primary"
            onClick={() => navigate(`/login?returnUrl=${encodeURIComponent(`/workspaces/invites/accept?token=${token || ''}`)}`)}
            style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
          >
            <span>Log In to Accept Invitation</span>
            <ArrowRight size={14} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: '65vh',
      padding: '24px'
    }}>
      <div className="card" style={{
        maxWidth: '460px',
        width: '100%',
        padding: '32px',
        border: '1px solid var(--border)',
        backgroundColor: 'var(--bg-card)',
        borderRadius: '12px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        textAlign: 'center',
        gap: '20px'
      }}>
        {success ? (
          <>
            <div style={{
              width: '56px',
              height: '56px',
              borderRadius: '50%',
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--accent)'
            }}>
              <CheckCircle2 size={32} />
            </div>

            <div>
              <h2 style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
                Welcome to the Workspace!
              </h2>
              <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                You have been enrolled as an active member of <strong>{joinedWorkspace?.name || 'the workspace'}</strong>.
              </p>
            </div>

            <button
              className="btn btn-primary"
              onClick={() => navigate(joinedWorkspace ? `/workspaces/${joinedWorkspace.id}` : '/workspaces')}
              style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
            >
              <span>Go to Workspace</span>
              <ArrowRight size={16} />
            </button>
          </>
        ) : (
          <>
            <div style={{
              width: '56px',
              height: '56px',
              borderRadius: '14px',
              backgroundColor: 'var(--accent-dim)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--accent)'
            }}>
              <Building2 size={28} />
            </div>

            <div>
              <h2 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
                Workspace Invitation
              </h2>
              <p style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                You have received an invitation to join a workspace environment as <strong>{currentUser?.name || currentUser?.email || 'authenticated member'}</strong>.
              </p>
            </div>

            {error && (
              <div style={{
                width: '100%',
                padding: '12px',
                borderRadius: '6px',
                backgroundColor: 'var(--bg-elevated)',
                border: '1px solid var(--border)',
                color: 'var(--danger)',
                fontSize: '12.5px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                textAlign: 'left'
              }}>
                <AlertCircle size={16} style={{ flexShrink: 0 }} />
                <span>{error}</span>
              </div>
            )}

            <div style={{
              width: '100%',
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              borderRadius: '8px',
              padding: '14px',
              fontSize: '12px',
              color: 'var(--text-secondary)',
              display: 'flex',
              alignItems: 'flex-start',
              gap: '10px',
              textAlign: 'left'
            }}>
              <ShieldCheck size={16} style={{ color: 'var(--accent)', flexShrink: 0, marginTop: '2px' }} />
              <div>
                <strong style={{ color: 'var(--text-primary)' }}>Direct Active Access:</strong> Direct email invitations bypass the request queue and grant instant access upon confirmation.
              </div>
            </div>

            <div style={{ display: 'flex', gap: '12px', width: '100%' }}>
              <button
                className="btn btn-ghost"
                onClick={() => navigate('/workspaces')}
                style={{ flex: 1, border: '1px solid var(--border)' }}
              >
                Decline / Cancel
              </button>
              <button
                className="btn btn-primary"
                onClick={handleAcceptInvite}
                disabled={loading || !token}
                style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}
              >
                {loading ? 'Joining...' : 'Accept & Join'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
