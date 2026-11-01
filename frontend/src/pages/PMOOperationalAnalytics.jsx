import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, ArrowUpRight, Clock3, GitBranch, LayoutDashboard, RefreshCw, Search, UsersRound } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import { summarizePmoOperations } from '../utils/pmoOperationalAnalytics';
import { withWorkspace } from '../utils/workspaceLinks';
import './PMOOperationalAnalytics.css';

const date = value => value ? new Date(`${String(value).slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '—';
const status = value => String(value || 'Unknown').replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, letter => letter.toUpperCase());
const stages = [['NOT_STARTED', 'New'], ['ASSIGNEE', 'Owner'], ['MANAGER', 'Manager'], ['PMO', 'PMO'], ['LEADERSHIP', 'Leadership']];
const ANALYTICS_RESOURCES = new Set(['*', 'tasks', 'projects', 'risks', 'escalations', 'dependencies', 'assumptions', 'issues', 'change-requests', 'workspaces', 'task-delay-reports', 'pmo']);

function DeliveryDonut({ delivery }) {
  const radius = 73;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  const segments = [
    { label: 'On track', count: delivery.onTrack, color: 'var(--brand-primary)' },
    { label: 'At risk', count: delivery.atRisk, color: 'var(--warning)' },
    { label: 'Delayed', count: delivery.delayed, color: 'var(--danger)' }
  ];
  return <div className="pmo-analytics-donut-layout">
    <svg className="pmo-analytics-donut" viewBox="0 0 200 200" role="img" aria-label={`${delivery.onTrack} on track, ${delivery.atRisk} at risk, ${delivery.delayed} delayed`}>
      <circle cx="100" cy="100" r={radius} fill="none" stroke="var(--bg-subtle)" strokeWidth="15" />
      {segments.map(segment => {
        const length = delivery.total ? segment.count / delivery.total * circumference : 0;
        const element = <circle key={segment.label} cx="100" cy="100" r={radius} fill="none" stroke={segment.color} strokeWidth="15" strokeDasharray={`${length} ${circumference - length}`} strokeDashoffset={-offset} transform="rotate(-90 100 100)" />;
        offset += length;
        return element;
      })}
      <text x="100" y="95" textAnchor="middle" className="pmo-analytics-donut-number">{delivery.total}</text>
      <text x="100" y="118" textAnchor="middle" className="pmo-analytics-donut-label">ACTIVE PROJECTS</text>
    </svg>
    <div className="pmo-analytics-donut-legend">{segments.map(segment => <div key={segment.label}><span className="pmo-analytics-dot" style={{ background: segment.color }} /><span>{segment.label}</span><strong>{segment.count}</strong></div>)}</div>
  </div>;
}

function ThroughputChart({ weeks }) {
  if (!weeks.length) return <p className="pmo-analytics-empty">No completion history is available.</p>;
  if (weeks.every(item => item.completed === 0)) return <p className="pmo-analytics-empty">No tasks were completed in the last four weeks.</p>;
  const max = Math.max(1, ...weeks.map(item => item.completed));
  return <div className="pmo-analytics-column-chart" role="img" aria-label={weeks.map(item => `${date(item.weekStart)}: ${item.completed} completed`).join('; ')}>
    <div className="pmo-analytics-chart-plot">
      <div className="pmo-analytics-chart-grid"><span>{max}</span><span>{Math.round(max / 2)}</span><span>0</span></div>
      <div className="pmo-analytics-column-group">{weeks.map((item, index) => <div className="pmo-analytics-column" key={item.weekStart} style={{ '--bar-height': `${item.completed / max * 82}%` }}>
        <strong>{item.completed}</strong><div className={'pmo-analytics-column-bar ' + (index === weeks.length - 1 ? 'current' : '')} />
      </div>)}</div>
    </div>
    <div className="pmo-analytics-column-axis">{weeks.map(item => <span key={item.weekStart}>{date(item.weekStart)}</span>)}</div>
  </div>;
}

function CapacityChart({ weeks, peopleCount }) {
  if (!weeks.length || !peopleCount || weeks.every(item => item.available === 0 && item.allocated === 0)) return <p className="pmo-analytics-empty">No recorded capacity is available for this workspace.</p>;
  const max = Math.max(1, ...weeks.flatMap(item => [item.available, item.allocated]));
  return <>
    <div className="pmo-analytics-capacity-legend"><span><i className="available" /> Available hours</span><span><i className="allocated" /> Allocated hours</span></div>
    <div className="pmo-analytics-capacity-chart" role="img" aria-label={weeks.map(item => `${date(item.weekStart)}: ${Math.round(item.available)} available hours, ${Math.round(item.allocated)} allocated hours`).join('; ')}>
      {weeks.map(item => <div className="pmo-analytics-capacity-week" key={item.weekStart}>
        <div className="pmo-analytics-capacity-plot"><div className="pmo-analytics-capacity-pair"><span className="available" style={{ height: `${item.available / max * 100}%` }} /><span className={item.allocated > item.available ? 'overloaded' : 'allocated'} style={{ height: `${item.allocated / max * 100}%` }} /></div></div>
        <strong>{item.available > 0 ? `${item.utilization}%` : item.allocated > 0 ? 'No capacity' : 'No data'}</strong><span className="pmo-analytics-capacity-date">{date(item.weekStart)}</span><small>{Math.round(item.allocated)}h / {Math.round(item.available)}h</small>
      </div>)}
    </div>
    {weeks.some(item => item.missingEffort) && <p className="pmo-analytics-note">Some tasks have no remaining effort recorded, so allocation may be understated.</p>}
  </>;
}

function Metric({ icon: Icon, label, value, detail, tone, href }) {
  return <a className={'pmo-analytics-metric ' + tone} href={href}><div className="pmo-analytics-metric-top"><span>{label}</span><span className="pmo-analytics-metric-icon"><Icon size={16} aria-hidden="true" /></span></div><strong>{value}</strong><span className="pmo-analytics-metric-foot">{detail}<ArrowUpRight size={14} aria-hidden="true" /></span></a>;
}

export default function PMOOperationalAnalytics() {
  const { state } = useApp();
  const [workspaceId, setWorkspaceId] = useState('all');
  useEffect(() => { setWorkspaceId(state.activeWorkspaceId || 'all'); }, [state.activeWorkspaceId]);
  const [snapshotResult, setSnapshot] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [teamSearch, setTeamSearch] = useState('');
  const [teamFilter, setTeamFilter] = useState('all');
  const lastWorkspace = useRef(workspaceId);
  const lastLoadAt = useRef(0);
  const requestSequence = useRef(0);
  const currentWorkspace = useRef(workspaceId);
  currentWorkspace.current = workspaceId;

  useEffect(() => {
    const sequence = requestSequence;
    let active = true;
    if (lastWorkspace.current !== workspaceId) { setSnapshot(null); setTeamSearch(''); setTeamFilter('all'); lastWorkspace.current = workspaceId; }
    setLoading(true);
    setError('');
    const load = async () => {
      const request = ++requestSequence.current;
      try {
        const response = await api.get('/pmo/dashboard' + (workspaceId === 'all' ? '' : `?workspaceId=${encodeURIComponent(workspaceId)}`));
        if (active && request === requestSequence.current && currentWorkspace.current === workspaceId) {
          lastLoadAt.current = Date.now();
          setSnapshot({ workspaceId, data: response });
          setError('');
        }
      } catch (err) {
        if (active && request === requestSequence.current && currentWorkspace.current === workspaceId) setError(err.message || 'Could not load PMO analytics.');
      } finally {
        if (active && request === requestSequence.current && currentWorkspace.current === workspaceId) setLoading(false);
      }
    };
    void load();
    let revisionTimer;
    const onRevision = event => {
      const resources = event.detail?.resources;
      if (resources && !resources.some(resource => ANALYTICS_RESOURCES.has(resource))) return;
      clearTimeout(revisionTimer);
      revisionTimer = setTimeout(() => {
        if (active && document.visibilityState === 'visible' && Date.now() - lastLoadAt.current > 1500) void load();
      }, 350);
    };
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible' && !document.documentElement.classList.contains('pmo-scrolling')) void load();
    }, 90000);
    window.addEventListener('pmo-data-revision', onRevision);
    return () => { active = false; ++sequence.current; clearInterval(timer); clearTimeout(revisionTimer); window.removeEventListener('pmo-data-revision', onRevision); };
  }, [workspaceId, refreshKey]);

  const snapshot = snapshotResult?.workspaceId === workspaceId ? snapshotResult.data : null;
  const data = useMemo(() => snapshot ? summarizePmoOperations(snapshot) : null, [snapshot]);
  const workspaces = (state.workspaces || []).filter(item => item.status === 'active');
  const workspaceForProject = id => snapshot?.projectsStatus?.find(project => project.id === id)?.workspaceId;
  const attentionCount = data ? data.delivery.atRisk + data.delivery.delayed : 0;
  const overdueCount = data?.overdueAge.reduce((total, item) => total + item.count, 0) || 0;
  const peakAge = Math.max(1, ...(data?.overdueAge || []).map(item => item.count));
  const visibleTeam = (data?.team || []).filter(item => {
    const matchesName = String(item.name || '').toLowerCase().includes(teamSearch.trim().toLowerCase());
    const matchesFilter = teamFilter === 'all' || (teamFilter === 'overloaded' && item.utilization > 100) ||
      (teamFilter === 'needs-data' && (item.utilization == null || Number(item.datedCompletions || 0) < 3 || item.onTimeRate == null));
    return matchesName && matchesFilter;
  });

  return <main className="pmo-analytics">
    <header className="pmo-analytics-hero">
      <div><p className="pmo-analytics-eyebrow">PMO / ANALYTICS</p><h1>Portfolio pulse</h1><p className="pmo-analytics-hero-copy">A clear view of delivery pace, capacity pressure, and work holding your projects back.</p></div>
      <div className="pmo-analytics-hero-actions"><Link to="/dashboard/pmo"><LayoutDashboard size={16} /> Dashboard</Link><button type="button" onClick={() => setRefreshKey(key => key + 1)} disabled={loading}><RefreshCw size={16} className={loading ? 'loading' : ''} /> Refresh</button></div>
    </header>
    <div className="pmo-analytics-toolbar"><label htmlFor="pmo-analytics-workspace">Workspace<select id="pmo-analytics-workspace" value={workspaceId} onChange={event => { setWorkspaceId(event.target.value); setLoading(true); setError(''); }}><option value="all">All active workspaces</option>{workspaces.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><span>{snapshot?.meta?.asOf ? `Updated ${new Date(snapshot.meta.asOf).toLocaleString('en-IN', { timeZone: snapshot.meta.timezone || 'Asia/Kolkata' })} · ${snapshot.meta.timezone || 'Asia/Kolkata'}` : 'Waiting for data'}</span></div>
    {data && <nav className="pmo-analytics-jump" aria-label="Analytics sections"><span>EXPLORE</span><a href="#pmo-analytics-delivery">Delivery</a><a href="#pmo-analytics-capacity">Capacity</a><a href="#pmo-analytics-bottlenecks">Bottlenecks</a><a href="#pmo-analytics-response">Response</a><a href="#pmo-analytics-team">Team</a></nav>}
    {error && <div className="pmo-analytics-error" role="alert">{error}{snapshot ? ' Showing the last successful snapshot.' : ''} <button onClick={() => setRefreshKey(key => key + 1)}>Try again</button></div>}
    {loading && !snapshot && <div className="pmo-analytics-state" role="status">Loading delivery analytics…</div>}
    {!loading && !snapshot && !error && <div className="pmo-analytics-state">No operational data is available for this workspace.</div>}
    {data && <>
      <section className="pmo-analytics-metrics" aria-label="Portfolio metrics">
        <Metric icon={Activity} label="Projects needing attention" value={attentionCount} detail={data.delivery.total + ' active projects'} tone="amber" href="#pmo-analytics-delivery" />
        <Metric icon={Clock3} label="Overdue tasks" value={overdueCount} detail={data.silentCount + ' without recent activity'} tone="red" href="#pmo-analytics-response" />
        <Metric icon={GitBranch} label="Root bottlenecks" value={data.bottlenecks.rootCount} detail={data.bottlenecks.affectedTasks + ' downstream tasks affected'} tone="green" href="#pmo-analytics-bottlenecks" />
        <Metric icon={UsersRound} label="People over capacity" value={snapshot?.overviewKpis?.overloadedPeople ?? 'Needs data'} detail="Any week in the next five" tone="blue" href="#pmo-analytics-capacity" />
      </section>

      <div id="pmo-analytics-delivery" className="pmo-analytics-grid pmo-analytics-lead-grid">
        <section className="pmo-analytics-card"><div className="pmo-analytics-card-head"><div><span className="pmo-analytics-section-index">01 / DELIVERY</span><h2>Project health</h2><p>Current forecast status for active projects</p></div><span className="pmo-analytics-head-chip">Live status</span></div><DeliveryDonut delivery={data.delivery} /></section>
        <section className="pmo-analytics-card"><div className="pmo-analytics-card-head"><div><span className="pmo-analytics-section-index">02 / MOMENTUM</span><h2>Delivery pace</h2><p>Tasks completed each week, last four weeks</p></div><strong className="pmo-analytics-head-value">{data.throughput.at(-1)?.completed ?? '—'}<small>this week</small></strong></div><ThroughputChart weeks={data.throughput} /></section>
      </div>

      <section id="pmo-analytics-capacity" className="pmo-analytics-card pmo-analytics-capacity-card"><div className="pmo-analytics-card-head"><div><span className="pmo-analytics-section-index">03 / CAPACITY</span><h2>Demand against availability</h2><p>Five-week outlook based on recorded effort, capacity, and leave</p></div><span className="pmo-analytics-head-chip">{data.peopleWithCapacity} people</span></div><CapacityChart weeks={data.capacity} peopleCount={data.peopleWithCapacity} /></section>

      <div id="pmo-analytics-bottlenecks" className="pmo-analytics-grid pmo-analytics-focus-grid">
        <section className="pmo-analytics-card"><div className="pmo-analytics-card-head"><div><span className="pmo-analytics-section-index">04 / DEPENDENCIES</span><h2>What is holding work back</h2><p>Root tasks with the greatest downstream impact</p></div><span className="pmo-analytics-head-chip">{data.bottlenecks.circularTaskCount} in circular links</span></div>
          <div className="pmo-analytics-impact-strip"><div><strong>{data.bottlenecks.affectedTasks}</strong><span>downstream tasks</span></div><div><strong>{data.bottlenecks.affectedMilestones}</strong><span>linked milestones</span></div></div>
          {data.bottlenecks.roots.length ? <div className="pmo-analytics-item-list">{data.bottlenecks.roots.map((item, index) => <Link to={withWorkspace(`/tasks?taskId=${encodeURIComponent(item.taskId)}`, workspaceForProject(item.projectId))} key={item.taskId}><span className="pmo-analytics-rank">{String(index + 1).padStart(2, '0')}</span><span className="pmo-analytics-item-main"><strong>{item.title}</strong><small>{item.projectName}{item.assigneeName ? ` · ${item.assigneeName}` : ''}{item.milestoneImpact?.length ? ` · ${item.milestoneImpact.length} milestone${item.milestoneImpact.length === 1 ? '' : 's'}` : ''}</small></span><span className="pmo-analytics-impact-value">{item.downstreamBlocked || 0}<small>blocked</small></span><ArrowUpRight size={15} /></Link>)}</div> : <p className="pmo-analytics-empty">No root bottlenecks recorded.</p>}
        </section>
        <section className="pmo-analytics-card"><div className="pmo-analytics-card-head"><div><span className="pmo-analytics-section-index">05 / PRIORITY</span><h2>Projects to watch</h2><p>Delayed and at-risk work, highest risk first</p></div><span className="pmo-analytics-head-chip">{attentionCount} projects</span></div>
          {data.priorityProjects.length ? <div className="pmo-analytics-item-list">{data.priorityProjects.map(item => <Link to={withWorkspace(`/projects/${encodeURIComponent(item.id)}`, item.workspaceId)} key={item.id}><span className={'pmo-analytics-project-indicator ' + (item.deliveryStatus === 'DELAYED' ? 'late' : 'risk')} /><span className="pmo-analytics-item-main"><strong>{item.name}</strong><small>{item.managerName} · {item.activeBlockers} blockers</small></span><span className={'pmo-analytics-status ' + (item.deliveryStatus === 'DELAYED' ? 'late' : 'risk')}>{status(item.deliveryStatus)}</span><ArrowUpRight size={15} /></Link>)}</div> : <p className="pmo-analytics-empty">No at-risk or delayed projects.</p>}
        </section>
      </div>

      <div id="pmo-analytics-response" className="pmo-analytics-grid pmo-analytics-signals-grid">
        <section className="pmo-analytics-card"><div className="pmo-analytics-card-head"><div><span className="pmo-analytics-section-index">06 / TIMELINESS</span><h2>Overdue ageing</h2><p>Open tasks past their working deadline</p></div><strong className="pmo-analytics-head-value">{overdueCount}<small>tasks</small></strong></div><div className="pmo-analytics-age-bars">{data.overdueAge.map((item, index) => <div key={item.label}><div className="pmo-analytics-age-label"><span>{item.label}</span><strong>{item.count}</strong></div><div className="pmo-analytics-age-track"><span className={'age-' + index} style={{ width: `${item.count / peakAge * 100}%` }} /></div></div>)}</div></section>
        <section className="pmo-analytics-card"><div className="pmo-analytics-card-head"><div><span className="pmo-analytics-section-index">07 / RESPONSE</span><h2>Escalation path</h2><p>Open actions at each response stage</p></div><strong className="pmo-analytics-head-value">{data.activeEscalations}<small>open</small></strong></div><div className="pmo-analytics-stages">{stages.map(([key, label]) => <div className={key === 'PMO' ? 'current' : ''} key={key}><strong>{data.escalationStages[key] || 0}</strong><span>{label}</span></div>)}</div></section>
      </div>

      <section id="pmo-analytics-team" className="pmo-analytics-card pmo-analytics-team-card"><div className="pmo-analytics-card-head"><div><span className="pmo-analytics-section-index">08 / TEAM</span><h2>Team delivery and load</h2><p>Observed completion and current capacity; on-time rates require three dated completions</p></div><span className="pmo-analytics-head-chip">{visibleTeam.length} of {data.team.length} people</span></div>
        <div className="pmo-analytics-team-tools"><label className="pmo-analytics-search"><Search size={15} /><input aria-label="Search team members" placeholder="Find a team member" value={teamSearch} onChange={event => setTeamSearch(event.target.value)} /></label><select aria-label="Filter team delivery" value={teamFilter} onChange={event => setTeamFilter(event.target.value)}><option value="all">All team members</option><option value="overloaded">Over capacity</option><option value="needs-data">Needs data</option></select></div>
        {visibleTeam.length ? <div className="pmo-analytics-table-wrap"><table><thead><tr><th>Team member</th><th>Completed in 4 weeks</th><th>On time</th><th>Current utilization</th></tr></thead><tbody>{visibleTeam.map(item => <tr key={item.userId}><td><span className="pmo-analytics-avatar" aria-hidden="true">{String(item.name || '?').slice(0, 1).toUpperCase()}</span>{item.name}</td><td>{item.completedTasks}</td><td>{item.datedCompletions >= 3 && item.onTimeRate != null ? `${item.onTimeRate}%` : 'Needs data'}</td><td><span className={'pmo-analytics-utilization ' + (item.utilization > 100 ? 'high' : '')}>{item.utilization == null ? 'Needs data' : item.utilization > 500 ? 'No capacity' : `${item.utilization}%`}</span></td></tr>)}</tbody></table></div> : <p className="pmo-analytics-empty">No team members to display.</p>}
      </section>
    </>}
  </main>;
}
