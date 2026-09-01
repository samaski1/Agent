import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { useToast } from '../components/Toast';
import { api } from '../services/api';
import {
  KeyRound,
  ArrowLeft,
  Search,
  CheckCircle2,
  AlertCircle,
  Building2,
  Send,
  ArrowRight,
  ShieldCheck,
  Clock
} from 'lucide-react';

export default function RequestWorkspace() {
  const { state } = useApp();
  const { currentUser } = state;
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [code, setCode] = useState('');
  const [reason, setReason] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [verifiedWorkspace, setVerifiedWorkspace] = useState(null);
  const [requestSuccess, setRequestSuccess] = useState(null);
  const [error, setError] = useState(null);

  const handleVerifyCode = async (e) => {
    e?.preventDefault();
    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode) {
      setError('Please enter a workspace code.');
      return;
    }

    try {
      setIsVerifying(true);
      setError(null);
      setVerifiedWorkspace(null);

      const response = await api.post('/workspaces/verify-code', {
        workspace_code: cleanCode
      });

      if (response && response.valid && response.workspace) {
        setVerifiedWorkspace(response.workspace);
        showToast('Workspace found and verified!', 'success');
      } else {
        throw new Error(response?.error || 'Invalid or expired workspace code.');
      }
    } catch (err) {
      console.error('[RequestWorkspace] Verification error:', err);
      setError(err.message || 'Invalid or expired workspace code.');
      showToast(err.message || 'Invalid or expired workspace code.', 'error');
    } finally {
      setIsVerifying(false);
    }
  };

  const handleSubmitRequest = async (e) => {
    e.preventDefault();
    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode) {
      setError('Workspace code is required.');
      return;
    }

    try {
      setIsSubmitting(true);
      setError(null);

      const response = await api.post('/workspaces/request-by-code', {
        workspace_code: cleanCode,
        reason: reason.trim() || undefined
      });

      setRequestSuccess({
        workspaceName: verifiedWorkspace?.name || response?.workspace?.name || 'Workspace',
        requestId: response?.id || response?.request?.id,
        createdAt: new Date().toISOString()
      });

      showToast('Access request submitted successfully!', 'success');
    } catch (err) {
      console.error('[RequestWorkspace] Submission error:', err);
      setError(err.message || 'Failed to submit access request.');
      showToast(err.message || 'Failed to submit access request.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetForm = () => {
    setCode('');
    setReason('');
    setVerifiedWorkspace(null);
    setRequestSuccess(null);
    setError(null);
  };

  // Success Confirmation Screen
  if (requestSuccess) {
    return (
      <div style={{ maxWidth: '600px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '20px' }}>
        <button
          className="btn btn-ghost"
          onClick={() => navigate('/workspaces')}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', alignSelf: 'flex-start', paddingLeft: 0 }}
        >
          <ArrowLeft size={14} /> Back to Workspaces
        </button>

        <div className="card" style={{
          padding: '36px',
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
            width: '60px',
            height: '60px',
            borderRadius: '50%',
            backgroundColor: 'rgba(16, 185, 129, 0.1)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--success)'
          }}>
            <CheckCircle2 size={36} />
          </div>

          <div>
            <h2 style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '8px' }}>
              Access Request Submitted!
            </h2>
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Your request to join <strong>{requestSuccess.workspaceName}</strong> has been submitted.
            </p>
          </div>

          <div style={{
            width: '100%',
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            borderRadius: '8px',
            padding: '16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
            fontSize: '12.5px',
            textAlign: 'left'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: '8px' }}>
              <span style={{ color: 'var(--text-muted)' }}>Status</span>
              <span style={{ color: 'var(--warning)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                <Clock size={12} /> Pending PMO / Admin Approval
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: '8px' }}>
              <span style={{ color: 'var(--text-muted)' }}>Requester</span>
              <span style={{ color: 'var(--text-primary)', fontWeight: 500 }}>{currentUser?.name} ({currentUser?.role})</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-muted)' }}>Notification</span>
              <span style={{ color: 'var(--text-secondary)' }}>You will be notified once approved</span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '12px', width: '100%', marginTop: '8px' }}>
            <button
              className="btn btn-ghost"
              onClick={resetForm}
              style={{ flex: 1, border: '1px solid var(--border)', backgroundColor: 'var(--bg-elevated)' }}
            >
              Request Another
            </button>
            <button
              className="btn btn-primary"
              onClick={() => navigate('/workspaces')}
              style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
            >
              <span>Back to Workspaces</span>
              <ArrowRight size={15} />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: '640px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Back button */}
      <button
        className="btn btn-ghost"
        onClick={() => navigate('/workspaces')}
        style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', alignSelf: 'flex-start', paddingLeft: 0 }}
      >
        <ArrowLeft size={14} /> Back to Workspaces
      </button>

      {/* Main Request Card */}
      <div className="card" style={{
        padding: '28px',
        border: '1px solid var(--border)',
        backgroundColor: 'var(--bg-card)',
        borderRadius: '12px'
      }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '20px' }}>
          <div style={{
            width: '40px',
            height: '40px',
            borderRadius: '10px',
            backgroundColor: 'var(--accent-dim)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--accent)'
          }}>
            <KeyRound size={20} />
          </div>
          <div>
            <h2 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.01em' }}>
              Request Workspace Access
            </h2>
            <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)' }}>
              Enter a workspace code provided by your project lead or PMO administrator.
            </p>
          </div>
        </div>

        {error && (
          <div style={{
            padding: '12px 16px',
            borderRadius: '6px',
            backgroundColor: 'rgba(239, 68, 68, 0.1)',
            border: '1px solid rgba(239, 68, 68, 0.2)',
            color: 'var(--danger)',
            fontSize: '12.5px',
            marginBottom: '20px',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '8px'
          }}>
            <AlertCircle size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
            <div>{error}</div>
          </div>
        )}

        {/* Step 1: Code Input & Verification */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div className="form-group">
            <label className="form-label" style={{ fontWeight: 600, fontSize: '13px', color: 'var(--text-primary)', marginBottom: '6px' }}>
              Workspace Code <span style={{ color: 'var(--danger)' }}>*</span>
            </label>
            <div style={{ display: 'flex', gap: '10px' }}>
              <input
                type="text"
                className="form-input"
                placeholder="e.g. AMX7-K92P"
                value={code}
                onChange={(e) => {
                  setCode(e.target.value.toUpperCase());
                  setVerifiedWorkspace(null);
                  setError(null);
                }}
                maxLength={20}
                style={{
                  flex: 1,
                  padding: '10px 14px',
                  borderRadius: '6px',
                  border: '1px solid var(--border)',
                  backgroundColor: 'var(--bg-surface)',
                  color: 'var(--text-primary)',
                  fontSize: '14px',
                  fontFamily: 'var(--font-mono)',
                  letterSpacing: '0.08em',
                  textTransform: 'uppercase'
                }}
              />
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleVerifyCode}
                disabled={isVerifying || !code.trim()}
                style={{
                  minWidth: '120px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px'
                }}
              >
                {isVerifying ? (
                  <div style={{
                    width: '14px',
                    height: '14px',
                    border: '2px solid rgba(255,255,255,0.3)',
                    borderTop: '2px solid white',
                    borderRadius: '50%',
                    animation: 'spin 1s linear infinite'
                  }} />
                ) : (
                  <>
                    <Search size={14} />
                    <span>Verify Code</span>
                  </>
                )}
              </button>
            </div>
            <span style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '4px', display: 'block' }}>
              Code format: XXXX-XXXX (alphanumeric, case-insensitive)
            </span>
          </div>

          {/* Step 2: Verified Workspace Details & Reason Form */}
          {verifiedWorkspace && (
            <form onSubmit={handleSubmitRequest} style={{ display: 'flex', flexDirection: 'column', gap: '18px', marginTop: '10px' }}>
              {/* Verified Workspace Card */}
              <div style={{
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid rgba(134, 188, 37, 0.4)',
                borderRadius: '8px',
                padding: '16px',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px'
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Building2 size={16} style={{ color: 'var(--accent)' }} />
                    <span style={{ fontWeight: 700, fontSize: '14.5px', color: 'var(--text-primary)' }}>
                      {verifiedWorkspace.name}
                    </span>
                  </div>
                  <span style={{
                    fontSize: '11px',
                    fontWeight: 600,
                    padding: '2px 8px',
                    borderRadius: '4px',
                    backgroundColor: 'rgba(16, 185, 129, 0.1)',
                    color: 'var(--success)',
                    border: '1px solid rgba(16, 185, 129, 0.2)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px'
                  }}>
                    <ShieldCheck size={12} /> Verified
                  </span>
                </div>

                {verifiedWorkspace.description && (
                  <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', margin: 0 }}>
                    {verifiedWorkspace.description}
                  </p>
                )}
              </div>

              {/* Reason Input */}
              <div className="form-group">
                <label className="form-label" style={{ fontWeight: 600, fontSize: '13px', color: 'var(--text-primary)', marginBottom: '6px' }}>
                  Reason for Request <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(Optional)</span>
                </label>
                <textarea
                  className="form-textarea"
                  placeholder="Explain why you need access to this workspace (e.g., Assigned to sprint deliverables, PMO audit)..."
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  rows={3}
                  style={{
                    width: '100%',
                    padding: '10px 14px',
                    borderRadius: '6px',
                    border: '1px solid var(--border)',
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-primary)',
                    fontSize: '13px',
                    resize: 'vertical'
                  }}
                />
              </div>

              {/* Submit Request Button */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '6px' }}>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => setVerifiedWorkspace(null)}
                  disabled={isSubmitting}
                  style={{ border: '1px solid var(--border)' }}
                >
                  Change Code
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={isSubmitting}
                  style={{ minWidth: '170px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
                >
                  {isSubmitting ? (
                    <>
                      <div style={{
                        width: '14px',
                        height: '14px',
                        border: '2px solid rgba(255,255,255,0.3)',
                        borderTop: '2px solid white',
                        borderRadius: '50%',
                        animation: 'spin 1s linear infinite'
                      }} />
                      <span>Submitting...</span>
                    </>
                  ) : (
                    <>
                      <Send size={14} />
                      <span>Submit Access Request</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
