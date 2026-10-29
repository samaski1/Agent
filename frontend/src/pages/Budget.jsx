import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Activity, ArrowLeft, ArrowRight, BellRing, Flame, IndianRupee, RefreshCw, TrendingUp } from 'lucide-react';
import { api } from '../services/api';
import { useApp } from '../context/AppContext';
import { SpotlightCard } from '../components/ui/spotlight';
import { formatRupees } from '../utils/currency';
import BillingWorkspace from '../components/BillingWorkspace';
import './Budget.css';

const money = paise => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(Number(paise || 0) / 100);
const displayMoney = paise => {
  const amount = Number(paise || 0) / 100;
  const unit = Math.abs(amount) >= 10000000 ? 'crore' : Math.abs(amount) >= 100000 ? 'lakh' : 'rupee';
  return formatRupees(amount, { unit, decimals: 2 });
};
const defaultMonth = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' }).slice(0, 7);

export default function Budget() {
  const { state, dispatch } = useApp();
  const { projects, currentUser, activeWorkspaceId } = state;
  const [params, setParams] = useSearchParams();
  const linkedWorkspaceId = params.get('workspaceId');
  const linkedWorkspace = state.workspaces?.find(workspace => workspace.id === linkedWorkspaceId);
  const switchingWorkspace = Boolean(linkedWorkspace && linkedWorkspace.id !== activeWorkspaceId);
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(params.get('month') || '') ? params.get('month') : defaultMonth();
  const projectId = params.get('projectId') || '';
  const [portfolio, setPortfolio] = useState({ scopeKey: '', status: 'idle', data: null, error: '' });
  const [revision, setRevision] = useState(0);
  const [alertCheck, setAlertCheck] = useState({ checking: false, message: '', error: '' });
  const alertScope = `${activeWorkspaceId || ''}:${month}`;
  const currentAlertCheck = alertCheck.scope === alertScope ? alertCheck : { checking: false, message: '', error: '' };
  const scopeKey = `${activeWorkspaceId || ''}:${month}`;
  const currentPortfolio = portfolio.scopeKey === scopeKey ? portfolio : { status: 'loading', data: null, error: '' };
  const { data: finance, error } = switchingWorkspace ? { data: null, error: '' } : currentPortfolio;
  const loading = Boolean(activeWorkspaceId) && !finance && currentPortfolio.status === 'loading';
  const visibleProjects = useMemo(() => projects.filter(project => project.workspace_id === activeWorkspaceId &&
    (String(currentUser?.role || '').toLowerCase() !== 'manager' || project.managerId === currentUser.id)), [projects, activeWorkspaceId, currentUser]);
  useEffect(() => {
    if (switchingWorkspace) dispatch({ type: 'SET_ACTIVE_WORKSPACE', payload: linkedWorkspace });
  }, [switchingWorkspace, linkedWorkspace, dispatch]);
  useEffect(() => {
    if (!linkedWorkspace || linkedWorkspace.id !== activeWorkspaceId) return;
    setParams(current => {
      const next = new URLSearchParams(current);
      next.delete('workspaceId');
      return next;
    }, { replace: true });
  }, [linkedWorkspace, activeWorkspaceId, setParams]);
  useEffect(() => {
    if (!activeWorkspaceId || switchingWorkspace) return;
    let alive = true;
    setPortfolio(previous => ({ scopeKey, status: 'loading', data: previous.scopeKey === scopeKey ? previous.data : null, error: '' }));
    api.get(`/billing/portfolio?workspaceId=${encodeURIComponent(activeWorkspaceId)}&month=${month}`)
      .then(result => { if (alive) setPortfolio({ scopeKey, status: 'ready', data: result, error: '' }); })
      .catch(err => { if (alive) setPortfolio(previous => ({ scopeKey, status: 'error', data: previous.scopeKey === scopeKey ? previous.data : null, error: err.message })); });
    return () => { alive = false; };
  }, [activeWorkspaceId, month, revision, scopeKey, switchingWorkspace]);
  useEffect(() => {
    if (!activeWorkspaceId) return;
    const refresh = () => { if (document.visibilityState === 'visible') setRevision(value => value + 1); };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    const timer = window.setInterval(refresh, 30000);
    return () => { window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', refresh); window.clearInterval(timer); };
  }, [activeWorkspaceId]);
  const updateParams = patch => setParams(current => {
    const next = new URLSearchParams(current);
    Object.entries(patch).forEach(([key, value]) => value ? next.set(key, value) : next.delete(key));
    return next;
  });
  const rows = finance?.projects || [];
  const totals = finance?.totals || {};
  const budgetUsed = Number(totals.budgetPaise) > 0 ? Math.max(0, Math.round(Number(totals.actualPaise || 0) / Number(totals.budgetPaise) * 100)) : 0;
  const monthlyCost = rows.reduce((sum, row) => sum + Number(row.monthly?.actualPaise || 0), 0);
  const monthShare = Number(totals.actualPaise) > 0 ? Math.max(0, Math.round(monthlyCost / Number(totals.actualPaise) * 100)) : 0;
  const selected = rows.find(row => row.projectId === projectId);
  const highUtilization = rows.filter(row => Number(row.budgetPaise) > 0 && Number(row.actualPaise) * 5 >= Number(row.budgetPaise) * 4);
  const checkAlerts = async () => {
    const scope = alertScope;
    setAlertCheck({ scope, checking: true, message: '', error: '' });
    try {
      const result = await api.post('/billing/budget-alerts/check', { workspaceId: activeWorkspaceId, month });
      const count = result.projects.length;
      setAlertCheck({ scope, checking: false, error: '', message: count
        ? `${count} ${count === 1 ? 'project is' : 'projects are'} at or above 80%. ${result.notificationsSent ? `${result.notificationsSent} new notification${result.notificationsSent === 1 ? '' : 's'} sent.` : 'Notifications were already sent for this month.'}`
        : 'No projects have reached 80% of their approved budget.' });
      setRevision(value => value + 1);
    } catch (err) { setAlertCheck({ scope, checking: false, message: '', error: err.message }); }
  };
  return <main className="finance-page">
    <header className="finance-heading">
      <div><h1>Budget overview</h1><p>Portfolio totals and project billing in one place.</p></div>
      <div className="finance-toolbar"><label>As of month <input type="month" value={month} onChange={event => updateParams({ month: event.target.value })} /></label><button type="button" aria-label="Refresh financial figures" onClick={() => setRevision(value => value + 1)}><RefreshCw size={16} /></button><button type="button" className="finance-alert-trigger" onClick={checkAlerts} disabled={!activeWorkspaceId || loading || currentAlertCheck.checking}><BellRing size={16} /> {currentAlertCheck.checking ? 'Checking…' : 'Check 80% alerts'}</button></div>
    </header>
    {!activeWorkspaceId && <div className="finance-message">Choose a workspace to view project finances.</div>}
    {error && <div className="finance-message" role="alert">{error}</div>}
    {loading && <div className="finance-loading" role="status">Loading project finances…</div>}
    {finance && highUtilization.length > 0 && <section className="finance-utilization-alert" role="alert"><BellRing size={18} /><div><strong>Budget utilization alert</strong><p>{highUtilization.length} {highUtilization.length === 1 ? 'project has' : 'projects have'} reached 80% of approved budget.</p><div className="finance-utilization-list">{highUtilization.map(row => <button type="button" key={row.projectId} onClick={() => updateParams({ projectId: row.projectId })}>{row.projectName} <strong>{(Number(row.actualPaise) / Number(row.budgetPaise) * 100).toFixed(1)}%</strong><ArrowRight size={14} /></button>)}</div></div></section>}
    {(currentAlertCheck.message || currentAlertCheck.error) && <div className={`finance-check-result ${currentAlertCheck.error ? 'finance-check-error' : ''}`} role={currentAlertCheck.error ? 'alert' : 'status'}>{currentAlertCheck.error || currentAlertCheck.message}</div>}
    {!projectId && finance && <>
      <div className="grid-4 finance-overview-metrics">
        <SpotlightCard className="metric-card"><div className="finance-metric-top"><span className="metric-label">Total Allocated</span><IndianRupee size={16} color="var(--brand-primary)" /></div><div className="finance-metric-reading"><span className="metric-value">{displayMoney(totals.budgetPaise)}</span><span className="finance-metric-unit">approved budget</span></div><div className="metric-progress-track"><div className="metric-progress-fill" style={{ width: Number(totals.budgetPaise) > 0 ? '100%' : '0%', background: 'var(--brand-primary)' }} /></div></SpotlightCard>
        <SpotlightCard className="metric-card"><div className="finance-metric-top"><span className="metric-label">Actual Expenditure</span><TrendingUp size={16} color="var(--info)" /></div><div className="finance-metric-reading"><span className="metric-value">{displayMoney(totals.actualPaise)}</span><span className="finance-metric-unit">includes {displayMoney(totals.bookedLaborPaise)} confirmed booking cost</span></div><div className="metric-progress-track"><div className="metric-progress-fill" style={{ width: `${Math.min(100, budgetUsed)}%`, background: 'var(--info)' }} /></div></SpotlightCard>
        <SpotlightCard className="metric-card"><div className="finance-metric-top"><span className="metric-label">Budget Used</span><Activity size={16} color="var(--warning)" /></div><div className="finance-metric-reading"><span className="metric-value" style={{ color: 'var(--warning)' }}>{Number(totals.budgetPaise) > 0 ? `${budgetUsed}%` : 'No budget'}</span><span className="finance-metric-unit">of approved budget</span></div><div className="metric-progress-track"><div className="metric-progress-fill" style={{ width: `${Math.min(100, budgetUsed)}%`, background: 'var(--warning)' }} /></div></SpotlightCard>
        <SpotlightCard className="metric-card"><div className="finance-metric-top"><span className="metric-label">This Month's Cost</span><Flame size={16} color="var(--danger)" /></div><div className="finance-metric-reading"><span className="metric-value">{displayMoney(monthlyCost)}</span><span className="finance-metric-unit">{displayMoney(rows.reduce((sum, row) => sum + Number(row.monthly?.bookedLaborPaise || 0), 0))} confirmed booking cost</span></div><div className="metric-progress-track"><div className="metric-progress-fill" style={{ width: `${Math.min(100, monthShare)}%`, background: 'var(--danger)' }} /></div></SpotlightCard>
      </div>
      <section className="finance-card finance-projects"><div className="finance-section-head"><div><h2>Projects</h2><p>Select a project to review costs, planning and client billing.</p></div><span className="finance-project-count">{rows.length} {rows.length === 1 ? 'project' : 'projects'}</span></div>
        <div className="finance-table-wrap"><table className="finance-table"><thead><tr><th scope="col">Project</th><th scope="col">Approved budget</th><th scope="col">Actual cost</th><th scope="col">Remaining</th><th scope="col">Client billing</th><th scope="col"><span className="sr-only">Open project</span></th></tr></thead><tbody>{rows.map(row => <tr key={row.projectId} onClick={() => updateParams({ projectId: row.projectId })}>
          <td className="finance-project-name"><strong>{row.projectName}</strong><small>{row.projectCode}</small></td>
          <td className="finance-table-amount">{money(row.budgetPaise)}</td>
          <td className="finance-table-amount">{money(row.actualPaise)}</td>
          <td className={`finance-table-amount ${row.remainingPaise < 0 ? 'finance-danger' : ''}`}>{money(row.remainingPaise)}</td>
          <td><div className="finance-billing-values"><span>Invoiced <strong>{money(row.invoicedPaise)}</strong></span><span>Collected <strong>{money(row.collectedPaise)}</strong></span></div></td>
          <td className="finance-table-action"><button type="button" aria-label={`View ${row.projectName} financial details`} onClick={event => { event.stopPropagation(); updateParams({ projectId: row.projectId }); }}>View <ArrowRight size={15} /></button></td>
        </tr>)}</tbody></table></div>{!rows.length && !loading && <div className="finance-loading">No projects are available in this workspace.</div>}
      </section>
    </>}
    {projectId && selected && <><button className="finance-back" type="button" onClick={() => updateParams({ projectId: '', billingTab: '' })}><ArrowLeft size={15} /> Portfolio</button><BillingWorkspace projects={visibleProjects} currentUser={currentUser} onFinancialChange={() => setRevision(value => value + 1)} /></>}
    {projectId && finance && !selected && !loading && <div className="finance-message">This project is unavailable in your workspace. <button type="button" onClick={() => updateParams({ projectId: '' })}>View portfolio</button></div>}
  </main>;
}
