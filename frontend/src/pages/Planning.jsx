import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowRight, CalendarClock, CalendarDays, ChevronRight, Clock3, Gauge, Layers3, RefreshCw, Search, ShieldCheck, UsersRound, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import { useWorkspaceData, WorkspaceRequired, PmoError } from '../components/pmo/PmoUI';
import './Planning.css';

const hours = value => value != null && Number.isFinite(Number(value)) ? Number(value).toFixed(1) + 'h' : 'Not recorded';
const isComplete = status => ['completed', 'done', 'cancelled', 'archived'].includes(String(status || '').toLowerCase());
const dateLabel = value => {
  const key = String(value || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return 'Not set';
  const date = new Date(key + 'T12:00:00Z');
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== key ? 'Not set' : date.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
};
const taskNeedsAttention = task => !isComplete(task.status) && Boolean(task.warning || (task.blockedBy || []).length || Number(task.varianceDays) > 0 || !task.forecastFinish);
const capacityRisk = person => Number(person.allocatedHours || 0) > Number(person.availableHours || 0) || (Number(person.availableHours || 0) === 0 && Number(person.outstandingHours || 0) > 0);
const taskStatusClass = status => String(status || '').toLowerCase().replaceAll(' ', '-');

function Value({ label, children, tone = '' }) {
  return <div className={'planning-value ' + tone}><span>{label}</span><strong>{children}</strong></div>;
}

function Empty({ title, detail }) {
  return <div className="planning-empty"><Layers3 size={22} /><strong>{title}</strong><span>{detail}</span></div>;
}

export default function Planning() {
  const { state, dispatch } = useApp();
  const location = useLocation();
  const navigate = useNavigate();
  const linkedWorkspaceId = new URLSearchParams(location.search).get('workspaceId');
  useEffect(() => {
    const workspace = state.workspaces?.find(item => item.id === linkedWorkspaceId);
    if (!workspace) return;
    if (workspace.id !== state.activeWorkspaceId) {
      dispatch({ type: 'SET_ACTIVE_WORKSPACE', payload: workspace });
      return;
    }
    const next = new URLSearchParams(location.search);
    next.delete('workspaceId');
    navigate({ pathname: location.pathname, search: next.toString() ? `?${next}` : '' }, { replace: true });
  }, [linkedWorkspaceId, state.activeWorkspaceId, state.workspaces, dispatch, location.pathname, location.search, navigate]);
  const query = useWorkspaceData('planning');
  const [tab, setTab] = useState('projects');
  const [editor, setEditor] = useState(null);
  const [search, setSearch] = useState('');
  const [projectFilter, setProjectFilter] = useState('all');
  const [taskFilter, setTaskFilter] = useState('all');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const currentWorkspace = useRef(query.workspaceId);
  const closeRef = useRef(null);
  const editorIdentity = editor ? editor.id || editor.type + ':new' : null;
  currentWorkspace.current = query.workspaceId;

  useEffect(() => {
    setTab('projects');
    setEditor(null);
    setSearch('');
    setProjectFilter('all');
    setTaskFilter('all');
    setError('');
  }, [query.workspaceId]);

  useEffect(() => {
    if (!editorIdentity) return undefined;
    closeRef.current?.focus();
    const onKeyDown = event => {
      if (event.key === 'Escape' && !saving.current) setEditor(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editorIdentity]);

  const canManage = ['manager', 'pmo'].includes(String(state.currentUser?.role || '').toLowerCase());
  const plan = query.data;
  const projects = useMemo(() => plan?.projects || [], [plan]);
  const tasks = useMemo(() => plan?.tasks || [], [plan]);
  const team = useMemo(() => plan?.capacity || [], [plan]);
  const milestones = useMemo(() => plan?.milestones || [], [plan]);
  const projectById = useMemo(() => new Map(projects.map(project => [project.id, project])), [projects]);
  const taskById = useMemo(() => new Map(tasks.map(task => [task.id, task])), [tasks]);
  const userById = useMemo(() => new Map(team.map(person => [person.id, person])), [team]);

  const metrics = useMemo(() => ({
    delayed: projects.filter(project => Number(project.varianceDays) > 0).length,
    capacityRisks: team.filter(capacityRisk).length,
    needsInputs: tasks.filter(task => !isComplete(task.status) && !task.forecastFinish).length
  }), [projects, team, tasks]);

  const visibleTasks = useMemo(() => tasks.filter(task => {
    const text = (String(task.title || '') + ' ' + (projectById.get(task.projectId)?.name || '') + ' ' + (userById.get(task.assigneeId)?.name || '')).toLowerCase();
    const matchesState = taskFilter === 'all' || (taskFilter === 'attention' && taskNeedsAttention(task)) || (taskFilter === 'unforecast' && !isComplete(task.status) && !task.forecastFinish);
    return matchesState && (projectFilter === 'all' || task.projectId === projectFilter) && text.includes(search.trim().toLowerCase());
  }).sort((a, b) => Number(taskNeedsAttention(b)) - Number(taskNeedsAttention(a)) || String(a.deadline || '9999-12-31').localeCompare(String(b.deadline || '9999-12-31'))), [tasks, projectById, userById, taskFilter, projectFilter, search]);

  const visibleTeam = useMemo(() => [...team].filter(person => String(person.name || '').toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => Number(capacityRisk(b)) - Number(capacityRisk(a)) || Number(b.utilization || 0) - Number(a.utilization || 0)), [team, search]);

  const openEditor = next => {
    setError('');
    setEditor(next);
  };
  const changeEditor = (key, value) => setEditor(current => ({ ...current, [key]: value }));

  const perform = async (action) => {
    if (saving.current) return;
    const workspaceId = query.workspaceId;
    saving.current = true;
    setBusy(true);
    setError('');
    let saved = false;
    try {
      await action();
      saved = true;
      if (currentWorkspace.current !== workspaceId) return;
      setEditor(null);
      const refresh = await query.reload();
      if (refresh?.success === false) throw new Error(refresh.error || 'Forecast refresh failed.');
      const result = await dispatch({ type: 'REFRESH_PMO_DATA' });
      if (result?.success === false) throw new Error(result.error || 'Workspace refresh failed.');
    } catch (err) {
      if (currentWorkspace.current === workspaceId) setError((saved ? 'Saved, but the display could not refresh. Use Refresh forecast. ' : '') + (err.message || 'Please try again.'));
    } finally {
      saving.current = false;
      setBusy(false);
    }
  };

  const submitEditor = event => {
    event.preventDefault();
    if (!editor) return;
    if (editor.type === 'baseline') {
      void perform(() => api.post(query.base + '/baselines/' + editor.projectId, { note: editor.note }));
    } else if (editor.type === 'capacity') {
      void perform(() => api.put(query.base + '/capacity/' + editor.id, {
        weeklyCapacityHours: Number(editor.weeklyCapacityHours),
        unavailableDates: editor.leave.split(',').map(value => value.trim()).filter(Boolean)
      }));
    } else if (editor.type === 'task') {
      void perform(() => api.put('/tasks/' + editor.id, {
        plannedStart: editor.plannedStart,
        remainingHours: Number(editor.remainingHours),
        deadline: editor.deadline || null
      }));
    } else if (editor.type === 'milestone') {
      const payload = { ...editor };
      delete payload.type;
      const endpoint = query.base + '/milestones' + (payload.id ? '/' + payload.id : '');
      void perform(() => api[payload.id ? 'put' : 'post'](endpoint, payload));
    }
  };

  if (linkedWorkspaceId && linkedWorkspaceId !== query.workspaceId && state.workspaces?.some(item => item.id === linkedWorkspaceId)) {
    return <div className="pmo-muted" role="status">Loading project workspace…</div>;
  }
  if (!query.workspaceId) return <WorkspaceRequired />;

  const editedProject = editor && projectById.get(editor.projectId);
  const taskDateLocked = editor?.type === 'task' && Boolean(editor.baselineDeadline || (editor.deadline && editor.deadline < plan?.today) || editedProject?.baselineCapturedAt);
  const milestoneDateLocked = editor?.type === 'milestone' && Boolean(editor.id && (editor.baselineDueDate || editedProject?.baselineCapturedAt));
  const tabs = [
    { id: 'projects', label: 'Projects', icon: Layers3, count: projects.length },
    { id: 'capacity', label: 'Team capacity', icon: UsersRound, count: team.length },
    { id: 'tasks', label: 'Task forecasts', icon: CalendarClock, count: tasks.length },
    { id: 'milestones', label: 'Milestones', icon: ShieldCheck, count: milestones.length }
  ];

  return <div className="pmo-page planning-page">
    <header className="planning-header">
      <div><span className="planning-eyebrow"><CalendarDays size={14} /> DELIVERY PLANNING</span><h1>Schedule & capacity</h1><p>See how work, availability and dependencies affect each delivery commitment.</p></div>
      <div className="planning-header-actions"><span className="planning-asof">As of {dateLabel(plan?.today)} · {plan?.timezone || 'Workspace time'}</span><button className="btn planning-refresh" type="button" disabled={query.loading || busy} onClick={() => void query.reload()}><RefreshCw size={15} className={query.loading ? 'spinning' : ''} /> Refresh forecast</button></div>
    </header>
    <PmoError error={error || (plan ? query.error : '')} />

    {plan ? <>
      <section className="planning-overview" aria-label="Planning summary">
        <article><span className="planning-metric-icon"><Layers3 size={17} /></span><span>Project commitments</span><strong>{projects.length}</strong><small>In this workspace</small></article>
        <article className={metrics.delayed ? 'warn' : ''}><span className="planning-metric-icon"><CalendarClock size={17} /></span><span>Forecast beyond baseline</span><strong>{metrics.delayed}</strong><small>Projects with a known slip</small></article>
        <article className={metrics.capacityRisks ? 'warn' : ''}><span className="planning-metric-icon"><Gauge size={17} /></span><span>Capacity concerns</span><strong>{metrics.capacityRisks}</strong><small>Overallocated or unavailable</small></article>
        <article className={metrics.needsInputs ? 'warn' : ''}><span className="planning-metric-icon"><AlertTriangle size={17} /></span><span>Tasks needing inputs</span><strong>{metrics.needsInputs}</strong><small>No reliable finish forecast</small></article>
      </section>

      {(plan.cycles || []).length > 0 && <div className="planning-alert" role="alert"><AlertTriangle size={17} /><div><strong>Dependency cycle detected</strong><span>Forecasts are unavailable for affected tasks: {plan.cycles.join(', ')}</span></div></div>}
      <details className="planning-method"><summary><span><Clock3 size={15} /> How this forecast is calculated</span><ChevronRight size={15} /></summary><p>{plan.assumptions}</p></details>

      <section className="planning-workspace">
        <div className="planning-tabs" role="tablist" aria-label="Schedule and capacity sections">
          {tabs.map(item => <button key={item.id} type="button" role="tab" aria-selected={tab === item.id} className={tab === item.id ? 'active' : ''} onClick={() => { setTab(item.id); setSearch(''); }}><item.icon size={16} />{item.label}<span>{item.count}</span></button>)}
        </div>

        {tab === 'projects' && <div className="planning-panel" role="tabpanel">
          <div className="planning-panel-head"><div><span className="planning-eyebrow">DELIVERY COMMITMENTS</span><h2>Project outlook</h2><p>Current targets, original baselines and calculated finish dates.</p></div><span className="planning-count">{projects.length} projects</span></div>
          <div className="planning-project-list">{projects.map(project => {
            const delayed = Number(project.varianceDays) > 0;
            return <article className="planning-project-row" key={project.id}>
              <div className="planning-project-name"><span className="planning-project-mark"><Layers3 size={17} /></span><div><strong>{project.name}</strong><small>{project.baselineCapturedAt ? 'Baseline captured' : 'Baseline not captured'}</small></div></div>
              <Value label="Current target">{dateLabel(project.endDate)}</Value>
              <Value label="Original baseline">{project.baselineEndDate ? dateLabel(project.baselineEndDate) : 'Not captured'}</Value>
              <Value label="Forecast finish" tone={!project.forecastFinish ? 'muted' : project.varianceDays == null ? '' : delayed ? 'negative' : 'positive'}>{project.forecastFinish ? dateLabel(project.forecastFinish) : 'Needs inputs'}</Value>
              <div className="planning-project-end"><span className={'planning-signal ' + (delayed ? 'danger' : project.varianceDays == null ? 'neutral' : 'good')}>{project.varianceDays == null ? 'Variance unknown' : project.varianceDays > 0 ? project.varianceDays + 'd late' : project.varianceDays < 0 ? Math.abs(project.varianceDays) + 'd early' : 'On baseline'}</span>{canManage && !project.baselineCapturedAt && <button type="button" className="planning-text-action" disabled={busy} onClick={() => openEditor({ type: 'baseline', projectId: project.id, note: '' })}>Capture baseline <ArrowRight size={14} /></button>}</div>
            </article>;
          })}</div>
          {!projects.length && <Empty title="No projects yet" detail="Projects in the selected workspace will appear here." />}
          <div className="planning-panel-foot">The original baseline stays visible after approved changes. <Link to="/governance">Open Change Control <ArrowRight size={13} /></Link></div>
        </div>}

        {tab === 'capacity' && <div className="planning-panel" role="tabpanel">
          <div className="planning-panel-head"><div><span className="planning-eyebrow">NEXT SEVEN DAYS</span><h2>Team availability</h2><p>Available hours and scheduled work across the selected workspace.</p></div><label className="planning-search"><Search size={15} /><input aria-label="Search team members" placeholder="Find a person" value={search} onChange={event => setSearch(event.target.value)} /></label></div>
          <div className="planning-team-grid">{visibleTeam.map(person => {
            const atRisk = capacityRisk(person);
            const noAvailability = Number(person.availableHours || 0) === 0;
            const utilization = Number(person.availableHours || 0) > 0 ? Math.round(Number(person.allocatedHours || 0) / Number(person.availableHours) * 100) : null;
            const leave = Array.isArray(person.unavailableDates) ? person.unavailableDates : [];
            return <article className="planning-person" key={person.id}>
              <div className="planning-person-head"><span className="planning-avatar">{String(person.name || '?').split(' ').map(part => part[0]).slice(0, 2).join('').toUpperCase()}</span><div><strong>{person.name}</strong><small>{person.role || 'Team member'}</small></div><span className={'planning-signal ' + (atRisk ? 'danger' : noAvailability ? 'neutral' : 'good')}>{atRisk ? 'Needs attention' : noAvailability ? 'No availability' : 'Within capacity'}</span></div>
              <div className="planning-utilization"><div><span>Scheduled / available</span><strong>{hours(person.allocatedHours)} / {hours(person.availableHours)}</strong></div><div className="planning-meter" role="meter" aria-label={'Capacity used by ' + person.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.max(0, utilization || 0))} aria-valuetext={utilization == null ? 'No available hours' : utilization + ' percent utilization'}><span className={atRisk ? 'at-risk' : ''} style={{ width: Math.min(100, Math.max(0, utilization || 0)) + '%' }} /></div><small>{utilization == null ? 'No hours available in the next seven days' : utilization + '% of available hours allocated'}</small></div>
              <div className="planning-person-facts"><Value label="Weekly capacity">{hours(person.weeklyCapacityHours)}</Value><Value label="Outstanding work">{hours(person.outstandingHours)}</Value></div>
              {person.missingEffortTasks > 0 && <p className="planning-person-warning"><AlertTriangle size={13} />{person.missingEffortTasks} task{person.missingEffortTasks === 1 ? '' : 's'} need effort estimates</p>}
              <div className="planning-person-foot"><span>{leave.length ? leave.length + ' unavailable date' + (leave.length === 1 ? '' : 's') + ' recorded' : 'No leave dates recorded'}</span>{canManage && <button className="planning-text-action" type="button" disabled={busy} onClick={() => openEditor({ ...person, type: 'capacity', leave: leave.join(', ') })}>Edit capacity <ArrowRight size={14} /></button>}</div>
            </article>;
          })}</div>
          {!visibleTeam.length && <Empty title={team.length ? 'No matching team members' : 'No team members yet'} detail={team.length ? 'Try a different name.' : 'Add members to the workspace to see their capacity.'} />}
          <div className="planning-panel-foot">Weekly capacity and leave apply to each person across the application. Only this workspace's work is allocated here.</div>
        </div>}

        {tab === 'tasks' && <div className="planning-panel" role="tabpanel">
          <div className="planning-panel-head"><div><span className="planning-eyebrow">TASK OUTLOOK</span><h2>Forecasted work</h2><p>Review target dates, blockers and missing schedule inputs.</p></div><span className="planning-count">{visibleTasks.length} of {tasks.length} tasks</span></div>
          <div className="planning-filters"><label className="planning-search"><Search size={15} /><input aria-label="Search task forecasts" placeholder="Search task, project or owner" value={search} onChange={event => setSearch(event.target.value)} /></label><select aria-label="Filter tasks by project" value={projectFilter} onChange={event => setProjectFilter(event.target.value)}><option value="all">All projects</option>{projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}</select><select aria-label="Filter task forecasts" value={taskFilter} onChange={event => setTaskFilter(event.target.value)}><option value="all">All tasks</option><option value="attention">Needs attention</option><option value="unforecast">Without forecast</option></select></div>
          <div className="planning-task-list">{visibleTasks.map(task => {
            const blockerNames = (task.blockedBy || []).map(id => taskById.get(id)?.title || id);
            const delayed = Number(task.varianceDays) > 0;
            return <article className={'planning-task-row ' + (taskNeedsAttention(task) ? 'attention' : '')} key={task.id}>
              <div className="planning-task-main"><div className="planning-task-kicker"><span>{projectById.get(task.projectId)?.name || 'Unknown project'}</span><span>·</span><span>{userById.get(task.assigneeId)?.name || 'Unassigned'}</span></div><h3>{task.title}</h3><div className="planning-task-meta"><span className={'planning-pill ' + taskStatusClass(task.status)}>{task.status || 'No status'}</span><span>{hours(task.remainingHours)} remaining</span>{blockerNames.length > 0 && <span className="planning-task-blocker"><AlertTriangle size={13} />Blocked by {blockerNames.join(', ')}</span>}</div>{task.warning && <p className="planning-task-warning">{task.warning}</p>}</div>
              <div className="planning-task-dates"><Value label="Target / baseline">{dateLabel(task.deadline)}<small>{task.baselineDeadline ? 'Base ' + dateLabel(task.baselineDeadline) : 'No baseline'}</small></Value><Value label="Forecast" tone={task.forecastFinish ? delayed ? 'negative' : '' : 'muted'}>{task.forecastFinish ? dateLabel(task.forecastFinish) : 'Needs inputs'}<small>{task.varianceDays == null ? 'Variance unknown' : task.varianceDays > 0 ? task.varianceDays + 'd later' : task.varianceDays < 0 ? Math.abs(task.varianceDays) + 'd earlier' : 'On target'}</small></Value></div>
              {canManage && !isComplete(task.status) && <button className="planning-row-action" type="button" disabled={busy} onClick={() => openEditor({ ...task, type: 'task', remainingHours: task.remainingHours ?? '', plannedStart: task.plannedStart || plan.today })}>Update plan <ArrowRight size={14} /></button>}
            </article>;
          })}</div>
          {!visibleTasks.length && <Empty title={tasks.length ? 'No matching tasks' : 'No tasks yet'} detail={tasks.length ? 'Adjust the search or filters to see more work.' : 'Tasks in this workspace will appear here.'} />}
        </div>}

        {tab === 'milestones' && <div className="planning-panel" role="tabpanel">
          <div className="planning-panel-head"><div><span className="planning-eyebrow">ACCEPTANCE CHECKPOINTS</span><h2>Milestones</h2><p>Track dates, linked work and acceptance evidence.</p></div>{canManage && <button className="btn btn-primary planning-add" type="button" disabled={busy || !projects.length} onClick={() => openEditor({ type: 'milestone', projectId: projects.length === 1 ? projects[0].id : '', title: '', dueDate: '', status: 'Planned', taskIds: [], completionEvidence: '' })}>Add milestone</button>}</div>
          <div className="planning-milestone-list">{milestones.map(item => <article className="planning-milestone-row" key={item.id}><div className="planning-milestone-main"><div className="planning-task-kicker">{projectById.get(item.projectId)?.name || 'Unknown project'}</div><h3>{item.title}</h3><p>{item.completionEvidence || 'Acceptance evidence not yet recorded.'}</p><span className="planning-linked-count">{(item.taskIds || []).length} linked tasks</span></div><Value label="Due / baseline">{dateLabel(item.dueDate)}<small>{item.baselineDueDate ? 'Base ' + dateLabel(item.baselineDueDate) : 'No baseline'}</small></Value><span className={'planning-pill ' + taskStatusClass(item.status)}>{item.status || 'Planned'}</span>{canManage && <button className="planning-row-action" type="button" disabled={busy} onClick={() => openEditor({ ...item, type: 'milestone', taskIds: item.taskIds || [], completionEvidence: item.completionEvidence || '' })}>Review <ArrowRight size={14} /></button>}</article>)}</div>
          {!milestones.length && <Empty title="No milestones yet" detail={projects.length ? 'Add a delivery checkpoint and link the tasks needed for acceptance.' : 'Create a project in this workspace before adding a milestone.'} />}
        </div>}
      </section>
    </> : query.error && !query.loading ? <div className="planning-loading" role="alert"><AlertTriangle size={21} /><strong>Schedule and capacity could not load</strong><span>{query.error}</span><button type="button" className="btn btn-primary" onClick={() => void query.reload()}>Try again</button></div> : <div className="planning-loading" role="status">Loading schedule and capacity…</div>}

    {editor && plan && <div className="planning-overlay" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setEditor(null); }}><aside className="planning-drawer" role="dialog" aria-modal="true" aria-labelledby="planning-editor-title"><form onSubmit={submitEditor}>
      <div className="planning-drawer-head"><div><span className="planning-eyebrow">{editor.type === 'baseline' ? 'PROJECT COMMITMENT' : editor.type === 'capacity' ? 'TEAM AVAILABILITY' : editor.type === 'task' ? 'TASK PLAN' : 'ACCEPTANCE CHECKPOINT'}</span><h2 id="planning-editor-title">{editor.type === 'baseline' ? 'Capture initial baseline' : editor.type === 'capacity' ? 'Edit capacity' : editor.type === 'task' ? 'Update task plan' : editor.id ? 'Review milestone' : 'Add milestone'}</h2><p>{editor.type === 'capacity' ? editor.name : editor.type === 'task' || editor.type === 'milestone' ? editor.title : editedProject?.name}</p></div><button type="button" ref={closeRef} aria-label="Close editor" disabled={busy} onClick={() => setEditor(null)}><X size={18} /></button></div>
      <div className="planning-drawer-body">{error && <PmoError error={error} />}
        {editor.type === 'baseline' && <><div className="planning-callout"><ShieldCheck size={17} /><p>This captures the original project, task and milestone dates. Later commitment changes go through Change Control.</p></div><label>Project<input value={editedProject?.name || ''} readOnly /></label><label>Approval context<textarea required maxLength={4000} value={editor.note} onChange={event => changeEditor('note', event.target.value)} placeholder="Why is this the agreed delivery baseline?" /></label></>}
        {editor.type === 'capacity' && <><div className="planning-callout"><UsersRound size={17} /><p>Capacity and leave apply to this person across the application.</p></div><label>Hours per week<input type="number" min="0" max="80" step="0.5" required value={editor.weeklyCapacityHours} onChange={event => changeEditor('weeklyCapacityHours', event.target.value)} /></label><label>Unavailable dates <small>Separate dates with commas. Use YYYY-MM-DD.</small><textarea value={editor.leave} onChange={event => changeEditor('leave', event.target.value)} placeholder="2026-10-21, 2026-10-22" /></label></>}
        {editor.type === 'task' && <><div className="planning-callout"><CalendarClock size={17} /><p>Update the planned start and remaining effort to recalculate the forecast.</p></div><label>Planned start<input type="date" required value={editor.plannedStart || ''} onChange={event => changeEditor('plannedStart', event.target.value)} /></label><label>Remaining effort (hours)<input type="number" min="0" step="0.5" required value={editor.remainingHours} onChange={event => changeEditor('remainingHours', event.target.value)} /></label><label>Current due date<input type="date" disabled={taskDateLocked} value={editor.deadline || ''} onChange={event => changeEditor('deadline', event.target.value)} /></label>{taskDateLocked && <p className="planning-lock-note">This task date needs an approved date proposal. The task owner can propose a new date from Tasks.</p>}</>}
        {editor.type === 'milestone' && <><label>Project<select required disabled={Boolean(editor.id)} value={editor.projectId || ''} onChange={event => setEditor(current => ({ ...current, projectId: event.target.value, taskIds: [] }))}><option value="">Choose a project</option>{projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label><label>Title<input required maxLength={200} value={editor.title || ''} onChange={event => changeEditor('title', event.target.value)} /></label><div className="planning-form-grid"><label>Due date<input type="date" required disabled={milestoneDateLocked} value={editor.dueDate || ''} onChange={event => changeEditor('dueDate', event.target.value)} /></label><label>Status<select value={editor.status || 'Planned'} onChange={event => changeEditor('status', event.target.value)}>{['Planned', 'In Progress', 'Completed'].map(status => <option key={status}>{status}</option>)}</select></label></div>{milestoneDateLocked && <p className="planning-lock-note">A baselined milestone date can change only through <Link to="/governance">Change Control</Link>.</p>}<label>Acceptance evidence <small>Required when marking a milestone complete.</small><textarea required={editor.status === 'Completed'} maxLength={4000} value={editor.completionEvidence || ''} onChange={event => changeEditor('completionEvidence', event.target.value)} placeholder="Who accepted it, and with which test result or document?" /></label><fieldset className="planning-task-picker"><legend>Tasks required for acceptance</legend>{tasks.filter(task => task.projectId === editor.projectId).map(task => <label key={task.id}><input type="checkbox" checked={(editor.taskIds || []).includes(task.id)} onChange={event => changeEditor('taskIds', event.target.checked ? [...(editor.taskIds || []), task.id] : (editor.taskIds || []).filter(id => id !== task.id))} /><span>{task.title}<small>{task.status}</small></span></label>)}{!tasks.some(task => task.projectId === editor.projectId) && <p>{editor.projectId ? 'No tasks in this project yet.' : 'Choose a project to see its tasks.'}</p>}</fieldset><p className="planning-form-hint">Acceptance requires evidence and all linked tasks to be complete.</p></>}
      </div>
      <div className="planning-drawer-foot"><button type="button" className="btn" disabled={busy} onClick={() => setEditor(null)}>Cancel</button><button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Saving…' : editor.type === 'baseline' ? 'Capture baseline' : editor.type === 'capacity' ? 'Save capacity' : editor.type === 'task' ? 'Save plan' : 'Save milestone'}</button></div>
    </form></aside></div>}
  </div>;
}
