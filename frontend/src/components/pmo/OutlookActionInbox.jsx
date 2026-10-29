import { useEffect, useState } from 'react';
import { api } from '../../services/api';

export default function OutlookActionInbox() {
  const [items, setItems] = useState([]);
  const [workspaces, setWorkspaces] = useState([]);
  const [projects, setProjects] = useState([]);
  const [members, setMembers] = useState([]);
  const [selected, setSelected] = useState(null);
  const [form, setForm] = useState({ workspaceId: '', projectId: '', assigneeId: '', title: '', dueDate: '', priority: 'Medium' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState(null);
  const refresh = async () => {
    setError('');
    try {
      const [list, spaceList, connection] = await Promise.all([api.get('/outlook/intake'), api.get('/workspaces'), api.get('/outlook/status')]);
      setItems(list || []); setWorkspaces(spaceList || []); setStatus(connection);
    } catch (err) { setError(err.message); }
  };
  useEffect(() => { void refresh(); }, []);
  useEffect(() => {
    let active = true;
    if (!form.workspaceId) { setProjects([]); setMembers([]); return () => { active = false; }; }
    Promise.all([api.get(`/projects?workspaceId=${encodeURIComponent(form.workspaceId)}`), api.get(`/workspaces/${encodeURIComponent(form.workspaceId)}/members`)])
      .then(([projectList, memberList]) => { if (active) { setProjects(projectList || []); setMembers((memberList || []).map(item => item.user).filter(person => person && ['user', 'manager', 'pmo'].includes(String(person.role).toLowerCase()))); } })
      .catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [form.workspaceId]);
  const review = item => { setSelected(item); setError(''); setForm({ workspaceId: '', projectId: '', assigneeId: '', title: item.subject || '', dueDate: '', priority: 'Medium' }); };
  const convert = async () => {
    setBusy(true); setError('');
    try {
      await api.post(`/outlook/intake/${encodeURIComponent(selected.id)}/convert`, form);
      setSelected(null); await refresh();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  const dismiss = async item => {
    setBusy(true); setError('');
    try { await api.post(`/outlook/intake/${encodeURIComponent(item.id)}/dismiss`, {}); setSelected(null); await refresh(); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  return <section className="outlook-intake" aria-label="Outlook action inbox">
    <header className="outlook-intake-header"><div><h2>Outlook action inbox</h2><p>Review messages before creating tasks. Choose the workspace, project, and owner for each action.</p></div><button type="button" className="btn" onClick={() => void refresh()}>Refresh</button></header>
    {status && !status.intakeEnabled && <p className="outlook-intake-note">Action intake is waiting for the PMO mailbox and Action Intake folder to be configured.</p>}
    {error && <p role="alert" className="outlook-intake-error">{error}</p>}
    {!items.length && <p className="outlook-intake-empty">No incoming action emails need review.</p>}
    <div className="outlook-intake-list">{items.map(item => <article key={item.id} className={selected?.id === item.id ? 'is-selected' : ''}>
      <div><strong>{item.subject}</strong><small>From {item.sender} · {item.receivedAt ? new Date(item.receivedAt).toLocaleString() : 'Received recently'}</small><p>{item.snippet || 'No preview available.'}</p></div>
      <button type="button" className="btn btn-primary" onClick={() => review(item)}>Review</button>
    </article>)}</div>
    {selected && <div className="outlook-intake-review"><h3>Create a task from this email</h3><p>{selected.subject}</p>
      <div className="outlook-intake-form">
        <label>Workspace<select value={form.workspaceId} onChange={event => setForm(current => ({ ...current, workspaceId: event.target.value, projectId: '', assigneeId: '' }))}><option value="">Choose workspace</option>{workspaces.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Project<select value={form.projectId} onChange={event => setForm(current => ({ ...current, projectId: event.target.value }))}><option value="">Choose project</option>{projects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Assignee<select value={form.assigneeId} onChange={event => setForm(current => ({ ...current, assigneeId: event.target.value }))}><option value="">Choose person</option>{members.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Task title<input value={form.title} maxLength={200} onChange={event => setForm(current => ({ ...current, title: event.target.value }))} /></label>
        <label>Due date<input type="date" value={form.dueDate} onChange={event => setForm(current => ({ ...current, dueDate: event.target.value }))} /></label>
        <label>Priority<select value={form.priority} onChange={event => setForm(current => ({ ...current, priority: event.target.value }))}>{['Low', 'Medium', 'High', 'Critical'].map(value => <option key={value}>{value}</option>)}</select></label>
      </div>
      <div className="outlook-intake-actions"><button type="button" className="btn" disabled={busy} onClick={() => void dismiss(selected)}>Dismiss email</button><button type="button" className="btn btn-primary" disabled={busy || !form.workspaceId || !form.projectId || !form.assigneeId || !form.title.trim()} onClick={() => void convert()}>Create task</button></div>
    </div>}
  </section>;
}
