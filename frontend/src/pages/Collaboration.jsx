import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import { WorkspaceRequired, PmoError, PmoLoading, DateTime } from '../components/pmo/PmoUI';

export default function Collaboration() {
  const { state } = useApp();
  const query = { workspaceId: state.activeWorkspaceId };
  const [projectId, setProjectId] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [feed, setFeed] = useState([]);
  React.useEffect(() => {
    let active = true;
    setFeed([]);
    if (query.workspaceId) api.get('/activity-feed').then(data => { if (active) setFeed(data); }).catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [query.workspaceId]);
  if (!query.workspaceId) return <WorkspaceRequired />;
  const projects = state.projects || [];
  const ids = new Set(projects.map(p => p.id));
  const visible = feed.filter(item => ids.has(item.projectId) && (!projectId || item.projectId === projectId));
  return <div className="pmo-page"><div className="pmo-heading"><div><h1>Collaboration Board</h1><p>Record actual project updates and announcements for your workspace.</p></div></div><PmoError error={error} /><PmoLoading loading={busy} />
    <div className="pmo-card"><h2>Post an update</h2><form onSubmit={async e => {
      e.preventDefault(); setBusy(true); setError('');
      try {
        await api.post('/activity-feed', { userId: state.currentUser.id, userName: state.currentUser.name, action: 'posted update', target: projects.find(p => p.id === projectId)?.name, detail: text, projectId, timestamp: new Date().toISOString() });
        setFeed(await api.get('/activity-feed')); setText('');
      } catch (err) { setError(err.message); } finally { setBusy(false); }
    }}><div className="pmo-fields"><label>Project<select required value={projectId} onChange={e => setProjectId(e.target.value)}><option value="">Choose a project</option>{projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label className="pmo-wide">Update<textarea required maxLength={4000} value={text} onChange={e => setText(e.target.value)} placeholder="What changed? What is blocked? What happens next?" /></label></div><button className="btn btn-primary" disabled={busy || !text.trim() || !projectId}>Post update</button></form></div>
    <div className="pmo-list">{visible.map(item => <article key={item.id} className="pmo-card"><h3>{item.userName || item.userId} · {item.action}</h3><p>{item.detail}</p><p className="pmo-muted">{item.target} · <DateTime value={item.timestamp || item.createdAt} /></p></article>)}</div>{visible.length === 0 && <div className="pmo-empty">No updates recorded for this project selection.</div>}
  </div>;
}
