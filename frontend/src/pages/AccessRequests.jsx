import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { 
  UserCheck, 
  Clock, 
  CheckCircle2, 
  XCircle, 
  Search, 
  Filter, 
  Send, 
  Shield, 
  ExternalLink,
  Copy,
  Check,
  AlertTriangle,
  RefreshCw,
  Sparkles,
  ChevronDown
} from 'lucide-react';
import { api } from '../services/api';
import { useToast } from '../components/Toast';

export default function AccessRequests() {
  const { state } = useApp();
  const { currentUser } = state;
  const { showToast } = useToast();

  const [requests, setRequests] = useState([]);
  const [stats, setStats] = useState({ total: 0, pending: 0, approved: 0, rejected: 0 });
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'pending' | 'approved' | 'rejected'

  // Modal / Action state
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [actionType, setActionType] = useState(null); // 'approve' | 'reject' | 'preview_link'
  const [assignedRole, setAssignedRole] = useState('Team Member');
  const [rejectionReason, setRejectionReason] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [actionResult, setActionResult] = useState(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const fetchRequests = async () => {
    setLoading(true);
    try {
      const res = await api.get('/auth/access-requests');
      if (res && res.success) {
        setRequests(res.requests || []);
        if (res.stats) setStats(res.stats);
      }
    } catch (err) {
      console.error('[AccessRequests] Error fetching:', err);
      showToast('Failed to load access requests', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRequests();
  }, []);

  const openApproveModal = (req) => {
    setSelectedRequest(req);
    setAssignedRole(req.roleRequested || 'Team Member');
    setActionType('approve');
    setActionResult(null);
  };

  const openRejectModal = (req) => {
    setSelectedRequest(req);
    setRejectionReason('');
    setActionType('reject');
    setActionResult(null);
  };

  const handleApprove = async () => {
    if (!selectedRequest || isProcessing) return;
    setIsProcessing(true);
    try {
      const res = await api.post(`/auth/access-requests/${selectedRequest.id}/approve`, {
        assignedRole,
        adminName: currentUser?.name || 'PMO Administrator'
      });

      if (res && res.success) {
        showToast(`Access approved for ${selectedRequest.name}!`, 'success');
        setActionResult(res);
        setActionType('preview_link');
        fetchRequests();
      }
    } catch (err) {
      showToast(err.message || 'Failed to approve request', 'error');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReject = async () => {
    if (!selectedRequest || isProcessing) return;
    setIsProcessing(true);
    try {
      const res = await api.post(`/auth/access-requests/${selectedRequest.id}/reject`, {
        rejectionReason
      });

      if (res && res.success) {
        showToast(`Request for ${selectedRequest.name} rejected`, 'info');
        setActionType(null);
        setSelectedRequest(null);
        fetchRequests();
      }
    } catch (err) {
      showToast(err.message || 'Failed to reject request', 'error');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCopyLink = (link) => {
    if (!link) return;
    navigator.clipboard.writeText(link);
    setCopiedLink(true);
    showToast('Setup link copied to clipboard!', 'success');
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const filteredRequests = requests.filter(req => {
    const matchesStatus = statusFilter === 'all' || req.status === statusFilter;
    const q = searchQuery.toLowerCase().trim();
    const matchesSearch = !q || 
      req.name?.toLowerCase().includes(q) || 
      req.email?.toLowerCase().includes(q) || 
      req.roleRequested?.toLowerCase().includes(q) ||
      req.reason?.toLowerCase().includes(q);
    return matchesStatus && matchesSearch;
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Header Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <h1 style={{ fontSize: '18px', fontWeight: 700, letterSpacing: '-0.02em', color: 'var(--text-primary)' }}>
              Access Requests Governance
            </h1>
            <span style={{
              fontSize: '11px',
              fontWeight: 700,
              padding: '2px 8px',
              borderRadius: '6px',
              backgroundColor: 'var(--bg-elevated)',
              color: 'var(--text-primary)',
              border: '1px solid var(--border)'
            }}>
              Admin Security
            </span>
          </div>
          <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', marginTop: '4px' }}>
            Review, approve with role assignments, or decline incoming user workspace access requests.
          </p>
        </div>

        <button 
          onClick={fetchRequests} 
          className="btn btn-secondary"
          style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', padding: '6px 12px' }}
        >
          <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Metrics Row */}
      <div className="grid-4">
        <div className="metric-card">
          <span className="metric-label">Pending Review</span>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-value" style={{ color: 'var(--text-primary)' }}>
              {stats.pending}
            </span>
            <Clock size={20} style={{ color: 'var(--text-primary)' }} />
          </div>
        </div>

        <div className="metric-card">
          <span className="metric-label">Approved & Active</span>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-value" style={{ color: 'var(--text-primary)' }}>
              {stats.approved}
            </span>
            <CheckCircle2 size={20} style={{ color: 'var(--text-primary)' }} />
          </div>
        </div>

        <div className="metric-card">
          <span className="metric-label">Declined Requests</span>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-value" style={{ color: stats.rejected > 0 ? 'var(--text-primary)' : 'var(--text-muted)' }}>
              {stats.rejected}
            </span>
            <XCircle size={20} style={{ color: 'var(--text-primary)' }} />
          </div>
        </div>

        <div className="metric-card">
          <span className="metric-label">Total Submissions</span>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-value">
              {stats.total}
            </span>
            <UserCheck size={20} style={{ color: 'var(--info)' }} />
          </div>
        </div>
      </div>

      {/* Search and Filters */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        {/* Status Filter Tabs */}
        <div style={{ display: 'flex', gap: '4px', backgroundColor: 'var(--bg-elevated)', padding: '3px', borderRadius: '8px', border: '1px solid var(--border)' }}>
          {[
            { id: 'all', label: 'All Requests', count: stats.total },
            { id: 'pending', label: 'Pending', count: stats.pending },
            { id: 'approved', label: 'Approved', count: stats.approved },
            { id: 'rejected', label: 'Declined', count: stats.rejected }
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setStatusFilter(tab.id)}
              style={{
                border: 'none',
                padding: '5px 12px',
                borderRadius: '6px',
                fontSize: '12px',
                fontWeight: statusFilter === tab.id ? 600 : 400,
                backgroundColor: statusFilter === tab.id ? 'var(--bg-surface)' : 'transparent',
                color: statusFilter === tab.id ? 'var(--text-primary)' : 'var(--text-secondary)',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '6px',
                transition: 'all 0.15s ease'
              }}
            >
              <span>{tab.label}</span>
              <span style={{
                fontSize: '10px',
                padding: '1px 5px',
                borderRadius: '4px',
                backgroundColor: statusFilter === tab.id ? 'var(--border)' : 'var(--bg-card)',
                color: 'var(--text-muted)'
              }}>
                {tab.count}
              </span>
            </button>
          ))}
        </div>

        {/* Search Box */}
        <div style={{ position: 'relative' }}>
          <Search size={14} style={{ position: 'absolute', left: '10px', top: '9px', color: 'var(--text-muted)' }} />
          <input
            type="text"
            placeholder="Search by name, email, role..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            style={{
              padding: '6px 12px 6px 32px',
              backgroundColor: 'var(--bg-surface)',
              border: '1px solid var(--border)',
              borderRadius: '6px',
              fontSize: '12px',
              color: 'var(--text-primary)',
              width: '240px',
              outline: 'none'
            }}
          />
        </div>
      </div>

      {/* Requests Table / Cards */}
      <div className="card" style={{ padding: '0', overflow: 'hidden' }}>
        {loading ? (
          <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-secondary)', fontSize: '13px' }}>
            Loading access requests...
          </div>
        ) : filteredRequests.length === 0 ? (
          <div style={{ padding: '48px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px' }}>
            No access requests matching your filter criteria.
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '12.5px' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border)', backgroundColor: 'var(--bg-elevated)' }}>
                  <th style={{ padding: '10px 16px', fontWeight: 600, color: 'var(--text-secondary)' }}>Applicant</th>
                  <th style={{ padding: '10px 16px', fontWeight: 600, color: 'var(--text-secondary)' }}>Role Requested</th>
                  <th style={{ padding: '10px 16px', fontWeight: 600, color: 'var(--text-secondary)' }}>Justification / Reason</th>
                  <th style={{ padding: '10px 16px', fontWeight: 600, color: 'var(--text-secondary)' }}>Submitted</th>
                  <th style={{ padding: '10px 16px', fontWeight: 600, color: 'var(--text-secondary)' }}>Status</th>
                  <th style={{ padding: '10px 16px', fontWeight: 600, color: 'var(--text-secondary)', textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredRequests.map(req => (
                  <tr key={req.id} style={{ borderBottom: '1px solid var(--border)' }}>
                    {/* Applicant */}
                    <td style={{ padding: '12px 16px' }}>
                      <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>{req.name}</div>
                      <div style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>{req.email}</div>
                    </td>

                    {/* Role Requested */}
                    <td style={{ padding: '12px 16px' }}>
                      <span style={{
                        fontSize: '11px',
                        fontWeight: 600,
                        padding: '2px 8px',
                        borderRadius: '4px',
                        backgroundColor: 'var(--bg-elevated)',
                        border: '1px solid var(--border)',
                        color: 'var(--text-secondary)'
                      }}>
                        {req.assignedRole || req.roleRequested}
                      </span>
                    </td>

                    {/* Reason */}
                    <td style={{ padding: '12px 16px', maxWidth: '280px' }}>
                      <div style={{ 
                        color: 'var(--text-secondary)', 
                        fontSize: '12px', 
                        whiteSpace: 'nowrap', 
                        overflow: 'hidden', 
                        textOverflow: 'ellipsis' 
                      }} title={req.reason}>
                        {req.reason || <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>No reason provided</span>}
                      </div>
                    </td>

                    {/* Date */}
                    <td style={{ padding: '12px 16px', color: 'var(--text-muted)', fontSize: '11.5px', whiteSpace: 'nowrap' }}>
                      {new Date(req.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </td>

                    {/* Status Badge */}
                    <td style={{ padding: '12px 16px' }}>
                      {req.status === 'pending' && (
                        <span style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          fontSize: '11px',
                          fontWeight: 600,
                          padding: '2px 8px',
                          borderRadius: '999px',
                          backgroundColor: 'var(--bg-elevated)',
                          color: 'var(--text-primary)',
                          border: '1px solid var(--border)'
                        }}>
                          <Clock size={11} /> Pending Review
                        </span>
                      )}

                      {req.status === 'approved' && (
                        <span style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          fontSize: '11px',
                          fontWeight: 600,
                          padding: '2px 8px',
                          borderRadius: '999px',
                          backgroundColor: 'var(--bg-elevated)',
                          color: 'var(--text-primary)',
                          border: '1px solid var(--border)'
                        }}>
                          <CheckCircle2 size={11} /> {req.activatedAt ? 'Active User' : 'Approved (Pending Setup)'}
                        </span>
                      )}

                      {req.status === 'rejected' && (
                        <span style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          fontSize: '11px',
                          fontWeight: 600,
                          padding: '2px 8px',
                          borderRadius: '999px',
                          backgroundColor: 'var(--bg-elevated)',
                          color: 'var(--text-muted)',
                          border: '1px solid var(--border)'
                        }}>
                          <XCircle size={11} /> Declined
                        </span>
                      )}
                    </td>

                    {/* Actions */}
                    <td style={{ padding: '12px 16px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {req.status === 'pending' ? (
                        <div style={{ display: 'inline-flex', gap: '6px' }}>
                          <button
                            onClick={() => openApproveModal(req)}
                            style={{
                              padding: '4px 10px',
                              borderRadius: '5px',
                              border: 'none',
                              backgroundColor: '#ffffff',
                              color: '#000000',
                              fontSize: '11.5px',
                              fontWeight: 600,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px'
                            }}
                          >
                            <CheckCircle2 size={12} /> Approve
                          </button>
                          <button
                            onClick={() => openRejectModal(req)}
                            style={{
                              padding: '4px 10px',
                              borderRadius: '5px',
                              border: '1px solid var(--border)',
                              backgroundColor: 'transparent',
                              color: 'var(--text-primary)',
                              fontSize: '11.5px',
                              fontWeight: 600,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px'
                            }}
                          >
                            <XCircle size={12} /> Decline
                          </button>
                        </div>
                      ) : req.status === 'approved' ? (
                        <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                          Approved by {req.approvedBy || 'PMO'}
                        </span>
                      ) : (
                        <span style={{ fontSize: '11.5px', color: 'var(--text-muted)' }}>
                          Declined
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── APPROVE MODAL ── */}
      {actionType === 'approve' && selectedRequest && (
        <div style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.65)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          padding: '20px'
        }}>
          <div style={{
            width: '100%',
            maxWidth: '440px',
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            borderRadius: '12px',
            padding: '24px',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px',
            boxShadow: '0 20px 60px rgba(0,0,0,0.4)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <CheckCircle2 size={20} style={{ color: 'var(--text-primary)' }} />
              <h3 style={{ fontSize: '15px', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
                Approve Access Request
              </h3>
            </div>

            <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', margin: 0 }}>
              Approve access for <strong>{selectedRequest.name}</strong> ({selectedRequest.email}). 
              A secure password setup invitation will be automatically dispatched to their email.
            </p>

            {selectedRequest.reason && (
              <div style={{ padding: '10px 12px', backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)', borderRadius: '6px', fontSize: '12px', color: 'var(--text-muted)' }}>
                <strong>Applicant's Note:</strong> {selectedRequest.reason}
              </div>
            )}

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                Assigned Role Permission:
              </label>
              <select
                value={assignedRole}
                onChange={e => setAssignedRole(e.target.value)}
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border)',
                  borderRadius: '6px',
                  color: 'var(--text-primary)',
                  fontSize: '13px',
                  outline: 'none'
                }}
              >
                <option value="Team Member">Team Member (Task Execution & Kanban)</option>
                <option value="Manager">Delivery Manager (Sprint & Milestone Controls)</option>
                <option value="PMO">PMO Lead (Full Portfolio Governance & AI)</option>
                <option value="Leadership">Leadership (Executive Committee & C-Suite)</option>
              </select>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '8px' }}>
              <button
                type="button"
                onClick={() => setActionType(null)}
                className="btn btn-secondary"
                style={{ fontSize: '12px' }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isProcessing}
                onClick={handleApprove}
                style={{
                  padding: '8px 16px',
                  backgroundColor: '#ffffff',
                  color: '#000000',
                  fontWeight: 700,
                  fontSize: '12.5px',
                  borderRadius: '6px',
                  border: 'none',
                  cursor: isProcessing ? 'not-allowed' : 'pointer'
                }}
              >
                {isProcessing ? 'Generating Setup Link...' : 'Confirm & Send Invitation'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── REJECT MODAL ── */}
      {actionType === 'reject' && selectedRequest && (
        <div style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.65)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          padding: '20px'
        }}>
          <div style={{
            width: '100%',
            maxWidth: '440px',
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            borderRadius: '12px',
            padding: '24px',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <XCircle size={20} style={{ color: 'var(--text-primary)' }} />
              <h3 style={{ fontSize: '15px', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
                Decline Access Request
              </h3>
            </div>

            <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', margin: 0 }}>
              Decline access for <strong>{selectedRequest.name}</strong> ({selectedRequest.email}).
            </p>

            <div>
              <label style={{ display: 'block', fontSize: '12px', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '6px' }}>
                Reason for Rejection (Included in notification email):
              </label>
              <textarea
                rows={3}
                placeholder="e.g. Unverified department affiliation, please contact PMO office."
                value={rejectionReason}
                onChange={e => setRejectionReason(e.target.value)}
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border)',
                  borderRadius: '6px',
                  color: 'var(--text-primary)',
                  fontSize: '12.5px',
                  outline: 'none',
                  resize: 'vertical'
                }}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', marginTop: '8px' }}>
              <button
                type="button"
                onClick={() => setActionType(null)}
                className="btn btn-secondary"
                style={{ fontSize: '12px' }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isProcessing}
                onClick={handleReject}
                style={{
                  padding: '8px 16px',
                  backgroundColor: '#27272a',
                  color: '#ffffff',
                  border: '1px solid #3f3f46',
                  fontWeight: 600,
                  fontSize: '12.5px',
                  borderRadius: '6px',
                  cursor: isProcessing ? 'not-allowed' : 'pointer'
                }}
              >
                {isProcessing ? 'Declining...' : 'Decline Request'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── PREVIEW LINK / SUCCESS MODAL ── */}
      {actionType === 'preview_link' && actionResult && (
        <div style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.65)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          padding: '20px'
        }}>
          <div style={{
            width: '100%',
            maxWidth: '500px',
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            borderRadius: '12px',
            padding: '24px',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px',
            boxShadow: '0 20px 60px rgba(0,0,0,0.5)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <CheckCircle2 size={22} style={{ color: 'var(--text-primary)' }} />
              <h3 style={{ fontSize: '16px', fontWeight: 700, margin: 0, color: 'var(--text-primary)' }}>
                Access Approved & Invitation Generated!
              </h3>
            </div>

            <p style={{ fontSize: '13px', color: 'var(--text-secondary)', margin: 0 }}>
              The account invitation with secure one-time password setup token has been prepared.
            </p>

            {actionResult.setupLink && (
              <div>
                <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 600, color: 'var(--text-muted)', marginBottom: '4px', textTransform: 'uppercase' }}>
                  Direct Password Setup Link (Dev & Testing)
                </label>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <input
                    readOnly
                    value={actionResult.setupLink}
                    style={{
                      flex: 1,
                      padding: '8px 10px',
                      backgroundColor: 'var(--bg-elevated)',
                      border: '1px solid var(--border)',
                      borderRadius: '6px',
                      fontSize: '12px',
                      color: 'var(--text-primary)',
                      fontFamily: 'monospace'
                    }}
                  />
                  <button
                    onClick={() => handleCopyLink(actionResult.setupLink)}
                    style={{
                      padding: '8px 12px',
                      backgroundColor: 'var(--bg-elevated)',
                      border: '1px solid var(--border)',
                      borderRadius: '6px',
                      cursor: 'pointer',
                      color: 'var(--text-primary)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      fontSize: '12px'
                    }}
                  >
                    {copiedLink ? <Check size={14} /> : <Copy size={14} />}
                    <span>{copiedLink ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>
            )}

            {actionResult.previewUrl && (
              <div style={{
                padding: '10px 12px',
                borderRadius: '8px',
                backgroundColor: 'var(--bg-elevated)',
                border: '1px solid var(--border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between'
              }}>
                <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                  Open Mailbox Sandbox Preview:
                </span>
                <a
                  href={actionResult.previewUrl}
                  target="_blank"
                  rel="noreferrer"
                  style={{ fontSize: '12px', color: 'var(--text-primary)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px', textDecoration: 'none' }}
                >
                  <span>View Test Email</span>
                  <ExternalLink size={13} />
                </a>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '6px' }}>
              <button
                type="button"
                onClick={() => { setActionType(null); setSelectedRequest(null); }}
                className="btn btn-primary"
                style={{ fontSize: '12.5px', padding: '8px 18px' }}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}