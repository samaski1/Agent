import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ArrowRight, CalendarClock, CheckCircle2, ChevronDown, FolderKanban, IndianRupee, RefreshCw, ShieldAlert, Sparkles } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import PMOAIAgent from '../components/PMOAIAgent';
import { groupWatchProjects } from './leadershipWatch';
import './LeadershipBriefing.css';

const labels = { change: 'Change request', expense: 'Expense', leave: 'Leave', report: 'Status report', delivery: 'Delivery', escalation: 'Escalation', budget: 'Budget', booking: 'Team billing' };
const money = paise => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(paise || 0) / 100);
const dateLabel = value => value ? new Date(`${String(value).slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : 'No due date';
const currentMonth = timezone => new Date().toLocaleDateString('sv-SE', { timeZone: timezone || 'Asia/Kolkata' }).slice(0, 7);
const validMonth = value => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(value || ''));

function Stat({ icon: Icon, label, value, detail, tone }) {
  return <article className={`leader-stat ${tone || ''}`}><div className="leader-stat-top"><span>{label}</span><Icon size={17} aria-hidden="true" /></div><strong>{value}</strong><small>{detail}</small></article>;
}

function WatchProject({ group }) {
  const item = group.primary;
  const otherItems = group.items.slice(1);
  const urgent = ['Critical', 'High'].includes(group.severity);
  return <article className="leader-watch">
    <span className={`leader-watch-mark ${urgent ? 'high' : ''}`}><AlertTriangle size={16} aria-hidden="true" /></span>
    <div className="leader-watch-content">
      <div className="leader-watch-heading"><strong>{group.projectName}</strong><span className={`leader-watch-priority ${urgent ? 'high' : ''}`}>{group.severity}</span><span className="leader-watch-count">{group.items.length} {group.items.length === 1 ? 'exception' : 'exceptions'}</span></div>
      <span className="leader-watch-type">{labels[item.type]}</span>
      <h3>{item.title}</h3><p>{item.detail}</p>
      {otherItems.length > 0 && <details className="leader-watch-details"><summary>View {otherItems.length} more {otherItems.length === 1 ? 'exception' : 'exceptions'}</summary><ul>{otherItems.map(other => <li key={other.key}><span>{labels[other.type]} · {other.severity}</span><Link to={other.href}>{other.title} <ArrowRight size={13} aria-hidden="true" /></Link><small>{other.detail}</small></li>)}</ul></details>}
    </div>
    <Link to={item.href} aria-label={`Open ${item.title} for ${group.projectName}`}><ArrowRight size={17} /></Link>
  </article>;
}

export default function LeadershipBriefing({ decisionsOnly = false }) {
  const { state } = useApp();
  const [params, setParams] = useSearchParams();
  const workspaceId = state.activeWorkspaceId;
  const workspace = state.workspaces?.find(item => item.id === workspaceId) || state.activeWorkspace;
  const month = validMonth(params.get('month')) ? params.get('month') : currentMonth(workspace?.timezone);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState({ key: '', data: null, loading: false, error: '' });
  const [showAllWatch, setShowAllWatch] = useState(false);
  const [decisionType, setDecisionType] = useState('all');
  const [search, setSearch] = useState('');
  const key = `${workspaceId || ''}:${month}`;
  const current = result.key === key ? result : { data: null, loading: Boolean(workspaceId), error: '' };
  const data = current.data;

  useEffect(() => {
    if (!workspaceId) return undefined;
    let active = true;
    setResult({ key, data: null, loading: true, error: '' });
    api.get(`/leadership/briefing?workspaceId=${encodeURIComponent(workspaceId)}&month=${encodeURIComponent(month)}`)
      .then(value => { if (active) setResult({ key, data: value, loading: false, error: '' }); })
      .catch(error => { if (active) setResult({ key, data: null, loading: false, error: error.message || 'Briefing could not be loaded.' }); });
    return () => { active = false; };
  }, [workspaceId, month, key, revision]);
  useEffect(() => {
    let timer;
    const refresh = () => { clearTimeout(timer); timer = setTimeout(() => setRevision(value => value + 1), 250); };
    const onVisibility = () => { if (document.visibilityState === 'visible') refresh(); };
    window.addEventListener('pmo-data-revision', refresh);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', onVisibility);
    return () => { clearTimeout(timer); window.removeEventListener('pmo-data-revision', refresh); window.removeEventListener('focus', refresh); document.removeEventListener('visibilitychange', onVisibility); };
  }, []);
  useEffect(() => { setShowAllWatch(false); setDecisionType('all'); setSearch(''); }, [workspaceId]);
  const decisions = useMemo(() => (data?.decisions || []).filter(item =>
    (decisionType === 'all' || item.type === decisionType) &&
    (!search.trim() || `${item.title} ${item.projectName} ${labels[item.type]}`.toLowerCase().includes(search.trim().toLowerCase()))
  ), [data, decisionType, search]);
  const visibleDecisions = decisionsOnly ? decisions : decisions.slice(0, 5);
  const watchProjects = useMemo(() => groupWatchProjects(data?.watch || []), [data?.watch]);
  const watch = showAllWatch ? watchProjects : watchProjects.slice(0, 6);
  const asOf = data?.asOf && new Date(data.asOf).toLocaleString('en-IN', { timeZone: data.workspace.timezone, day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

  return <main className="leader-page">
    <header className="leader-header">
      <div><p className="leader-eyebrow">LEADERSHIP · {workspace?.name || 'WORKSPACE'}</p><h1>{decisionsOnly ? 'Decisions to review' : 'Leadership briefing'}</h1><p>{decisionsOnly ? 'Open each request to review its evidence and record a decision.' : 'A clear view of the decisions, delivery risks and costs in this workspace.'}</p></div>
      <div className="leader-toolbar"><label>As of month<input type="month" value={month} onChange={event => setParams(previous => { const next = new URLSearchParams(previous); next.set('month', event.target.value); return next; })} /></label><button type="button" onClick={() => setRevision(value => value + 1)} aria-label="Refresh leadership briefing" title="Refresh" disabled={!workspaceId || current.loading}><RefreshCw size={17} /></button></div>
    </header>
    {!workspaceId && <div className="leader-notice">Select a workspace to view its Leadership briefing.</div>}
    {current.loading && <div className="leader-notice" role="status">Loading this workspace’s briefing…</div>}
    {current.error && <div className="leader-notice leader-error" role="alert">{current.error} <button type="button" onClick={() => setRevision(value => value + 1)}>Retry</button></div>}
    {data && <>
      <div className="leader-meta"><span>Selected workspace: <strong>{data.workspace.name}</strong></span><span>Updated {asOf} · {data.workspace.timezone}</span></div>
      <section className="leader-stats" aria-label="Leadership overview">
        <Stat icon={CheckCircle2} label="My pending decisions" value={data.counts.decisions} detail="Open for review" tone={data.counts.decisions ? 'attention' : ''} />
        <Stat icon={FolderKanban} label="Projects needing attention" value={data.counts.projectsNeedingAttention} detail="Delay, risk or missing forecast" tone={data.counts.projectsNeedingAttention ? 'attention' : ''} />
        <Stat icon={ShieldAlert} label="Budget alerts" value={data.counts.budgetAlerts} detail="At or above 80% used" tone={data.counts.budgetAlerts ? 'danger' : ''} />
        <Stat icon={IndianRupee} label="This month’s cost" value={money(data.counts.monthlyCostPaise)} detail={`${money(data.financialTotals.bookedLaborPaise)} booked · ${money(data.financialTotals.approvedLaborPaise)} approved labor`} />
      </section>

      <div className={decisionsOnly ? 'leader-single' : 'leader-main-grid'}>
        <section className="leader-panel" id="decisions">
          <div className="leader-panel-head"><div><p className="leader-eyebrow">YOUR ACTIONS</p><h2>Decisions to review <span>{data.counts.decisions}</span></h2></div>{!decisionsOnly && <Link to={`/leadership/decisions?month=${encodeURIComponent(month)}`}>View all <ArrowRight size={15} /></Link>}</div>
          {decisionsOnly && <div className="leader-filters"><label>Type<select value={decisionType} onChange={event => setDecisionType(event.target.value)}><option value="all">All decisions</option>{['change', 'expense', 'leave', 'report'].map(type => <option value={type} key={type}>{labels[type]}</option>)}</select></label><label>Find<input value={search} onChange={event => setSearch(event.target.value)} placeholder="Project or request" /></label></div>}
          <div className="leader-list">{visibleDecisions.map(item => <article className="leader-item" key={item.key}><div className="leader-item-top"><span className={`leader-tag ${item.type}`}>{labels[item.type]}</span><span className={item.dueDate && item.dueDate < data.today ? 'leader-overdue' : ''}><CalendarClock size={13} /> {dateLabel(item.dueDate)}</span></div><h3>{item.title}</h3><p>{item.projectName} · {item.impactPaise != null ? `Impact ${money(item.impactPaise)}` : item.impact}</p><Link className="leader-review" to={item.href}>Review <ArrowRight size={15} /></Link></article>)}</div>
          {!visibleDecisions.length && <div className="leader-empty">{decisionsOnly && (decisionType !== 'all' || search) ? 'No decisions match these filters.' : 'No decisions need your review right now.'}</div>}
        </section>

        {!decisionsOnly && <section className="leader-panel" aria-label="Projects to watch"><div className="leader-panel-head"><div><p className="leader-eyebrow">EXCEPTIONS</p><h2>Projects to watch <span>{watchProjects.length}</span></h2></div><Link to={`/budget?month=${encodeURIComponent(month)}`}>Open finance <ArrowRight size={15} /></Link></div><div className="leader-list">{watch.map(group => <WatchProject group={group} key={group.projectId || group.projectName} />)}</div>{!watch.length && <div className="leader-empty">No delivery or finance exceptions in this workspace.</div>}{watchProjects.length > 6 && <button className="leader-more" type="button" onClick={() => setShowAllWatch(value => !value)}>{showAllWatch ? 'Show fewer' : `Show all ${watchProjects.length} projects`} <ChevronDown size={15} /></button>}</section>}
      </div>

      {!decisionsOnly && <section className="leader-panel leader-portfolio"><div className="leader-panel-head"><div><p className="leader-eyebrow">PORTFOLIO POSITION</p><h2>Projects <span>{data.portfolio.length}</span></h2></div><Link to="/projects">View projects <ArrowRight size={15} /></Link></div><div className="leader-portfolio-head" aria-hidden="true"><span>Project / manager</span><span>Delivery</span><span>Forecast finish</span><span>Budget used</span><span>Remaining</span><span>This month</span></div><div className="leader-portfolio-rows">{data.portfolio.map(project => <Link className="leader-project-row" to={`/projects/${encodeURIComponent(project.projectId)}`} key={project.projectId}><span className="leader-project-name"><strong>{project.name}</strong><small>{project.code} · {project.managerName}</small></span><span className="leader-project-delivery"><b className={`leader-status ${project.deliveryStatus.toLowerCase().replaceAll(' ', '-')}`}>{project.deliveryStatus}</b><small>{project.deliveryReason}</small></span><span data-label="Forecast finish">{project.forecastFinish ? dateLabel(project.forecastFinish) : 'Needs forecast'}</span><span data-label="Budget used">{project.budgetPaise > 0 ? `${(project.actualPaise / project.budgetPaise * 100).toFixed(1)}%` : 'No budget'}</span><span data-label="Remaining">{project.budgetPaise > 0 ? money(project.remainingPaise) : 'No budget'}</span><span data-label="This month"><strong>{money(project.monthlyCostPaise)}</strong><small>{money(project.monthlyBookedLaborPaise)} booked · {money(project.monthlyApprovedLaborPaise)} approved labor</small></span></Link>)}</div>{!data.portfolio.length && <div className="leader-empty">No projects in this workspace yet.</div>}</section>}
      {!decisionsOnly && <details className="leader-ai"><summary><Sparkles size={16} /> Ask the PMO assistant <ChevronDown size={16} /></summary><div><PMOAIAgent embedded /></div></details>}
    </>}
  </main>;
}
