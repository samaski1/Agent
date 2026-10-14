import { Link2, X } from 'lucide-react';

export default function MicrosoftLoginModal({ isOpen, onClose, platform = 'both' }) {
  if (!isOpen) return null;

  const service = platform === 'outlook' ? 'Outlook calendar'
    : platform === 'teams' ? 'Teams meetings'
      : 'Outlook and Teams';

  return (
    <div className="modal-overlay">
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="microsoft-setup-title" style={{ width: 460 }}>
        <div className="modal-header">
          <span className="modal-title" id="microsoft-setup-title">Microsoft Suite setup</span>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Close Microsoft setup">
            <X size={16} />
          </button>
        </div>
        <div className="modal-body">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
            <Link2 size={18} />
            <strong>{service} is not connected</strong>
          </div>
          <p style={{ color: 'var(--text-secondary)', lineHeight: 1.6, margin: 0 }}>
            Microsoft sign-in for the PMO app does not grant calendar or Teams access.
            Syncing has not been set up in this app yet. Ask your app administrator
            to enable Microsoft 365 integration before importing meetings.
          </p>
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-primary" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
