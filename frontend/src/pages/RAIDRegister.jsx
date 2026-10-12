import { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import { useWorkspaceData, WorkspaceRequired, PmoError, PmoLoading, Badge } from '../components/pmo/PmoUI';

const config = {
  risks: { label: 'Risks', fields: [['title', 'Title'], ['category', 'Category'], ['probability', 'Probability (0–1)', 'number'], ['impact', 'Impact (0–1)', 'number'], ['ownerId', 'Owner', 'user'], ['mitigation', 'Mitigation action', 'textarea'], ['reviewDate', 'Next review', 'date']], statuses: ['Open', 'Mitigated', 'Closed'] },
  assumptions: { label: 'Assumptions', fields: [['text', 'Assumption', 'textarea'], ['ownerId', 'Owner', 'user'], ['targetValidationDate', 'Validation due', 'date'], ['category', 'Category'], ['validationEvidence', 'Validation / rejection evidence', 'textarea']], statuses: ['Draft', 'Validated', 'Rejected'] },
  issues: { label: 'Issues', fields: [['title', 'Title'], ['detail', 'Evidence / detail', 'textarea'], ['assignedToId', 'Owner', 'user'], ['resolutionPlan', 'Resolution plan / closure evidence', 'textarea'], ['severity', 'Severity', 'severity']], statuses: ['Open', 'Resolved'] },
  dependencies: { label: 'Dependencies', fields: [['fromTaskId', 'Prerequisite task', 'task'], ['toTaskId', 'Dependent task', 'task'], ['impact', 'Impact', 'severity']], statuses: ['Active'] }
};
export default function RAIDRegister({ initialTab = 'risks' }) {
  const { state, dispatch } = useApp();
  const query = useWorkspaceData('register');
  const [tab, setTab] = useState(initialTab);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { setForm(null); setError(''); }, [query.workspaceId]);
  const canManage = ['manager', 'pmo'].includes(state.currentUser?.role);
  const settings = config[tab];
  const data = query.data;
  const perform = async fn => { setBusy(true); setError(''); try { await fn(); await query.reload(); await dispatch({ type: 'REFRESH_PMO_DATA' }); } catch (err) { setError(err.message); } finally { setBusy(false); } };
  if (!query.workspaceId) return <WorkspaceRequired />;
  return <div className="pmo-page"><div className="pmo-heading"><div><h1>RAID Register</h1><p>Risks, assumptions, issues and dependencies with recorded owners and actions.</p></div>{canManage && data && <button className="btn btn-primary" onClick={() => setForm({ projectId: '', probability: 0.5, impact: tab === 'dependencies' ? 'Medium' : 0.5, severity: 'Medium', status: settings.statuses[0] })}>Add {settings.label.toLowerCase().replace(/s$/, '')}</button>}</div><PmoError error={error || query.error} /><PmoLoading loading={query.loading} />
    <div className="pmo-tabs">{Object.entries(config).map(([key, entry]) => <button className={'btn ' + (tab === key ? 'active' : '')} key={key} onClick={() => { setTab(key); setForm(null); setError(''); }}>{entry.label} ({data?.[key]?.length || 0})</button>)}</div>
    {form && <form className="pmo-card" onSubmit={e => { e.preventDefault(); void perform(async () => {
      const payload = { ...form };
      if (tab === 'risks') { payload.probability = Number(payload.probability); payload.impact = Number(payload.impact); }
      if (tab === 'assumptions' && ['Validated', 'Rejected'].includes(payload.status) && !payload.validationEvidence?.trim()) throw new Error('Record the evidence for the assumption decision.');
      if (tab === 'issues' && payload.status === 'Resolved' && !payload.resolutionPlan?.trim()) throw new Error('Record closure evidence in the resolution plan.');
      if (form.id) { delete payload.id; await api.put('/' + tab + '/' + form.id, payload); } else await api.post('/' + tab, payload);
      setForm(null);
    }); }}><h2>{form.id ? 'Update' : 'Create'} {settings.label.toLowerCase()}</h2><div className="pmo-fields">{tab !== 'dependencies' && <label>Project<select required disabled={!!form.id} value={form.projectId || ''} onChange={e => setForm({ ...form, projectId: e.target.value })}><option value="">Choose a project</option>{data.projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}{settings.fields.map(([key, label, type = 'text']) => <label className={type === 'textarea' ? 'pmo-wide' : ''} key={key}>{label}{['user', 'task', 'severity'].includes(type) ? <select required value={form[key] || ''} onChange={e => setForm({ ...form, [key]: e.target.value })}><option value="">Choose…</option>{(type === 'user' ? data.users.map(u => ({ id: u.id, name: u.name })) : type === 'task' ? data.tasks.map(t => ({ id: t.id, name: t.title })) : ['Low', 'Medium', 'High', 'Critical'].map(v => ({ id: v, name: v }))).map(option => <option key={option.id} value={option.id}>{option.name}</option>)}</select> : type === 'textarea' ? <textarea required={key !== 'validationEvidence' || ['Validated', 'Rejected'].includes(form.status)} value={form[key] || ''} onChange={e => setForm({ ...form, [key]: e.target.value })} /> : <input type={type} required={['title', 'text'].includes(key)} step={type === 'number' ? '0.1' : undefined} min={type === 'number' ? '0' : undefined} max={type === 'number' ? '1' : undefined} value={form[key] ?? ''} onChange={e => setForm({ ...form, [key]: e.target.value })} />}</label>)}{form.id && <label>Status<select value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}>{settings.statuses.map(s => <option key={s}>{s}</option>)}</select></label>}</div><div className="pmo-toolbar"><button className="btn btn-primary" disabled={busy}>Save record</button><button className="btn" type="button" onClick={() => setForm(null)}>Cancel</button></div></form>}
    <div className="pmo-list">{(data?.[tab] || []).map(item => <article className="pmo-card" key={item.id}><div className="pmo-heading"><h3>{item.title || item.text || (data.tasks.find(t => t.id === item.fromTaskId)?.title || item.fromTaskId) + ' → ' + (data.tasks.find(t => t.id === item.toTaskId)?.title || item.toTaskId)}</h3><Badge>{item.status}</Badge></div><p>{item.mitigation || item.resolutionPlan || item.detail || item.category || 'No additional detail recorded.'}</p><p className="pmo-muted">Owner: {data.users.find(u => u.id === (item.ownerId || item.assignedToId))?.name || (tab === 'dependencies' ? 'Task owners' : 'Not assigned')}{item.reviewDate || item.targetValidationDate ? ' · Review due ' + (item.reviewDate || item.targetValidationDate) : ''}{tab === 'risks' ? ' · Score ' + item.score + '/10' : ''}</p>{canManage && (tab === 'dependencies' ? <button className="btn" disabled={busy} onClick={() => perform(() => api.delete('/dependencies/' + item.id))}>Remove link</button> : <button className="btn" onClick={() => setForm(item)}>Update owner, action or status</button>)}</article>)}</div>{data && data[tab].length === 0 && <div className="pmo-empty">No {settings.label.toLowerCase()} recorded.</div>}
  </div>;
}
