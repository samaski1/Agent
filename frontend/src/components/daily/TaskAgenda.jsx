import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../services/api';

const buckets = [
  ['today', 'Today'], ['nextTwoDays', 'Next 2 days'],
  ['overdue', 'Overdue'], ['blocked', 'Blocked / paused']
];

export default function TaskAgenda({ workspaceId, currentUser, selectedUserId, revision, initialTeam = false }) {
  const navigate = useNavigate();
  const canViewTeam = ['manager', 'pmo', 'leadership'].includes(String(currentUser?.role || '').toLowerCase());
  const [scope, setScope] = useState(initialTeam && canViewTeam ? 'team' : 'mine');
  const [overview, setOverview] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { setScope(initialTeam && canViewTeam ? 'team' : 'mine'); }, [workspaceId, initialTeam, canViewTeam]);
  useEffect(() => {
    if (!workspaceId) { setOverview(null); return; }
    let active = true;
    const query = new URLSearchParams({ workspaceId, ...(scope === 'team' ? { scope: 'team' } : selectedUserId ? { userId: selectedUserId } : {}) });
    api.get(`/daily-plan/overview?${query}`).then(data => { if (active) { setOverview(data); setError(''); } })
      .catch(err => { if (active) { setOverview(null); setError(err.message); } });
    return () => { active = false; };
  }, [workspaceId, selectedUserId, scope, revision]);
  const important = useMemo(() => {
    if (!overview) return [];
    const seen = new Set();
    return ['overdue', 'blocked', 'today', 'nextTwoDays'].flatMap(key => (overview.groups[key] || []).map(task => ({ ...task, bucket: key })))
      .filter(task => { if (seen.has(task.id)) return false; seen.add(task.id); return true; }).slice(0, 5);
  }, [overview]);
  if (!workspaceId) return null;
  return <section className="card" style={{ padding: 18 }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
      <div><h2 style={{ margin: 0, fontSize: 17 }}>{scope === 'team' ? 'Team task priorities' : 'My task priorities'}</h2>
        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{overview ? `${overview.today} · ${overview.timezone}` : 'Loading workspace tasks…'}</span></div>
      <div style={{ display: 'flex', gap: 8 }}>
        {canViewTeam && <button type="button" className="btn btn-ghost" onClick={() => setScope(scope === 'team' ? 'mine' : 'team')}>{scope === 'team' ? 'My tasks' : 'Team view'}</button>}
        <button type="button" className="btn btn-ghost" onClick={() => navigate(`/tasks?scope=${scope}`)}>View all tasks</button>
      </div>
    </div>
    {error && <p role="alert" style={{ color: 'var(--danger)' }}>{error}</p>}
    {overview && <>
      <div style={{ display: 'flex', gap: 9, flexWrap: 'wrap', marginTop: 13 }}>
        {buckets.map(([key, label]) => <button key={key} type="button" className="btn btn-ghost" onClick={() => navigate(`/tasks?filter=${key}&scope=${scope}`)}>
          {label} <strong>{overview.counts[key]}</strong>
        </button>)}
      </div>
      <div style={{ marginTop: 12 }}>
        {important.length ? important.map(task => <button key={task.id} type="button" onClick={() => navigate(`/tasks?taskId=${encodeURIComponent(task.id)}`)}
          style={{ display: 'flex', justifyContent: 'space-between', gap: 12, width: '100%', padding: '9px 3px', border: 0, borderBottom: '1px solid var(--border)', background: 'transparent', color: 'var(--text-primary)', textAlign: 'left', cursor: 'pointer' }}>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{task.title} <span style={{ color: 'var(--text-muted)' }}>· {task.project}</span></span>
          <span style={{ color: task.overdue ? 'var(--danger)' : 'var(--text-muted)', flexShrink: 0 }}>{task.dueDate || task.status}</span>
        </button>) : <p style={{ color: 'var(--text-muted)', marginBottom: 0 }}>No urgent tasks right now.</p>}
      </div>
    </>}
  </section>;
}
