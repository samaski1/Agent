import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertCircle, ArrowRight, CalendarDays, CheckCircle2, Clock3, RefreshCw, Search, ShieldAlert, UserRound, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import { useWorkspaceData, WorkspaceRequired, PmoError } from '../components/pmo/PmoUI';
import { todayInTimezone } from '../utils/workspaceDate.js';
import './Escalations.css';

const dayKey = value => {
  const key = String(value || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return '';
  const parsed = new Date(key + 'T00:00:00Z');
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === key ? key : '';
};

const dayDifference = (from, to) => {
  const start = dayKey(from);
  const end = dayKey(to);
  return start && end ? Math.round((Date.parse(end + 'T00:00:00Z') - Date.parse(start + 'T00:00:00Z')) / 86400000) : null;
};

const dateLabel = value => {
  const key = dayKey(value);
  return key ? new Date(key + 'T12:00:00Z').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }) : 'Not set';
};

const isResolved = item => String(item.status || '').toLowerCase() === 'resolved';
const isOverdue = (item, today) => !isResolved(item) && Boolean(dayKey(item.dueDate)) && dayKey(item.dueDate) < today;

function DueDate({ item, today }) {
  const due = dayKey(item.dueDate);
  if (!due) return <span className="escalation-due muted">No due date</span>;
  if (isResolved(item)) return <span className="escalation-due">Due {dateLabel(due)}</span>;
  const distance = dayDifference(today, due);
  const label = distance < 0 ? Math.abs(distance) + 'd overdue' : distance === 0 ? 'Due today' : 'Due in ' + distance + 'd';
  return <span className={'escalation-due ' + (distance < 0 ? 'overdue' : distance === 0 ? 'today' : '')}><CalendarDays size={13} />{label}<small>{dateLabel(due)}</small></span>;
}

function DetailField({ label, value }) {
  return <div className="escalation-detail-field"><span>{label}</span><strong>{value || 'Not recorded'}</strong></div>;
}

