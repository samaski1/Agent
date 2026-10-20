import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowRight, Check, CheckCircle2, Clock3, FileClock, PauseCircle, Plus, RotateCcw, Search, X, XCircle } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import { formatRupees } from '../utils/currency.js';
import { todayInTimezone } from '../utils/workspaceDate.js';
import { PmoError, WorkspaceRequired } from '../components/pmo/PmoUI';
import './ChangeControl.css';

const emptyForm = { projectId: '', title: '', description: '', impactAnalysis: '', costImpact: '0', proposedEndDate: '', reviewDueDate: '' };
const statuses = ['All statuses', 'Pending Review', 'On Hold', 'Approved', 'Rejected'];
const terminal = new Set(['Approved', 'Rejected']);

function dateLabel(value) {
  if (!value) return 'Not set';
  const date = new Date(`${String(value).slice(0, 10)}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? 'Not set' : date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function momentLabel(value, timezone) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('en-IN', { timeZone: timezone, day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function StatusPill({ status }) {
  const tone = status === 'Approved' ? 'approved' : status === 'Rejected' ? 'rejected' : status === 'On Hold' ? 'hold' : 'pending';
  const Icon = status === 'Approved' ? CheckCircle2 : status === 'Rejected' ? XCircle : status === 'On Hold' ? PauseCircle : Clock3;
  return <span className={`change-status ${tone}`}><Icon size={13} />{status || 'Pending Review'}</span>;
}

function DetailField({ label, children }) {
  return <div className="change-detail-field"><span>{label}</span><strong>{children}</strong></div>;
}

export default function ChangeControl() {
  const { state, dispatch } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const workspaceId = state.activeWorkspaceId;
  const timezone = (state.workspaces || []).find(workspace => workspace.id === workspaceId)?.timezone || state.activeWorkspace?.timezone || 'Asia/Kolkata';
  const today = todayInTimezone(timezone);
  const role = String(state.currentUser?.role || '').toLowerCase();
  const userId = state.currentUser?.id;
  const canSubmit = role === 'manager' || role === 'pmo';
  const showFinancialImpact = ['manager', 'pmo', 'leadership'].includes(role);
  const [changes, setChanges] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [queue, setQueue] = useState('all');
  const [status, setStatus] = useState('All statuses');
  const [projectId, setProjectId] = useState('all');
  const [selectedId, setSelectedId] = useState(null);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [decision, setDecision] = useState('');
  const [rationale, setRationale] = useState('');
  const sequence = useRef(0);
  const linkedWorkspaceId = searchParams.get('workspaceId');

  useEffect(() => {
    if (!linkedWorkspaceId || linkedWorkspaceId === workspaceId) return;
    const linkedWorkspace = (state.workspaces || []).find(workspace => workspace.id === linkedWorkspaceId);
    if (linkedWorkspace) void dispatch({ type: 'SET_ACTIVE_WORKSPACE', payload: linkedWorkspace });
  }, [linkedWorkspaceId, workspaceId, state.workspaces, dispatch]);

  const projects = useMemo(() => (state.projects || []).filter(project => project.workspace_id === workspaceId), [state.projects, workspaceId]);
  const projectMap = useMemo(() => new Map(projects.map(project => [project.id, project])), [projects]);
  const userMap = useMemo(() => new Map((state.users || []).map(user => [user.id, user.name])), [state.users]);
  const nameFor = id => id ? userMap.get(id) || 'Workspace member' : 'Not assigned';

  const reload = useCallback(async () => {
    if (!workspaceId) return;
    const request = ++sequence.current;
    setLoading(true);
    try {
      const records = await api.get(`/change-requests?workspaceId=${encodeURIComponent(workspaceId)}`);
      if (request === sequence.current) { setChanges(Array.isArray(records) ? records : []); setError(''); }
    } catch (err) {
      if (request === sequence.current) setError(err.message || 'Change requests could not be loaded.');
    } finally { if (request === sequence.current) setLoading(false); }
  }, [workspaceId]);

  useEffect(() => {
    const requestSequence = sequence;
    setChanges([]); setSelectedId(null); setShowCreate(false); setDecision(''); setNotice(''); setError('');
    void reload();
    const timer = setInterval(() => void reload(), 30000);
    return () => { clearInterval(timer); ++requestSequence.current; };
  }, [reload]);

  useEffect(() => {
    const linkedId = searchParams.get('changeRequestId');
    if (linkedId && changes.some(change => change.id === linkedId)) {
      setSelectedId(linkedId);
      const next = new URLSearchParams(searchParams);
      next.delete('changeRequestId');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, changes, setSearchParams]);

  const selected = changes.find(change => change.id === selectedId);
  const myReviews = changes.filter(change => change.status === 'Pending Review' && change.reviewerId === userId).length;
  const pendingCount = changes.filter(change => change.status === 'Pending Review').length;
  const heldCount = changes.filter(change => change.status === 'On Hold').length;
  const decidedCount = changes.filter(change => terminal.has(change.status)).length;

  const visible = useMemo(() => changes.filter(change => {
    if (queue === 'review' && !(change.status === 'Pending Review' && change.reviewerId === userId)) return false;
    if (queue === 'mine' && change.submittedById !== userId) return false;
    if (status !== 'All statuses' && change.status !== status) return false;
    if (projectId !== 'all' && change.projectId !== projectId) return false;
    const text = `${change.id} ${change.title} ${change.description || ''} ${projectMap.get(change.projectId)?.name || ''}`.toLowerCase();
    return text.includes(search.trim().toLowerCase());
  }).sort((a, b) => {
    const rank = change => change.status === 'Pending Review' && change.reviewerId === userId ? 0 : change.status === 'Pending Review' ? 1 : change.status === 'On Hold' ? 2 : 3;
    return rank(a) - rank(b) || String(b.createdAt || b.raisedDate || '').localeCompare(String(a.createdAt || a.raisedDate || ''));
  }), [changes, queue, status, projectId, projectMap, search, userId]);

  const perform = async (action, success) => {
    setBusy(true); setError(''); setNotice('');
    try {
      await action();
      await reload();
      try { await dispatch({ type: 'REFRESH_PMO_DATA' }); }
      catch (_) { /* The decision is already saved; the next workspace refresh can retry. */ }
      setNotice(success);
      return true;
    } catch (err) { setError(err.message || 'The change request could not be saved.'); return false; }
    finally { setBusy(false); }
  };

  const submit = async event => {
    event.preventDefault();
    const payload = { projectId: form.projectId, title: form.title.trim(), description: form.description.trim(),
      impactAnalysis: form.impactAnalysis.trim(), costImpact: Number(form.costImpact || 0),
      proposedEndDate: form.proposedEndDate || null, reviewDueDate: form.reviewDueDate || null };
    if (await perform(async () => {
      const created = await api.post('/change-requests', payload);
      setSelectedId(created.id);
    }, 'Request submitted to the assigned reviewer.')) { setShowCreate(false); setForm(emptyForm); }
  };

  const decide = async (event, action = decision) => {
    event.preventDefault();
    if (!selected || !action || !rationale.trim()) return;
    const messages = { approve: 'Approval recorded. If more authority is required, the request was routed onward.', reject: 'Request rejected with a recorded reason.', hold: 'Request placed on hold with a recorded reason.', resume: 'Request returned for review.' };
    if (await perform(() => api.post(`/change-requests/${encodeURIComponent(selected.id)}/decision`, { decision: action, rationale: rationale.trim() }), messages[action])) {
      setDecision(''); setRationale('');
    }
  };

  const openRequest = change => {
    setSelectedId(change.id); setDecision(''); setRationale(''); setError('');
    if (searchParams.get('changeRequestId')) {
      const next = new URLSearchParams(searchParams);
      next.delete('changeRequestId');
      setSearchParams(next, { replace: true });
    }
  };

  if (!workspaceId) return <WorkspaceRequired />;
  const canReview = selected?.status === 'Pending Review' && !selected.needsAssignment && selected.reviewerId === userId;
  const canResume = selected?.status === 'On Hold' && !selected.needsAssignment && selected.submittedById === userId;
  const canRestore = selected?.needsAssignment && (role === 'pmo' || (role === 'manager' && projectMap.get(selected.projectId)?.managerId === userId));
  const history = Array.isArray(selected?.reviewHistory) ? selected.reviewHistory : [];

  return <main className="pmo-page change-page">
    <header className="change-header"><div><span className="change-eyebrow">PROJECT GOVERNANCE</span><h1>Change Control</h1><p>Review delivery changes, record the decision, and retain the original project baseline.</p></div>
      <div className="change-header-actions"><button type="button" className="btn" onClick={() => void reload()} disabled={loading || busy}><RotateCcw size={15} /> Refresh</button>{canSubmit && <button type="button" className="btn btn-primary" onClick={() => { setForm(emptyForm); setShowCreate(true); setError(''); }}><Plus size={16} /> New request</button>}</div></header>
    <PmoError error={error} />
    {notice && <div className="change-notice" role="status"><Check size={16} />{notice}<button type="button" aria-label="Dismiss message" onClick={() => setNotice('')}><X size={14} /></button></div>}
    <section className="change-overview" aria-label="Change request summary"><div><span>My reviews</span><strong>{myReviews}</strong><small>Awaiting your decision</small></div><div><span>Pending review</span><strong>{pendingCount}</strong><small>Across this workspace</small></div><div><span>On hold</span><strong>{heldCount}</strong><small>Waiting for more information</small></div><div><span>Decided</span><strong>{decidedCount}</strong><small>Approval history retained</small></div></section>
    <section className="change-register" aria-label="Change request queue"><div className="change-register-top"><div><h2>Review queue</h2><p>Only the assigned reviewer can approve, reject, or hold a request. Further approval is routed when required.</p></div><span>{visible.length} shown</span></div>
      <div className="change-filters"><div className="change-search"><Search size={16} /><input aria-label="Search change requests" placeholder="Search title, project or request ID" value={search} onChange={event => setSearch(event.target.value)} /></div><select aria-label="Filter review queue" value={queue} onChange={event => setQueue(event.target.value)}><option value="all">All requests</option><option value="review">Needs my review</option><option value="mine">Raised by me</option></select><select aria-label="Filter by status" value={status} onChange={event => setStatus(event.target.value)}>{statuses.map(value => <option key={value}>{value}</option>)}</select><select aria-label="Filter by project" value={projectId} onChange={event => setProjectId(event.target.value)}><option value="all">All projects</option>{projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}</select></div>
      {loading && changes.length === 0 && <div className="change-empty" role="status">Loading change requests…</div>}
      {!loading && changes.length === 0 && !error && <div className="change-empty"><FileClock size={23} /><strong>No change requests yet</strong><span>New requests for this workspace will appear here for review.</span>{canSubmit && <button type="button" className="btn btn-primary" onClick={() => setShowCreate(true)}>Create a request</button>}</div>}
      {changes.length > 0 && visible.length === 0 && <div className="change-empty">No requests match these filters.</div>}
      {visible.length > 0 && <div className="change-table-wrap"><table className="change-table"><thead><tr><th>Change request</th><th>Project</th><th>Current reviewer</th><th>Review due</th><th>Status</th><th><span className="sr-only">Details</span></th></tr></thead><tbody>{visible.map(change => {
        const overdue = change.status === 'Pending Review' && change.reviewDueDate && change.reviewDueDate < today;
        return <tr key={change.id} className={change.reviewerId === userId && change.status === 'Pending Review' ? 'is-mine' : ''}><td><button type="button" className="change-row-title" onClick={() => openRequest(change)}>{change.title}</button><small>{change.id} · Raised {dateLabel(change.raisedDate || change.createdAt)}{change.linkedDelayReportId ? ' · Linked date proposal' : ''}</small></td><td>{projectMap.get(change.projectId)?.name || 'Project unavailable'}</td><td>{terminal.has(change.status) ? 'Decision complete' : nameFor(change.reviewerId)}<small>{!terminal.has(change.status) && change.reviewerRole ? `${change.reviewerRole} review` : ''}</small></td><td className={overdue ? 'change-overdue' : ''}>{dateLabel(change.reviewDueDate)}{overdue && <small>Overdue</small>}</td><td><StatusPill status={change.status} /></td><td><button type="button" className="change-row-open" aria-label={`Open ${change.title}`} onClick={() => openRequest(change)}><ArrowRight size={17} /></button></td></tr>;
      })}</tbody></table></div>}
      <div className="change-register-foot">{timezone} workspace dates · Project commitments change only after final approval</div></section>
    {(selected || showCreate) && <div className="change-overlay" onMouseDown={event => { if (event.target === event.currentTarget && !busy) { setSelectedId(null); setShowCreate(false); } }}>
      {showCreate ? <form className="change-drawer" onSubmit={submit} role="dialog" aria-modal="true" aria-label="New change request"><div className="change-drawer-head"><div><span className="change-eyebrow">NEW REQUEST</span><h2>Propose a change</h2><p>The project manager reviews requests raised by others. Your own request goes to another eligible reviewer.</p></div><button type="button" aria-label="Close form" onClick={() => setShowCreate(false)} disabled={busy}><X size={18} /></button></div>
        <div className="change-drawer-body"><PmoError error={error} /><div className="change-callout">Describe the delivery impact clearly. The current plan remains in force until all required approvals finish.</div><div className="change-form-grid"><label className="full">Project<select required value={form.projectId} onChange={event => setForm(previous => ({ ...previous, projectId: event.target.value }))}><option value="">Choose a project</option>{projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label><label className="full">Change title<input required maxLength={200} value={form.title} onChange={event => setForm(previous => ({ ...previous, title: event.target.value }))} placeholder="What needs to change?" /></label><label className="full">Proposal details<textarea required maxLength={4000} value={form.description} onChange={event => setForm(previous => ({ ...previous, description: event.target.value }))} placeholder="Describe the requested scope or schedule change." /></label><label className="full">Impact assessment<textarea required maxLength={4000} value={form.impactAnalysis} onChange={event => setForm(previous => ({ ...previous, impactAnalysis: event.target.value }))} placeholder="Why is it needed? What happens to delivery, tasks and milestones if approved or rejected?" /></label><label>Proposed project end<input type="date" value={form.proposedEndDate} onChange={event => setForm(previous => ({ ...previous, proposedEndDate: event.target.value }))} /></label><label>Review due<input type="date" value={form.reviewDueDate} onChange={event => setForm(previous => ({ ...previous, reviewDueDate: event.target.value }))} /></label><label className="full">Cost impact (₹)<input type="number" step="1" value={form.costImpact} onChange={event => setForm(previous => ({ ...previous, costImpact: event.target.value }))} /><small>Use 0 if there is no change. A negative amount means a saving.</small></label></div></div>
        <div className="change-drawer-foot"><button type="button" className="btn" disabled={busy} onClick={() => setShowCreate(false)}>Cancel</button><button type="submit" className="btn btn-primary" disabled={busy || !form.projectId || !form.title.trim() || !form.description.trim() || !form.impactAnalysis.trim()}>{busy ? 'Submitting…' : 'Submit for review'}</button></div></form>
      : <section className="change-drawer" role="dialog" aria-modal="true" aria-label={`Change request ${selected.title}`}><div className="change-drawer-head"><div><span className="change-eyebrow">{selected.id}</span><h2>{selected.title}</h2><StatusPill status={selected.status} /></div><button type="button" aria-label="Close request" onClick={() => setSelectedId(null)} disabled={busy}><X size={18} /></button></div>
        <div className="change-drawer-body"><PmoError error={error} /><div className="change-detail-grid"><DetailField label="Project">{projectMap.get(selected.projectId)?.name || 'Project unavailable'}</DetailField><DetailField label="Raised by">{nameFor(selected.submittedById)}</DetailField><DetailField label="Raised on">{dateLabel(selected.raisedDate || selected.createdAt)}</DetailField><DetailField label="Review due">{dateLabel(selected.reviewDueDate)}</DetailField><DetailField label="Current reviewer">{terminal.has(selected.status) ? 'Decision complete' : nameFor(selected.reviewerId)}</DetailField><DetailField label="Review stage">{terminal.has(selected.status) ? 'Closed' : `${selected.reviewerRole || selected.authorityLevelRequired || 'Manager'} review`}</DetailField></div>
          {selected.status === 'On Hold' && <div className="change-hold-note"><PauseCircle size={16} /><div><strong>On hold</strong><p>{selected.holdReason || 'The reviewer is waiting for more information.'}</p></div></div>}
          {selected.needsAssignment && <div className="change-routing-note" role="status"><div><strong>Reviewer unavailable</strong><p>Assign an active project manager or PMO reviewer to continue this request.</p></div>{canRestore && <button type="button" className="btn" disabled={busy} onClick={() => void perform(() => api.post(`/change-requests/${encodeURIComponent(selected.id)}/reassign`, {}), 'Review routed to an active project authority.')}>Restore review route</button>}</div>}
          {selected.description && <div className="change-detail-section"><h3>Proposal</h3><p>{selected.description}</p></div>}
          <div className="change-detail-section"><h3>Impact assessment</h3><p>{selected.impactAnalysis || 'No impact assessment recorded.'}</p></div>
          <div className="change-detail-section"><h3>Requested changes</h3><div className="change-impact-list"><div><span>Project end date</span><strong>{selected.proposedEndDate ? dateLabel(selected.proposedEndDate) : 'No change requested'}</strong></div>{showFinancialImpact && <div><span>Cost impact</span><strong>{formatRupees(Number(selected.costImpact || 0))}</strong></div>}{selected.linkedDelayReportId && <div><span>Linked task proposal</span><strong>Date change requiring project approval</strong></div>}{Array.isArray(selected.milestoneChanges) && selected.milestoneChanges.length > 0 && <div><span>Milestones affected</span><strong>{selected.milestoneChanges.length}</strong></div>}</div></div>
          <div className="change-detail-section"><h3>Decision history</h3>{history.length ? <ol className="change-history">{history.map((entry, index) => <li key={`${entry.at || entry.decidedAt || index}-${index}`}><span className="change-history-dot" /><div><strong>{String(entry.type || entry.decision || entry.action || entry.status || 'Reviewed').replaceAll('_', ' ')}</strong><small>{nameFor(entry.byId || entry.actorId || entry.userId || entry.reviewerId)} · {momentLabel(entry.at || entry.decidedAt || entry.timestamp, timezone)}</small>{(entry.rationale || entry.note) && <p>{entry.rationale || entry.note}</p>}</div></li>)}</ol> : <p className="change-history-empty">Submitted for review. The decisions will appear here as they are recorded.</p>}{terminal.has(selected.status) && selected.rationale && history.length === 0 && <p className="change-history-empty">Final decision by {nameFor(selected.finalApproverId)}: {selected.rationale}</p>}</div>
          {canReview && <div className="change-action-panel"><span className="change-eyebrow">YOUR REVIEW</span><h3>Record your decision</h3><p>Approval may route this request to another authority. Delivery changes apply only after final approval.</p><div className="change-action-choices"><button type="button" className={decision === 'approve' ? 'selected' : ''} onClick={() => { setDecision('approve'); setRationale(''); }}><CheckCircle2 size={16} /> Approve</button><button type="button" className={decision === 'hold' ? 'selected' : ''} onClick={() => { setDecision('hold'); setRationale(''); }}><PauseCircle size={16} /> Put on hold</button><button type="button" className={decision === 'reject' ? 'selected' : ''} onClick={() => { setDecision('reject'); setRationale(''); }}><XCircle size={16} /> Reject</button></div>{decision && <form onSubmit={decide}><label>{decision === 'hold' ? 'What information or action is needed?' : 'Decision rationale'}<textarea required maxLength={4000} value={rationale} onChange={event => setRationale(event.target.value)} placeholder="Record the reason and impact of this decision." /></label><div className="change-action-submit"><button type="button" className="btn" onClick={() => { setDecision(''); setRationale(''); }}>Cancel</button><button type="submit" className="btn btn-primary" disabled={busy || !rationale.trim()}>{busy ? 'Saving…' : decision === 'hold' ? 'Place on hold' : decision === 'reject' ? 'Reject request' : 'Record approval'}</button></div></form>}</div>}
          {canResume && <div className="change-action-panel"><span className="change-eyebrow">MORE INFORMATION READY?</span><h3>Return to review</h3><p>Add the requested information, then return the request to the assigned reviewer.</p><form onSubmit={event => void decide(event, 'resume')}><label>Response<textarea required maxLength={4000} value={rationale} onChange={event => setRationale(event.target.value)} placeholder="Explain what has changed or provide the missing details." /></label><button type="submit" className="btn btn-primary" disabled={busy || !rationale.trim()}>{busy ? 'Saving…' : 'Resume review'}</button></form></div>}
        </div><div className="change-drawer-foot"><button type="button" className="btn" onClick={() => setSelectedId(null)}>Close</button></div></section>}
    </div>}
  </main>;
}
