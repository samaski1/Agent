import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { useToast } from '../components/Toast';
import { api } from '../services/api';
import { canCreateWorkspace } from '../utils/workspacePermissions';
import {
  Building2,
  ArrowLeft,
  KeyRound,
  Copy,
  Check,
  ShieldAlert,
  Sparkles,
  ArrowRight,
  Info,
  CheckCircle2
} from 'lucide-react';

export default function CreateWorkspace() {
  const { state, dispatch } = useApp();
  const { currentUser } = state;
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [template, setTemplate] = useState('Blank Workspace');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const [createdWorkspace, setCreatedWorkspace] = useState(null);
  const [hasCopied, setHasCopied] = useState(false);

  const canCreate = canCreateWorkspace(currentUser?.role);

  // 403 Access Denied check for unauthorized roles
  if (!canCreate) {
    return (
      <div style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '60vh',
        padding: '24px'
      }}>
        <div className="card" style={{ maxWidth: '440px', textAlign: 'center', border: '1px solid var(--danger)' }}>
          <ShieldAlert size={48} style={{ color: 'var(--danger)', margin: '0 auto 16px' }} />
          <h2 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '8px' }}>
            Access Denied
          </h2>
          <p style={{ fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '20px' }}>
            Only Project Management Office (PMO) and Managers have authority to create new workspaces.
          </p>
          <button className="btn btn-primary" onClick={() => navigate('/workspaces')}>
            Return to Workspaces
          </button>
        </div>
      </div>
    );
  }

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Workspace name is required.');
      return;
    }

    try {
      setIsSubmitting(true);
      setError(null);

      const response = await api.post('/workspaces', {
        name: name.trim(),
        description: description.trim(),
        template
      });

      const ws = response?.workspace || response;
      setCreatedWorkspace(ws);
      if (dispatch) {
        dispatch({ type: 'REFRESH_WORKSPACES' });
      }
      showToast(`Workspace "${name.trim()}" created successfully!`, 'success');
    } catch (err) {
      console.error('[CreateWorkspace] Error creating workspace:', err);
      setError(err.message || 'Failed to create workspace.');
      showToast(err.message || 'Failed to create workspace.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopyCode = (code) => {
    if (!code) return;
    navigator.clipboard.writeText(code);
    setHasCopied(true);
    showToast(`Workspace code ${code} copied to clipboard!`, 'success');
    setTimeout(() => setHasCopied(false), 2000);
  };

  // Success view with generated code
  if (createdWorkspace) {
    const code = createdWorkspace.workspace_code;
    return (
      <div style={{ maxWidth: '640px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '20px' }}>
        <button
          className="btn btn-ghost"
          onClick={() => navigate('/workspaces')}
          style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', alignSelf: 'flex-start', paddingLeft: 0 }}
        >
          <ArrowLeft size={14} /> Back to Workspaces
        </button>

        <div className="card" style={{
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
            <CheckCircle2 size={32} />
          </div>

          <div>
            <h2 style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
              Workspace Created Successfully!
            </h2>
            <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
              <strong>{createdWorkspace.name}</strong> is active and ready for your project deliverables.
            </p>
          </div>

          {/* Generated Code Display Box */}
          <div style={{
            width: '100%',
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            borderRadius: '8px',
            padding: '20px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '12px'
          }}>
            <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              Workspace Access Code
            </span>

            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '12px',
              fontFamily: 'var(--font-mono)',
              fontSize: '26px',
              fontWeight: 700,
              letterSpacing: '0.12em',
              color: 'var(--accent)',
              backgroundColor: 'var(--bg-elevated)',
              padding: '10px 24px',
              borderRadius: '6px',
              border: '1px solid var(--border)',
              width: '100%',
              maxWidth: '320px'
            }}>
              <span>{code}</span>
              <button
                className="btn btn-ghost btn-icon"
                onClick={() => handleCopyCode(code)}
                title="Copy code"
                style={{ padding: '6px', height: '32px', width: '32px' }}
              >
                {hasCopied ? <Check size={16} style={{ color: 'var(--success)' }} /> : <Copy size={16} style={{ color: 'var(--text-muted)' }} />}
              </button>
            </div>

            <div style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '8px',
              fontSize: '12px',
              color: 'var(--text-secondary)',
              textAlign: 'left',
              backgroundColor: 'var(--bg-elevated)',
              padding: '12px',
              borderRadius: '6px',
              border: '1px solid var(--border)',
              marginTop: '4px'
            }}>
              <Info size={16} style={{ color: 'var(--accent)', flexShrink: 0, marginTop: '2px' }} />
              <span>
                Share this code with your team members. When they enter this code under <strong>Request Workspace</strong>, you or a PMO administrator will receive an access request to approve.
              </span>
            </div>
          </div>

          {/* Action Buttons */}
          <div style={{ display: 'flex', gap: '12px', width: '100%', marginTop: '8px' }}>
            <button
              className="btn btn-ghost"
              onClick={() => navigate('/workspaces')}
              style={{ flex: 1, border: '1px solid var(--border)', backgroundColor: 'var(--bg-elevated)' }}
            >
              All Workspaces
            </button>

            <button
              className="btn btn-primary"
              onClick={() => navigate(`/workspaces/${createdWorkspace.id}`)}
              style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
            >
              <span>Go to Workspace</span>
              <ArrowRight size={15} />
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: '640px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Back navigation */}
      <button
        className="btn btn-ghost"
        onClick={() => navigate('/workspaces')}
        style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', alignSelf: 'flex-start', paddingLeft: 0 }}
      >
        <ArrowLeft size={14} /> Back to Workspaces
      </button>

      {/* Form Container */}
      <div className="card" style={{
        padding: '28px',
        border: '1px solid var(--border)',
        backgroundColor: 'var(--bg-card)',
        borderRadius: '12px'
      }}>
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
            <Building2 size={20} />
          </div>
          <div>
            <h2 style={{ fontSize: '18px', fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.01em' }}>
              Create New Workspace
            </h2>
            <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)' }}>
              Set up a secure, multi-tenant workspace with code-based approval workflows.
            </p>
          </div>
        </div>

        {error && (
          <div style={{
            padding: '12px 16px',
            borderRadius: '6px',
            backgroundColor: '#18181b',
            border: '1px solid #3f3f46',
            color: '#fafafa',
            fontSize: '12.5px',
            marginBottom: '20px'
          }}>
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          <div className="form-group">
            <label className="form-label" style={{ fontWeight: 600, fontSize: '13px', color: 'var(--text-primary)', marginBottom: '6px' }}>
              Workspace Name <span style={{ color: 'var(--danger)' }}>*</span>
            </label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. Core Banking Migration 2026"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              autoFocus
              style={{
                width: '100%',
                padding: '10px 14px',
                borderRadius: '6px',
                border: '1px solid var(--border)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-primary)',
                fontSize: '13.5px'
              }}
            />
          </div>

          <div className="form-group">
            <label className="form-label" style={{ fontWeight: 600, fontSize: '13px', color: 'var(--text-primary)', marginBottom: '6px' }}>
              Description <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(Optional)</span>
            </label>
            <textarea
              className="form-textarea"
              placeholder="Briefly describe the purpose, engagement scope, or target objectives..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={4}
              style={{
                width: '100%',
                padding: '10px 14px',
                borderRadius: '6px',
                border: '1px solid var(--border)',
                backgroundColor: 'var(--bg-surface)',
                color: 'var(--text-primary)',
                fontSize: '13.5px',
                resize: 'vertical'
              }}
            />
          </div>

          {/* Starter Template Selection (Section 7.5) */}
          <div className="form-group">
            <label className="form-label" style={{ fontWeight: 600, fontSize: '13px', color: 'var(--text-primary)', marginBottom: '8px', display: 'block' }}>
              Starter Template <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>(Optional pre-seeded project structure)</span>
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px' }}>
              {[
                { id: 'Blank Workspace', title: 'Blank Workspace', desc: 'Empty canvas with no pre-configured projects' },
                { id: 'Client Engagement', title: 'Client Engagement', desc: 'Pre-seeds Client Delivery project and milestones' },
                { id: 'Internal Initiative', title: 'Internal Initiative', desc: 'Pre-seeds Core Architecture and milestones' },
                { id: 'Compliance Project', title: 'Compliance Project', desc: 'Pre-seeds Audit & Controls baseline project' }
              ].map(t => {
                const isSelected = template === t.id;
                return (
                  <div
                    key={t.id}
                    onClick={() => setTemplate(t.id)}
                    style={{
                      padding: '12px',
                      borderRadius: '8px',
                      border: isSelected ? '1.5px solid var(--brand-primary)' : '1px solid var(--border)',
                      backgroundColor: isSelected ? 'var(--brand-dim)' : 'var(--bg-surface)',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <div style={{ fontSize: '12.5px', fontWeight: 600, color: isSelected ? 'var(--brand-primary)' : 'var(--text-primary)', marginBottom: '4px' }}>
                      {t.title}
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                      {t.desc}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div style={{
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            borderRadius: '8px',
            padding: '14px',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '10px',
            fontSize: '12px',
            color: 'var(--text-secondary)'
          }}>
            <KeyRound size={16} style={{ color: 'var(--accent)', flexShrink: 0, marginTop: '2px' }} />
            <div>
              <strong style={{ color: 'var(--text-primary)' }}>Automated Code Generation:</strong> A unique alphanumeric workspace code (e.g. AMX7-K92P) will be created automatically upon submission.
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px', marginTop: '10px' }}>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => navigate('/workspaces')}
              disabled={isSubmitting}
              style={{ border: '1px solid var(--border)' }}
            >
              Cancel
            </button>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={isSubmitting || !name.trim()}
              style={{ minWidth: '140px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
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
                  <span>Creating...</span>
                </>
              ) : (
                <>
                  <span>Create Workspace</span>
                  <ArrowRight size={14} />
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
