import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { api, tabFetch } from '../services/api';
import MyBillability from './MyBillability';
import { ReceiptText, Plus, X, AlertTriangle, FileText, Check, Clock } from 'lucide-react';
import './Expenses.css';

const categories = ['FOOD', 'TRAVEL', 'LODGING', 'CLIENT_ENTERTAINMENT', 'PROJECT_SUPPLIES', 'OTHER'];
const initialForm = { projectId: '', title: '', category: 'FOOD', amount: '', spendDate: '', merchantName: '', isBillableToClient: false, assignToSelf: false, descriptionNotes: '', justification: '' };
const money = paise => `₹${(Number(paise || 0) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const label = value => String(value || '').replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, letter => letter.toUpperCase());
const isPending = status => ['PENDING_MANAGER_APPROVAL', 'PENDING_LEADERSHIP_APPROVAL', 'ESCALATED'].includes(status);
const claimStatuses = ['DRAFT', 'PENDING_MANAGER_APPROVAL', 'PENDING_LEADERSHIP_APPROVAL', 'NEEDS_INFO', 'APPROVED', 'REJECTED', 'ESCALATED', 'PAID'];

function PolicyEditor({ workspaceId }) {
  const [policy, setPolicy] = useState(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (!workspaceId) return;
    let live = true;
    api.get(`/expenses/policy/${workspaceId}`).then(value => { if (live) setPolicy(value); }).catch(err => { if (live) setError(err.message); });
    return () => { live = false; };
  }, [workspaceId]);
  if (!workspaceId) return null;
  if (!policy) return error ? <div className="expense-alert expense-error">{error}</div> : null;
  const edit = (key, value) => setPolicy(previous => ({ ...previous, [key]: value }));
  const cap = key => String(Number(policy.categoryCapsPaise?.[key] || 0) / 100);
  const setCap = (key, rupees) => setPolicy(previous => ({ ...previous, categoryCapsPaise: { ...previous.categoryCapsPaise, [key]: Math.round(Number(rupees) * 100) } }));
  const save = async event => {
    event.preventDefault(); setError(''); setSaved(false);
    try {
      const fields = { categoryCapsPaise: policy.categoryCapsPaise, receiptThresholdPaise: Number(policy.receiptThresholdPaise), lateDays: Number(policy.lateDays), reminderHours: Number(policy.reminderHours), escalationHours: Number(policy.escalationHours) };
      await api.put(`/expenses/policy/${workspaceId}`, fields);
      setSaved(true);
    } catch (err) { setError(err.message); }
  };
  return <form className="expense-policy" onSubmit={save}><h2>Workspace expense policy</h2><p>Changes apply to new submissions and approval reminders in this workspace.</p><div className="expense-fields"><label>Food daily cap (₹)<input type="number" min="0" step="0.01" value={cap('FOOD')} onChange={event => setCap('FOOD', event.target.value)} /></label><label>Lodging cap (₹)<input type="number" min="0" step="0.01" value={cap('LODGING')} onChange={event => setCap('LODGING', event.target.value)} /></label><label>Receipt threshold (₹)<input type="number" min="0" step="0.01" value={Number(policy.receiptThresholdPaise) / 100} onChange={event => edit('receiptThresholdPaise', Math.round(Number(event.target.value) * 100))} /></label><label>Late submission after (days)<input type="number" min="0" step="1" value={policy.lateDays} onChange={event => edit('lateDays', event.target.value)} /></label><label>Reminder after (hours)<input type="number" min="1" step="1" value={policy.reminderHours} onChange={event => edit('reminderHours', event.target.value)} /></label><label>Escalate after (hours)<input type="number" min="1" step="1" value={policy.escalationHours} onChange={event => edit('escalationHours', event.target.value)} /></label></div>{error && <div className="expense-alert expense-error">{error}</div>}{saved && <div className="expense-alert expense-success">Policy saved.</div>}<button className="btn btn-primary" type="submit">Save policy</button></form>;
}

function ReceiptPreview({ claim, onClose }) {
  const [source, setSource] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    let objectUrl;
    tabFetch(`${import.meta.env.VITE_API_URL || '/api'}/expenses/${claim.id}/receipt`)
      .then(async response => {
        if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || 'Receipt preview is unavailable.');
        return response.blob();
      })
      .then(blob => { objectUrl = URL.createObjectURL(blob); if (live) setSource(objectUrl); else URL.revokeObjectURL(objectUrl); })
      .catch(fetchError => { if (live) setError(fetchError.message); });
    return () => { live = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [claim.id]);
  return <div className="expense-overlay expense-preview-overlay" onClick={onClose}><section className="expense-dialog expense-preview-dialog" role="dialog" aria-modal="true" aria-label="Receipt preview" onClick={event => event.stopPropagation()}><div className="expense-dialog-head"><div><small>PRIVATE RECEIPT</small><h2>{claim.receipt?.originalName || 'Receipt'}</h2></div><button className="expense-close" onClick={onClose} aria-label="Close receipt preview"><X size={18} /></button></div><div className="expense-preview-body">{error ? <div className="expense-alert expense-error">{error}</div> : !source ? <p>Loading receipt…</p> : claim.receipt?.mimeType === 'application/pdf' ? <iframe title="Receipt PDF" src={source} /> : <img src={source} alt="Expense receipt" />}</div></section></div>;
}

export default function Expenses() {
  const { state, dispatch } = useApp();
  const { currentUser, activeWorkspaceId, projects = [] } = state;
  const role = String(currentUser?.role || '').toLowerCase();
  const canReview = ['manager', 'pmo', 'leadership'].includes(role);
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    const requestedWorkspace = params.get('workspaceId');
    const target = state.workspaces?.find(item => item.id === requestedWorkspace);
    if (target && target.id !== activeWorkspaceId) dispatch({ type: 'SET_ACTIVE_WORKSPACE', payload: target });
    if (requestedWorkspace && target?.id === activeWorkspaceId)
      setParams(previous => { const next = new URLSearchParams(previous); next.delete('workspaceId'); return next; }, { replace: true });
  }, [params, state.workspaces, activeWorkspaceId, dispatch, setParams]);
  const [tab, setTab] = useState('mine');
  const [mine, setMine] = useState([]);
  const [queue, setQueue] = useState([]);
  const [eligible, setEligible] = useState([]);
  const [budgets, setBudgets] = useState([]);
  const [delegations, setDelegations] = useState([]);
  const [selected, setSelected] = useState(null);
  const [previewClaim, setPreviewClaim] = useState(null);
  const [form, setForm] = useState(initialForm);
  const [receipt, setReceipt] = useState(null);
  const [editor, setEditor] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [minePage, setMinePage] = useState(0);
  const [queuePage, setQueuePage] = useState(0);
  const [moreMine, setMoreMine] = useState(false);
  const [moreQueue, setMoreQueue] = useState(false);
  const [loadedWorkspaceId, setLoadedWorkspaceId] = useState(null);
  const refreshSequence = useRef(0);
  const detailSequence = useRef(0);
  const currentWorkspace = useRef(activeWorkspaceId);
  currentWorkspace.current = activeWorkspaceId;

  const workspace = state.workspaces?.find(item => item.id === activeWorkspaceId);
  const today = useMemo(() => new Intl.DateTimeFormat('en-CA', { timeZone: workspace?.timezone || 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()), [workspace?.timezone]);
  const wsQuery = activeWorkspaceId ? `?workspaceId=${encodeURIComponent(activeWorkspaceId)}` : '';
  const claimQuery = useCallback(page => {
    const query = new URLSearchParams({ page: String(page) });
    if (activeWorkspaceId) query.set('workspaceId', activeWorkspaceId);
    if (statusFilter !== 'ALL') query.set('status', statusFilter);
    return `?${query.toString()}`;
  }, [activeWorkspaceId, statusFilter]);
  const refresh = useCallback(async () => {
    const request = ++refreshSequence.current;
    setLoading(true);
    try {
      const results = await Promise.all([
        api.get(`/expenses/my-claims${claimQuery(0)}`),
        api.get('/expenses/eligible-projects'),
        canReview ? api.get(`/expenses/approval-queue${claimQuery(0)}`) : Promise.resolve([]),
        canReview ? api.get(`/expenses/budget-summary${wsQuery}`) : Promise.resolve([]),
        role === 'pmo' ? api.get('/expenses/delegations/mine') : Promise.resolve([])
      ]);
      if (request !== refreshSequence.current || currentWorkspace.current !== activeWorkspaceId) return;
      setMine(results[0]); setEligible(results[1]); setQueue(results[2]); setBudgets(results[3]); setDelegations(results[4]);
      setLoadedWorkspaceId(activeWorkspaceId);
      setMinePage(0); setQueuePage(0); setMoreMine(results[0].length === 100); setMoreQueue(results[2].length === 100);
    } catch (err) { if (request === refreshSequence.current && currentWorkspace.current === activeWorkspaceId) setError(err.message); }
    finally { if (request === refreshSequence.current && currentWorkspace.current === activeWorkspaceId) setLoading(false); }
  }, [activeWorkspaceId, wsQuery, claimQuery, canReview, role]);
  useEffect(() => {
    const sequence = refreshSequence;
    void refresh();
    return () => { ++sequence.current; };
  }, [refresh]);
  useEffect(() => {
    ++detailSequence.current;
    setSelected(null); setPreviewClaim(null); setEditor(false);
    setMine([]); setQueue([]); setEligible([]); setBudgets([]); setDelegations([]);
    setMoreMine(false); setMoreQueue(false);
    setLoadedWorkspaceId(null); setError(''); setFeedback('');
  }, [activeWorkspaceId]);
  useEffect(() => {
    let timer;
    const onRevision = event => {
      const resources = event.detail?.resources;
      if (resources && !resources.some(resource => ['*', 'expenses', 'projects', 'workspaces'].includes(resource))) return;
      clearTimeout(timer);
      timer = setTimeout(() => { void refresh(); }, 250);
    };
    window.addEventListener('pmo-data-revision', onRevision);
    return () => { clearTimeout(timer); window.removeEventListener('pmo-data-revision', onRevision); };
  }, [refresh]);

  useEffect(() => {
    if (params.get('new') === '1') {
      setSelected(null); setForm({ ...initialForm, spendDate: today }); setReceipt(null); setEditor(true);
      setParams(previous => { const next = new URLSearchParams(previous); next.delete('new'); return next; }, { replace: true });
    }
  }, [params, setParams, today]);
  useEffect(() => {
    const id = params.get('claimId');
    if (!id) return;
    const linkedWorkspaceId = params.get('workspaceId');
    if (linkedWorkspaceId && linkedWorkspaceId !== activeWorkspaceId) return;
    const request = ++detailSequence.current;
    api.get(`/expenses/${encodeURIComponent(id)}`).then(claim => { if (request === detailSequence.current && currentWorkspace.current === activeWorkspaceId) setSelected(claim); }).catch(err => { if (request === detailSequence.current && currentWorkspace.current === activeWorkspaceId) setError(err.message); });
    setParams(previous => { const next = new URLSearchParams(previous); next.delete('claimId'); return next; }, { replace: true });
  }, [params, setParams, activeWorkspaceId]);

  const projectName = id => projects.find(item => item.id === id)?.name || eligible.find(item => item.id === id)?.name || id;
  const shown = (loadedWorkspaceId === activeWorkspaceId ? tab === 'mine' ? mine : queue : []).filter(claim => statusFilter === 'ALL' || claim.status === statusFilter);
  const warning = (claim) => (claim.policyFlags || []).filter(flag => flag !== 'PASS').map(label).join(', ');
  const canAct = claim => isPending(claim.status) && claim.claimantId !== currentUser.id &&
    (claim.requiredApproverRole === 'manager' ? role === 'manager' && claim.assignedManagerId === currentUser.id : role === 'leadership' || role === 'pmo' && claim.claimantRole !== 'leadership' && delegations.some(item => item.workspaceId === claim.workspaceId));
  const canVerify = claim => role === 'manager' && claim.status === 'PENDING_LEADERSHIP_APPROVAL' && claim.claimantRole === 'manager' && claim.assignedManagerId === currentUser.id && !claim.managerVerifiedById;
  const selectedBudget = selected && budgets.find(item => item.id === selected.projectId);
  const selectedProject = selected && projects.find(item => item.id === selected.projectId);
  const pendingImpact = selected && selected.status !== 'APPROVED' ? Number(selected.amountPaise || 0) : 0;

  async function loadMore() {
    const mineTab = tab === 'mine';
    const nextPage = (mineTab ? minePage : queuePage) + 1;
    const workspaceId = activeWorkspaceId;
    const request = refreshSequence.current;
    setBusy(true);
    try {
      const rows = await api.get(`/expenses/${mineTab ? 'my-claims' : 'approval-queue'}${claimQuery(nextPage)}`);
      if (currentWorkspace.current !== workspaceId || request !== refreshSequence.current) return;
      if (mineTab) { setMine(previous => [...previous, ...rows]); setMinePage(nextPage); setMoreMine(rows.length === 100); }
      else { setQueue(previous => [...previous, ...rows]); setQueuePage(nextPage); setMoreQueue(rows.length === 100); }
    } catch (err) { if (currentWorkspace.current === workspaceId) setError(err.message); }
    finally { setBusy(false); }
  }

  async function openDetail(claim) {
    setError('');
    const workspaceId = activeWorkspaceId;
    try { const detail = await api.get(`/expenses/${claim.id}`); if (currentWorkspace.current === workspaceId) { setSelected(detail); setEditor(false); } }
    catch (err) { if (currentWorkspace.current === workspaceId) setError(err.message); }
  }
  function newClaim() { setSelected(null); setForm({ ...initialForm, spendDate: today }); setReceipt(null); setEditor(true); setError(''); }
  function editClaim() {
    setForm({ projectId: selected.projectId, title: selected.title, category: selected.category, amount: String(selected.amount), spendDate: selected.spendDate,
      merchantName: selected.merchantName, isBillableToClient: selected.isBillableToClient,
      assignToSelf: selected.assignedManagerId === currentUser.id, descriptionNotes: selected.descriptionNotes || '', justification: selected.justification || '' });
    setReceipt(null); setEditor(true); setError('');
  }
  async function upload(id) {
    if (!receipt) return;
    const data = new FormData(); data.append('file', receipt);
    const response = await tabFetch(`${import.meta.env.VITE_API_URL || '/api'}/expenses/${id}/receipt`, { method: 'POST', body: data });
    if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || 'Receipt upload failed.');
  }
  async function save(submit) {
    setBusy(true); setError(''); setFeedback('');
    try {
      if (!form.projectId && !selected) throw new Error('Select a project.');
      let claim = selected?.id ? await api.patch(`/expenses/${selected.id}`, form) : await api.post('/expenses', form);
      if (!selected?.id) setSelected(claim);
      if (receipt) await upload(claim.id);
      if (submit) claim = selected?.status === 'NEEDS_INFO'
        ? await api.patch(`/expenses/${claim.id}/resubmit`, {})
        : await api.post(`/expenses/${claim.id}/submit`, {});
      setFeedback(submit ? 'Expense submitted for approval.' : 'Draft saved.');
      setEditor(false); setReceipt(null); await refresh(); await openDetail(claim);
    } catch (err) {
      await refresh();
      setError(err.message);
    } finally { setBusy(false); }
  }
  async function decide(claim, action) {
    let comment = '';
    if (['reject', 'request-info'].includes(action)) {
      comment = window.prompt(action === 'reject' ? 'Reason for rejection (at least 10 characters)' : 'What information is needed? (at least 10 characters)') || '';
      if (!comment) return;
    }
    setBusy(true); setError('');
    try {
      await api.post(`/expenses/${claim.id}/${action}`, { version: claim.version, comment });
      setFeedback(`Expense ${action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : action === 'verify' ? 'allocation verified; awaiting Leadership' : 'returned for clarification'}.`);
      await refresh(); await openDetail(claim);
    } catch (err) {
      await refresh();
      try { setSelected(await api.get(`/expenses/${claim.id}`)); } catch { /* Keep current detail when refresh fails. */ }
      setError(err.message);
    }
    finally { setBusy(false); }
  }
  async function downloadReceipt(claim) {
    setError('');
    try {
      const response = await tabFetch(`${import.meta.env.VITE_API_URL || '/api'}/expenses/${claim.id}/receipt`);
      if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || 'Receipt is unavailable.');
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = claim.receipt?.originalName || 'receipt'; anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) { setError(err.message); }
  }

  return <main className="expense-page">
    <div className="expense-header"><div><p className="expense-eyebrow"><ReceiptText size={14} /> PROJECT FINANCE</p><h1>{['user', 'team member', 'pmo'].includes(role) ? 'Project expenses & billability' : 'Project Expenses'}</h1><p>{['user', 'team member', 'pmo'].includes(role) ? 'Review your confirmed project days and manage your expense claims.' : 'Submit claims, track decisions, and review project expense allocation.'}</p></div><button className="btn btn-primary" onClick={newClaim}><Plus size={16} /> Raise Project Expense</button></div>
    {['user', 'team member', 'pmo'].includes(role) && <MyBillability workspaceId={params.get('workspaceId') || activeWorkspaceId} today={today} />}
    {error && <div className="expense-alert expense-error" role="alert">{error}</div>}
    {feedback && <div className="expense-alert expense-success" role="status">{feedback}</div>}
    <div className="expense-tabs"><button className={tab === 'mine' ? 'active' : ''} onClick={() => { setTab('mine'); setStatusFilter('ALL'); }}>My expenses <span>{mine.length}{moreMine ? '+' : ''}</span></button>{canReview && <button className={tab === 'queue' ? 'active' : ''} onClick={() => { setTab('queue'); setStatusFilter('ALL'); }}>Approval queue <span>{queue.length}{moreQueue ? '+' : ''}</span></button>}{canReview && <button className={tab === 'budget' ? 'active' : ''} onClick={() => setTab('budget')}>Expense allocation</button>}</div>
    {tab !== 'budget' && <><div className="expense-toolbar"><label>Status <select value={statusFilter} onChange={event => setStatusFilter(event.target.value)}><option value="ALL">All statuses</option>{claimStatuses.filter(status => tab !== 'queue' || isPending(status)).map(status => <option key={status} value={status}>{label(status)}</option>)}</select></label><button className="btn" onClick={() => void refresh()}>Refresh</button></div>
      {loading || loadedWorkspaceId !== activeWorkspaceId ? <p className="expense-empty">{loading ? 'Loading expenses…' : 'Expenses could not be loaded. Use Refresh to try again.'}</p> : shown.length ? <div className="expense-list">{shown.map(claim => <button key={claim.id} className="expense-row" onClick={() => void openDetail(claim)}><div className="expense-row-main"><strong>{claim.title}</strong><small>{claim.claimNumber} · {projectName(claim.projectId)} · {claim.spendDate}</small>{warning(claim) && <em><AlertTriangle size={12} /> {warning(claim)}</em>}</div><div className="expense-row-side"><strong>{money(claim.amountPaise)}</strong><span className={`expense-status ${claim.status === 'NEEDS_INFO' || claim.status === 'REJECTED' ? 'warning' : claim.status === 'APPROVED' ? 'approved' : ''}`}>{label(claim.status)}</span></div></button>)}</div> : <div className="expense-empty">{tab === 'mine' ? 'No matching expenses. Use Raise Project Expense to start.' : 'No expense approvals are waiting in this workspace.'}</div>}{loadedWorkspaceId === activeWorkspaceId && (tab === 'mine' ? moreMine : moreQueue) && <button className='btn expense-load-more' disabled={busy} onClick={() => void loadMore()}>Load more</button>}</>}
    {tab === 'budget' && <div className="expense-list">{loadedWorkspaceId !== activeWorkspaceId ? <div className="expense-empty">{loading ? 'Loading expense allocation…' : 'Expense allocation could not be loaded.'}{!loading && <button className="btn" onClick={() => void refresh()}>Retry</button>}</div> : budgets.map(item => <div className="expense-budget" key={item.id}><div><strong>{item.name}</strong><small>{item.code}</small></div><div>Approved expenses <strong>{money(item.postedPaise)}</strong></div><div>T&amp;E allocation <strong>{item.limitPaise == null ? 'Not set' : money(item.limitPaise)}</strong></div>{(role === 'pmo' || role === 'manager' && item.managerId === currentUser.id) && <button className="btn" onClick={async () => { const value = window.prompt('New T&E allocation (INR)', item.limitPaise == null ? '' : String(Number(item.limitPaise) / 100)); if (value === null) return; try { await api.put(`/expenses/budget/${item.id}`, { limit: value }); await refresh(); } catch (err) { setError(err.message); } }}>Set allocation</button>}</div>)}{loadedWorkspaceId === activeWorkspaceId && !budgets.length && <div className="expense-empty">No open projects are available.</div>}</div>}
    {tab === 'budget' && role === 'pmo' && <PolicyEditor key={activeWorkspaceId || 'none'} workspaceId={activeWorkspaceId} />}
    {selected && !editor && <div className="expense-overlay" onClick={() => setSelected(null)}><section className="expense-dialog" role="dialog" aria-modal="true" aria-label="Expense details" onClick={event => event.stopPropagation()}><div className="expense-dialog-head"><div><small>{selected.claimNumber}</small><h2>{selected.title}</h2></div><button className="expense-close" onClick={() => setSelected(null)} aria-label="Close"><X size={18} /></button></div><div className="expense-dialog-body"><div className="expense-detail-grid"><div><small>Status</small><strong>{label(selected.status)}</strong></div><div><small>Amount</small><strong>{money(selected.amountPaise)}</strong></div><div><small>Project</small><strong>{projectName(selected.projectId)}</strong></div><div><small>Category</small><strong>{label(selected.category)}</strong></div><div><small>Spend date</small><strong>{selected.spendDate}</strong></div><div><small>Merchant</small><strong>{selected.merchantName}</strong></div></div>{selectedBudget && <div className="expense-impact"><strong>Approval impact</strong><span>T&amp;E burn after decision: {money(Number(selectedBudget.postedPaise || 0) + pendingImpact)}{selectedBudget.limitPaise != null ? ` / ${money(selectedBudget.limitPaise)} allocated` : ''}</span>{selectedProject?.budget > 0 && <span>Project budget remaining: {money(Math.round((Number(selectedProject.budget) - Number(selectedProject.spent || 0)) * 100) - pendingImpact)}</span>}</div>}{warning(selected) && <div className="expense-alert expense-error"><AlertTriangle size={15} /> {warning(selected)}{selected.justification && <p>{selected.justification}</p>}</div>}{selected.rejectionOrQueryReason && <div className="expense-alert">Reviewer: {selected.rejectionOrQueryReason}</div>}{selected.descriptionNotes && <p>{selected.descriptionNotes}</p>}{selected.receipt && <div className="expense-receipt-actions"><button className="btn" onClick={() => setPreviewClaim(selected)}><FileText size={15} /> Preview receipt</button><button className="btn" onClick={() => void downloadReceipt(selected)}>Download receipt</button></div>}{selected.claimantId === currentUser.id && isPending(selected.status) && selected.claimantRole === 'manager' && <div className="expense-alert"><Clock size={15} /> Awaiting Leadership approval (self-raised claim).</div>}{['DRAFT', 'NEEDS_INFO'].includes(selected.status) && selected.claimantId === currentUser.id && <button className="btn btn-primary" onClick={editClaim}>Edit and {selected.status === 'NEEDS_INFO' ? 'resubmit' : 'submit'}</button>}{canVerify(selected) && <button className="btn" disabled={busy} onClick={() => void decide(selected, 'verify')}>Verify project allocation</button>}{canAct(selected) && <div className="expense-decisions"><button className="btn btn-primary" disabled={busy} onClick={() => void decide(selected, 'approve')}><Check size={15} /> Approve</button><button className="btn" disabled={busy} onClick={() => void decide(selected, 'request-info')}>Request info</button><button className="btn expense-reject" disabled={busy} onClick={() => void decide(selected, 'reject')}>Reject</button></div>}<h3>History</h3><div className="expense-history">{selected.history?.map(event => <div key={event.id}><strong>{label(event.action)}</strong><small>{new Date(event.createdAt).toLocaleString()} · {event.actorRole}</small>{event.comments && <p>{event.comments}</p>}</div>)}</div></div></section></div>}
    {editor && <div className="expense-overlay" onClick={() => !busy && setEditor(false)}><section className="expense-dialog" role="dialog" aria-modal="true" aria-label="Raise project expense" onClick={event => event.stopPropagation()}><div className="expense-dialog-head"><div><small>{selected?.claimNumber || 'NEW CLAIM'}</small><h2>{selected ? 'Edit expense' : 'Raise Project Expense'}</h2></div><button className="expense-close" onClick={() => setEditor(false)} aria-label="Close"><X size={18} /></button></div><form className="expense-form" onSubmit={event => { event.preventDefault(); void save(true); }}><div className="expense-fields"><label>Project<select required disabled={!!selected} value={form.projectId} onChange={event => setForm({ ...form, projectId: event.target.value })}><option value="">Select open workspace project</option>{eligible.filter(project => !activeWorkspaceId || project.workspaceId === activeWorkspaceId).map(project => <option key={project.id} value={project.id}>{project.code} · {project.name}</option>)}{selected && !eligible.some(project => project.id === selected.projectId) && <option value={selected.projectId}>{projectName(selected.projectId)}</option>}</select></label><label>Title<input required maxLength={200} value={form.title} onChange={event => setForm({ ...form, title: event.target.value })} /></label><label>Category<select value={form.category} onChange={event => setForm({ ...form, category: event.target.value })}>{categories.map(category => <option key={category} value={category}>{label(category)}</option>)}</select></label><label>Amount (INR)<input required type="number" min="0.01" step="0.01" value={form.amount} onChange={event => setForm({ ...form, amount: event.target.value })} /></label><label>Spend date<input required type="date" max={today} value={form.spendDate} onChange={event => setForm({ ...form, spendDate: event.target.value })} /></label><label>Merchant<input required maxLength={200} value={form.merchantName} onChange={event => setForm({ ...form, merchantName: event.target.value })} /></label></div><label className="expense-check"><input type="checkbox" checked={form.isBillableToClient} onChange={event => setForm({ ...form, isBillableToClient: event.target.checked })} /> Billable to client</label>{role === 'manager' && !selected && <label className="expense-check"><input type="checkbox" checked={form.assignToSelf} onChange={event => setForm({ ...form, assignToSelf: event.target.checked })} /> Assign to self for project budget review (Leadership will approve)</label>}<label>Receipt (PDF, PNG or JPG, under 10 MB)<input type="file" accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg" onChange={event => setReceipt(event.target.files?.[0] || null)} />{selected?.receipt && <small>Current: {selected.receipt.originalName}</small>}</label><label>Notes<textarea rows={3} maxLength={4000} value={form.descriptionNotes} onChange={event => setForm({ ...form, descriptionNotes: event.target.value })} /></label><label>Policy warning explanation (required for cap, budget, duplicate or late claim)<textarea rows={2} maxLength={2000} value={form.justification} onChange={event => setForm({ ...form, justification: event.target.value })} /></label><p className="expense-help">A receipt is required above ₹500 and for all Travel and Lodging claims. Team member and PMO claims go to the project manager. Manager claims go to Leadership; Leadership claims require peer approval.</p>{error && <div className="expense-alert expense-error" role="alert">{error}</div>}<div className="expense-form-actions"><button type="button" className="btn" disabled={busy} onClick={() => void save(false)}>Save draft</button><button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : selected?.status === 'NEEDS_INFO' ? 'Resubmit' : 'Submit for approval'}</button></div></form></section></div>}
    {previewClaim && <ReceiptPreview claim={previewClaim} onClose={() => setPreviewClaim(null)} />}
  </main>;
}
