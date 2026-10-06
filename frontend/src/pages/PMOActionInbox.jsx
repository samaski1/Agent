import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import { useWorkspaceData, WorkspaceRequired, PmoError, PmoLoading, Badge, Metric, DateTime } from '../components/pmo/PmoUI';

export default function PMOActionInbox() {
  const { state, dispatch } = useApp();
  const [status, setStatus] = useState('Active');
  const query = useWorkspaceData('actions?status=' + (status === 'Active' ? '' : status));
  const [policy, setPolicy] = useState(null);
  const [severity, setSeverity] = useState('All');
  const [selected, setSelected] = useState(null);
  const [events, setEvents] = useState([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const canManage = ['PMO', 'Manager'].includes(state.currentUser?.role);
  useEffect(() => {
    let active = true;
    setPolicy(null); setSelected(null); setEvents([]); setError('');
    if (query.workspaceId) api.get(query.base + '/policy').then(data => { if (active) setPolicy(data); }).catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [query.base, query.workspaceId]);
  const perform = async fn => {
    setBusy(true); setError('');
    try { await fn(); await query.reload(); await dispatch({ type: 'REFRESH_PMO_DATA' }); }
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
  return <div className="pmo-page">
    <div className="pmo-heading"><div><h1>PMO Action Inbox</h1><p>Owners, evidence and follow-ups for {state.activeWorkspace?.name || 'this workspace'}.</p></div><div className="pmo-toolbar"><button className="btn" disabled={busy || query.loading} onClick={query.reload}>Refresh</button>{canManage && <button className="btn btn-primary" disabled={busy} onClick={() => perform(() => api.post(query.base + '/scan', {}))}>Check workspace now</button>}</div></div>
    <PmoError error={error || query.error} /><PmoLoading loading={query.loading} />
    <div className="pmo-grid"><Metric label="Actions in this view" value={actions.length} /><Metric label="Critical" value={actions.filter(a => a.severity === 'Critical').length} /><Metric label="Escalated" value={actions.filter(a => a.escalatedAt && a.status !== 'Resolved').length} /><Metric label="Awaiting response" value={actions.filter(a => a.status === 'Open').length} /></div>
    {policy && <details className="pmo-card pmo-no-print"><summary>Follow-up policy · {policy.enabled ? 'Running' : 'Paused'} · Last checked <DateTime value={policy.lastScannedAt} /></summary><p className="pmo-muted">The backend checks every minute while it is running. Actions close automatically when their source condition clears. A saved response postpones the next follow-up for 24 hours.</p>{canManage && <form onSubmit={e => { e.preventDefault(); void perform(async () => setPolicy(await api.put(query.base + '/policy', policy))); }}><div className="pmo-fields">{[['reminderHours', 'Reminder interval (hours)'], ['escalationHours', 'Escalate after (hours)'], ['staleDays', 'Missing update threshold (days)'], ['milestoneLeadDays', 'Milestone warning (days)']].map(([key, label]) => <label key={key}>{label}<input type="number" min="1" required value={policy[key]} onChange={e => setPolicy({ ...policy, [key]: Number(e.target.value) })} /></label>)}<label>Timezone<input value={policy.timezone} required onChange={e => setPolicy({ ...policy, timezone: e.target.value })} /></label><label>Automation<select value={String(policy.enabled)} onChange={e => setPolicy({ ...policy, enabled: e.target.value === 'true' })}><option value="true">Running</option><option value="false">Paused</option></select></label><label>Automatic escalation<select value={String(policy.autoEscalate)} onChange={e => setPolicy({ ...policy, autoEscalate: e.target.value === 'true' })}><option value="true">Enabled</option><option value="false">Reminders only</option></select></label></div><button className="btn" disabled={busy}>Save policy</button></form>}</details>}
    <div className="pmo-toolbar"><label>Status <select value={status} onChange={e => { setStatus(e.target.value); setSelected(null); }} >{['Active', 'All', 'Open', 'Acknowledged', 'Snoozed', 'Resolved'].map(value => <option key={value}>{value}</option>)}</select></label><label>Severity <select value={severity} onChange={e => setSeverity(e.target.value)}>{['All', 'Critical', 'High', 'Medium', 'Low'].map(value => <option key={value}>{value}</option>)}</select></label><Link to="/planning">Review schedule and capacity</Link></div>
    {visible.length === 0 && !query.loading && <div className="pmo-empty">No matching actions. New exceptions appear after the next workspace check.</div>}
    <div className="pmo-list">{visible.map(action => <article key={action.id} className="pmo-card"><div className="pmo-heading"><h3>{action.title}</h3><div className="pmo-toolbar"><Badge>{action.severity}</Badge><Badge>{action.status}</Badge></div></div><p>{action.nextAction}</p><p className="pmo-muted">Owner: {state.users.find(u => u.id === action.ownerId)?.name || 'No active owner'} · Next follow-up: <DateTime value={action.nextFollowUpAt} /> · {action.reminderCount} reminders</p><div className="pmo-toolbar"><button className="btn" onClick={() => void inspect(action)}>Evidence and response history</button><Link to={action.sourceType === 'change' ? '/governance' : action.sourceType === 'risk' || action.sourceType === 'issue' || action.sourceType === 'assumption' ? '/raid' : '/projects/' + action.projectId}>Open source project</Link></div>
      {selected?.id === action.id && <div style={{ marginTop: 16 }}><dl className="pmo-evidence">{Object.entries(action.evidence || {}).map(([key, value]) => <React.Fragment key={key}><dt>{key}</dt><dd>{value == null ? 'Not recorded' : typeof value === 'object' ? JSON.stringify(value) : String(value)}</dd></React.Fragment>)}</dl><ol className="pmo-events">{events.map(event => <li key={event.id}><DateTime value={event.occurredAt} /> · <strong>{event.type}</strong> · {event.note}</li>)}</ol>{action.status !== 'Resolved' && state.currentUser?.role !== 'Leadership' && <><label>Response or reason for postponing<textarea value={note} onChange={e => setNote(e.target.value)} placeholder="What will you do, and by when?" maxLength={4000} /></label><div className="pmo-toolbar"><button className="btn btn-primary" disabled={busy || !note.trim()} onClick={() => respond('respond')}>Save response</button><button className="btn" disabled={busy || !note.trim()} onClick={() => respond('snooze')}>Postpone 24 hours</button></div></>}</div>}
    </article>)}</div>
  </div>;
}
