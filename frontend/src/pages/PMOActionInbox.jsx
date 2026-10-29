import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowUpRight, Bell, CalendarClock, ClipboardList, Search, SlidersHorizontal, UserRound } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import { useWorkspaceData, WorkspaceRequired, PmoError, PmoLoading, Badge, Metric, DateTime } from '../components/pmo/PmoUI';
import './PMOActionInbox.css';

const sourceLabels = { task: 'Task', milestone: 'Milestone', risk: 'Risk', issue: 'Issue', assumption: 'Assumption', change: 'Change request' };
const matchesFollowUp = (action, filter, now) => {
  if (filter === 'All') return true;
  const time = action.nextFollowUpAt ? new Date(action.nextFollowUpAt).getTime() : NaN;
  if (filter === 'Unscheduled') return !Number.isFinite(time);
  if (!Number.isFinite(time)) return false;
  if (filter === 'Due now') return time <= now;
  if (filter === 'Next 24 hours') return time > now && time <= now + 86400000;
  return time > now + 86400000;
};

export default function PMOActionInbox() {
  const location = useLocation();
  const { state, dispatch } = useApp();
  const linkedWorkspaceId = new URLSearchParams(location.search).get('workspaceId');
  const linkedReportId = new URLSearchParams(location.search).get('delayReport');
  const [status, setStatus] = useState('Active');
  const query = useWorkspaceData('actions?status=' + (status === 'Active' ? '' : status));
  const [policy, setPolicy] = useState(null);
  const [severity, setSeverity] = useState('All');
  const [search, setSearch] = useState('');
  const [projectFilter, setProjectFilter] = useState('All');
  const [ownerFilter, setOwnerFilter] = useState('All');
  const [sourceFilter, setSourceFilter] = useState('All');
  const [followUpFilter, setFollowUpFilter] = useState('All');
  const [selected, setSelected] = useState(null);
  const [events, setEvents] = useState([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [delayReports, setDelayReports] = useState([]);
  const [selectedDelay, setSelectedDelay] = useState(null);
  const [delayNote, setDelayNote] = useState('');
  const [delayStatus, setDelayStatus] = useState('Acknowledged');
  const [showClosedDelays, setShowClosedDelays] = useState(false);
  const isUser = state.currentUser?.role === 'user';
  const canManage = ['pmo', 'manager'].includes(state.currentUser?.role);
  const delayReportsEndpoint = query.workspaceId && (isUser
    ? '/task-delay-reports/mine?workspaceId=' + encodeURIComponent(query.workspaceId)
    : '/task-delay-reports/workspaces/' + encodeURIComponent(query.workspaceId));
  useEffect(() => {
    setStatus('Active'); setSeverity('All'); setSearch(''); setProjectFilter('All');
    setOwnerFilter('All'); setSourceFilter('All'); setFollowUpFilter('All');
  }, [query.workspaceId]);
  useEffect(() => {
    if (!linkedWorkspaceId || linkedWorkspaceId === state.activeWorkspaceId) return;
    const workspace = state.workspaces?.find(item => item.id === linkedWorkspaceId);
    if (workspace) dispatch({ type: 'SET_ACTIVE_WORKSPACE', payload: workspace });
  }, [linkedWorkspaceId, state.activeWorkspaceId, state.workspaces, dispatch]);
  useEffect(() => {
    if (!linkedReportId || !delayReports.some(report => report.id === linkedReportId)) return;
    setShowClosedDelays(true);
    const timer = setTimeout(() => document.getElementById('delay-' + linkedReportId)?.scrollIntoView({ block: 'center' }), 100);
    return () => clearTimeout(timer);
  }, [linkedReportId, delayReports]);
  const refreshDelays = async () => {
    if (delayReportsEndpoint) setDelayReports(await api.get(delayReportsEndpoint));
  };
  useEffect(() => {
    let active = true;
    let timer;
    setPolicy(null); setSelected(null); setEvents([]); setDelayReports([]); setError('');
    if (query.workspaceId) api.get(query.base + '/policy').then(data => { if (active) setPolicy(data); }).catch(err => { if (active) setError(err.message); });
    if (delayReportsEndpoint) {
      const load = () => api.get(delayReportsEndpoint)
        .then(data => { if (active) setDelayReports(data); }).catch(err => { if (active) setError(err.message); });
      void load();
      timer = setInterval(load, 30000);
    }
    return () => { active = false; clearInterval(timer); };
  }, [query.base, query.workspaceId, delayReportsEndpoint]);
  const perform = async fn => {
    setBusy(true); setError('');
    try { await fn(); await query.reload(); await refreshDelays(); await dispatch({ type: 'REFRESH_PMO_DATA' }); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  const inspect = async action => {
    setSelected(action); setNote(''); setEvents([]); setError('');
    try { setEvents(await api.get(query.base + '/actions/' + action.id + '/events')); }
    catch (err) { setError(err.message); }
  };
  const respond = verb => perform(async () => {
    const result = await api.post(query.base + '/actions/' + selected.id + '/' + verb, { note, hours: 24 });
    await inspect(result);
  });
  if (!query.workspaceId) return <WorkspaceRequired />;
  const actions = query.data || [];
  const projectsById = new Map(state.projects.map(project => [project.id, project.name]));
  const ownersById = new Map(state.users.map(user => [user.id, user.name]));
  const severityOptions = [...new Set(actions.map(action => action.severity).filter(Boolean).concat(severity === 'All' ? [] : [severity]))].sort((a, b) => ({ Critical: 0, High: 1, Medium: 2, Low: 3 }[a] ?? 4) - ({ Critical: 0, High: 1, Medium: 2, Low: 3 }[b] ?? 4));
  const projectOptions = [...new Set(actions.map(action => action.projectId).filter(Boolean).concat(projectFilter === 'All' ? [] : [projectFilter]))].sort((a, b) => (projectsById.get(a) || a).localeCompare(projectsById.get(b) || b));
  const ownerOptions = [...new Set(actions.map(action => action.ownerId).filter(Boolean).concat(ownerFilter === 'All' || ownerFilter === 'Unassigned' ? [] : [ownerFilter]))].sort((a, b) => (ownersById.get(a) || a).localeCompare(ownersById.get(b) || b));
  const sourceOptions = [...new Set(actions.map(action => action.sourceType).filter(Boolean).concat(sourceFilter === 'All' ? [] : [sourceFilter]))].sort((a, b) => (sourceLabels[a] || a).localeCompare(sourceLabels[b] || b));
  const searchTerm = search.trim().toLocaleLowerCase();
  const now = Date.now();
  const visible = actions.filter(action => {
    if (severity !== 'All' && action.severity !== severity) return false;
    if (projectFilter !== 'All' && action.projectId !== projectFilter) return false;
    if (ownerFilter === 'Unassigned' ? !!action.ownerId : ownerFilter !== 'All' && action.ownerId !== ownerFilter) return false;
    if (sourceFilter !== 'All' && action.sourceType !== sourceFilter) return false;
    if (!matchesFollowUp(action, followUpFilter, now)) return false;
    if (!searchTerm) return true;
    return [action.title, action.nextAction, projectsById.get(action.projectId), ownersById.get(action.ownerId), sourceLabels[action.sourceType]]
      .some(value => String(value || '').toLocaleLowerCase().includes(searchTerm));
  }).sort((a, b) => ({ Critical: 0, High: 1, Medium: 2, Low: 3 }[a.severity] ?? 4) - ({ Critical: 0, High: 1, Medium: 2, Low: 3 }[b.severity] ?? 4));
  const advancedFilterCount = [ownerFilter, sourceFilter, followUpFilter].filter(value => value !== 'All').length;
  const hasFilters = status !== 'Active' || severity !== 'All' || projectFilter !== 'All' || advancedFilterCount > 0 || !!searchTerm;
  const clearFilters = () => { setStatus('Active'); setSeverity('All'); setSearch(''); setProjectFilter('All'); setOwnerFilter('All'); setSourceFilter('All'); setFollowUpFilter('All'); setSelected(null); };
  const shownDelays = delayReports.filter(report => showClosedDelays || ['Open', 'Acknowledged', 'More Info Requested', 'Change Control Pending'].includes(report.status));
  return <div className="pmo-page">
    <div className="pmo-heading"><div><h1>PMO Action Inbox</h1><p>Owners, evidence and follow-ups for {state.activeWorkspace?.name || 'this workspace'}.</p></div><div className="pmo-toolbar"><button className="btn" disabled={busy || query.loading} onClick={query.reload}>Refresh</button>{canManage && <button className="btn btn-primary" disabled={busy} onClick={() => perform(() => api.post(query.base + '/scan', {}))}>Check workspace now</button>}</div></div>
    <PmoError error={error || query.error} /><PmoLoading loading={query.loading} />
    <section className="pmo-card" style={{ marginBottom: 18 }}>
      <div className="pmo-heading"><div><h2>{isUser ? 'My reported task delays' : 'Reported task delays'}</h2><p className="pmo-muted">Owners' explanations and proposed completion dates.</p></div>
        {!isUser && <label style={{ fontSize: 12 }}><input type="checkbox" checked={showClosedDelays} onChange={event => setShowClosedDelays(event.target.checked)} /> Show reviewed</label>}</div>
      {!shownDelays.length && <p className="pmo-muted">No task delay reports in this view.</p>}
      <div className="pmo-list">{shownDelays.map(report => <article key={report.id} id={'delay-' + report.id} className="pmo-card">
        <div className="pmo-heading"><h3>{report.taskTitle || state.tasks.find(task => task.id === report.taskId)?.title || 'Task'}</h3><Badge>{report.status}</Badge></div>
        <p><strong>Reason:</strong> {report.reasonCode} · <strong>Owner:</strong> {state.users.find(user => user.id === report.reporterId)?.name || report.reporterId}</p>
        <p>{report.description}</p>
        <p className="pmo-muted">Original due {report.originalDueDate} · Proposed {report.proposedDate || 'Not known yet'} · Reported <DateTime value={report.createdAt} /></p>
        {report.managerNote && <p><strong>PMO response:</strong> {report.managerNote}</p>}
        {(report.discussion || []).length > 0 && <details><summary>Conversation ({report.discussion.length})</summary>
          <ol>{report.discussion.map((entry, index) => <li key={index}><DateTime value={entry.at} /> · {state.users.find(user => user.id === entry.authorId)?.name || entry.authorId}: {entry.note}</li>)}</ol>
        </details>}
        <div className="pmo-toolbar"><Link to={'/tasks?taskId=' + encodeURIComponent(report.taskId)}>Open task</Link>
          {report.changeRequestId && !isUser && <Link to="/governance">Review in Change Control</Link>}
          {canManage && ['Open', 'Acknowledged', 'More Info Requested'].includes(report.status) && <button type="button" className="btn" onClick={() => { setSelectedDelay(report.id); setDelayNote(''); setDelayStatus('Acknowledged'); }}>Review report</button>}</div>
        {selectedDelay === report.id && <form onSubmit={event => { event.preventDefault(); void perform(async () => { await api.post('/task-delay-reports/' + report.id + '/decision', { status: delayStatus, note: delayNote }); setSelectedDelay(null); }); }}>
          <label>Decision <select value={delayStatus} onChange={event => setDelayStatus(event.target.value)}>
            <option>Acknowledged</option><option>More Info Requested</option>{report.proposedDate && <option>Date Approved</option>}<option>Closed</option>
          </select></label>
          <label>Response <textarea required minLength={5} maxLength={2000} value={delayNote} onChange={event => setDelayNote(event.target.value)} placeholder="Record the decision and next step." /></label>
          <div className="pmo-toolbar"><button type="submit" className="btn btn-primary" disabled={busy || delayNote.trim().length < 5}>Save decision</button><button type="button" className="btn" onClick={() => setSelectedDelay(null)}>Cancel</button></div>
        </form>}
      </article>)}</div>
    </section>
    <div className="pmo-grid"><Metric label="Matching actions" value={visible.length} /><Metric label="Critical" value={visible.filter(a => a.severity === 'Critical').length} /><Metric label="Escalated" value={visible.filter(a => a.escalatedAt && a.status !== 'Resolved').length} /><Metric label="Awaiting response" value={visible.filter(a => a.status === 'Open').length} /></div>
    {policy && <details className="pmo-card pmo-no-print"><summary>Follow-up policy · {policy.enabled ? 'Running' : 'Paused'} · Last checked <DateTime value={policy.lastScannedAt} /></summary><p className="pmo-muted">The backend checks every minute while it is running. Actions close automatically when their source condition clears. A saved response postpones the next follow-up for 24 hours.</p>{canManage && <form onSubmit={e => { e.preventDefault(); void perform(async () => setPolicy(await api.put(query.base + '/policy', policy))); }}><div className="pmo-fields">{[['reminderHours', 'Reminder interval (hours)'], ['escalationHours', 'Escalate after (hours)'], ['staleDays', 'Missing update threshold (days)'], ['milestoneLeadDays', 'Milestone warning (days)']].map(([key, label]) => <label key={key}>{label}<input type="number" min="1" required value={policy[key]} onChange={e => setPolicy({ ...policy, [key]: Number(e.target.value) })} /></label>)}<label>Timezone<input value={policy.timezone} required onChange={e => setPolicy({ ...policy, timezone: e.target.value })} /></label><label>Automation<select value={String(policy.enabled)} onChange={e => setPolicy({ ...policy, enabled: e.target.value === 'true' })}><option value="true">Running</option><option value="false">Paused</option></select></label><label>Automatic escalation<select value={String(policy.autoEscalate)} onChange={e => setPolicy({ ...policy, autoEscalate: e.target.value === 'true' })}><option value="true">Enabled</option><option value="false">Reminders only</option></select></label></div><button className="btn" disabled={busy}>Save policy</button></form>}</details>}
    <section className="pmo-action-filters" aria-label="Filter follow-up actions">
      <div className="pmo-action-filter-main">
        <label className="pmo-action-filter-search"><span>Search actions</span><div><Search size={16} aria-hidden="true" /><input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Title, next step, owner or project" /></div></label>
        <label>Status<select value={status} onChange={event => { setStatus(event.target.value); setSelected(null); }}>{['Active', 'All', 'Open', 'Acknowledged', 'Snoozed', 'Resolved'].map(value => <option key={value} value={value}>{value === 'All' ? 'All statuses' : value}</option>)}</select></label>
        <label>Priority<select value={severity} onChange={event => setSeverity(event.target.value)}><option value="All">All priorities</option>{severityOptions.map(value => <option key={value} value={value}>{value}</option>)}</select></label>
        <label>Project<select value={projectFilter} onChange={event => setProjectFilter(event.target.value)}><option value="All">All projects</option>{projectOptions.map(id => <option key={id} value={id}>{projectsById.get(id) || id}</option>)}</select></label>
      </div>
      <div className="pmo-action-filter-bottom">
        <details className="pmo-action-filter-extra"><summary><SlidersHorizontal size={15} aria-hidden="true" /> More filters {advancedFilterCount > 0 && <span>{advancedFilterCount}</span>}</summary><div className="pmo-action-filter-extra-fields">
          <label>Owner<select value={ownerFilter} onChange={event => setOwnerFilter(event.target.value)}><option value="All">All owners</option><option value="Unassigned">No owner</option>{ownerOptions.map(id => <option key={id} value={id}>{ownersById.get(id) || id}</option>)}</select></label>
          <label>Source<select value={sourceFilter} onChange={event => setSourceFilter(event.target.value)}><option value="All">All sources</option>{sourceOptions.map(value => <option key={value} value={value}>{sourceLabels[value] || value}</option>)}</select></label>
          <label>Follow-up<select value={followUpFilter} onChange={event => setFollowUpFilter(event.target.value)}>{['All', 'Due now', 'Next 24 hours', 'Later', 'Unscheduled'].map(value => <option key={value} value={value}>{value === 'All' ? 'Any time' : value}</option>)}</select></label>
        </div></details>
        <div className="pmo-action-filter-result"><span>{visible.length} of {actions.length} actions</span>{hasFilters && <button type="button" onClick={clearFilters}>Clear filters</button>}{!isUser && <Link to="/planning">Schedule &amp; capacity <ArrowUpRight size={14} aria-hidden="true" /></Link>}</div>
      </div>
    </section>
    {visible.length === 0 && !query.loading && <div className="pmo-empty">{actions.length ? 'No actions match these filters.' : 'No actions in this status. New exceptions appear after the next workspace check.'}{hasFilters && <button className="btn" type="button" onClick={clearFilters}>Clear filters</button>}</div>}
    {visible.length > 0 && <section className="pmo-action-section" aria-label="Follow-up actions">
      <div className="pmo-action-section-heading"><div><h2>Follow-up actions <span>{visible.length}</span></h2><p>Review the next step, owner and response history for each exception.</p></div></div>
      <div className="pmo-action-list">{visible.map(action => <article key={action.id} className={'pmo-card pmo-action-card pmo-action-card-' + String(action.severity || '').toLowerCase()}>
        <div className="pmo-action-main">
          <div className="pmo-action-title-row"><h3>{action.title}</h3><div className="pmo-action-badges"><Badge>{action.severity}</Badge><Badge>{action.status}</Badge></div></div>
          <p className="pmo-action-next">{action.nextAction}</p>
          <div className="pmo-action-meta">
            <span><UserRound size={14} aria-hidden="true" /> {state.users.find(u => u.id === action.ownerId)?.name || 'No active owner'}</span>
            <span><CalendarClock size={14} aria-hidden="true" /> Follow-up <DateTime value={action.nextFollowUpAt} /></span>
            <span><Bell size={14} aria-hidden="true" /> {action.reminderCount} {action.reminderCount === 1 ? 'reminder' : 'reminders'}</span>
          </div>
        </div>
        <div className="pmo-action-footer"><button type="button" className="btn pmo-action-evidence-button" aria-expanded={selected?.id === action.id} onClick={() => selected?.id === action.id ? setSelected(null) : void inspect(action)}><ClipboardList size={15} aria-hidden="true" /> Evidence &amp; history</button><Link className="pmo-action-source-link" to={isUser ? '/projects/' + action.projectId : action.sourceType === 'change' ? '/governance' : action.sourceType === 'risk' || action.sourceType === 'issue' || action.sourceType === 'assumption' ? '/raid' : '/projects/' + action.projectId}>{isUser ? 'Open project' : 'View source'} <ArrowUpRight size={15} aria-hidden="true" /></Link></div>
        {selected?.id === action.id && <div className="pmo-action-details"><h4>Evidence and response history</h4><dl className="pmo-evidence">{Object.entries(action.evidence || {}).map(([key, value]) => <React.Fragment key={key}><dt>{key}</dt><dd>{value == null ? 'Not recorded' : typeof value === 'object' ? JSON.stringify(value) : String(value)}</dd></React.Fragment>)}</dl><ol className="pmo-events">{events.map(event => <li key={event.id}><DateTime value={event.occurredAt} /> · <strong>{event.type}</strong> · {event.note}</li>)}</ol>{action.status !== 'Resolved' && state.currentUser?.role !== 'leadership' && <><label>Response or reason for postponing<textarea value={note} onChange={e => setNote(e.target.value)} placeholder="What will you do, and by when?" maxLength={4000} /></label><div className="pmo-toolbar"><button className="btn btn-primary" disabled={busy || !note.trim()} onClick={() => respond('respond')}>Save response</button><button className="btn" disabled={busy || !note.trim()} onClick={() => respond('snooze')}>Postpone 24 hours</button></div></>}</div>}
      </article>)}</div>
    </section>}
  </div>;
}