export default function Escalations() {
  const { state, dispatch } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const query = useWorkspaceData('register');
  const [selectedId, setSelectedId] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [search, setSearch] = useState('');
  const [projectId, setProjectId] = useState('all');
  const [status, setStatus] = useState('active');
  const [ownerId, setOwnerId] = useState('all');
  const [priority, setPriority] = useState('all');
  const closeRef = useRef(null);

  useEffect(() => {
    setSelectedId(null);
    setNote('');
    setError('');
    setNotice('');
    setSearch('');
    setProjectId('all');
    setStatus('active');
    setOwnerId('all');
    setPriority('all');
  }, [query.workspaceId]);

  useEffect(() => {
    if (!selectedId) return undefined;
    closeRef.current?.focus();
  }, [selectedId]);

  useEffect(() => {
    if (!selectedId) return undefined;
    const onKeyDown = event => {
      if (event.key === 'Escape' && !busy) setSelectedId(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedId, busy]);

  const data = query.data;
  const linkedWorkspaceId = searchParams.get('workspaceId');
  useEffect(() => {
    if (!linkedWorkspaceId || linkedWorkspaceId === query.workspaceId) return;
    const workspace = (state.workspaces || []).find(item => item.id === linkedWorkspaceId);
    if (workspace) dispatch({ type: 'SET_ACTIVE_WORKSPACE', payload: workspace });
  }, [linkedWorkspaceId, query.workspaceId, state.workspaces, dispatch]);
  useEffect(() => {
    const itemId = searchParams.get('escalationId');
    if (!data || !itemId || !(data.escalations || []).some(item => item.id === itemId)) return;
    setStatus('all');
    setSelectedId(itemId);
    const next = new URLSearchParams(searchParams);
    next.delete('escalationId');
    setSearchParams(next, { replace: true });
  }, [data, searchParams, setSearchParams]);
  const canManage = ['manager', 'pmo'].includes(String(state.currentUser?.role || '').toLowerCase());
  const timezone = data?.timezone || state.activeWorkspace?.timezone || 'Asia/Kolkata';
  const today = data?.asOfDate || todayInTimezone(timezone);
  const escalations = useMemo(() => data?.escalations || [], [data]);
  const projects = useMemo(() => new Map((data?.projects || []).map(project => [project.id, project])), [data]);
  const users = useMemo(() => new Map((data?.users || []).map(user => [user.id, user])), [data]);
  const selected = escalations.find(item => item.id === selectedId);

  const metrics = useMemo(() => ({
    active: escalations.filter(item => !isResolved(item)).length,
    overdue: escalations.filter(item => isOverdue(item, today)).length,
    unassigned: escalations.filter(item => !isResolved(item) && !item.assignedToId).length,
    resolved: escalations.filter(isResolved).length
  }), [escalations, today]);

  const visible = useMemo(() => escalations.filter(item => {
    const ownerName = users.get(item.assignedToId)?.name || '';
    const projectName = projects.get(item.projectId)?.name || '';
    const searchText = (String(item.title || '') + ' ' + String(item.detail || '') + ' ' + ownerName + ' ' + projectName).toLowerCase();
    const statusMatch = status === 'all' || (status === 'active' && !isResolved(item)) ||
      (status === 'overdue' && isOverdue(item, today)) || String(item.status || '').toLowerCase() === status;
    return statusMatch && (projectId === 'all' || item.projectId === projectId) &&
      (ownerId === 'all' || (ownerId === 'unassigned' ? !item.assignedToId : item.assignedToId === ownerId)) &&
      (priority === 'all' || String(item.priority || '').toLowerCase() === priority) &&
      searchText.includes(search.trim().toLowerCase());
  }).sort((a, b) => {
    const urgency = item => isResolved(item) ? 3 : isOverdue(item, today) ? 0 : dayKey(item.dueDate) === today ? 1 : 2;
    const weight = value => ({ critical: 0, high: 1, medium: 2, low: 3 })[String(value || '').toLowerCase()] ?? 4;
    return urgency(a) - urgency(b) || weight(a.priority) - weight(b.priority) ||
      (dayKey(a.dueDate) || '9999-12-31').localeCompare(dayKey(b.dueDate) || '9999-12-31') ||
      String(b.raisedDate || b.createdAt || '').localeCompare(String(a.raisedDate || a.createdAt || ''));
  }), [escalations, users, projects, status, today, projectId, ownerId, priority, search]);

  const open = item => {
    setSelectedId(item.id);
    setError('');
    setNotice('');
    setNote('');
  };

  const perform = async (action, successMessage) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
      setNote('');
      setNotice(successMessage);
      const refreshed = await query.reload();
      if (!refreshed?.success) setError('Saved, but the list could not refresh. Please try Refresh.');
      try { await dispatch({ type: 'REFRESH_PMO_DATA' }); } catch { /* The register refresh above is the source for this page. */ }
    } catch (err) {
      setError(err.message || 'The action could not be saved.');
    } finally {
      setBusy(false);
    }
  };

  if (!query.workspaceId) return <WorkspaceRequired />;

  return <div className="pmo-page escalation-page">
    <header className="escalation-header">
      <div>
        <span className="escalation-eyebrow"><ShieldAlert size={14} /> PROJECT GOVERNANCE</span>
        <h1>Escalations</h1>
        <p>Review urgent delivery concerns, confirm ownership, and record how they were resolved.</p>
      </div>
      <div className="escalation-header-actions">
        <span className="escalation-asof">As of {dateLabel(today)} · {timezone}</span>
        {canManage && <Link className="btn escalation-inbox-link" to="/pmo-actions">PMO follow-up inbox <ArrowRight size={14} /></Link>}
        <button className="btn escalation-refresh" type="button" onClick={() => void query.reload()} disabled={query.loading} aria-label="Refresh escalations"><RefreshCw size={15} className={query.loading ? 'spinning' : ''} /> Refresh</button>
      </div>
    </header>

    <PmoError error={query.error} />
    {notice && <div className="escalation-notice" role="status"><CheckCircle2 size={16} />{notice}<button type="button" onClick={() => setNotice('')} aria-label="Dismiss message"><X size={14} /></button></div>}

    {data ? <>
      <section className="escalation-overview" aria-label="Escalation summary">
        <div className="escalation-stat"><span>Active</span><strong>{metrics.active}</strong><small>Still requiring follow-up</small></div>
        <div className="escalation-stat attention"><span>Overdue</span><strong>{metrics.overdue}</strong><small>Past the working due date</small></div>
        <div className="escalation-stat"><span>Unassigned</span><strong>{metrics.unassigned}</strong><small>Active without an owner</small></div>
        <div className="escalation-stat complete"><span>Resolved</span><strong>{metrics.resolved}</strong><small>Closure evidence recorded</small></div>
      </section>

      <section className="escalation-register" aria-label="Escalation action queue">
        <div className="escalation-register-heading"><div><span className="escalation-eyebrow">ACTION QUEUE</span><h2>Workspace escalations</h2><p>Overdue items appear first, followed by today's deadlines.</p></div><span className="escalation-result-count">{visible.length} of {escalations.length}</span></div>
        <div className="escalation-filters">
          <label className="escalation-search"><Search size={16} /><input aria-label="Search escalations" placeholder="Search title, project, owner or details" value={search} onChange={event => setSearch(event.target.value)} /></label>
          <select aria-label="Filter by status" value={status} onChange={event => setStatus(event.target.value)}><option value="active">Active</option><option value="overdue">Overdue</option><option value="open">Open</option><option value="acknowledged">Acknowledged</option><option value="resolved">Resolved</option><option value="all">All statuses</option></select>
          <select aria-label="Filter by project" value={projectId} onChange={event => setProjectId(event.target.value)}><option value="all">All projects</option>{(data.projects || []).map(project => <option key={project.id} value={project.id}>{project.name}</option>)}</select>
          <select aria-label="Filter by owner" value={ownerId} onChange={event => setOwnerId(event.target.value)}><option value="all">All owners</option><option value="unassigned">Unassigned</option>{(data.users || []).map(user => <option key={user.id} value={user.id}>{user.name}</option>)}</select>
          <select aria-label="Filter by priority" value={priority} onChange={event => setPriority(event.target.value)}><option value="all">All priorities</option><option value="critical">Critical</option><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select>
        </div>

        <div className="escalation-list">
          {visible.map(item => {
            const resolved = isResolved(item);
            const overdue = isOverdue(item, today);
            const age = dayDifference(item.raisedDate || item.createdAt, resolved ? item.resolvedAt || item.updatedAt : today);
            return <article key={item.id} className={'escalation-row ' + (overdue ? 'is-overdue' : '')}>
              <div className="escalation-row-main">
                <div className="escalation-row-kicker"><span>{projects.get(item.projectId)?.name || 'Unknown project'}</span><span aria-hidden="true">·</span><span>{item.level || 'Escalation'}</span></div>
                <button className="escalation-row-title" type="button" onClick={() => open(item)}>{item.title}</button>
                <p>{item.detail || 'No additional detail recorded.'}</p>
                <div className="escalation-row-meta"><span><UserRound size={13} />{users.get(item.assignedToId)?.name || 'Unassigned'}</span><span><Clock3 size={13} />{age == null ? 'Age unknown' : Math.max(0, age) + 'd old'}</span><span className={'escalation-priority ' + String(item.priority || '').toLowerCase()}>{item.priority || 'No priority'}</span></div>
              </div>
              <div className="escalation-row-side"><span className={'escalation-status ' + (resolved ? 'resolved' : String(item.status || '').toLowerCase() === 'acknowledged' ? 'acknowledged' : 'open')}>{resolved ? <CheckCircle2 size={13} /> : <span className="escalation-status-dot" />}{item.status || 'Open'}</span><DueDate item={item} today={today} /><button className="escalation-open" type="button" onClick={() => open(item)} aria-label={'Review ' + item.title}><ArrowRight size={17} /></button></div>
            </article>;
          })}
          {visible.length === 0 && <div className="escalation-empty"><AlertCircle size={22} /><strong>{escalations.length ? 'No matching escalations' : 'No escalations recorded'}</strong><span>{escalations.length ? 'Try another search or filter.' : 'New escalations in this workspace will appear here.'}</span>{escalations.length > 0 && <button type="button" className="btn" onClick={() => { setSearch(''); setStatus('all'); setProjectId('all'); setOwnerId('all'); setPriority('all'); }}>Clear filters</button>}</div>}
        </div>
        <div className="escalation-register-foot">Dates and overdue counts use the workspace calendar day.</div>
      </section>
    </> : <div className="escalation-loading" role="status">Loading escalations…</div>}

    {selected && <div className="escalation-overlay" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setSelectedId(null); }}>
      <aside className="escalation-drawer" role="dialog" aria-modal="true" aria-labelledby="escalation-drawer-title">
        <div className="escalation-drawer-head"><div><span className="escalation-eyebrow">ESCALATION DETAIL</span><h2 id="escalation-drawer-title">{selected.title}</h2><span className="escalation-drawer-project">{projects.get(selected.projectId)?.name || 'Unknown project'}</span></div><button type="button" ref={closeRef} aria-label="Close escalation details" onClick={() => setSelectedId(null)} disabled={busy}><X size={18} /></button></div>
        <div className="escalation-drawer-body">
          {error && <div className="escalation-action-error" role="alert">{error}</div>}
          <div className="escalation-drawer-summary"><span className={'escalation-status ' + (isResolved(selected) ? 'resolved' : String(selected.status || '').toLowerCase() === 'acknowledged' ? 'acknowledged' : 'open')}>{selected.status || 'Open'}</span><span className={'escalation-priority ' + String(selected.priority || '').toLowerCase()}>{selected.priority || 'No priority'} priority</span><DueDate item={selected} today={today} /></div>
          <div className="escalation-detail-grid"><DetailField label="Assigned owner" value={users.get(selected.assignedToId)?.name || 'Unassigned'} /><DetailField label="Raised by" value={users.get(selected.raisedById)?.name} /><DetailField label="Level" value={selected.level} /><DetailField label="Raised" value={dateLabel(selected.raisedDate || selected.createdAt)} /><DetailField label="Due date" value={dateLabel(selected.dueDate)} /><DetailField label="Project" value={projects.get(selected.projectId)?.name} /></div>
          <section className="escalation-detail-section"><h3>What needs attention</h3><p>{selected.detail || 'No additional detail recorded.'}</p></section>
          {isResolved(selected) && <section className="escalation-detail-section escalation-resolution"><h3><CheckCircle2 size={17} /> Resolution evidence</h3><p>{selected.resolutionNote || 'No resolution evidence recorded.'}</p><small>Resolved {dateLabel(selected.resolvedAt)}</small></section>}
          {canManage && !isResolved(selected) && <section className="escalation-action-panel"><span className="escalation-eyebrow">NEXT ACTION</span><h3>Move this escalation forward</h3><p>Acknowledge that it is being handled, or close it with clear resolution evidence.</p>{String(selected.status || '').toLowerCase() === 'open' && <button type="button" className="btn escalation-acknowledge" disabled={busy} onClick={() => void perform(() => api.put('/escalations/' + selected.id, { status: 'Acknowledged' }), 'Escalation acknowledged.')}>Acknowledge escalation</button>}<form onSubmit={event => { event.preventDefault(); if (note.trim()) void perform(() => api.post('/escalations/' + selected.id + '/resolve', { note: note.trim() }), 'Escalation resolved.'); }}><label htmlFor="escalation-resolution-note">Resolution evidence</label><textarea id="escalation-resolution-note" required value={note} onChange={event => setNote(event.target.value)} placeholder="What resolved the escalation? Include the outcome and supporting detail." /><button className="btn btn-primary" type="submit" disabled={busy || !note.trim()}>{busy ? 'Saving…' : 'Record resolution'}</button></form></section>}
        </div>
        <div className="escalation-drawer-foot"><button type="button" className="btn" onClick={() => setSelectedId(null)} disabled={busy}>Close</button></div>
      </aside>
    </div>}
  </div>;
}
