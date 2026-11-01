import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../services/api';
import { useApp } from '../context/AppContext';
import { withWorkspace } from '../utils/workspaceLinks';
import './PMOOperationalDashboard.css';

const tabs = [
  ['projects', 'Projects'], ['workload', 'Workload'], ['overdue', 'Overdue tasks'],
  ['dependencies', 'Dependencies'], ['escalations', 'Escalations'], ['performance', 'Team delivery']
];
const date = value => value ? new Date(value).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', timeZone: 'UTC' }) : '—';
const display = value => value == null ? 'Needs data' : String(value);
const badge = value => <span className={'pmo-ops-badge ' + String(value || '').toLowerCase().replaceAll('_', '-')}>{String(value || 'Unknown').replaceAll('_', ' ')}</span>;
const DASHBOARD_RESOURCES = new Set(['*', 'tasks', 'projects', 'risks', 'escalations', 'dependencies', 'assumptions', 'issues', 'change-requests', 'workspaces', 'task-delay-reports', 'pmo']);

export default function PMOOperationalDashboard() {
  const { state } = useApp();
  const navigate = useNavigate();
  const [workspaceId, setWorkspaceId] = useState('all');
  useEffect(() => { setWorkspaceId(state.activeWorkspaceId || 'all'); }, [state.activeWorkspaceId]);
  const [projectId, setProjectId] = useState('all');
  const [tab, setTab] = useState('projects');
  const [query, setQuery] = useState('');
  const [dashboardResult, setDashboard] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const lastLoadAt = useRef(0);
  const requestSequence = useRef(0);
  const currentWorkspace = useRef(workspaceId);
  currentWorkspace.current = workspaceId;
  const load = useCallback(async () => {
    const request = ++requestSequence.current;
    setLoading(true);
    try {
      const result = await api.get('/pmo/dashboard' + (workspaceId === 'all' ? '' : '?workspaceId=' + encodeURIComponent(workspaceId)));
      if (request !== requestSequence.current || currentWorkspace.current !== workspaceId) return;
      lastLoadAt.current = Date.now();
      setDashboard({ workspaceId, data: result });
      setError('');
    } catch (err) { if (request === requestSequence.current && currentWorkspace.current === workspaceId) setError(err.message); }
    finally { if (request === requestSequence.current && currentWorkspace.current === workspaceId) setLoading(false); }
  }, [workspaceId]);
  useEffect(() => {
    const sequence = requestSequence;
    setLoading(true); setProjectId('all'); setDashboard(null); setSelected(null); lastLoadAt.current = 0;
    void load();
    let revisionTimer;
    const onRevision = event => {
      const resources = event.detail?.resources;
      if (resources && !resources.some(resource => DASHBOARD_RESOURCES.has(resource))) return;
      clearTimeout(revisionTimer);
      revisionTimer = setTimeout(() => {
        if (document.visibilityState === 'visible' && Date.now() - lastLoadAt.current > 1500) void load();
      }, 350);
    };
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible' && !document.documentElement.classList.contains('pmo-scrolling')) void load();
    }, 90000);
    window.addEventListener('pmo-data-revision', onRevision);
    return () => { ++sequence.current; clearInterval(timer); clearTimeout(revisionTimer); window.removeEventListener('pmo-data-revision', onRevision); };
  }, [load]);
  const dashboard = dashboardResult?.workspaceId === workspaceId ? dashboardResult.data : null;
  const projects = dashboard?.projectsStatus || [];
  const workspaceForProject = id => projects.find(project => project.id === id)?.workspaceId;
  const projectLink = project => withWorkspace('/projects/' + encodeURIComponent(project.id), project.workspaceId);
  const projectPageLink = (path, id) => withWorkspace(path, workspaceForProject(id));
  const matching = value => String(value || '').toLowerCase().includes(query.trim().toLowerCase());
  const inProject = item => projectId === 'all' || item.projectId === projectId || item.id === projectId || item.projectIds?.includes(projectId);
  const visibleProjects = projects.filter(project => inProject(project) && (matching(project.name) || matching(project.code)));
  const visibleOverdue = (dashboard?.overdueAndSilentFailures || []).filter(task => inProject(task) && (matching(task.title) || matching(task.projectName) || matching(task.assigneeName)));
  const visibleWorkload = (dashboard?.workloadHeatmap?.people || []).filter(person => (projectId === 'all' || person.weeks.some(week => week.projectIds.includes(projectId))) && (matching(person.name) || (person.skills || []).some(matching)));
  const visibleBottlenecks = (dashboard?.bottlenecks?.roots || []).filter(item => inProject(item) && matching(item.title));
  const visibleEscalations = (dashboard?.escalations || []).filter(item => inProject(item) && (matching(item.title) || matching(item.ownerName)));
  const visiblePerformance = (dashboard?.teamPerformance || []).filter(item => matching(item.name));
  const kpi = dashboard?.overviewKpis || {};
  const actionForTask = taskId => dashboard?.escalations.filter(action => action.taskId === taskId && action.status !== 'Resolved').sort((a, b) => ({ LEADERSHIP: 4, PMO: 3, MANAGER: 2, ASSIGNEE: 1 }[b.stage] || 0) - ({ LEADERSHIP: 4, PMO: 3, MANAGER: 2, ASSIGNEE: 1 }[a.stage] || 0))[0];
  const selectedTask = selected && (dashboard?.overdueAndSilentFailures.find(item => item.taskId === selected.taskId) || dashboard?.workloadHeatmap?.proposals.find(item => item.taskId === selected.taskId) || dashboard?.bottlenecks?.parallelizable.find(item => item.taskId === selected.taskId));
  const actions = useMemo(() => {
    if (!selected) return [];
    const choices = [];
    const replacement = selectedTask?.bestFitReplacement || selectedTask?.replacement;
    if (replacement) choices.push({ type: selected.kind === 'rebalance' ? 'rebalance' : 'reassign', label: `Reassign to ${replacement.name}` });
    if (selected.kind === 'parallel') choices.push({ type: 'start-parallel-work', label: 'Pull forward to today' });
    if (selectedTask?.status === 'Blocked' && selectedTask.blockedCause === 'dependency') choices.push({ type: 'resolve-blocker', label: 'Clear completed dependency' });
    if (selected.action) choices.push({ type: 'escalate-leadership', label: 'Escalate to Leadership' });
    return choices;
  }, [selected, selectedTask]);
  const [actionType, setActionType] = useState('');
  const openAction = (taskId, preferredType, kind) => {
    const action = actionForTask(taskId);
    if (!action && !['rebalance', 'start-parallel-work', 'reassign'].includes(preferredType)) {
      const projectId = dashboard?.overdueAndSilentFailures.find(item => item.taskId === taskId)?.projectId;
      navigate(projectPageLink('/pmo-actions', projectId)); return;
    }
    const task = dashboard?.overdueAndSilentFailures.find(item => item.taskId === taskId) || dashboard?.workloadHeatmap?.proposals.find(item => item.taskId === taskId);
    setSelected({ taskId, action, kind }); setActionType(preferredType || (task?.bestFitReplacement || task?.replacement ? 'reassign' : 'escalate-leadership')); setReason(''); setError('');
  };
  const execute = async event => {
    event.preventDefault();
    if (!selected || reason.trim().length < 10) return;
    setBusy(true); setError('');
    try {
      await api.post('/pmo/actions/execute-recovery', {
        actionId: selected.action?.id, taskId: selected.taskId, type: actionType,
        targetUserId: ['reassign', 'rebalance'].includes(actionType) ? (selectedTask?.bestFitReplacement || selectedTask?.replacement)?.userId : undefined,
        expectedUpdatedAt: selected.action?.updatedAt || selectedTask?.updatedAt, expectedStatus: selected.action?.status || selectedTask?.status,
        requestId: crypto.randomUUID(), reason: reason.trim()
      });
      setSelected(null); await load();
    } catch (err) {
      setError(err.message);
      if (String(err.message).includes('changed') || String(err.message).includes('Refresh')) await load();
    } finally { setBusy(false); }
  };
  const taskLink = (id, projectId) => projectPageLink('/tasks?taskId=' + encodeURIComponent(id), projectId || dashboard?.overdueAndSilentFailures.find(item => item.taskId === id)?.projectId || dashboard?.bottlenecks?.parallelizable.find(item => item.taskId === id)?.projectId || dashboard?.escalations.find(item => item.taskId === id)?.projectId);
  return <main className="pmo-ops">
    <header className="pmo-ops-header"><div><p className="pmo-ops-kicker">PMO OPERATIONS</p><h1>Delivery command center</h1><p>Portfolio delivery, workload, blockers, and decisions across active workspaces.</p></div><button className="btn" onClick={() => void load()} disabled={loading}>Refresh</button></header>
    <div className="pmo-ops-filters"><label>Workspace<select value={workspaceId} onChange={event => { setWorkspaceId(event.target.value); setLoading(true); setError(''); setSelected(null); }}><option value="all">All active workspaces</option>{(state.workspaces || []).filter(item => item.status === 'active').map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label>Project<select value={projectId} onChange={event => setProjectId(event.target.value)}><option value="all">All projects</option>{projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label><label>Find<input value={query} onChange={event => setQuery(event.target.value)} placeholder="Project, task, or person" /></label><p>As of {dashboard?.meta?.asOf ? new Date(dashboard.meta.asOf).toLocaleString('en-IN') : '—'} · {dashboard?.meta?.timezone || 'Workspace time'}</p></div>
    {error && <div className="pmo-ops-error" role="alert">{error}</div>}
    {loading && !dashboard && <div className="pmo-ops-panel">Loading operational data…</div>}
    {!dashboard && !loading && !error && <div className="pmo-ops-panel">No PMO data available.</div>}
    {dashboard && <>
      <section className="pmo-ops-kpis" aria-label="Operational KPIs">
        <article><span>Active projects</span><strong>{kpi.activeProjects}</strong><small>{kpi.onTrack} on track · {kpi.atRisk} at risk · {kpi.delayed} delayed</small></article>
        <article><span>Weekly throughput</span><strong>{kpi.weeklyThroughput ?? '—'}</strong><small>{kpi.velocityDriftPct == null ? 'No prior pace' : `${kpi.velocityDriftPct > 0 ? '+' : ''}${kpi.velocityDriftPct}% vs prior 3 weeks`}</small></article>
        <article><span>Overdue / silent</span><strong>{kpi.overdueTasks}</strong><small>{kpi.silentFailures} silent failures</small></article>
        <article><span>PMO escalations</span><strong>{kpi.activeEscalations}</strong><small>Actions needing follow-up</small></article>
        <article><span>Root bottlenecks</span><strong>{kpi.rootBottlenecks}</strong><small>{kpi.overloadedPeople} overloaded people</small></article>
      </section>
      <nav className="pmo-ops-tabs" aria-label="Dashboard sections">{tabs.map(([id, title]) => <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>{title}</button>)}</nav>
      {tab === 'projects' && <section className="pmo-ops-panel"><div className="pmo-ops-section-head"><h2>Project delivery</h2><p>Forecast status is based on overdue work, milestones, blockers, and baseline variance.</p></div><div className="pmo-ops-table-wrap"><table><thead><tr><th>Project</th><th>Manager</th><th>Current milestone</th><th>Complete</th><th>Variance</th><th>Blockers</th><th>Risk</th><th>Delivery</th><th>Recovery</th></tr></thead><tbody>{visibleProjects.map(project => <tr key={project.id}><td><Link to={projectLink(project)}>{project.name}</Link><small>{project.code}</small></td><td>{project.managerName}</td><td>{project.currentMilestone || '—'}</td><td>{display(project.completionPct)}{project.completionPct != null && '%'}</td><td>{project.varianceDays == null ? 'Needs forecast' : (project.varianceDays > 0 ? '+' : '') + project.varianceDays + ' days'}</td><td>{project.activeBlockers}</td><td>{project.riskScore}/100<small>{project.riskTrend?.replaceAll('_', ' ').toLowerCase()}</small></td><td>{badge(project.deliveryStatus)}</td><td>{project.recoveryTaskIds.length ? <button className="btn" onClick={() => openAction(project.recoveryTaskIds[0])}>Review recovery</button> : <Link to={withWorkspace('/planning', project.workspaceId)}>Open planning</Link>}</td></tr>)}</tbody></table></div>{!visibleProjects.length && <p className="pmo-ops-empty">No matching active projects.</p>}</section>}
      {tab === 'workload' && <section className="pmo-ops-panel"><div className="pmo-ops-section-head"><h2>Cross-project capacity</h2><p>Demand sums remaining task effort across projects. Leave and unavailable dates reduce capacity.</p></div><div className="pmo-ops-table-wrap"><table><thead><tr><th>Person</th>{(dashboard.workloadHeatmap?.weeks || []).map(week => <th key={week}>Week of {date(week)}</th>)}</tr></thead><tbody>{visibleWorkload.map(person => <tr key={person.id}><td>{person.name}<small>{person.role}</small></td>{person.weeks.map(week => <td key={week.weekStart}><span className={'pmo-ops-heat ' + week.tier.toLowerCase()}>{week.utilization == null ? 'No capacity' : week.utilization + '%'}</span><small>{week.allocatedHours}h / {week.availableHours}h · {week.projectCount} projects{week.missingEffortTasks ? ` · ${week.missingEffortTasks} missing estimates` : ''}</small></td>)}</tr>)}</tbody></table></div>{!visibleWorkload.length && <p className="pmo-ops-empty">No matching team members.</p>}<h3>Rebalance proposals</h3><div className="pmo-ops-list">{(dashboard.workloadHeatmap?.proposals || []).filter(inProject).map(item => <article key={item.taskId}><div><strong>{item.title}</strong><p>{item.fromName} → {item.replacement.name} · {item.replacement.requiredHours}h remaining</p></div><button className="btn" onClick={() => openAction(item.taskId, 'rebalance', 'rebalance')}>Review reassignment</button></article>)}</div>{!dashboard.workloadHeatmap?.proposals?.length && <p className="pmo-ops-empty">No safe skill and capacity match recorded for overloaded work.</p>}</section>}
      {tab === 'overdue' && <section className="pmo-ops-panel"><div className="pmo-ops-section-head"><h2>Overdue and stalled tasks</h2><p>Highest downstream impact first. A silent failure is overdue over four days with no update for over four days.</p></div><div className="pmo-ops-table-wrap"><table><thead><tr><th>Task</th><th>Project</th><th>Assignee</th><th>Overdue</th><th>Last activity</th><th>Downstream</th><th>Stage</th><th>Action</th></tr></thead><tbody>{visibleOverdue.map(task => <tr key={task.taskId}><td><Link to={taskLink(task.taskId, task.projectId)}>{task.title}</Link>{task.silentFailure && <small>Silent failure</small>}</td><td>{task.projectName}</td><td>{task.assigneeName}</td><td>{task.daysOverdue} days</td><td>{task.daysSinceActivity == null ? 'Unknown' : task.daysSinceActivity + ' days ago'}</td><td>{task.downstreamBlocked}</td><td>{task.escalationStage || 'Not started'}</td><td>{task.escalationId ? <button className="btn" onClick={() => openAction(task.taskId, task.bestFitReplacement ? 'reassign' : 'escalate-leadership')}>{task.bestFitReplacement ? `Review ${task.bestFitReplacement.name}` : 'Review action'}</button> : <Link to={projectPageLink('/pmo-actions', task.projectId)}>Open PMO actions</Link>}</td></tr>)}</tbody></table></div>{!visibleOverdue.length && <p className="pmo-ops-empty">No matching overdue or stopped tasks.</p>}</section>}
      {tab === 'dependencies' && <section className="pmo-ops-panel"><div className="pmo-ops-section-head"><h2>Dependency bottlenecks</h2><p>Direct and cascading tasks held by each root blocker.</p></div>{dashboard.bottlenecks.circularTaskIds.length > 0 && <div className="pmo-ops-error">Dependency cycles found in {dashboard.bottlenecks.circularTaskIds.length} tasks. Review the dependency register.</div>}<div className="pmo-ops-list">{visibleBottlenecks.map(item => <article key={item.taskId}><div><Link to={taskLink(item.taskId, item.projectId)}>{item.title}</Link><p>{item.directBlocked} direct · {item.downstreamBlocked} downstream · {item.milestoneImpact.length} milestones affected</p>{item.milestoneImpact.map(milestone => <small key={milestone.id}>{milestone.title}: {milestone.estimatedSlipDays == null ? 'forecast needs inputs' : `+${milestone.estimatedSlipDays} days forecast slip`}</small>)}</div>{item.cycle && badge('CIRCULAR_DEPENDENCY_ERROR')}</article>)}</div><h3>Parallel work available</h3><div className="pmo-ops-list">{(dashboard.bottlenecks.parallelizable || []).filter(inProject).map(item => <article key={item.taskId}><Link to={taskLink(item.taskId, item.projectId)}>{item.title}</Link><button className="btn" onClick={() => openAction(item.taskId, 'start-parallel-work', 'parallel')}>Review start</button></article>)}</div>{!visibleBottlenecks.length && <p className="pmo-ops-empty">No matching bottlenecks.</p>}</section>}
      {tab === 'escalations' && <section className="pmo-ops-panel"><div className="pmo-ops-section-head"><h2>Escalation command center</h2><p>Day 5 assignee reminder, Day 7 manager, Day 9 PMO. Unavailable managers fast-track to PMO.</p></div><div className="pmo-ops-list">{visibleEscalations.map(item => <article key={item.id}><div><strong>{item.title}</strong><p>{item.ownerName || 'Unassigned'} · {item.severity} · {item.stage} · Opened {date(item.firstDetectedAt)}</p><small>{item.nextAction}</small></div><div>{item.fastTrackedManagerUnavailable && badge('FAST_TRACKED_MANAGER_UNAVAILABLE')}{badge(item.status)}{item.taskId && <button className="btn" onClick={() => openAction(item.taskId)}>Take action</button>}</div></article>)}</div>{!visibleEscalations.length && <p className="pmo-ops-empty">No active escalations match this filter.</p>}</section>}
      {tab === 'performance' && <section className="pmo-ops-panel"><div className="pmo-ops-section-head"><h2>Team delivery signals</h2><p>Rolling 28-day task delivery. Client-blocked days are excluded from on-time calculations. These are operational signals, not individual ratings.</p></div><div className="pmo-ops-table-wrap"><table><thead><tr><th>Person</th><th>Completed</th><th>4-week throughput</th><th>On time</th><th>Cycle time</th><th>Stall rate</th><th>Blocker resolution</th><th>Current load</th><th>Context</th></tr></thead><tbody>{visiblePerformance.map(item => <tr key={item.userId}><td>{item.name}</td><td>{item.completedTasks}</td><td>{item.weeklyThroughput.map(week => week.completed).join(' / ')}</td><td>{item.onTimeRate == null ? 'Needs data' : item.onTimeRate + '%'}<small>{item.datedCompletions} dated completions</small></td><td>{item.averageCycleDays == null ? 'Needs data' : item.averageCycleDays + ' days'}</td><td>{item.responsivenessStallRate == null ? 'Needs data' : item.responsivenessStallRate + '%'}</td><td>{item.averageBlockerResolutionDays == null ? 'Needs data' : item.averageBlockerResolutionDays + ' days'}</td><td>{item.utilization == null ? 'Needs data' : item.utilization + '%'}</td><td>{badge(item.status)}</td></tr>)}</tbody></table></div>{!visiblePerformance.length && <p className="pmo-ops-empty">No matching team members.</p>}</section>}
    </>}
    {selected && <div className="pmo-ops-overlay" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setSelected(null); }}><section className="pmo-ops-drawer" role="dialog" aria-modal="true" aria-label="Recovery action"><div className="pmo-ops-section-head"><div><p className="pmo-ops-kicker">RECOVERY PREVIEW</p><h2>{selectedTask?.title || selected.action?.title}</h2></div><button className="btn" onClick={() => setSelected(null)}>Close</button></div><p>Current task: {selectedTask?.status || 'Open'} · downstream blocked: {selectedTask?.downstreamBlocked ?? 0}</p><p>The action is checked again against current task, workspace, and capacity data when applied. Approved project baselines require Change Control.</p><form onSubmit={execute}><label>Action<select value={actionType} onChange={event => setActionType(event.target.value)}>{actions.map(item => <option key={item.type} value={item.type}>{item.label}</option>)}</select></label><label>Reason<textarea required minLength={10} maxLength={2000} value={reason} onChange={event => setReason(event.target.value)} placeholder="Record why this recovery is needed" /></label><div className="pmo-ops-drawer-actions"><button className="btn btn-primary" disabled={busy || reason.trim().length < 10}>Apply action</button><Link to={taskLink(selected.taskId, selectedTask?.projectId || selected.action?.projectId)}>Open task</Link></div></form></section></div>}
  </main>;
}
