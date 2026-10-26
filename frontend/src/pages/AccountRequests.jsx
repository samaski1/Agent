import { useState, useEffect, useCallback, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import { useToast } from '../components/Toast';
import { 
  Clock, 
  RefreshCw, 
  ShieldAlert,
  XCircle,
  CheckCircle2
} from 'lucide-react';

const WORK_ROLES = [
  { value: 'user', label: 'Team Member' },
  { value: 'manager', label: 'Delivery Mgr' },
  { value: 'pmo', label: 'PMO Lead' },
  { value: 'leadership', label: 'Executive' }
];

const ROLE_LABELS = {
  user: 'Team Member',
  manager: 'Delivery Mgr',
  pmo: 'PMO Lead',
  leadership: 'Executive'
};


export default function AccountRequests() {
  const { state } = useApp();
  const { currentUser } = state;
  const { showToast } = useToast();

  // Guard: In navigation and accessible ONLY to the active access admin
  const isAccessAdmin = currentUser?.is_access_approver === true && 
                        currentUser?.role === 'access_admin' && 
                        currentUser?.status === 'active';

  const [activeTab, setActiveTab] = useState('pending'); // 'pending' | 'approved' | 'declined'
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const requestSequence = useRef(0);

  // Modal State for Approve
  const [approvingUser, setApprovingUser] = useState(null);
  const [selectedRole, setSelectedRole] = useState('user');
  const [isApproveSubmitting, setIsApproveSubmitting] = useState(false);

  // Modal State for Decline
  const [decliningUser, setDecliningUser] = useState(null);
  const [declineReason, setDeclineReason] = useState('');
  const [isDeclineSubmitting, setIsDeclineSubmitting] = useState(false);

  const fetchRequests = useCallback(async () => {
    if (!isAccessAdmin) return;
    const sequence = ++requestSequence.current;
    setLoading(true);
    setLoadError('');
    try {
      const res = await api.get(`/account-requests?status=${activeTab}`);
      if (sequence === requestSequence.current && res && res.success) {
        setRequests(res.requests || []);
      }
    } catch (err) {
      if (sequence !== requestSequence.current) return;
      setRequests([]);
      setLoadError(err.status === 404 ? 'Admin access could not be verified. Sign in again.' : (err.message || 'Failed to load account requests.'));
      showToast('Could not load account requests.', 'error');
    } finally {
      if (sequence === requestSequence.current) setLoading(false);
    }
  }, [isAccessAdmin, activeTab, showToast]);

  useEffect(() => {
    fetchRequests();
  }, [fetchRequests]);

  useEffect(() => {
    const refresh = () => { void fetchRequests(); };
    window.addEventListener('pmo-admin-requests-changed', refresh);
    return () => window.removeEventListener('pmo-admin-requests-changed', refresh);
  }, [fetchRequests]);

  // For anyone who is not the access admin, display standard Not Found page
  if (!isAccessAdmin) {
    return (
      <div style={{
        minHeight: '70vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        color: '#f4f4f5',
        textAlign: 'center',
        padding: '32px'
      }}>
        <ShieldAlert size={48} color="#71717a" style={{ marginBottom: '16px' }} />
        <h1 style={{ fontSize: '24px', fontWeight: 700, marginBottom: '8px' }}>404 - Page Not Found</h1>
        <p style={{ color: '#a1a1aa', maxWidth: '400px' }}>
          The requested page could not be found or you do not have permission to view it.
        </p>
      </div>
    );
  }

  const handleOpenApprove = (user) => {
    setApprovingUser(user);
    setSelectedRole(user.requested_role || 'user');
  };

  const handleOpenDecline = (user) => {
    setDecliningUser(user);
    setDeclineReason('');
  };

  const handleApproveSubmit = async () => {
    if (!approvingUser || isApproveSubmitting) return;
    setIsApproveSubmitting(true);
    try {
      await api.post(`/account-requests/${approvingUser.id}/approve`, {
        role: selectedRole
      });
      showToast(`Account approved with role '${ROLE_LABELS[selectedRole] || selectedRole}'.`, 'success');
      setApprovingUser(null);
      await fetchRequests();
    } catch (err) {
      if (err.status === 409 || err.message?.includes('already decided')) {
        showToast('This request was already decided.', 'warning');
        setApprovingUser(null);
        await fetchRequests();
      } else {
        showToast(err.message || 'Failed to approve account.', 'error');
      }
    } finally {
      setIsApproveSubmitting(false);
    }
  };

  const handleDeclineSubmit = async () => {
    if (!decliningUser || isDeclineSubmitting) return;
    const trimmed = declineReason.trim();
    if (!trimmed || trimmed.length < 1) {
      showToast('A decline reason is required.', 'error');
      return;
    }
    if (trimmed.length > 500) {
      showToast('Reason must not exceed 500 characters.', 'error');
      return;
    }

    setIsDeclineSubmitting(true);
    try {
      await api.post(`/account-requests/${decliningUser.id}/decline`, {
        reason: trimmed
      });
      showToast('Account request has been declined.', 'info');
      setDecliningUser(null);
      setDeclineReason('');
      await fetchRequests();
    } catch (err) {
      if (err.status === 409 || err.message?.includes('already decided')) {
        showToast('This request was already decided.', 'warning');
        setDecliningUser(null);
        await fetchRequests();
      } else {
        showToast(err.message || 'Failed to decline account.', 'error');
      }
    } finally {
      setIsDeclineSubmitting(false);
    }
  };

  return (
    <div style={{
      maxWidth: '1200px',
      margin: '0 auto',
      padding: '24px 16px',
      color: '#f4f4f5'
    }}>
      {/* Header */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: '24px',
        flexWrap: 'wrap',
        gap: '16px'
      }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <h1 style={{ fontSize: '24px', fontWeight: 700, margin: 0, color: '#ffffff' }}>
              Account requests
            </h1>
            <span style={{
              fontSize: '11px',
              padding: '2px 8px',
              borderRadius: '999px',
              backgroundColor: 'rgba(134, 188, 37, 0.15)',
              color: '#86bc25',
              fontWeight: 600,
              border: '1px solid rgba(134, 188, 37, 0.3)'
            }}>
              Access Admin
            </span>
          </div>
          <p style={{ fontSize: '13px', color: '#a1a1aa', marginTop: '4px', margin: 0 }}>
            Review Microsoft sign-in authorization requests and designate enterprise access roles.
          </p>
        </div>

        <button
          onClick={fetchRequests}
          disabled={loading}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            padding: '8px 14px',
            backgroundColor: '#1f1f2e',
            border: '1px solid rgba(255, 255, 255, 0.08)',
            color: '#f4f4f5',
            borderRadius: '6px',
            fontSize: '13px',
            cursor: loading ? 'not-allowed' : 'pointer'
          }}
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          Refresh
        </button>
      </div>

      {/* Tabs: Pending | Approved | Declined */}
      <div style={{
        display: 'flex',
        borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
        marginBottom: '20px',
        gap: '8px'
      }}>
        <button
          onClick={() => setActiveTab('pending')}
          style={{
            padding: '10px 18px',
            backgroundColor: 'transparent',
            border: 'none',
            borderBottom: activeTab === 'pending' ? '2px solid #86bc25' : '2px solid transparent',
            color: activeTab === 'pending' ? '#ffffff' : '#a1a1aa',
            fontWeight: 600,
            fontSize: '14px',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}
        >
          <Clock size={16} color={activeTab === 'pending' ? '#86bc25' : '#a1a1aa'} />
          Pending
        </button>

        <button
          onClick={() => setActiveTab('approved')}
          style={{
            padding: '10px 18px',
            backgroundColor: 'transparent',
            border: 'none',
            borderBottom: activeTab === 'approved' ? '2px solid #86bc25' : '2px solid transparent',
            color: activeTab === 'approved' ? '#ffffff' : '#a1a1aa',
            fontWeight: 600,
            fontSize: '14px',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}
        >
          <CheckCircle2 size={16} color={activeTab === 'approved' ? '#86bc25' : '#a1a1aa'} />
          Approved
        </button>

        <button
          onClick={() => setActiveTab('declined')}
          style={{
            padding: '10px 18px',
            backgroundColor: 'transparent',
            border: 'none',
            borderBottom: activeTab === 'declined' ? '2px solid #ef4444' : '2px solid transparent',
            color: activeTab === 'declined' ? '#ffffff' : '#a1a1aa',
            fontWeight: 600,
            fontSize: '14px',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}
        >
          <XCircle size={16} color={activeTab === 'declined' ? '#ef4444' : '#a1a1aa'} />
          Declined
        </button>
      </div>

      {/* Table / List */}
      <div style={{
        backgroundColor: '#151521',
        borderRadius: '10px',
        border: '1px solid rgba(255, 255, 255, 0.08)',
        overflow: 'hidden'
      }}>
        {loading ? (
          <div style={{ padding: '48px', textAlign: 'center', color: '#a1a1aa' }}>
            <RefreshCw size={24} className="animate-spin" style={{ margin: '0 auto 12px auto' }} />
            Loading account requests...
          </div>
        ) : loadError ? (
          <div role="alert" style={{ padding: '48px', textAlign: 'center', color: '#ef4444' }}>
            {loadError}
          </div>
        ) : requests.length === 0 ? (
          <div style={{ padding: '48px', textAlign: 'center', color: '#71717a' }}>
            No {activeTab} account requests found.
            {activeTab === 'pending' && (
              <div style={{ marginTop: '10px', fontSize: '12px', lineHeight: 1.5 }}>
                New requests appear here after the applicant signs in with the same Microsoft email.
                Previously approved accounts appear under Approved. Active accounts do not create another pending request.
              </div>
            )}
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px' }}>
              <thead>
                <tr style={{
                  borderBottom: '1px solid rgba(255, 255, 255, 0.06)',
                  backgroundColor: 'rgba(255, 255, 255, 0.02)',
                  color: '#a1a1aa'
                }}>
                  <th style={{ padding: '12px 16px', fontWeight: 600 }}>Name</th>
                  <th style={{ padding: '12px 16px', fontWeight: 600 }}>Email</th>
                  {activeTab === 'pending' ? (
                    <>
                      <th style={{ padding: '12px 16px', fontWeight: 600 }}>Requested Role</th>
                      <th style={{ padding: '12px 16px', fontWeight: 600 }}>Note</th>
                      <th style={{ padding: '12px 16px', fontWeight: 600 }}>Requested Time</th>
                      <th style={{ padding: '12px 16px', fontWeight: 600, textAlign: 'right' }}>Actions</th>
                    </>
                  ) : activeTab === 'approved' ? (
                    <>
                      <th style={{ padding: '12px 16px', fontWeight: 600 }}>Requested Role</th>
                      <th style={{ padding: '12px 16px', fontWeight: 600 }}>Current Role</th>
                      <th style={{ padding: '12px 16px', fontWeight: 600 }}>Approved Date</th>
                      <th style={{ padding: '12px 16px', fontWeight: 600 }}>Decided By</th>
                    </>
                  ) : (
                    <>
                      <th style={{ padding: '12px 16px', fontWeight: 600 }}>Decision Date</th>
                      <th style={{ padding: '12px 16px', fontWeight: 600 }}>Decided By</th>
                      <th style={{ padding: '12px 16px', fontWeight: 600 }}>Reason</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {requests.map((req) => (
                  <tr key={req.id} style={{
                    borderBottom: '1px solid rgba(255, 255, 255, 0.04)',
                    transition: 'background-color 0.15s ease'
                  }}>
                    {/* Safe plain text escaping */}
                    <td style={{ padding: '14px 16px', fontWeight: 600, color: '#ffffff' }}>
                      {String(req.name || 'Unnamed')}
                    </td>
                    <td style={{ padding: '14px 16px', color: '#d4d4d8' }}>
                      {String(req.email || '')}
                    </td>

                    {activeTab === 'pending' ? (
                      <>
                        <td style={{ padding: '14px 16px' }}>
                          <span style={{
                            padding: '3px 8px',
                            borderRadius: '4px',
                            fontSize: '11px',
                            fontWeight: 600,
                            backgroundColor: 'rgba(134, 188, 37, 0.15)',
                            color: '#86bc25'
                          }}>
                            {String(ROLE_LABELS[req.requested_role] || req.requested_role || 'Not specified')}
                          </span>
                        </td>
                        <td style={{ padding: '14px 16px', color: '#a1a1aa', maxWidth: '280px', wordBreak: 'break-word' }}>
                          {String(req.request_note || '-')}
                        </td>
                        <td style={{ padding: '14px 16px', color: '#a1a1aa', whiteSpace: 'nowrap' }}>
                          {req.requested_at ? new Date(req.requested_at).toLocaleString() : 'N/A'}
                        </td>
                        <td style={{ padding: '14px 16px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', gap: '8px' }}>
                            <button
                              onClick={() => handleOpenApprove(req)}
                              disabled={isApproveSubmitting || isDeclineSubmitting}
                              style={{
                                padding: '6px 12px',
                                backgroundColor: 'rgba(134, 188, 37, 0.15)',
                                border: '1px solid rgba(134, 188, 37, 0.4)',
                                color: '#86bc25',
                                borderRadius: '6px',
                                fontSize: '12px',
                                fontWeight: 600,
                                cursor: (isApproveSubmitting || isDeclineSubmitting) ? 'not-allowed' : 'pointer',
                                opacity: (isApproveSubmitting || isDeclineSubmitting) ? 0.6 : 1
                              }}
                            >
                              Approve
                            </button>
                            <button
                              onClick={() => handleOpenDecline(req)}
                              disabled={isApproveSubmitting || isDeclineSubmitting}
                              style={{
                                padding: '6px 12px',
                                backgroundColor: 'rgba(239, 68, 68, 0.15)',
                                border: '1px solid rgba(239, 68, 68, 0.4)',
                                color: '#ef4444',
                                borderRadius: '6px',
                                fontSize: '12px',
                                fontWeight: 600,
                                cursor: (isApproveSubmitting || isDeclineSubmitting) ? 'not-allowed' : 'pointer',
                                opacity: (isApproveSubmitting || isDeclineSubmitting) ? 0.6 : 1
                              }}
                            >
                              Decline
                            </button>
                          </div>
                        </td>
                      </>
                    ) : activeTab === 'approved' ? (
                      <>
                        <td style={{ padding: '14px 16px', color: '#d4d4d8' }}>
                          {String(ROLE_LABELS[req.requested_role] || req.requested_role || '-')}
                        </td>
                        <td style={{ padding: '14px 16px', color: '#86bc25', fontWeight: 600 }}>
                          {String(ROLE_LABELS[req.role] || req.role || '-')}
                        </td>
                        <td style={{ padding: '14px 16px', color: '#a1a1aa', whiteSpace: 'nowrap' }}>
                          {req.decided_at ? new Date(req.decided_at).toLocaleString() : 'N/A'}
                        </td>
                        <td style={{ padding: '14px 16px', color: '#d4d4d8' }}>
                          {String(req.decided_by_name || req.decided_by || 'Admin')}
                        </td>
                      </>
                    ) : (
                      <>
                        <td style={{ padding: '14px 16px', color: '#a1a1aa', whiteSpace: 'nowrap' }}>
                          {req.decided_at ? new Date(req.decided_at).toLocaleString() : 'N/A'}
                        </td>
                        <td style={{ padding: '14px 16px', color: '#d4d4d8' }}>
                          {String(req.decided_by_name || req.decided_by || 'Admin')}
                        </td>
                        <td style={{ padding: '14px 16px', color: '#e4e4e7', maxWidth: '350px', wordBreak: 'break-word' }}>
                          {String(req.decision_reason || 'No reason specified')}
                        </td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Approve Modal with Confirmation Step */}
      {approvingUser && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.75)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '16px',
          zIndex: 1000
        }}>
          <div style={{
            backgroundColor: '#151521',
            borderRadius: '12px',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            padding: '28px',
            maxWidth: '460px',
            width: '100%',
            color: '#f4f4f5'
          }}>
            <h2 style={{ fontSize: '18px', fontWeight: 700, marginBottom: '8px', color: '#ffffff' }}>
              Confirm Account Approval
            </h2>
            <p style={{ fontSize: '13px', color: '#a1a1aa', marginBottom: '16px' }}>
              Review and confirm approval for <strong style={{ color: '#ffffff' }}>{approvingUser.name}</strong> ({approvingUser.email}).
            </p>

            <div style={{ marginBottom: '16px' }}>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: '#d4d4d8', marginBottom: '6px' }}>
                Role to Grant
              </label>
              <select
                value={selectedRole}
                onChange={(e) => setSelectedRole(e.target.value)}
                disabled={isApproveSubmitting}
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  backgroundColor: '#0c0c14',
                  border: '1px solid rgba(255, 255, 255, 0.15)',
                  borderRadius: '6px',
                  color: '#ffffff',
                  fontSize: '13px',
                  outline: 'none'
                }}
              >
                {WORK_ROLES.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                onClick={() => setApprovingUser(null)}
                disabled={isApproveSubmitting}
                style={{
                  padding: '9px 16px',
                  backgroundColor: 'transparent',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  color: '#a1a1aa',
                  borderRadius: '6px',
                  fontSize: '13px',
                  cursor: isApproveSubmitting ? 'not-allowed' : 'pointer'
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleApproveSubmit}
                disabled={isApproveSubmitting}
                style={{
                  padding: '9px 18px',
                  backgroundColor: '#86bc25',
                  border: 'none',
                  color: '#000000',
                  fontWeight: 600,
                  borderRadius: '6px',
                  fontSize: '13px',
                  cursor: isApproveSubmitting ? 'not-allowed' : 'pointer',
                  opacity: isApproveSubmitting ? 0.6 : 1
                }}
              >
                {isApproveSubmitting ? 'Approving...' : 'Confirm Approval'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Decline Modal with Required Reason & Counter & Confirmation Step */}
      {decliningUser && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.75)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '16px',
          zIndex: 1000
        }}>
          <div style={{
            backgroundColor: '#151521',
            borderRadius: '12px',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            padding: '28px',
            maxWidth: '460px',
            width: '100%',
            color: '#f4f4f5'
          }}>
            <h2 style={{ fontSize: '18px', fontWeight: 700, marginBottom: '8px', color: '#ffffff' }}>
              Confirm Account Decline
            </h2>
            <p style={{ fontSize: '13px', color: '#a1a1aa', marginBottom: '16px' }}>
              Decline access for <strong style={{ color: '#ffffff' }}>{decliningUser.name}</strong> ({decliningUser.email}).
            </p>

            <div style={{ marginBottom: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                <label style={{ fontSize: '12px', fontWeight: 600, color: '#d4d4d8' }}>
                  Decline Reason (Required, 1-500 characters)
                </label>
                <span style={{ fontSize: '11px', color: declineReason.trim().length > 500 ? '#ef4444' : '#71717a' }}>
                  {declineReason.trim().length}/500
                </span>
              </div>
              <textarea
                value={declineReason}
                onChange={(e) => setDeclineReason(e.target.value.slice(0, 500))}
                maxLength={500}
                rows={4}
                placeholder="State the internal justification for declining this account request..."
                disabled={isDeclineSubmitting}
                style={{
                  width: '100%',
                  padding: '10px 12px',
                  backgroundColor: '#0c0c14',
                  border: '1px solid rgba(255, 255, 255, 0.15)',
                  borderRadius: '6px',
                  color: '#ffffff',
                  fontSize: '13px',
                  lineHeight: '1.5',
                  outline: 'none',
                  resize: 'none'
                }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                type="button"
                onClick={() => setDecliningUser(null)}
                disabled={isDeclineSubmitting}
                style={{
                  padding: '9px 16px',
                  backgroundColor: 'transparent',
                  border: '1px solid rgba(255, 255, 255, 0.12)',
                  color: '#a1a1aa',
                  borderRadius: '6px',
                  fontSize: '13px',
                  cursor: isDeclineSubmitting ? 'not-allowed' : 'pointer'
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeclineSubmit}
                disabled={!declineReason.trim() || isDeclineSubmitting}
                style={{
                  padding: '9px 18px',
                  backgroundColor: '#ef4444',
                  border: 'none',
                  color: '#ffffff',
                  fontWeight: 600,
                  borderRadius: '6px',
                  fontSize: '13px',
                  cursor: (!declineReason.trim() || isDeclineSubmitting) ? 'not-allowed' : 'pointer',
                  opacity: (!declineReason.trim() || isDeclineSubmitting) ? 0.6 : 1
                }}
              >
                {isDeclineSubmitting ? 'Declining...' : 'Confirm Decline'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
