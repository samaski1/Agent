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

const SENDER_CONNECTION_KEY = 'pmo-outlook-sender-connection';
function pendingSenderConnection() {
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(SENDER_CONNECTION_KEY) || 'null');
    return saved?.id && saved?.status === 'pending' && Date.parse(saved.expiresAt) > Date.now() ? saved : null;
  } catch { return null; }
}

function approvalEmailStatus(request) {
  switch (request.emailDeliveryStatus) {
    case 'accepted': return { label: request.emailDeliveryChannel === 'email' ? 'Accepted by Microsoft'
      : request.emailDeliveryChannel === 'smtp' ? 'Accepted by mail server' : 'Accepted by sender', color: '#a4cf65' };
    case 'awaiting_configuration': return { label: 'Waiting for Outlook setup', color: '#fbbf24' };
    case 'queued': return { label: 'Queued', color: '#fbbf24' };
    case 'processing': return { label: 'Sending', color: '#fbbf24' };
    case 'failed': return { label: 'Failed', color: '#f87171' };
    case 'uncertain': return { label: 'Outcome uncertain', color: '#fbbf24' };
    case 'skipped': return { label: 'Not sent', color: '#a1a1aa' };
    default: return { label: 'No email record', color: '#a1a1aa' };
  }
}


export default function AccountRequests() {
  const { state } = useApp();
  const { currentUser } = state;
  const { showToast } = useToast();

  // Guard: In navigation and accessible ONLY to the active access admin
  const isAccessAdmin = currentUser?.is_access_approver === true && 
                        currentUser?.role === 'access_admin' && 
                        currentUser?.status === 'active';

  const [activeTab, setActiveTab] = useState(() => pendingSenderConnection() ? 'approved' : 'pending'); // 'pending' | 'approved' | 'declined' | 'employee-ids'
  const [requests, setRequests] = useState([]);
  const [backfillUsers, setBackfillUsers] = useState([]);
  const [backfillUser, setBackfillUser] = useState(null);
  const [backfillId, setBackfillId] = useState('');
  const [backfillConfirm, setBackfillConfirm] = useState('');
  const [backfillBusy, setBackfillBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [approvalEmailConfigured, setApprovalEmailConfigured] = useState(null);
  const [outlookSender, setOutlookSender] = useState(null);
  const [senderEmail, setSenderEmail] = useState('');
  const [senderAppId, setSenderAppId] = useState('');
  const [senderConnection, setSenderConnection] = useState(pendingSenderConnection);
  const [senderBusy, setSenderBusy] = useState(false);
  const [senderError, setSenderError] = useState('');
  const requestSequence = useRef(0);

  useEffect(() => {
    if (senderConnection?.status === 'pending') window.sessionStorage.setItem(SENDER_CONNECTION_KEY, JSON.stringify(senderConnection));
    else window.sessionStorage.removeItem(SENDER_CONNECTION_KEY);
  }, [senderConnection]);

  // Modal State for Approve
  const [approvingUser, setApprovingUser] = useState(null);
  const [selectedRole, setSelectedRole] = useState('user');
  const [employeeIdConfirmation, setEmployeeIdConfirmation] = useState('');
  const [isApproveSubmitting, setIsApproveSubmitting] = useState(false);
  const [retryingEmailId, setRetryingEmailId] = useState(null);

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
      if (activeTab === 'employee-ids') {
        const res = await api.get('/account-requests/employee-ids');
        if (sequence === requestSequence.current) {
          setBackfillUsers(res.users || []);
          setRequests([]);
        }
        return;
      }
      const res = await api.get(`/account-requests?status=${activeTab}`);
      if (sequence === requestSequence.current && res && res.success) {
        setRequests(res.requests || []);
        setApprovalEmailConfigured(res.approvalEmailConfigured ?? null);
      }
    } catch (err) {
      if (sequence !== requestSequence.current) return;
      setRequests([]);
      setApprovalEmailConfigured(null);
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
    if (!isAccessAdmin || activeTab !== 'approved') return;
    let active = true;
    api.get('/account-requests/outlook-sender')
      .then(result => { if (active) setOutlookSender(result); })
      .catch(() => { if (active) setOutlookSender({ enabled: false, connected: false }); });
    return () => { active = false; };
  }, [isAccessAdmin, activeTab]);

  useEffect(() => {
    if (!senderConnection?.id || senderConnection.status !== 'pending') return;
    let active = true;
    const check = async () => {
      try {
        const result = await api.get(`/account-requests/outlook-sender/connect/${senderConnection.id}`);
        if (!active || result.status === 'pending') return;
        setSenderConnection(current => current?.id === senderConnection.id ? { ...current, ...result } : current);
        if (result.status === 'connected') {
          setOutlookSender(current => ({ ...current, enabled: true, connected: true, sender: result.sender }));
          void fetchRequests();
        }
      } catch (error) {
        if (active) {
          setSenderError(error.message || 'Could not check the Outlook connection.');
          if (error.status === 404) setSenderConnection(current => current?.id === senderConnection.id ? { ...current, status: 'expired' } : current);
        }
      }
    };
    const timer = window.setInterval(check, 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [senderConnection, fetchRequests]);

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
    setEmployeeIdConfirmation('');
  };

  const handleConnectSender = async (event) => {
    event.preventDefault();
    setSenderBusy(true);
    setSenderError('');
    setSenderConnection(null);
    try {
      const result = await api.post('/account-requests/outlook-sender/connect', {
        clientId: senderAppId.trim(), senderEmail: senderEmail.trim()
      });
      setSenderConnection({ ...result, status: 'pending' });
    } catch (error) {
      setSenderError(error.message || 'Could not start Outlook connection.');
    } finally {
      setSenderBusy(false);
    }
  };

  const handleOpenDecline = (user) => {
    setDecliningUser(user);
    setDeclineReason('');
  };

  const handleApproveSubmit = async () => {
    if (!approvingUser || isApproveSubmitting) return;
    if (!approvingUser.requested_employee_id || employeeIdConfirmation !== approvingUser.requested_employee_id) {
      showToast('Verify the HR record and re-enter the submitted employee ID.', 'error');
      return;
    }
    setIsApproveSubmitting(true);
    try {
      const result = await api.post(`/account-requests/${approvingUser.id}/approve`, {
        role: selectedRole,
        employee_id_confirmation: employeeIdConfirmation
      });
      const approvalMessage = `Account approved as ${ROLE_LABELS[selectedRole] || selectedRole}.`;
      showToast(result.emailDelivery === 'queued'
        ? `${approvalMessage} Confirmation email queued for ${approvingUser.email}.`
        : result.emailDelivery === 'awaiting_configuration'
          ? `${approvalMessage} Confirmation email is queued until Outlook or SMTP is configured.`
          : `${approvalMessage} Confirmation email could not be queued.`,
      result.emailDelivery === 'queued' ? 'success' : 'warning');
      setApprovingUser(null);
      await fetchRequests();
    } catch (err) {
      if (err.status === 409 && err.message?.includes('already decided')) {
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

  const handleRejectEmployeeId = async user => {
    if (!window.confirm(`Reject the employee ID submitted by ${user.name}? They can start a new request with the same Microsoft account.`)) return;
    try {
      await api.post(`/account-requests/${user.id}/reject-employee-id`, {});
      showToast('Employee ID rejected. The applicant can submit a new request.', 'success');
      await fetchRequests();
    } catch (error) { showToast(error.message || 'Could not reject this employee ID.', 'error'); }
  };

  const handleBackfill = async event => {
    event.preventDefault();
    if (!backfillUser || backfillBusy) return;
    setBackfillBusy(true);
    try {
      await api.post(`/account-requests/${backfillUser.id}/employee-id`, {
        employee_id: backfillId, employee_id_confirmation: backfillConfirm
      });
      showToast('Employee ID assigned. It cannot be changed.', 'success');
      setBackfillUser(null); setBackfillId(''); setBackfillConfirm('');
      await fetchRequests();
    } catch (error) { showToast(error.message || 'Could not assign employee ID.', 'error'); }
    finally { setBackfillBusy(false); }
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

  const handleRetryEmail = async (request) => {
    if (retryingEmailId) return;
    setRetryingEmailId(request.id);
    try {
      await api.post(`/account-requests/${request.id}/confirmation/retry`, {});
      showToast(`Confirmation email queued again for ${request.email}.`, 'success');
      await fetchRequests();
    } catch (error) {
      showToast(error.message || 'Could not retry the confirmation email.', 'error');
      await fetchRequests();
    } finally {
      setRetryingEmailId(null);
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
        <button type="button" onClick={() => setActiveTab('employee-ids')}
          style={{ padding: '10px 18px', background: 'transparent', border: 0,
            borderBottom: activeTab === 'employee-ids' ? '2px solid #86bc25' : '2px solid transparent',
            color: activeTab === 'employee-ids' ? '#fff' : '#a1a1aa', fontWeight: 600, fontSize: '14px', cursor: 'pointer' }}>
          Employee IDs
        </button>
      </div>

      {activeTab === 'approved' && <section style={{ background: '#151521', border: '1px solid rgba(255,255,255,.09)',
        borderRadius: '10px', padding: '18px 20px', marginBottom: '20px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '8px', alignItems: 'center' }}>
          <div>
            <h2 style={{ color: '#fff', fontSize: '15px', margin: 0 }}>PMO email sender</h2>
            <p style={{ color: '#a1a1aa', fontSize: '12px', margin: '5px 0 0' }}>{outlookSender?.fullDelivery ? 'Connect the Outlook.com address that will send new notifications to their recipients.' : 'Connect the Outlook.com address that will send approval confirmations and task assignments.'}</p>
          </div>
          <span style={{ color: outlookSender?.connected ? '#a4cf65' : '#fbbf24', fontSize: '12px', fontWeight: 700 }}>
            {outlookSender?.connected ? `Connected: ${outlookSender.sender}` : 'Not connected'}
          </span>
        </div>
        {outlookSender?.taskAssignmentsEnabled && <p style={{ color: '#a1a1aa', fontSize: '12px', margin: '10px 0 0' }}>
          Task assignment emails are enabled. They wait for the Outlook connection; a public PMO URL adds a direct task link.
        </p>}
        {outlookSender?.connected && !outlookSender.linkConfigured && <p role="status"
          style={{ color: '#fbbf24', fontSize: '12px', marginBottom: 0 }}>
          {outlookSender.fullDelivery ? 'Sender connected. Local PMO links are omitted from emails to other users.' : 'Sender connected. Approval emails are queued until the server has a public sign-in URL. Task assignment emails can send without a link.'}
        </p>}
        {!outlookSender?.connected && outlookSender?.enabled && <form onSubmit={handleConnectSender}
          style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'end', marginTop: '16px' }}>
          <label style={{ flex: '1 1 220px', color: '#d4d4d8', fontSize: '12px' }}>Outlook.com sender address
            <input type="email" required value={senderEmail} onChange={event => setSenderEmail(event.target.value)}
              placeholder="name@outlook.com" style={{ display: 'block', width: '100%', marginTop: '6px', padding: '10px',
                color: '#fff', background: '#0c0c14', border: '1px solid rgba(255,255,255,.15)', borderRadius: '6px' }} />
          </label>
          <label style={{ flex: '1 1 220px', color: '#d4d4d8', fontSize: '12px' }}>Microsoft application ID
            <input type="text" required value={senderAppId} onChange={event => setSenderAppId(event.target.value)}
              placeholder="Provided by your app administrator" style={{ display: 'block', width: '100%', marginTop: '6px', padding: '10px',
                color: '#fff', background: '#0c0c14', border: '1px solid rgba(255,255,255,.15)', borderRadius: '6px' }} />
          </label>
          <button type="submit" disabled={senderBusy} style={{ padding: '10px 15px', border: 0, borderRadius: '6px',
            color: '#101510', background: '#86bc25', fontWeight: 700, cursor: senderBusy ? 'wait' : 'pointer' }}>
            {senderBusy ? 'Starting...' : 'Connect Outlook'}
          </button>
        </form>}
        {!outlookSender?.connected && !outlookSender?.enabled && <p style={{ color: '#fbbf24', fontSize: '12px', marginBottom: 0 }}>
          Personal Outlook sender setup is not enabled on this server. Approval emails remain queued.
        </p>}
        {senderConnection?.status === 'pending' && <div style={{ marginTop: '14px', padding: '14px', borderRadius: '8px',
          background: '#202632', color: '#fff', fontSize: '13px' }}>
          <div>Sign in to the sender account at <a href={senderConnection.verificationUrl} target="_blank" rel="noopener noreferrer"
            style={{ color: '#a4cf65' }}>{senderConnection.verificationUrl}</a>.</div>
          <div style={{ marginTop: '8px' }}>Enter this code: <strong style={{ letterSpacing: '.12em', fontSize: '17px' }}>{senderConnection.userCode}</strong></div>
          <div style={{ color: '#a1a1aa', marginTop: '7px' }}>Approve the Mail.Send request for this Outlook account. This page will update automatically.</div>
        </div>}
        {senderConnection && senderConnection.status !== 'pending' && senderConnection.status !== 'connected' && <p role="alert"
          style={{ color: '#f87171', fontSize: '12px' }}>{senderConnection.error || 'Connection expired. Start again.'}</p>}
        {senderError && <p role="alert" style={{ color: '#f87171', fontSize: '12px' }}>{senderError}</p>}
      </section>}

      {activeTab === 'employee-ids' && <section style={{ background: '#151521', border: '1px solid rgba(255,255,255,.09)',
        borderRadius: '10px', padding: '20px', marginBottom: '20px' }}>
        <h2 style={{ color: '#fff', fontSize: '17px', margin: '0 0 8px' }}>Employee ID backfill</h2>
        <p style={{ color: '#a1a1aa', fontSize: '13px', margin: '0 0 16px' }}>
          Verify each ID against the HR record before assigning it. An assigned ID cannot be changed.
          Access Admin’s own ID is set through the owner command.
        </p>
        {loadError && <p role="alert" style={{ color: '#ef4444' }}>{loadError}</p>}
        {loading ? <p>Loading accounts…</p> : backfillUsers.length === 0 ? <p style={{ color: '#a1a1aa' }}>No active accounts need an employee ID.</p> : (
          <div style={{ display: 'grid', gap: '8px' }}>
            {backfillUsers.map(user => <div key={user.id} style={{ display: 'flex', justifyContent: 'space-between',
              alignItems: 'center', gap: '12px', padding: '12px', border: '1px solid rgba(255,255,255,.08)', borderRadius: '8px' }}>
              <div><strong>{user.name}</strong>{user.possibleDuplicate && <span style={{ color: '#fbbf24', fontSize: '11px', marginLeft: '8px' }}>Possible duplicate — review manually</span>}
                <div style={{ color: '#a1a1aa', fontSize: '12px' }}>{user.email} · {ROLE_LABELS[user.role] || user.role}</div></div>
              <button type="button" disabled={user.id === currentUser.id}
                onClick={() => { setBackfillUser(user); setBackfillId(''); setBackfillConfirm(''); }}
                style={{ padding: '8px 12px', border: '1px solid #86bc25', borderRadius: '6px',
                  background: 'transparent', color: '#86bc25', cursor: user.id === currentUser.id ? 'not-allowed' : 'pointer' }}>
                {user.id === currentUser.id ? 'Owner command required' : 'Assign ID'}
              </button>
            </div>)}
          </div>
        )}
        {backfillUser && <form onSubmit={handleBackfill} style={{ marginTop: '18px', padding: '16px',
          border: '1px solid rgba(134,188,37,.35)', borderRadius: '8px', display: 'grid', gap: '10px' }}>
          <strong>Assign ID to {backfillUser.name}</strong>
          <label>Official employee ID<input type="text" inputMode="numeric" autoComplete="off" required
            pattern="[0-9]{1,32}" maxLength={32} value={backfillId} onChange={e => setBackfillId(e.target.value)}
            style={{ display: 'block', width: '100%', padding: '9px', marginTop: '5px', background: '#0c0c14', color: '#fff', border: '1px solid #555' }} /></label>
          <label>Confirm employee ID<input type="text" inputMode="numeric" autoComplete="off" required
            pattern="[0-9]{1,32}" maxLength={32} value={backfillConfirm} onChange={e => setBackfillConfirm(e.target.value)}
            style={{ display: 'block', width: '100%', padding: '9px', marginTop: '5px', background: '#0c0c14', color: '#fff', border: '1px solid #555' }} /></label>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <button type="button" onClick={() => setBackfillUser(null)}>Cancel</button>
            <button type="submit" disabled={backfillBusy || backfillId !== backfillConfirm || !/^[0-9]{1,32}$/.test(backfillId)}
              style={{ padding: '9px 15px', background: '#86bc25', border: 0, borderRadius: '5px', fontWeight: 700 }}>
              {backfillBusy ? 'Assigning…' : 'Confirm permanent ID'}
            </button>
          </div>
        </form>}
      </section>}

      {/* Table / List */}
      {activeTab !== 'employee-ids' && (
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
                  {activeTab !== 'declined' && <th style={{ padding: '12px 16px', fontWeight: 600 }}>Employee ID</th>}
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
                      <th style={{ padding: '12px 16px', fontWeight: 600 }}>Confirmation email</th>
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
                    {activeTab !== 'declined' && <td style={{ padding: '14px 16px', color: '#d4d4d8' }}>
                      {activeTab === 'approved' ? (req.employee_id || 'Not assigned')
                        : req.employee_id_claim_status === 'submitted' ? req.requested_employee_id : 'Needs new submission'}
                    </td>}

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
                              disabled={isApproveSubmitting || isDeclineSubmitting || req.employee_id_claim_status !== 'submitted'}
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
                            {req.employee_id_claim_status === 'submitted' && <button type="button"
                              onClick={() => handleRejectEmployeeId(req)} disabled={isApproveSubmitting || isDeclineSubmitting}
                              style={{ padding: '6px 12px', background: 'transparent', color: '#fbbf24',
                                border: '1px solid #fbbf24', borderRadius: '6px', fontSize: '12px', cursor: 'pointer' }}>
                              Reject ID / restart
                            </button>}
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
                        <td style={{ padding: '14px 16px', minWidth: '190px' }}>
                          <span title={req.emailDeliveryStatus === 'accepted'
                            ? 'The sending service accepted the message; inbox delivery is not confirmed.'
                            : req.emailErrorCode || undefined}
                            style={{ color: approvalEmailStatus(req).color, fontWeight: 600, fontSize: '12px' }}>
                            {approvalEmailStatus(req).label}
                          </span>
                          {req.emailAcceptedAt && <div style={{ color: '#a1a1aa', fontSize: '11px', marginTop: '4px' }}>
                            {new Date(req.emailAcceptedAt).toLocaleString()}
                          </div>}
                          {req.emailDeliveryStatus === 'failed' && <button type="button"
                            onClick={() => handleRetryEmail(req)} disabled={Boolean(retryingEmailId)}
                            style={{ display: 'block', marginTop: '6px', padding: 0, color: '#a4cf65',
                              background: 'none', border: 0, cursor: retryingEmailId ? 'not-allowed' : 'pointer',
                              fontSize: '12px', fontWeight: 600 }}>
                            {retryingEmailId === req.id ? 'Retrying...' : 'Retry email'}
                          </button>}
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
      )}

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

            <div style={{ marginBottom: '16px', padding: '12px', border: '1px solid rgba(134,188,37,.35)', borderRadius: '6px' }}>
              <div style={{ color: '#a1a1aa', fontSize: '12px' }}>Submitted employee ID</div>
              <strong>{approvingUser.requested_employee_id || 'Missing'}</strong>
              <p style={{ color: '#a1a1aa', fontSize: '12px' }}>Check this number against the HR record, then re-enter it to confirm.</p>
              <label style={{ display: 'block', fontSize: '12px' }}>Confirm verified employee ID
                <input type="text" inputMode="numeric" autoComplete="off" value={employeeIdConfirmation}
                  onChange={event => setEmployeeIdConfirmation(event.target.value)} maxLength={32}
                  style={{ display: 'block', width: '100%', marginTop: '5px', padding: '9px',
                    background: '#0c0c14', color: '#fff', border: '1px solid #555', boxSizing: 'border-box' }} />
              </label>
            </div>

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

            <p role={approvalEmailConfigured === true ? undefined : 'alert'} style={{
              fontSize: '12px', lineHeight: 1.5, marginBottom: '18px',
              color: approvalEmailConfigured === true ? '#a4cf65' : '#fbbf24'
            }}>
              {approvalEmailConfigured === true
                ? `A confirmation email will be queued for ${approvingUser.email}.`
                : approvalEmailConfigured === false
                  ? 'Email is not configured. Approval will grant access and queue the confirmation until a sender is configured.'
                  : 'Email delivery status is unavailable on this server. Approval may not send a confirmation email.'}
            </p>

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
                disabled={isApproveSubmitting || !approvingUser.requested_employee_id || employeeIdConfirmation !== approvingUser.requested_employee_id}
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
