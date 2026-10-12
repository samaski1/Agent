import { useState } from 'react';
import { AlertTriangle, Trash2 } from 'lucide-react';

export default function TwoStepDeleteDialog({ itemType, itemName, impact, busy, error, onClose, onConfirm }) {
  const [step, setStep] = useState(1);
  const [typedName, setTypedName] = useState('');

  return <div className="modal-overlay" style={{ zIndex: 1200 }} role="presentation">
    <div className="modal" role="dialog" aria-modal="true" aria-label={`Delete ${itemType}`} style={{ maxWidth: 480, width: '100%' }}>
      <div className="modal-header">
        <span className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--danger)' }}><AlertTriangle size={18} /> Delete {itemType} · Step {step} of 2</span>
      </div>
      <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <p style={{ color: 'var(--text-primary)', margin: 0 }}>You are deleting <strong>{itemName}</strong>.</p>
        <p style={{ color: 'var(--text-secondary)', margin: 0 }}>{impact}</p>
        <p style={{ color: 'var(--danger)', margin: 0, fontWeight: 600 }}>This permanently removes the selected record and related data from Supabase. An audit entry remains.</p>
        {step === 2 && <label className="form-group" style={{ margin: 0 }}>
          <span className="form-label">Type <strong>{itemName}</strong> to confirm</span>
          <input className="form-input" autoComplete="off" value={typedName} onChange={event => setTypedName(event.target.value)} aria-label={`Type ${itemType} name`} />
        </label>}
        {error && <div className="pmo-error" role="alert">{error}</div>}
      </div>
      <div className="modal-footer">
        <button type="button" className="btn" disabled={busy} onClick={step === 1 ? onClose : () => setStep(1)}>{step === 1 ? 'Cancel' : 'Back'}</button>
        {step === 1
          ? <button type="button" className="btn btn-danger" onClick={() => setStep(2)}>Continue</button>
          : <button type="button" className="btn btn-danger" disabled={busy || typedName !== itemName} onClick={() => onConfirm(typedName)}><Trash2 size={14} /> {busy ? 'Deleting…' : `Delete ${itemType}`}</button>}
      </div>
    </div>
  </div>;
}
