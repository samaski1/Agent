import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../../context/AppContext';
import { api } from '../../services/api';
import './pmo.css';

export function useWorkspaceData(endpoint) {
  const { state } = useApp();
  const workspaceId = state.activeWorkspaceId;
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const sequence = useRef(0);
  const currentWorkspace = useRef(workspaceId);
  const dataWorkspace = useRef(null);
  currentWorkspace.current = workspaceId;
  const reload = useCallback(async () => {
    if (currentWorkspace.current !== workspaceId) return;
    const request = ++sequence.current;
    if (!workspaceId) { setData(null); setLoading(false); return; }
    setLoading(true);
    setError('');
    try {
      const result = await api.get('/pmo/workspaces/' + workspaceId + '/' + endpoint);
      if (sequence.current === request && currentWorkspace.current === workspaceId) { dataWorkspace.current = workspaceId; setData(result); }
      return { success: true, data: result };
    } catch (err) { if (sequence.current === request && currentWorkspace.current === workspaceId) setError(err.message); return { success: false, error: err.message }; }
    finally { if (sequence.current === request) setLoading(false); }
  }, [workspaceId, endpoint]);
  useEffect(() => {
    setData(null);
    void reload();
    const timer = setInterval(() => void reload(), 30000);
    return () => { clearInterval(timer); };
  }, [reload]);
  return { data: dataWorkspace.current === workspaceId ? data : null, error, loading, reload, workspaceId, base: '/pmo/workspaces/' + workspaceId };
}
export function WorkspaceRequired() { return <div className="pmo-empty">Choose or create a workspace to begin. <Link to="/workspaces">Open workspaces</Link></div>; }
export function PmoError({ error }) { return error ? <div role="alert" className="pmo-error">{error}</div> : null; }
export function PmoLoading({ loading }) { return loading ? <p role="status" className="pmo-muted">Refreshing workspace records…</p> : null; }
export function Badge({ children }) { return <span className={'pmo-badge pmo-' + String(children).toLowerCase().replaceAll(' ', '-')}>{children}</span>; }
export function Metric({ label, value }) { return <div className="pmo-metric"><span>{label}</span><strong>{value}</strong></div>; }
export function DateTime({ value }) { return <span>{value ? new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—'}</span>; }
export function WorkflowErrorToast() {
  const [message, setMessage] = useState('');
  useEffect(() => {
    let timer;
    const listener = e => { setMessage(e.detail); clearTimeout(timer); timer = setTimeout(() => setMessage(''), 8000); };
    window.addEventListener('pmo-action-error', listener);
    return () => { clearTimeout(timer); window.removeEventListener('pmo-action-error', listener); };
  }, []);
  return message ? <div className="pmo-save-error" role="alert">Save failed: {message}<button onClick={() => setMessage('')} aria-label="Dismiss save error">×</button></div> : null;
}
