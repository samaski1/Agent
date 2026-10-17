import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import { useWorkspaceData, WorkspaceRequired, PmoError, PmoLoading, Badge, Metric, DateTime } from '../components/pmo/PmoUI';

export default function PMOActionInbox() {
  const location = useLocation();
  const { state, dispatch } = useApp();
  const linkedWorkspaceId = new URLSearchParams(location.search).get('workspaceId');
  const linkedReportId = new URLSearchParams(location.search).get('delayReport');
  const [status, setStatus] = useState('Active');
  const query = useWorkspaceData('actions?status=' + (status === 'Active' ? '' : status));
  const [policy, setPolicy] = useState(null);
  const [severity, setSeverity] = useState('All');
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
  const canManage = ['pmo', 'manager'].includes(state.currentUser?.role);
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
    if (query.workspaceId) setDelayReports(await api.get('/task-delay-reports/workspaces/' + encodeURIComponent(query.workspaceId)));
  };
  useEffect(() => {
    let active = true;
    let timer;
    setPolicy(null); setSelected(null); setEvents([]); setError('');
    if (query.workspaceId) api.get(query.base + '/policy').then(data => { if (active) setPolicy(data); }).catch(err => { if (active) setError(err.message); });
    if (query.workspaceId) {
      const load = () => api.get('/task-delay-reports/workspaces/' + encodeURIComponent(query.workspaceId))
        .then(data => { if (active) setDelayReports(data); }).catch(err => { if (active) setError(err.message); });
      void load();
      timer = setInterval(load, 30000);
    } else setDelayReports([]);
    return () => { active = false; clearInterval(timer); };
  }, [query.base, query.workspaceId]);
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
  const visible = actions.filter(a => severity === 'All' || a.severity === severity).sort((a, b) => ({ Critical: 0, High: 1, Medium: 2, Low: 3 }[a.severity] ?? 4) - ({ Critical: 0, High: 1, Medium: 2, Low: 3 }[b.severity] ?? 4));
  const shownDelays = delayReports.filter(report => showClosedDelays || ['Open', 'Acknowledged', 'More Info Requested', 'Change Control Pending'].includes(report.status));
  return <div className="pmo-page">
    <div className="pmo-heading"><div><h1>PMO Action Inbox</h1><p>Owners, evidence and follow-ups for {state.activeWorkspace?.name || 'this workspace'}.</p></div><div className="pmo-toolbar"><button className="btn" disabled={busy || query.loading} onClick={query.reload}>Refresh</button>{canManage && <button className="btn btn-primary" disabled={busy} onClick={() => perform(() => api.post(query.base + '/scan', {}))}>Check workspace now</button>}</div></div>
    <PmoError error={error || query.error} /><PmoLoading loading={query.loading} />
    <section className="pmo-card" style={{ marginBottom: 18 }}>
      <div className="pmo-heading"><div><h2>Reported task delays</h2><p className="pmo-muted">Owners' explanations and proposed completion dates.</p></div>
        <label style={{ fontSize: 12 }}><input type="checkbox" checked={showClosedDelays} onChange={event => setShowClosedDelays(event.target.checked)} /> Show reviewed</label></div>
      {!shownDelays.length && <p className="pmo-muted">No task delay reports in this view.</p>}
      <div className="pmo-list">{shownDelays.map(report => <article key={report.id} id={'delay-' + report.id} className="pmo-card">
        <div className="pmo-heading"><h3>{report.taskTitle}</h3><Badge>{report.status}</Badge></div>
        <p><strong>Reason:</strong> {report.reasonCode} · <strong>Owner:</strong> {state.users.find(user => user.id === report.reporterId)?.name || report.reporterId}</p>
        <p>{report.description}</p>
        <p className="pmo-muted">Original due {report.originalDueDate} · Proposed {report.proposedDate || 'Not known yet'} · Reported <DateTime value={report.createdAt} /></p>
        {report.managerNote && <p><strong>PMO response:</strong> {report.managerNote}</p>}
        {(report.discussion || []).length > 0 && <details><summary>Conversation ({report.discussion.length})</summary>
          <ol>{report.discussion.map((entry, index) => <li key={index}><DateTime value={entry.at} /> · {state.users.find(user => user.id === entry.authorId)?.name || entry.authorId}: {entry.note}</li>)}</ol>
        </details>}
        <div className="pmo-toolbar"><Link to={'/tasks?taskId=' + encodeURIComponent(report.taskId)}>Open task</Link>
          {report.changeRequestId && <Link to="/governance">Review in Change Control</Link>}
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
    <div className="pmo-grid"><Metric label="Actions in this view" value={actions.length} /><Metric label="Critical" value={actions.filter(a => a.severity === 'Critical').length} /><Metric label="Escalated" value={actions.filter(a => a.escalatedAt && a.status !== 'Resolved').length} /><Metric label="Awaiting response" value={actions.filter(a => a.status === 'Open').length} /></div>
    {policy && <details className="pmo-card pmo-no-print"><summary>Follow-up policy · {policy.enabled ? 'Running' : 'Paused'} · Last checked <DateTime value={policy.lastScannedAt} /></summary><p className="pmo-muted">The backend checks every minute while it is running. Actions close automatically when their source condition clears. A saved response postpones the next follow-up for 24 hours.</p>{canManage && <form onSubmit={e => { e.preventDefault(); void perform(async () => setPolicy(await api.put(query.base + '/policy', policy))); }}><div className="pmo-fields">{[['reminderHours', 'Reminder interval (hours)'], ['escalationHours', 'Escalate after (hours)'], ['staleDays', 'Missing update threshold (days)'], ['milestoneLeadDays', 'Milestone warning (days)']].map(([key, label]) => <label key={key}>{label}<input type="number" min="1" required value={policy[key]} onChange={e => setPolicy({ ...policy, [key]: Number(e.target.value) })} /></label>)}<label>Timezone<input value={policy.timezone} required onChange={e => setPolicy({ ...policy, timezone: e.target.value })} /></label><label>Automation<select value={String(policy.enabled)} onChange={e => setPolicy({ ...policy, enabled: e.target.value === 'true' })}><option value="true">Running</option><option value="false">Paused</option></select></label><label>Automatic escalation<select value={String(policy.autoEscalate)} onChange={e => setPolicy({ ...policy, autoEscalate: e.target.value === 'true' })}><option value="true">Enabled</option><option value="false">Reminders only</option></select></label></div><button className="btn" disabled={busy}>Save policy</button></form>}</details>}
    <div className="pmo-toolbar"><label>Status <select value={status} onChange={e => { setStatus(e.target.value); setSelected(null); }} >{['Active', 'All', 'Open', 'Acknowledged', 'Snoozed', 'Resolved'].map(value => <option key={value}>{value}</option>)}</select></label><label>Severity <select value={severity} onChange={e => setSeverity(e.target.value)}>{['All', 'Critical', 'High', 'Medium', 'Low'].map(value => <option key={value}>{value}</option>)}</select></label><Link to="/planning">Review schedule and capacity</Link></div>
    {visible.length === 0 && !query.loading && <div className="pmo-empty">No matching actions. New exceptions appear after the next workspace check.</div>}
    <div className="pmo-list">{visible.map(action => <article key={action.id} className="pmo-card"><div className="pmo-heading"><h3>{action.title}</h3><div className="pmo-toolbar"><Badge>{action.severity}</Badge><Badge>{action.status}</Badge></div></div><p>{action.nextAction}</p><p className="pmo-muted">Owner: {state.users.find(u => u.id === action.ownerId)?.name || 'No active owner'} · Next follow-up: <DateTime value={action.nextFollowUpAt} /> · {action.reminderCount} reminders</p><div className="pmo-toolbar"><button className="btn" onClick={() => void inspect(action)}>Evidence and response history</button><Link to={action.sourceType === 'change' ? '/governance' : action.sourceType === 'risk' || action.sourceType === 'issue' || action.sourceType === 'assumption' ? '/raid' : '/projects/' + action.projectId}>Open source project</Link></div>
      {selected?.id === action.id && <div style={{ marginTop: 16 }}><dl className="pmo-evidence">{Object.entries(action.evidence || {}).map(([key, value]) => <React.Fragment key={key}><dt>{key}</dt><dd>{value == null ? 'Not recorded' : typeof value === 'object' ? JSON.stringify(value) : String(value)}</dd></React.Fragment>)}</dl><ol className="pmo-events">{events.map(event => <li key={event.id}><DateTime value={event.occurredAt} /> · <strong>{event.type}</strong> · {event.note}</li>)}</ol>{action.status !== 'Resolved' && state.currentUser?.role !== 'leadership' && <><label>Response or reason for postponing<textarea value={note} onChange={e => setNote(e.target.value)} placeholder="What will you do, and by when?" maxLength={4000} /></label><div className="pmo-toolbar"><button className="btn btn-primary" disabled={busy || !note.trim()} onClick={() => respond('respond')}>Save response</button><button className="btn" disabled={busy || !note.trim()} onClick={() => respond('snooze')}>Postpone 24 hours</button></div></>}</div>}
    </article>)}</div>
  </div>;
}
