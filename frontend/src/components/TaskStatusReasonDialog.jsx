import { useEffect, useState } from 'react';

export default function TaskStatusReasonDialog({ task, status, onClose, onConfirm }) {
  const [reason, setReason] = useState('');
  const [cause, setCause] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { setReason(''); setCause(''); setError(''); setSaving(false); }, [task?.id, status]);
  if (!task || !status) return null;

  const submit = async event => {
    event.preventDefault();
    const cleanReason = reason.trim();
    if (cleanReason.length < 10 || cleanReason.length > 1000) {
      setError('Enter a reason of 10 to 1000 characters.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const result = await onConfirm({ reason: cleanReason, blocked_cause: status === 'Blocked' ? cause || null : null });
      if (result?.success === false) { setError(result.error || 'Could not save the task.'); return; }
      onClose();
    } finally { setSaving(false); }
  };

  return <div className="modal-overlay" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !saving) onClose(); }}>
    <div className="modal" role="dialog" aria-modal="true" aria-labelledby="status-reason-title" style={{ width: 'min(480px, calc(100vw - 32px))' }}>
      <div className="modal-header"><h2 id="status-reason-title" className="modal-title">Mark task {status}</h2></div>
      <form onSubmit={submit}>
        <div className="modal-body" style={{ display: 'grid', gap: 14 }}>
          <p style={{ margin: 0, color: 'var(--text-secondary)' }}>{task.title}</p>
          <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
            {status === 'Blocked' ? 'Use Blocked when an obstacle prevents work.' : status === 'Paused' ? 'Use Paused when the owner has stopped work temporarily.' : 'Use On Hold when the PMO or manager suspends the task pending a decision.'}
          </p>
          {status === 'Blocked' && <div className="form-group">
            <label htmlFor="status-blocker-cause" className="form-label">Blocker type (optional)</label>
            <select id="status-blocker-cause" className="form-select" value={cause} onChange={event => setCause(event.target.value)}>
              <option value="">Choose a type</option><option value="dependency">Dependency</option><option value="approval">Approval</option><option value="resource">Resource</option><option value="client">Client</option>
            </select>
          </div>}
          <div className="form-group">
            <label htmlFor="status-reason" className="form-label">Reason (required)</label>
            <textarea id="status-reason" className="form-input" rows="4" maxLength="1000" value={reason} onChange={event => { setReason(event.target.value); setError(''); }} placeholder="Explain what happened and what is needed next" autoFocus />
            <small style={{ color: 'var(--text-muted)' }}>The PMO and project manager will be notified. The task deadline stays the same.</small>
          </div>
          {error && <p role="alert" style={{ margin: 0, color: 'var(--danger)' }}>{error}</p>}
        </div>
        <div className="modal-footer"><button type="button" className="btn" onClick={onClose} disabled={saving}>Cancel</button><button type="submit" className="btn btn-primary" disabled={saving}>Save {status}</button></div>
      </form>
    </div>
  </div>;
}
