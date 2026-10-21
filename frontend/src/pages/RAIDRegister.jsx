import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Clock3, Plus, Search, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import { useWorkspaceData, WorkspaceRequired, PmoError, PmoLoading } from '../components/pmo/PmoUI';
import './RAIDRegister.css';

const types = {
  risks: { label: 'Risks', singular: 'risk', statuses: ['Open', 'Mitigated', 'Closed'], closed: ['Closed'] },
  assumptions: { label: 'Assumptions', singular: 'assumption', statuses: ['Draft', 'Validated', 'Rejected'], closed: ['Validated', 'Rejected'] },
  issues: { label: 'Issues', singular: 'issue', statuses: ['Open', 'Resolved'], closed: ['Resolved'] },
  dependencies: { label: 'Dependencies', singular: 'dependency', statuses: ['Active', 'Resolved'], closed: ['Resolved'] }
};
const priorities = ['Low', 'Medium', 'High', 'Critical'];
const initial = type => ({ projectId: '', status: types[type].statuses[0], probability: 0.5, impact: type === 'risks' ? 0.5 : 'Medium', severity: 'Medium', ownerId: '', assignedToId: '' });
const dateLabel = value => value ? new Date(value + 'T12:00:00Z').toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—';
const ownerFor = (type, item) => type === 'issues' ? item.assignedToId : item.ownerId;
const titleFor = (type, item, tasks) => type !== 'dependencies' ? item.title || item.text : `${tasks.get(item.fromTaskId)?.title || item.fromTaskId} → ${tasks.get(item.toTaskId)?.title || item.toTaskId}`;

