import { useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  HandMetal, Plus, X, Check, Clock, XCircle, Send,
  Loader2, Filter, AlertTriangle, Sparkles,
  FileText, User, Zap, PauseCircle, CheckCircle2, Info
} from 'lucide-react';

export default function ActivityRequests() {
  const { state, dispatch } = useApp();
  const { currentUser, tasks, projects, users, activityRequests = [] } = state;

  // Form state for Team Member submission
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formRelatedTask, setFormRelatedTask] = useState('');
  const [formProject, setFormProject] = useState('');
  const [formEstimate, setFormEstimate] = useState('');
  const [formCategory, setFormCategory] = useState('Bug Fix');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  // Manager review state
  const [filterStatus, setFilterStatus] = useState('All');
  const [rejectingId, setRejectingId] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [processingId, setProcessingId] = useState(null);

  if (!currentUser) return null;

  const isTeamMember = currentUser.role === 'user';
  const isApprover = ['manager', 'pmo'].includes(currentUser.role);
  currentUser.role === 'leadership';

  // Get tasks assigned to the current team member
  const myTasks = tasks.filter(t => t.assigneeId === currentUser.id && t.status !== 'Completed');

  // Filter requests based on role
  const visibleRequests = activityRequests.filter(r => {
    if (isTeamMember) return r.requestedBy === currentUser.id;
    return true; // Managers, PMO, Leadership see all
  });

  const filteredRequests = visibleRequests.filter(r => {
    if (filterStatus === 'All') return true;
    return r.status === filterStatus;
  });

  const pendingCount = visibleRequests.filter(r => r.status === 'Pending').length;
  const approvedCount = visibleRequests.filter(r => r.status === 'Approved').length;
  const idleCount = visibleRequests.filter(r => r.status === 'Idle').length;
  const rejectedCount = visibleRequests.filter(r => r.status === 'Rejected').length;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formTitle.trim() || !formProject) return;

    setIsSubmitting(true);
    setFormError('');
    try {
      const requestId = `ar_${Date.now()}`;
      const relatedTask = tasks.find(t => t.id === formRelatedTask);

      const newRequest = {
        id: requestId,
        title: formTitle.trim(),
        description: formDescription.trim(),
        category: formCategory,
        relatedTaskId: formRelatedTask || null,
        relatedTaskTitle: relatedTask?.title || null,
        projectId: formProject,
        estimatedHours: parseFloat(formEstimate) || 0,
        requestedBy: currentUser.id,
        requestedByName: currentUser.name,
        requestedAt: new Date().toISOString(),
        status: 'Pending',
        reviewedBy: null,
        reviewedByName: null,
        reviewedAt: null,
        rejectReason: null,
        convertedTaskId: null
      };

      const saved = await dispatch({ type: 'ADD_ACTIVITY_REQUEST', payload: newRequest });
      if (!saved?.success) {
        setFormError(saved?.error || 'Unable to submit the request.');
        return;
      }

      // Reset form
      setFormTitle('');
      setFormDescription('');
      setFormRelatedTask('');
      setFormProject('');
      setFormEstimate('');
      setFormCategory('Bug Fix');
      setIsFormOpen(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleApprove = (request) => {
    setProcessingId(request.id);

    setTimeout(() => {
      let finalTaskId = request.convertedTaskId;

      if (request.convertedTaskId) {
        // Task already exists (created via AI Orchestrator or Daily Plan form) — just update its approvalStatus
        dispatch({
          type: 'UPDATE_TASK',
          payload: { id: request.convertedTaskId, approvalStatus: 'Approved' }
        });
      } else {
        // Legacy flow: Create a real task from this request
        finalTaskId = `t_ar_${Date.now()}`;
        const newTask = {
          id: finalTaskId,
          projectId: request.projectId || (projects[0]?.id || 'p1'),
          title: `[Activity] ${request.title}`,
          description: request.description || `Auto-generated from activity request by ${request.requestedByName}`,
          status: 'To Do',
          priority: 'Medium',
          assigneeId: request.requestedBy,
          deadline: new Date(Date.now() + 7 * 86400000).toISOString().substring(0, 10),
          progress: 0,
          tags: [request.category, 'Activity Request'],
          dependsOn: request.relatedTaskId ? [request.relatedTaskId] : [],
          estimatedHours: request.estimatedHours || 2,
          loggedHours: 0,
          approvalStatus: 'Approved'
        };

        dispatch({ type: 'ADD_TASK', payload: newTask });
      }

      // Update the request status
      dispatch({
        type: 'UPDATE_ACTIVITY_REQUEST',
        payload: {
          id: request.id,
          status: 'Approved',
          reviewedBy: currentUser.id,
          reviewedByName: currentUser.name,
          reviewedAt: new Date().toISOString(),
          convertedTaskId: finalTaskId
        }
      });

      // Notify the requester
      dispatch({
        type: 'ADD_NOTIFICATION',
        payload: {
          id: `n_${Date.now()}_approved`,
          type: 'task_update',
          title: 'Activity Request Approved ✅',
          message: `Your activity request "${request.title}" was approved by ${currentUser.name}. It's now a task in your queue.`,
          timestamp: new Date().toISOString(),
          read: false,
          recipientId: request.requestedBy,
          projectId: request.projectId,
          navigateTo: '/daily-plan'
        }
      });

      // Add to daily plan (only for legacy requests without a linked task)
      if (!request.convertedTaskId) {
        dispatch({
          type: 'ADD_PLAN_ITEM',
          payload: {
            id: `pi_${Date.now()}`,
            userId: request.requestedBy,
            title: `[Activity] ${request.title}`,
            priority: 'Medium',
            status: 'To Do'
          }
        });
      }

      dispatch({
        type: 'ADD_AUDIT_LOG',
        payload: {
          actionType: 'ACTIVITY_REQUEST_APPROVED',
          entity: `Activity Request (${request.id})`,
          detail: `${currentUser.name} approved activity request "${request.title}" → Task ${finalTaskId}`,
          ipAddress: '127.0.0.1'
        }
      });

      setProcessingId(null);
    }, 600);
  };

  const handleIdle = (request) => {
    setProcessingId(request.id);

    setTimeout(() => {
      // If a linked task exists, update its approvalStatus to Hold
      if (request.convertedTaskId) {
        dispatch({
          type: 'UPDATE_TASK',
          payload: { id: request.convertedTaskId, approvalStatus: 'Hold' }
        });
      }

      dispatch({
        type: 'UPDATE_ACTIVITY_REQUEST',
        payload: {
          id: request.id,
          status: 'Idle',
          reviewedBy: currentUser.id,
          reviewedByName: currentUser.name,
          reviewedAt: new Date().toISOString()
        }
      });

      dispatch({
        type: 'ADD_NOTIFICATION',
        payload: {
          id: `n_${Date.now()}_idle`,
          type: 'ai_insight',
          title: 'Activity Request Held ⏸️',
          message: `Your activity request "${request.title}" has been placed on hold by ${currentUser.name}. It will be reviewed later.`,
          timestamp: new Date().toISOString(),
          read: false,
          recipientId: request.requestedBy,
          projectId: request.projectId,
          navigateTo: '/activity-requests'
        }
      });

      dispatch({
        type: 'ADD_AUDIT_LOG',
        payload: {
          actionType: 'ACTIVITY_REQUEST_IDLE',
          entity: `Activity Request (${request.id})`,
          detail: `${currentUser.name} marked activity request "${request.title}" as Idle (held for later)`,
          ipAddress: '127.0.0.1'
        }
      });

      setProcessingId(null);
    }, 400);
  };

  const handleReject = (request) => {
    if (!rejectReason.trim()) return;
    setProcessingId(request.id);

    setTimeout(() => {
      // If a linked task exists, update its approvalStatus to Rejected
      if (request.convertedTaskId) {
        dispatch({
          type: 'UPDATE_TASK',
          payload: { id: request.convertedTaskId, approvalStatus: 'Rejected' }
        });
      }

      dispatch({
        type: 'UPDATE_ACTIVITY_REQUEST',
        payload: {
          id: request.id,
          status: 'Rejected',
          reviewedBy: currentUser.id,
          reviewedByName: currentUser.name,
          reviewedAt: new Date().toISOString(),
          rejectReason: rejectReason.trim()
        }
      });

      dispatch({
        type: 'ADD_NOTIFICATION',
        payload: {
          id: `n_${Date.now()}_reject`,
          type: 'escalation',
          title: 'Activity Request Declined ❌',
          message: `Your activity request "${request.title}" was declined by ${currentUser.name}. Reason: ${rejectReason.trim()}`,
          timestamp: new Date().toISOString(),
          read: false,
          recipientId: request.requestedBy,
          projectId: request.projectId,
          navigateTo: '/activity-requests'
        }
      });

      dispatch({
        type: 'ADD_AUDIT_LOG',
        payload: {
          actionType: 'ACTIVITY_REQUEST_REJECTED',
          entity: `Activity Request (${request.id})`,
          detail: `${currentUser.name} rejected activity request "${request.title}". Reason: ${rejectReason.trim()}`,
          ipAddress: '127.0.0.1'
        }
      });

      setRejectingId(null);
      setRejectReason('');
      setProcessingId(null);
    }, 400);
  };

  const getStatusColor = (status) => {
    switch (status) {
      case 'Pending': return { bg: 'var(--bg-elevated)', color: 'var(--text-primary)', border: '1px solid var(--border)' };
      case 'Approved': return { bg: '#27272a', color: '#ffffff', border: '1px solid #3f3f46' };
      case 'Idle': return { bg: 'var(--bg-elevated)', color: 'var(--text-secondary)', border: '1px solid var(--border)' };
      case 'Rejected': return { bg: 'var(--bg-elevated)', color: 'var(--text-muted)', border: '1px solid var(--border)' };
      default: return { bg: 'var(--bg-elevated)', color: 'var(--text-muted)', border: 'var(--border)' };
    }
  };

  const getCategoryIcon = (cat) => {
    switch (cat) {
      case 'Bug Fix': return <AlertTriangle size={12} />;
      case 'Small Enhancement': return <Zap size={12} />;
      case 'Documentation': return <FileText size={12} />;
      case 'Refactor': return <Sparkles size={12} />;
      default: return <Info size={12} />;
    }
  };

  const formatTime = (isoStr) => {
    if (!isoStr) return '';
    const d = new Date(isoStr);
    return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>

      {/* Page Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h1 style={{ fontSize: '18px', fontWeight: 700, letterSpacing: '-0.02em', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <HandMetal size={18} style={{ color: 'var(--text-primary)' }} /> Activity Requests
          </h1>
          <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>
            {isTeamMember
              ? 'Log extra work discovered mid-task — bugs, small fixes, or improvements not originally planned.'
              : 'Review and approve incoming activity requests from team members.'}
          </p>
        </div>

        {isTeamMember && (
          <button className="btn btn-primary" onClick={() => setIsFormOpen(true)} style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Plus size={13} /> Log Activity
          </button>
        )}
      </div>

      {/* Status Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px' }}>
        {[
          { label: 'Pending', count: pendingCount, color: 'var(--text-primary)', icon: Clock },
          { label: 'Approved', count: approvedCount, color: 'var(--text-primary)', icon: CheckCircle2 },
          { label: 'On Hold', count: idleCount, color: 'var(--text-primary)', icon: PauseCircle },
          { label: 'Rejected', count: rejectedCount, color: 'var(--text-primary)', icon: XCircle }
        ].map((stat, idx) => (
          <div
            key={idx}
            onClick={() => setFilterStatus(stat.label === 'On Hold' ? 'Idle' : stat.label)}
            className="card"
            style={{
              padding: '14px 16px',
              cursor: 'pointer',
              border: filterStatus === (stat.label === 'On Hold' ? 'Idle' : stat.label)
                ? `1.5px solid ${stat.color}`
                : '1px solid var(--border)',
              transition: 'all 0.2s ease'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                {stat.label}
              </span>
              <stat.icon size={14} style={{ color: stat.color }} />
            </div>
            <div style={{ fontSize: '22px', fontWeight: 800, color: stat.color, marginTop: '6px', fontFamily: 'var(--font-mono)' }}>
              {stat.count}
            </div>
          </div>
        ))}
      </div>

      {/* Filter Bar */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: '8px',
        padding: '8px 12px', borderRadius: '8px',
        backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border)'
      }}>
        <Filter size={13} style={{ color: 'var(--text-muted)' }} />
        <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600 }}>Filter:</span>
        {['All', 'Pending', 'Approved', 'Idle', 'Rejected'].map(f => (
          <button
            key={f}
            className="btn btn-ghost"
            onClick={() => setFilterStatus(f)}
            style={{
              fontSize: '11px', padding: '3px 10px',
              backgroundColor: filterStatus === f ? 'var(--bg-elevated)' : 'transparent',
              color: filterStatus === f ? 'var(--text-primary)' : 'var(--text-secondary)',
              borderRadius: '5px'
            }}
          >
            {f}
          </button>
        ))}
      </div>

      {/* Requests List */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {filteredRequests.length === 0 ? (
          <div className="card" style={{
            padding: '40px', textAlign: 'center',
            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px'
          }}>
            <HandMetal size={28} style={{ color: 'var(--text-muted)', opacity: 0.4 }} />
            <span style={{ fontSize: '13px', color: 'var(--text-muted)' }}>
              {isTeamMember
                ? 'No activity requests yet. Click "Log Activity" to submit extra work you\'ve discovered.'
                : 'No activity requests matching this filter.'}
            </span>
          </div>
        ) : (
          filteredRequests.map(req => {
            const statusStyle = getStatusColor(req.status);
            users.find(u => u.id === req.requestedBy);
            users.find(u => u.id === req.reviewedBy);
            const project = projects.find(p => p.id === req.projectId);

            return (
              <div
                key={req.id}
                className="card"
                style={{
                  padding: '16px 20px',
                  display: 'flex', flexDirection: 'column', gap: '12px',
                  borderLeft: `3px solid ${statusStyle.color}`,
                  transition: 'all 0.2s ease'
                }}
              >
                {/* Header Row */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {getCategoryIcon(req.category)}
                      <span style={{ fontSize: '14px', fontWeight: 650, color: 'var(--text-primary)' }}>
                        {req.title}
                      </span>
                    </div>
                    {req.description && (
                      <p style={{ fontSize: '11.5px', color: 'var(--text-secondary)', lineHeight: 1.4, marginTop: '2px' }}>
                        {req.description}
                      </p>
                    )}
                  </div>

                  <span style={{
                    fontSize: '10px', fontWeight: 700, padding: '3px 10px', borderRadius: '12px',
                    backgroundColor: statusStyle.bg, color: statusStyle.color,
                    border: `1px solid ${statusStyle.border}`,
                    textTransform: 'uppercase', letterSpacing: '0.04em', flexShrink: 0, marginLeft: '12px'
                  }}>
                    {req.status}
                  </span>
                </div>

                {/* Metadata Row */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px', fontSize: '11px', color: 'var(--text-muted)' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <User size={11} /> {req.requestedByName}
                  </span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <Clock size={11} /> {formatTime(req.requestedAt)}
                  </span>
                  {req.estimatedHours > 0 && (
                    <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                      ⏱ ~{req.estimatedHours}h estimated
                    </span>
                  )}
                  <span className="badge" style={{
                    fontSize: '9px', padding: '2px 6px',
                    backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)'
                  }}>
                    {req.category}
                  </span>
                  {project && (
                    <span className="badge" style={{
                      fontSize: '9px', padding: '2px 6px',
                      backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)',
                      border: '1px solid var(--border)'
                    }}>
                      {project.code}
                    </span>
                  )}
                  {req.relatedTaskTitle && (
                    <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                      🔗 {req.relatedTaskTitle}
                    </span>
                  )}
                </div>

                {/* Review Info (if reviewed) */}
                {req.reviewedByName && (
                  <div style={{
                    fontSize: '10.5px', color: 'var(--text-muted)',
                    padding: '8px 12px', borderRadius: '6px',
                    backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)'
                  }}>
                    <strong>{req.status === 'Approved' ? '✅' : req.status === 'Rejected' ? '❌' : '⏸️'} {req.reviewedByName}</strong>
                    {' '}reviewed on {formatTime(req.reviewedAt)}
                    {req.rejectReason && (
                      <span style={{ display: 'block', marginTop: '4px', color: 'var(--text-primary)' }}>
                        Reason: {req.rejectReason}
                      </span>
                    )}
                    {req.convertedTaskId && (
                      <span style={{ display: 'block', marginTop: '4px', color: 'var(--text-primary)' }}>
                        → Converted to task <strong>{req.convertedTaskId}</strong>
                      </span>
                    )}
                  </div>
                )}

                {/* Manager Action Buttons (for Pending, Idle, and Rejected — allows changing decisions) */}
                {isApprover && req.status !== 'Approved' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', paddingTop: '8px', borderTop: '1px solid var(--border)' }}>
                    {/* Current status indicator when not Pending */}
                    {req.status !== 'Pending' && (
                      <div style={{
                        fontSize: '10px', color: 'var(--text-muted)', fontStyle: 'italic',
                        display: 'flex', alignItems: 'center', gap: '4px', marginBottom: '2px'
                      }}>
                        {req.status === 'Idle' ? <PauseCircle size={11} style={{ color: 'var(--text-secondary)' }} /> : <XCircle size={11} style={{ color: 'var(--text-muted)' }} />}
                        Currently {req.status === 'Idle' ? 'on hold' : 'rejected'} — you can change this decision:
                      </div>
                    )}
                    <div style={{ display: 'flex', gap: '8px' }}>
                      {rejectingId === req.id ? (
                        <div style={{ display: 'flex', gap: '8px', flex: 1, alignItems: 'center' }}>
                          <input
                            type="text"
                            className="form-input"
                            placeholder="Reason for declining..."
                            value={rejectReason}
                            onChange={e => setRejectReason(e.target.value)}
                            style={{ flex: 1, fontSize: '11px', padding: '6px 10px' }}
                            autoFocus
                          />
                          <button
                            className="btn"
                            onClick={() => handleReject(req)}
                            disabled={!rejectReason.trim() || processingId === req.id}
                            style={{
                              fontSize: '11px', padding: '5px 12px',
                              backgroundColor: '#27272a', color: '#ffffff',
                              border: '1px solid #3f3f46',
                              display: 'flex', alignItems: 'center', gap: '4px'
                            }}
                          >
                            {processingId === req.id ? <Loader2 size={11} className="spinner" /> : <Send size={11} />}
                            Confirm
                          </button>
                          <button className="btn btn-ghost" onClick={() => { setRejectingId(null); setRejectReason(''); }} style={{ fontSize: '11px', padding: '5px 10px' }}>
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <>
                          {/* Approve button — always available when not already approved */}
                          <button
                            className="btn"
                            onClick={() => handleApprove(req)}
                            disabled={processingId === req.id}
                            style={{
                              fontSize: '11px', padding: '6px 14px',
                              backgroundColor: '#ffffff', color: '#000000',
                              border: '1px solid #ffffff',
                              display: 'flex', alignItems: 'center', gap: '5px',
                              fontWeight: 600
                            }}
                          >
                            {processingId === req.id ? <Loader2 size={11} className="spinner" /> : <Check size={12} />}
                            Approve
                          </button>

                          {/* Hold button — hide if already on hold */}
                          {req.status !== 'Idle' && (
                            <button
                              className="btn"
                              onClick={() => handleIdle(req)}
                              disabled={processingId === req.id}
                              style={{
                                fontSize: '11px', padding: '6px 14px',
                                backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)',
                                border: '1px solid var(--border)',
                                display: 'flex', alignItems: 'center', gap: '5px'
                              }}
                            >
                              <PauseCircle size={12} /> Hold
                            </button>
                          )}

                          {/* Decline button — hide if already rejected */}
                          {req.status !== 'Rejected' && (
                            <button
                              className="btn"
                              onClick={() => setRejectingId(req.id)}
                              style={{
                                fontSize: '11px', padding: '6px 14px',
                                backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)',
                                border: '1px solid var(--border)',
                                display: 'flex', alignItems: 'center', gap: '5px'
                              }}
                            >
                              <XCircle size={12} /> Decline
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* New Activity Request Modal (Team Member) */}
      {isFormOpen && (
        <div className="modal-overlay" onClick={() => setIsFormOpen(false)}>
          <div className="modal" style={{ width: '500px' }} onClick={e => e.stopPropagation()}>
            <div className="modal-header">
              <span className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <HandMetal size={14} style={{ color: 'var(--text-primary)' }} /> Log Extra Activity
              </span>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => setIsFormOpen(false)}>
                <X size={14} />
              </button>
            </div>

            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', margin: 0, padding: 0, width: '100%' }}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>

                {/* Info banner */}
                <div style={{
                  padding: '10px 14px', borderRadius: '8px',
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border)',
                  fontSize: '11px', color: 'var(--text-secondary)', lineHeight: 1.5,
                  display: 'flex', alignItems: 'flex-start', gap: '8px'
                }}>
                  <Info size={14} style={{ color: 'var(--text-primary)', flexShrink: 0, marginTop: '1px' }} />
                  <span>
                    Use this to log unplanned work you've discovered — a bug, a small fix, or an improvement not in the original scope.
                    Your manager will be notified immediately and can approve it as a real task.
                  </span>
                </div>

                <div className="form-group">
                  <label className="form-label">What did you find? *</label>
                  <input
                    type="text"
                    className="form-input"
                    required
                    placeholder="e.g. Payment gateway timeout handling missing"
                    value={formTitle}
                    onChange={e => setFormTitle(e.target.value)}
                  />
                </div>

                <div className="form-group">
                  <label className="form-label">Description</label>
                  <textarea
                    className="form-textarea"
                    placeholder="Brief details about the issue or extra work needed..."
                    value={formDescription}
                    onChange={e => setFormDescription(e.target.value)}
                    rows={3}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label">Category</label>
                    <select
                      className="form-select"
                      value={formCategory}
                      onChange={e => setFormCategory(e.target.value)}
                    >
                      <option value="Bug Fix">Bug Fix</option>
                      <option value="Small Enhancement">Small Enhancement</option>
                      <option value="Refactor">Refactor</option>
                      <option value="Documentation">Documentation</option>
                      <option value="Technical Debt">Technical Debt</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>

                  <div className="form-group" style={{ margin: 0 }}>
                    <label className="form-label">Estimated Hours</label>
                    <input
                      type="number"
                      className="form-input"
                      placeholder="e.g. 3"
                      min="0.5"
                      step="0.5"
                      value={formEstimate}
                      onChange={e => setFormEstimate(e.target.value)}
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label className="form-label">Project *</label>
                  <select
                    className="form-select"
                    value={formProject}
                    onChange={e => {
                      setFormProject(e.target.value);
                      setFormRelatedTask('');
                    }}
                    required
                  >
                    <option value="">Select project</option>
                    {projects.map(project => <option key={project.id} value={project.id}>{project.code} - {project.name}</option>)}
                  </select>
                </div>

                <div className="form-group">
                  <label className="form-label">Related Task (optional)</label>
                  <select
                    className="form-select"
                    value={formRelatedTask}
                    onChange={e => setFormRelatedTask(e.target.value)}
                  >
                    <option value="">— None —</option>
                    {myTasks.filter(task => task.projectId === formProject).map(t => (
                      <option key={t.id} value={t.id}>
                        {t.title} ({t.status})
                      </option>
                    ))}
                  </select>
                </div>
                {formError && <p role="alert" style={{ color: 'var(--danger)', fontSize: '12px' }}>{formError}</p>}
              </div>

              <div className="modal-footer">
                <button type="button" className="btn btn-ghost" onClick={() => setIsFormOpen(false)}>Cancel</button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={isSubmitting || !formTitle.trim() || !formProject}
                  style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
                >
                  {isSubmitting ? (
                    <Loader2 size={12} className="spinner" style={{ animation: 'spin 1s linear infinite' }} />
                  ) : (
                    <Send size={12} />
                  )}
                  {isSubmitting ? 'Submitting...' : 'Submit Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
