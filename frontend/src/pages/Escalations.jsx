import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import { useWorkspaceData, WorkspaceRequired, PmoError, PmoLoading, Badge } from '../components/pmo/PmoUI';

export default function Escalations() {
  const { state, dispatch } = useApp();
  const query = useWorkspaceData('register');
  const [selected, setSelected] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { setSelected(null); setNote(''); setError(''); }, [query.workspaceId]);
  const canManage = ['manager', 'pmo'].includes(state.currentUser?.role);
  const perform = async fn => { setBusy(true); setError(''); try { await fn(); await query.reload(); await dispatch({ type: 'REFRESH_PMO_DATA' }); } catch (err) { setError(err.message); } finally { setBusy(false); } };
  if (!query.workspaceId) return <WorkspaceRequired />;
  return <div className="pmo-page"><div className="pmo-heading"><div><h1>Escalations</h1><p>Actual delivery escalations and their resolution evidence.</p></div><Link to="/pmo-actions">Open PMO follow-up inbox</Link></div><PmoError error={error || query.error} /><PmoLoading loading={query.loading} /><div className="pmo-list">{(query.data?.escalations || []).map(item => <article key={item.id} className="pmo-card"><div className="pmo-heading"><h3>{item.title}</h3><Badge>{item.status}</Badge></div><p>{item.detail}</p><p className="pmo-muted">Owner: {query.data.users.find(u => u.id === item.assignedToId)?.name || 'Unassigned'} · Due {item.dueDate || 'not recorded'}</p>{item.resolutionNote && <p>Resolution: {item.resolutionNote}</p>}{canManage && item.status !== 'Resolved' && <div className="pmo-toolbar"><button className="btn" disabled={busy} onClick={() => perform(() => api.put('/escalations/' + item.id, { status: 'Acknowledged' }))}>Acknowledge</button><button className="btn" onClick={() => { setSelected(item.id); setNote(''); }}>Record resolution</button></div>}{selected === item.id && item.status !== 'Resolved' && <form onSubmit={e => { e.preventDefault(); void perform(async () => { await api.post('/escalations/' + item.id + '/resolve', { note }); setSelected(null); }); }}><textarea aria-label="Resolution evidence" required value={note} onChange={e => setNote(e.target.value)} placeholder="What resolved the escalation? Record the evidence." /><button className="btn btn-primary" disabled={busy || !note.trim()}>Save resolution</button></form>}</article>)}</div>{query.data?.escalations.length === 0 && <div className="pmo-empty">No escalations recorded.</div>}</div>;
}