export default function RAIDRegister({ initialTab = 'risks' }) {
  const { state, dispatch } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const query = useWorkspaceData('register');
  const [tab, setTab] = useState(initialTab);
  const [form, setForm] = useState(null);
  const [search, setSearch] = useState('');
  const [project, setProject] = useState('all');
  const [resolution, setResolution] = useState('open');
  const [owner, setOwner] = useState('all');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { setForm(null); setProject('all'); setOwner('all'); setError(''); }, [query.workspaceId]);
  const data = query.data;
  const linkedWorkspaceId = searchParams.get('workspaceId');
  useEffect(() => {
    if (!linkedWorkspaceId || linkedWorkspaceId === query.workspaceId) return;
    const workspace = (state.workspaces || []).find(item => item.id === linkedWorkspaceId);
    if (workspace) dispatch({ type: 'SET_ACTIVE_WORKSPACE', payload: workspace });
  }, [linkedWorkspaceId, query.workspaceId, state.workspaces, dispatch]);
  useEffect(() => {
    const itemId = searchParams.get('itemId');
    const targetTab = searchParams.get('tab');
    if (!data || !itemId || !types[targetTab]) return;
    const item = (data[targetTab] || []).find(record => record.id === itemId);
    if (!item) return;
    setTab(targetTab);
    setResolution('all');
    setForm({ ...item, originalStatus: item.status });
    const next = new URLSearchParams(searchParams);
    next.delete('itemId');
    setSearchParams(next, { replace: true });
  }, [data, searchParams, setSearchParams]);
  const canManage = ['manager', 'pmo'].includes(String(state.currentUser?.role || '').toLowerCase());
  const tasks = useMemo(() => new Map((data?.tasks || []).map(item => [item.id, item])), [data]);
  const projects = useMemo(() => new Map((data?.projects || []).map(item => [item.id, item])), [data]);
  const users = useMemo(() => new Map((data?.users || []).map(item => [item.id, item])), [data]);
  const current = types[tab];
  const items = useMemo(() => data?.[tab] || [], [data, tab]);
  const visible = useMemo(() => items.filter(item => {
    const projectId = tab === 'dependencies' ? tasks.get(item.toTaskId)?.projectId : item.projectId;
    const terminal = current.closed.includes(item.status);
    const ownerId = ownerFor(tab, item);
    const haystack = `${titleFor(tab, item, tasks)} ${projects.get(projectId)?.name || ''} ${users.get(ownerId)?.name || ''} ${item.detail || ''} ${item.mitigation || ''} ${item.resolutionPlan || ''}`.toLowerCase();
    return (project === 'all' || projectId === project) && (owner === 'all' || (owner === 'unassigned' ? !ownerId : ownerId === owner)) &&
      (resolution === 'all' || (resolution === 'closed') === terminal) && haystack.includes(search.trim().toLowerCase());
  }).sort((a, b) => {
    const terminal = item => current.closed.includes(item.status) ? 1 : 0;
    return terminal(a) - terminal(b) || Number(b.blocking || b.severity === 'Critical') - Number(a.blocking || a.severity === 'Critical') || (b.ageDays || 0) - (a.ageDays || 0);
  }), [items, tab, tasks, projects, users, project, owner, resolution, search, current]);
  const open = item => { setError(''); setForm(item ? { ...item, originalStatus: item.status } : initial(tab)); };
  const change = (key, value) => setForm(previous => ({ ...previous, [key]: value }));
  const save = async event => {
    event.preventDefault();
    setBusy(true); setError('');
    try {
      const payload = { ...form };
      for (const key of ['id', 'originalStatus', 'ageDays', 'openedDate', 'resolvedDate', 'blocking', 'dependencyState', 'createdAt', 'updatedAt', 'resolvedAt', 'score', 'dateRaised', 'dateResolved']) delete payload[key];
      if (tab === 'risks') { payload.probability = Number(payload.probability); payload.impact = Number(payload.impact); }
      if (tab === 'dependencies') { delete payload.projectId; if (!form.id) delete payload.status; }
      else if (!form.id) delete payload.status;
      const endpoint = `/${tab}${form.id ? '/' + form.id : ''}`;
      if (form.id) await api.put(endpoint, payload);
      else await api.post(endpoint, payload);
      setForm(null);
      const refreshed = await query.reload();
      if (!refreshed?.success) setError(refreshed?.error || 'Saved, but the register could not refresh.');
      await dispatch({ type: 'REFRESH_PMO_DATA' });
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  if (!query.workspaceId) return <WorkspaceRequired />;
  const field = (label, key, control, className = '') => <label className={`raid-field ${className}`} key={key}><span>{label}</span>{control}</label>;
  const text = (key, placeholder = '', required = false) => <input value={form[key] ?? ''} placeholder={placeholder} required={required} onChange={e => change(key, e.target.value)} />;
  const area = (key, placeholder, required = false) => <textarea value={form[key] ?? ''} placeholder={placeholder} required={required} onChange={e => change(key, e.target.value)} />;
  const select = (key, options, required = false, disabled = false) => <select value={form[key] ?? ''} required={required} disabled={disabled} onChange={e => change(key, e.target.value)}><option value="">Choose…</option>{options.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}</select>;
  const userOptions = (data?.users || []).map(user => ({ id: user.id, name: user.name }));
  const taskOptions = (data?.tasks || []).map(task => ({ id: task.id, name: `${projects.get(task.projectId)?.name || 'Project'} · ${task.title}` }));
  return <div className="pmo-page raid-page">
    <div className="raid-header"><div><span className="raid-eyebrow">PROJECT GOVERNANCE</span><h1>RAID register</h1><p>Track uncertainty, decisions, live issues and task handoffs in one workspace.</p></div><div className="raid-header-actions"><span className="raid-asof">As of {dateLabel(data?.asOfDate)} · {data?.timezone || 'Workspace time'}</span>{canManage && data && <button className="btn btn-primary raid-add" onClick={() => open(null)}><Plus size={16} /> Add {current.singular}</button>}</div></div>
    <PmoError error={error || query.error} /><PmoLoading loading={query.loading && !data} />
    {data && <>
      <div className="raid-overview"><div><span>Open records</span><strong>{Object.entries(types).reduce((sum, [key, type]) => sum + data[key].filter(item => !type.closed.includes(item.status)).length, 0)}</strong><small>Across all four registers</small></div><div><span>Live blockers</span><strong>{data.dependencies.filter(item => item.blocking).length}</strong><small>Prerequisites still blocking work</small></div><div><span>Without owner</span><strong>{Object.keys(types).reduce((sum, key) => sum + data[key].filter(item => !ownerFor(key, item) && !types[key].closed.includes(item.status)).length, 0)}</strong><small>Needs assignment</small></div><div><span>Closed records</span><strong>{Object.entries(types).reduce((sum, [key, type]) => sum + data[key].filter(item => type.closed.includes(item.status)).length, 0)}</strong><small>Evidence retained</small></div></div>
      <div className="raid-register"><div className="raid-tabs" role="tablist" aria-label="RAID categories">{Object.entries(types).map(([key, type]) => <button role="tab" aria-selected={tab === key} className={tab === key ? 'selected' : ''} key={key} onClick={() => { setTab(key); setForm(null); setError(''); }}>{type.label}<span>{data[key].length}</span></button>)}</div>
        <div className="raid-filters"><div className="raid-search"><Search size={16} /><input aria-label="Search RAID records" placeholder={`Search ${current.label.toLowerCase()}…`} value={search} onChange={e => setSearch(e.target.value)} /></div><label><select aria-label="Filter by project" value={project} onChange={e => setProject(e.target.value)}><option value="all">All projects</option>{data.projects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label><select aria-label="Filter by resolution" value={resolution} onChange={e => setResolution(e.target.value)}><option value="open">Open</option><option value="closed">Resolved</option><option value="all">All statuses</option></select></label><label><select aria-label="Filter by owner" value={owner} onChange={e => setOwner(e.target.value)}><option value="all">All owners</option><option value="unassigned">Unassigned</option>{data.users.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label></div>
        <div className="raid-table-wrap"><table className="raid-table"><thead><tr><th>{tab === 'dependencies' ? 'Task handoff' : 'Record'}</th><th>Project</th><th>Owner</th><th>Status</th><th>Age</th><th>Review / closure</th><th>Action</th></tr></thead><tbody>{visible.map(item => {
          const projectId = tab === 'dependencies' ? tasks.get(item.toTaskId)?.projectId : item.projectId;
          const terminal = current.closed.includes(item.status);
          const title = titleFor(tab, item, tasks);
          const ownerId = ownerFor(tab, item);
          const nextDate = item.reviewDate || item.targetValidationDate;
          const status = tab === 'dependencies' ? item.dependencyState || item.status : item.status;
          return <tr key={item.id}><td><strong>{title}</strong><small>{tab === 'risks' ? `${item.category || 'General'} · Score ${Number(item.score || 0).toFixed(1)}/10` : tab === 'issues' ? `${item.severity || 'Medium'} severity` : tab === 'assumptions' ? item.category || 'Validation pending' : item.blocking ? 'Prerequisite is unfinished' : item.status === 'Resolved' ? item.resolutionNote || 'Dependency resolved' : 'Prerequisite finished'}</small></td><td>{projects.get(projectId)?.name || 'Unknown project'}</td><td>{users.get(ownerId)?.name || <span className="raid-unassigned">Unassigned</span>}</td><td><span className={`raid-status ${terminal ? 'done' : item.blocking || status === 'Open' ? 'attention' : ''}`}>{terminal ? <CheckCircle2 size={13} /> : <span className="raid-dot" />}{status}</span></td><td><span className="raid-age"><Clock3 size={13} />{item.ageDays == null ? '—' : `${item.ageDays}d`}</span></td><td>{terminal ? <><span>{dateLabel(item.resolvedDate)}</span><small>{item.resolvedDate ? 'Closed' : 'Legacy closure date unknown'}</small></> : nextDate ? <><span>{dateLabel(nextDate)}</span><small>{nextDate < data.asOfDate ? 'Review overdue' : 'Next review'}</small></> : <span className="raid-muted">No date set</span>}</td><td>{canManage && <button className="raid-row-action" onClick={() => open(item)}>Manage <ArrowRight size={14} /></button>}</td></tr>;
        })}</tbody></table>{visible.length === 0 && <div className="raid-empty">{items.length ? 'No records match these filters.' : `No ${current.label.toLowerCase()} recorded in this workspace.`}</div>}</div>
        <div className="raid-footer">Showing {visible.length} of {items.length} {current.label.toLowerCase()} · Ages use the workspace calendar day</div>
      </div>
    </>}
    {form && data && <div className="raid-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setForm(null); }}><form className="raid-modal" onSubmit={save}><div className="raid-modal-head"><div><span className="raid-eyebrow">{form.id ? 'UPDATE RECORD' : 'NEW RECORD'}</span><h2>{form.id ? 'Manage' : 'Add'} {current.singular}</h2></div><button type="button" aria-label="Close form" onClick={() => setForm(null)} disabled={busy}><X size={18} /></button></div><div className="raid-modal-body">{error && <div className="raid-form-error" role="alert">{error}</div>}
      {tab !== 'dependencies' && field('Project', 'projectId', <select required disabled={Boolean(form.id)} value={form.projectId || ''} onChange={e => change('projectId', e.target.value)}><option value="">Choose a project</option>{data.projects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>)}
      {tab === 'risks' && <>{field('Risk title', 'title', text('title', 'What might happen?', true), 'full')}{field('Category', 'category', text('category', 'e.g. Delivery'))}{field('Owner', 'ownerId', select('ownerId', userOptions, true))}{field('Probability (0–1)', 'probability', <input type="number" min="0" max="1" step="0.1" required value={form.probability ?? ''} onChange={e => change('probability', e.target.value)} />)}{field('Impact (0–1)', 'impact', <input type="number" min="0" max="1" step="0.1" required value={form.impact ?? ''} onChange={e => change('impact', e.target.value)} />)}{field('Next review', 'reviewDate', <input type="date" value={form.reviewDate || ''} onChange={e => change('reviewDate', e.target.value)} />)}{field('Mitigation action', 'mitigation', area('mitigation', 'How will the risk be reduced?', ['Mitigated', 'Closed'].includes(form.status)), 'full')}</>}
      {tab === 'assumptions' && <>{field('Assumption to validate', 'text', area('text', 'What is being assumed?', true), 'full')}{field('Category', 'category', text('category', 'e.g. Client approval'))}{field('Owner', 'ownerId', select('ownerId', userOptions, true))}{field('Validation due', 'targetValidationDate', <input type="date" value={form.targetValidationDate || ''} onChange={e => change('targetValidationDate', e.target.value)} />)}{field('Validation evidence', 'validationEvidence', area('validationEvidence', 'Evidence or reason for the decision', ['Validated', 'Rejected'].includes(form.status)), 'full')}</>}
      {tab === 'issues' && <>{field('Issue title', 'title', text('title', 'What has happened?', true), 'full')}{field('Severity', 'severity', select('severity', priorities.map(value => ({ id: value, name: value })), true))}{field('Owner', 'assignedToId', select('assignedToId', userOptions, true))}{field('Issue details', 'detail', area('detail', 'Impact and evidence'), 'full')}{field('Resolution plan', 'resolutionPlan', area('resolutionPlan', 'Next action and expected outcome'), 'full')}</>}
      {tab === 'dependencies' && <>{field('Prerequisite task', 'fromTaskId', select('fromTaskId', taskOptions, true, Boolean(form.id)), 'full')}{field('Dependent task', 'toTaskId', select('toTaskId', taskOptions, true, Boolean(form.id)), 'full')}{field('Impact', 'impact', select('impact', priorities.map(value => ({ id: value, name: value })), true))}{field('Owner', 'ownerId', select('ownerId', userOptions, true))}</>}
      {form.id && field('Status', 'status', <select value={form.status} onChange={e => change('status', e.target.value)}>{current.statuses.map(value => <option key={value} value={value}>{value}</option>)}</select>)}
      {form.id && tab === 'risks' && field('Closure evidence', 'resolutionNote', area('resolutionNote', 'Why can this risk be closed?', form.status === 'Closed' && form.originalStatus !== 'Closed'), 'full')}
      {form.id && tab === 'issues' && field('Resolution evidence', 'resolutionNote', area('resolutionNote', 'What resolved the issue?', form.status === 'Resolved' && form.originalStatus !== 'Resolved'), 'full')}
      {form.id && tab === 'dependencies' && field('Resolution reason', 'resolutionNote', area('resolutionNote', 'Why is this task handoff no longer blocking?', form.status === 'Resolved'), 'full')}
      {form.id && <p className="raid-form-note">Opened {dateLabel(form.openedDate)} · Age {form.ageDays ?? '—'} days{form.resolvedDate ? ` · Closed ${dateLabel(form.resolvedDate)}` : ''}</p>}
    </div><div className="raid-modal-foot"><button type="button" className="btn" onClick={() => setForm(null)} disabled={busy}>Cancel</button><button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save record'}</button></div></form></div>}
  </div>;
}
