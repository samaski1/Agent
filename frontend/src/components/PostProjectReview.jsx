import { useEffect, useRef, useState } from 'react';
import { api } from '../services/api';

const card = { background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: 12, padding: 16, color: 'var(--text-primary)' };
const muted = { color: 'var(--text-secondary)', fontSize: 12 };
const button = { border: '1px solid var(--border)', borderRadius: 8, padding: '7px 10px', background: 'var(--bg-elevated)', color: 'var(--text-primary)', cursor: 'pointer' };

export default function PostProjectReview({ project, role, userId }) {
  const base = `/workspaces/${encodeURIComponent(project.workspace_id)}/projects/${encodeURIComponent(project.id)}/review`;
  const canManage = role === 'pmo' || (role === 'manager' && project.managerId === userId);
  const isPmo = role === 'pmo';
  const [review, setReview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [evidenceOpen, setEvidenceOpen] = useState({});
  const [comment, setComment] = useState('');
  const [accept, setAccept] = useState({});
  const [ownerOptions, setOwnerOptions] = useState([]);
  const inFlight = useRef(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setReview(null);
    setError('');
    api.get(base).then(data => {
      if (!active) return;
      setReview(data);
      setComment(data.pmo_comment || '');
    }).catch(err => {
      if (!active) return;
      if (err.status !== 404) setError("Review couldn't load.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [base]);

  useEffect(() => {
    if (!canManage) return;
    let active = true;
    api.get(`/workspaces/${encodeURIComponent(project.workspace_id)}/reviews/owners`)
      .then(owners => { if (active) setOwnerOptions(owners); })
      .catch(() => { if (active) setOwnerOptions([]); });
    return () => { active = false; };
  }, [canManage, project.workspace_id]);

  async function act(request) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      await request();
      const fresh = await api.get(base);
      setReview(fresh);
      setComment(fresh.pmo_comment || '');
    } catch (err) {
      setError(err.message || "Review couldn't load.");
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  if (!['Completed','Cancelled'].includes(project.status) || !['pmo','manager','leadership'].includes(role)) return null;
  if (role === 'manager' && !canManage) return null;
  if (loading) return <section style={card}>Loading post-project review…</section>;
  const recommendations = (review?.recommendations || []).filter(item => !item.removed_reason);
  const visible = expanded ? recommendations : recommendations.slice(0, 5);
  const draft = review && ['draft','note'].includes(review.status);

  return (
    <section style={{ ...card, display: 'grid', gap: 14 }} aria-label="Post-project review">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <h2 style={{ fontSize: 17, fontWeight: 700 }}>Post-project review</h2>
        {canManage && (!review || review.changed_since_generation) && (
          <button type="button" style={button} disabled={busy} onClick={() => act(() => api.post(`${base}/generate`, {}))}>
            {review ? 'Regenerate' : 'Generate review'}
          </button>
        )}
      </div>
      {error && <p role="alert" style={{ color: 'var(--danger)', fontSize: 12 }}>{error}</p>}
      {!review ? (!error && <p style={muted}>No review is available.</p>) : <>
        <div style={{ ...muted, padding: 10, borderRadius: 8, background: 'var(--bg-elevated)' }}>
          {draft ? 'Draft, awaiting PMO review' : `Published ${review.published_at ? new Date(review.published_at).toLocaleDateString() : ''}`}
          {' · '}Coverage: {review.coverage_grade}{review.coverage_value == null ? '' : ` (${Math.round(review.coverage_value * 100)}%)`}
        </div>
        {review.changed_since_generation && <p style={{ ...muted, color: 'var(--warning)' }}>Data changed since this review was generated.</p>}
        <div>{(review.summary_lines || []).map((line, index) => <p key={index} style={muted}>{line}</p>)}</div>
        <div>
          <h3 style={{ fontWeight: 650, marginBottom: 8 }}>What went well</h3>
          {(review.went_well || []).length ? review.went_well.map((line, index) => <p key={index} style={muted}>{line}</p>) : <p style={muted}>No positive pattern has enough recorded data yet.</p>}
        </div>
        <div>
          <h3 style={{ fontWeight: 650, marginBottom: 8 }}>What to improve</h3>
          {visible.length ? visible.map(item => {
            const draftAccept = accept[item.id] || {};
            return <article key={item.id} style={{ ...card, marginBottom: 8, background: 'var(--bg-elevated)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                <span style={{ fontSize: 12, fontWeight: 650 }}>{item.severity} · {item.label === 'pattern' ? 'Pattern' : 'Indicative'} · {item.current_status}</span>
                <button type="button" style={button} disabled={busy || role === 'leadership'} onClick={() => setEvidenceOpen(previous => ({ ...previous, [item.id]: !previous[item.id] }))}>
                  {item.evidence_count} tasks
                </button>
              </div>
              <p style={{ marginTop: 8, fontSize: 13 }}>{item.text}</p>
              {evidenceOpen[item.id] && role !== 'leadership' && <ul style={{ ...muted, marginTop: 8, paddingLeft: 18 }}>
                {(item.evidence_tasks || []).map(task => <li key={task.id}>{task.title}</li>)}
              </ul>}
              {canManage && review.status === 'published' && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12, alignItems: 'center' }}>
                {item.current_status !== 'done' && <>
                  <select aria-label="Recommendation owner" style={button} value={draftAccept.owner_id || ''} disabled={busy}
                    onChange={event => setAccept(previous => ({ ...previous, [item.id]: { ...previous[item.id], owner_id: event.target.value } }))}>
                    <option value="">Choose owner</option>
                    {ownerOptions.map(person => <option key={person.id} value={person.id}>{person.name} ({person.role})</option>)}
                  </select>
                  <input aria-label="Recommendation due date" type="date" style={button} value={draftAccept.due_date || ''} disabled={busy}
                    onChange={event => setAccept(previous => ({ ...previous, [item.id]: { ...previous[item.id], due_date: event.target.value } }))} />
                  <button type="button" style={button} disabled={busy || !draftAccept.owner_id || !draftAccept.due_date}
                    onClick={() => act(() => api.post(`/recommendations/${item.id}/status`, { status: 'accepted', ...draftAccept }))}>Accept</button>
                  <button type="button" style={button} disabled={busy} onClick={() => {
                    const note = window.prompt('Reason for declining (5–300 characters)');
                    if (note && note.trim().length >= 5) act(() => api.post(`/recommendations/${item.id}/status`, { status: 'declined', note }));
                  }}>Decline</button>
                </>}
                {item.current_status === 'accepted' && <button type="button" style={button} disabled={busy}
                  onClick={() => act(() => api.post(`/recommendations/${item.id}/status`, { status: 'done' }))}>Mark done</button>}
              </div>}
              {isPmo && draft && <button type="button" style={{ ...button, marginTop: 10 }} disabled={busy} onClick={() => {
                const reason = window.prompt('Reason for removing this draft recommendation (5–300 characters)');
                if (reason && reason.trim().length >= 5) act(() => api.post(`${base}/${review.version}/recommendations/${item.id}/remove`, { reason }));
              }}>Remove from draft</button>}
            </article>;
          }) : <p style={muted}>No recommendations have enough recorded evidence.</p>}
          {recommendations.length > 5 && <button type="button" style={button} onClick={() => setExpanded(value => !value)}>{expanded ? 'Show less' : 'Show more'}</button>}
        </div>
        {(review.estimate_accuracy || []).length > 0 && <div style={{ overflowX: 'auto' }}>
          <h3 style={{ fontWeight: 650, marginBottom: 8 }}>Estimate accuracy by task type</h3>
          <table style={{ width: '100%', fontSize: 12 }}><thead><tr><th>Task type</th><th>Tasks</th><th>Median actual / estimate</th><th>Direction</th></tr></thead>
            <tbody>{review.estimate_accuracy.map(row => <tr key={row.type}><td>{row.type}</td><td>{row.n}</td><td>{row.median_ratio}</td><td>{row.direction}</td></tr>)}</tbody></table>
        </div>}
        {(review.data_notes || []).length > 0 && <details><summary style={muted}>Data notes</summary>
          {(review.data_notes || []).map((line, index) => <p key={index} style={muted}>{line}</p>)}
        </details>}
        {isPmo && draft && <div style={{ display: 'grid', gap: 8 }}>
          <label htmlFor="review-pmo-comment">PMO comment</label>
          <textarea id="review-pmo-comment" value={comment} maxLength={1000} disabled={busy} onChange={event => setComment(event.target.value)} style={{ ...button, minHeight: 70 }} />
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" style={button} disabled={busy} onClick={() => act(() => api.patch(`${base}/${review.version}/comment`, { comment }))}>Save comment</button>
            <button type="button" style={button} disabled={busy} onClick={() => {
              if (window.confirm('Publish this review? Published text cannot be edited or deleted.')) act(() => api.post(`${base}/${review.version}/publish`, {}));
            }}>Publish review</button>
          </div>
        </div>}
        {review.pmo_comment && !draft && <p style={muted}>PMO comment: {review.pmo_comment}</p>}
      </>}
    </section>
  );
}
