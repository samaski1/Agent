import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import CreateTaskModal from '../components/CreateTaskModal';
import ImportKanbanModal from '../components/ImportKanbanModal';
import TaskDetailModal from '../components/TaskDetailModal';
import TaskDelayReportModal from '../components/TaskDelayReportModal';
import TaskStatusReasonDialog from '../components/TaskStatusReasonDialog';
import { requiresStatusReason } from '../utils/taskStatus';
import { api } from '../services/api';
import { taskDueDate, taskDelayAction, taskDelayActionLabel } from '../utils/taskDelay';
import { taskSourceOwner } from '../utils/taskSourceOwner';
import { pmoBoardAttention } from './pmoBoardAttention';
import { Plus, AlertCircle, Search, X, Calendar, ListFilter, FileSpreadsheet } from 'lucide-react';
import './TasksBoard.css';

const kanbanDueFormatter = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: '2-digit', timeZone: 'UTC' });
const isPendingTask = task => task.status !== 'Completed' && task.approvalStatus !== 'Rejected';
const isOverdueTask = (task, today) => isPendingTask(task) && !!taskDueDate(task) && taskDueDate(task) < today;

export default function Tasks() {
  const { state, dispatch } = useApp();
  const {
  tasks,
  projects,
  users,
  currentUser
} = state;

  const location = useLocation();
  const navigate = useNavigate();
  const queryParams = new URLSearchParams(location.search);
  const [selectedProject, setSelectedProject] = useState('All');
  const [selectedPriority, setSelectedPriority] = useState('All');
  const [selectedAssignee, setSelectedAssignee] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [filterOpen, setFilterOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState(() => new URLSearchParams(window.location.search).get('filter') || 'pending');
  const defaultScope = String(currentUser?.role || '').toLowerCase() === 'pmo' ? 'team' : 'mine';
  const [selectedScope, setSelectedScope] = useState(() => new URLSearchParams(window.location.search).get('scope') || defaultScope);
  const [page, setPage] = useState(1);
  const [reportTask, setReportTask] = useState(null);
  const [statusChange, setStatusChange] = useState(null);
  const [activeReports, setActiveReports] = useState([]);
  const [view, setView] = useState(() => String(currentUser?.role || '').toLowerCase() === 'pmo' ? 'board' : 'list');
  const [attentionQueueOpen, setAttentionQueueOpen] = useState(false);
  const [dragOverCol, setDragOverCol] = useState(null);
  
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const activeTaskId = queryParams.get('taskId');
  const detailModalOpen = !!activeTaskId;

  const columns = ['Backlog', 'To Do', 'In Progress', 'Review', 'Blocked', 'Paused', 'On Hold', 'Completed'];
  const canViewTeam = ['manager', 'pmo', 'leadership'].includes(String(currentUser?.role || '').toLowerCase());
  const isPMO = String(currentUser?.role || '').toLowerCase() === 'pmo';
  const effectiveScope = canViewTeam && selectedScope === 'team' ? 'team' : 'mine';
  const activeReportByTask = useMemo(() => new Map(activeReports.map(report => [report.taskId, report])), [activeReports]);
  useEffect(() => {
    if (!state.activeWorkspaceId || !currentUser?.id) { setActiveReports([]); return; }
    let active = true;
    const load = () => {
      if (document.visibilityState !== 'visible') return;
      return api.get('/task-delay-reports/mine?workspaceId=' + encodeURIComponent(state.activeWorkspaceId))
      .then(data => { if (active) setActiveReports(data); })
      .catch(() => { if (active) setActiveReports([]); });
    };
    const onRevision = event => {
      const resources = event.detail?.resources;
      if (!resources || resources.some(resource => ['*', 'tasks', 'task-delay-reports'].includes(resource))) void load();
    };
    void load();
    const timer = setInterval(load, 60000);
    window.addEventListener('pmo-data-revision', onRevision);
    document.addEventListener('visibilitychange', load);
    return () => { active = false; clearInterval(timer); window.removeEventListener('pmo-data-revision', onRevision); document.removeEventListener('visibilitychange', load); };
  }, [state.activeWorkspaceId, currentUser?.id, reportTask]);
  useEffect(() => {
    const linkedWorkspaceId = new URLSearchParams(location.search).get('workspaceId');
    if (!linkedWorkspaceId || linkedWorkspaceId === state.activeWorkspaceId) return;
    const workspace = state.workspaces?.find(item => item.id === linkedWorkspaceId);
    if (workspace) dispatch({ type: 'SET_ACTIVE_WORKSPACE', payload: workspace });
  }, [location.search, state.activeWorkspaceId, state.workspaces, dispatch]);
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const filter = params.get('filter');
    if (['pending', 'today', 'tomorrow', 'nextTwoDays', 'dueSoon', 'overdue', 'blocked', 'upcoming', 'all'].includes(filter)) { setSelectedDate(filter); setPage(1); }
    if (['mine', 'team'].includes(params.get('scope'))) { setSelectedScope(params.get('scope')); setPage(1); }
  }, [location.search]);
  const timezone = state.activeWorkspace?.timezone || state.workspaces?.find(workspace => workspace.id === state.activeWorkspaceId)?.timezone || 'Asia/Kolkata';
  const todayFormatter = useMemo(() => new Intl.DateTimeFormat('en-US', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }), [timezone]);
  const parts = Object.fromEntries(todayFormatter.formatToParts(new Date()).filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
  const today = `${parts.year}-${parts.month}-${parts.day}`;
  const taskDue = taskDueDate;
  const isOverdue = task => isOverdueTask(task, today);
  const delayActionFor = task => taskDelayAction(task, currentUser?.id, today, activeReportByTask.get(task.id));
  const projectById = useMemo(() => new Map(projects.map(project => [project.id, project])), [projects]);
  const userById = useMemo(() => new Map(users.map(user => [user.id, user])), [users]);
  const taskById = useMemo(() => new Map(tasks.map(task => [task.id, task])), [tasks]);
  const blockerByTask = useMemo(() => {
    const blockers = new Map();
    for (const link of state.dependencies || []) {
      const prerequisite = taskById.get(link.fromTaskId);
      if (link.status === 'Active' && prerequisite && isPendingTask(prerequisite) && taskById.has(link.toTaskId)) {
        if (!blockers.has(link.toTaskId)) blockers.set(link.toTaskId, []);
        blockers.get(link.toTaskId).push(prerequisite);
      }
    }
    return blockers;
  }, [state.dependencies, taskById]);

  // Handle HTML5 Drag and Drop
  const handleDragStart = (e, taskId) => {
    e.dataTransfer.setData('text/plain', taskId);
  };

  const handleDragOver = (e, col) => {
    e.preventDefault();
    if (dragOverCol !== col) {
      setDragOverCol(col);
    }
  };

  const handleDragLeave = (e, col) => {
    if (dragOverCol === col) {
      setDragOverCol(null);
    }
  };

  const handleDrop = (e, targetStatus) => {
    e.preventDefault();
    setDragOverCol(null);
    if (String(currentUser?.role || '').toLowerCase() === 'leadership') return;
    const taskId = e.dataTransfer.getData('text/plain');
    if (!taskId) return;

    const task = tasks.find(t => t.id === taskId);
    if (task && task.status !== targetStatus) {
      if (targetStatus === 'On Hold' && !['manager', 'pmo'].includes(String(currentUser?.role || '').toLowerCase())) return;
      if (task.status === 'On Hold' && !['manager', 'pmo'].includes(String(currentUser?.role || '').toLowerCase())) return;
      if (requiresStatusReason(targetStatus)) { setStatusChange({ task, status: targetStatus }); return; }
      dispatch({
        type: 'UPDATE_TASK_STATUS',
        payload: { id: taskId, status: targetStatus }
      });


    }
  };

  // Filter Tasks
  const filteredTasks = useMemo(() => {
    const dateAfter = days => { const date = new Date(`${today}T00:00:00Z`); date.setUTCDate(date.getUTCDate() + days); return date.toISOString().slice(0, 10); };
    const tomorrow = dateAfter(1);
    const dayAfterTomorrow = dateAfter(2);
    const search = searchQuery.toLowerCase();
    return tasks.filter(t => {
    const project = projectById.get(t.projectId);
    if (state.activeWorkspaceId && project?.workspace_id !== state.activeWorkspaceId) return false;
    if (effectiveScope === 'mine' && t.assigneeId !== currentUser?.id) return false;
    const due = taskDueDate(t);
    const planned = t.plannedWorkDate;
    const matchesDate = selectedDate === 'all' ||
      (selectedDate === 'today' && isPendingTask(t) && (due === today || planned === today)) ||
      (selectedDate === 'tomorrow' && isPendingTask(t) && (due === tomorrow || planned === tomorrow)) ||
      (selectedDate === 'nextTwoDays' && isPendingTask(t) && ([tomorrow, dayAfterTomorrow].includes(due) || [tomorrow, dayAfterTomorrow].includes(planned))) ||
      (selectedDate === 'dueSoon' && isPendingTask(t) && due && due >= today && due <= dayAfterTomorrow) ||
      (selectedDate === 'overdue' && isOverdueTask(t, today)) ||
      (selectedDate === 'blocked' && isPendingTask(t) && (['Blocked', 'Paused', 'On Hold'].includes(t.status) || blockerByTask.has(t.id))) ||
      (selectedDate === 'upcoming' && isPendingTask(t) && due > dayAfterTomorrow) ||
      (selectedDate === 'pending' && isPendingTask(t));
    const matchesProj = selectedProject === 'All' || t.projectId === selectedProject;
    const matchesPrio = selectedPriority === 'All' || t.priority === selectedPriority;
    const matchesUser = selectedAssignee === 'All' || (selectedAssignee === 'Unassigned' ? !t.assigneeId : t.assigneeId === selectedAssignee);
    const matchesSearch = !search ||
      t.title.toLowerCase().includes(search) ||
      (project?.code || '').toLowerCase().includes(search);
    return matchesDate && matchesProj && matchesPrio && matchesUser && matchesSearch;
  }).sort((a, b) => (taskDueDate(a) || '9999-12-31').localeCompare(taskDueDate(b) || '9999-12-31') || ({ Critical: 0, High: 1, Medium: 2, Low: 3 }[a.priority] ?? 4) - ({ Critical: 0, High: 1, Medium: 2, Low: 3 }[b.priority] ?? 4));
  }, [tasks, projectById, state.activeWorkspaceId, effectiveScope, currentUser?.id, selectedDate, selectedProject, selectedPriority, selectedAssignee, searchQuery, today, blockerByTask]);
  const pageSize = view === 'board' ? 100 : 20;
  const pageCount = Math.max(1, Math.ceil(filteredTasks.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pagedTasks = filteredTasks.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const attention = useMemo(() => pmoBoardAttention(tasks, today, {
    projectId: selectedProject,
    assigneeId: effectiveScope === 'mine' ? currentUser?.id ?? '' : null,
    blockedTaskIds: new Set(blockerByTask.keys())
  }), [tasks, today, selectedProject, effectiveScope, currentUser?.id, blockerByTask]);

  const handleOpenDetail = (taskId) => {
    navigate(`${location.pathname}?taskId=${taskId}`);
  };

  const focusAttention = category => {
    if (category === 'unassigned' && canViewTeam) setSelectedScope('team');
    setSelectedPriority('All');
    setSelectedAssignee(category === 'unassigned' ? 'Unassigned' : 'All');
    setSearchQuery('');
    setSelectedDate(category === 'unassigned' ? 'pending' : category);
    setView('board');
    setPage(1);
  };

  return (
    <div className="task-board-page" style={{ display: 'flex', flexDirection: 'column', gap: '16px', minHeight: '100%' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1 style={{ fontSize: '18px', fontWeight: 600, letterSpacing: '-0.02em', color: 'var(--text-primary)' }}>Task Board</h1>
          <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>Track deliverables across workflow stages. Drag and drop cards to update status.</p>
        </div>
        {['manager', 'pmo'].includes(String(currentUser?.role || '').toLowerCase()) && (<div style={{ display: 'flex', gap: 8 }}>
          <button type="button" className="btn btn-ghost" onClick={() => setImportModalOpen(true)}><FileSpreadsheet size={15} /> Import Excel</button>
          <button 
            onClick={() => setCreateModalOpen(true)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '7px 15px',
              borderRadius: '8px',
              backgroundColor: 'var(--brand-primary, #86bc25)',
              border: '1px solid var(--brand-primary-hover)',
              color: '#0c1505',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
              boxShadow: '0 0 14px rgba(134, 188, 37, 0.22)',
              transition: 'all 0.16s cubic-bezier(0.16, 1, 0.3, 1)'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = 'var(--brand-primary-hover, #98d12b)';
              e.currentTarget.style.transform = 'translateY(-1px)';
              e.currentTarget.style.boxShadow = '0 0 20px rgba(134, 188, 37, 0.35)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'var(--brand-primary, #86bc25)';
              e.currentTarget.style.transform = 'none';
              e.currentTarget.style.boxShadow = '0 0 14px rgba(134, 188, 37, 0.22)';
            }}
          >
            <Plus size={14} /> Add Task
          </button>
        </div>)}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button type="button" className="btn btn-ghost" aria-expanded={filterOpen} onClick={() => setFilterOpen(value => !value)}><ListFilter size={15} /> Filters</button>
          <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{filteredTasks.length} tasks · {effectiveScope === 'mine' ? 'My tasks' : 'Team'} · {selectedAssignee === 'Unassigned' ? 'Unassigned' : selectedDate}</span>
        </div>
        <button type="button" className="btn btn-ghost" onClick={() => setView(value => value === 'list' ? 'board' : 'list')}>{view === 'list' ? 'Board view' : 'List view'}</button>
      </div>
      {filterOpen && <div style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: '10px',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '10px 14px',
        border: '1px solid var(--border)',
        borderRadius: '12px',
        backgroundColor: 'var(--bg-surface)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', flex: 1 }}>
          <label style={{ fontSize: 12 }}>Show <select value={effectiveScope} onChange={event => { setSelectedScope(event.target.value); if (event.target.value === 'mine' && selectedAssignee === 'Unassigned') setSelectedAssignee('All'); setPage(1); }}>
            <option value="mine">My tasks</option>{canViewTeam && <option value="team">Team tasks</option>}
          </select></label>
          <label style={{ fontSize: 12 }}>When <select value={selectedDate} onChange={event => { setSelectedDate(event.target.value); setPage(1); }}>
            {[['pending', 'Pending'], ['today', 'Today'], ['tomorrow', 'Tomorrow'], ['nextTwoDays', 'Next 2 days'], ['dueSoon', 'Due within 2 days'], ['overdue', 'Overdue'], ['blocked', 'Blocked / paused'], ['upcoming', 'Upcoming'], ['all', 'All']].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          {/* Quick Search */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            backgroundColor: 'var(--bg-elevated)',
            border: '1px solid var(--border)',
            borderRadius: '8px',
            padding: '5px 10px',
            width: '210px'
          }}>
            <Search size={13} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
            <input 
              type="text"
              placeholder="Search tasks..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                background: 'transparent',
                border: 'none',
                outline: 'none',
                color: 'var(--text-primary)',
                fontSize: '11.5px',
                width: '100%'
              }}
            />
            {searchQuery && (
              <button 
                onClick={() => setSearchQuery('')}
                style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 0 }}
              >
                <X size={12} />
              </button>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 500 }}>Project:</span>
            <select 
              className="form-select" 
              style={{
                padding: '4px 8px',
                fontSize: '11.5px',
                borderRadius: '7px',
                backgroundColor: 'var(--bg-elevated)',
                borderColor: selectedProject !== 'All' ? 'var(--brand-border)' : 'var(--border)',
                color: selectedProject !== 'All' ? 'var(--text-primary)' : 'var(--text-secondary)'
              }}
              value={selectedProject}
              onChange={(e) => setSelectedProject(e.target.value)}
            >
              <option value="All">All Projects</option>
              {projects.map(p => (
                <option key={p.id} value={p.id}>{p.code}</option>
              ))}
            </select>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 500 }}>Priority:</span>
            <select 
              className="form-select" 
              style={{
                padding: '4px 8px',
                fontSize: '11.5px',
                borderRadius: '7px',
                backgroundColor: 'var(--bg-elevated)',
                borderColor: selectedPriority !== 'All' ? 'var(--brand-border)' : 'var(--border)',
                color: selectedPriority !== 'All' ? 'var(--text-primary)' : 'var(--text-secondary)'
              }}
              value={selectedPriority}
              onChange={(e) => setSelectedPriority(e.target.value)}
            >
              <option value="All">All Priorities</option>
              <option value="Critical">Critical</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
              <option value="Low">Low</option>
            </select>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 500 }}>Assignee:</span>
            <select 
              className="form-select" 
              style={{
                padding: '4px 8px',
                fontSize: '11.5px',
                borderRadius: '7px',
                backgroundColor: 'var(--bg-elevated)',
                borderColor: selectedAssignee !== 'All' ? 'var(--brand-border)' : 'var(--border)',
                color: selectedAssignee !== 'All' ? 'var(--text-primary)' : 'var(--text-secondary)'
              }}
              value={selectedAssignee}
              onChange={(e) => setSelectedAssignee(e.target.value)}
            >
              <option value="All">All Assignees</option>
              {canViewTeam && effectiveScope === 'team' && <option value="Unassigned">Unassigned</option>}
              {users.map(u => (
                <option key={u.id} value={u.id}>{u.name}</option>
              ))}
            </select>
          </div>

          {(selectedProject !== 'All' || selectedPriority !== 'All' || selectedAssignee !== 'All' || searchQuery || selectedDate !== 'pending' || selectedScope !== 'mine') && (
            <button
              onClick={() => {
                setSelectedProject('All');
                setSelectedPriority('All');
                setSelectedAssignee('All');
                setSearchQuery('');
                setSelectedDate('pending');
                setSelectedScope('mine');
                setPage(1);
              }}
              style={{
                background: 'transparent',
                border: '1px solid var(--border)',
                borderRadius: '6px',
                padding: '3px 8px',
                fontSize: '11px',
                color: 'var(--text-muted)',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '3px'
              }}
            >
              <X size={11} /> Reset
            </button>
          )}
        </div>

        <div style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>
          {filteredTasks.length} task{filteredTasks.length === 1 ? '' : 's'}
        </div>
      </div>}

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8, color: 'var(--text-secondary)', fontSize: 12 }}>
        <span>Showing {pagedTasks.length ? (currentPage - 1) * pageSize + 1 : 0}–{(currentPage - 1) * pageSize + pagedTasks.length} of {filteredTasks.length} tasks</span>
        {pageCount > 1 && <>
        <button type="button" className="btn btn-ghost" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Previous</button>
        <span style={{ fontSize: 12 }}>Page {currentPage} of {pageCount}</span>
        <button type="button" className="btn btn-ghost" disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)}>Next</button>
        </>}
      </div>

      <section className="pmo-board-attention" aria-label="Task attention queue">
        <div className="pmo-board-attention-heading">
          <div><strong>{isPMO ? 'PMO attention' : 'Task attention'}</strong><span>{effectiveScope === 'mine' ? 'My work' : 'Team work'} across {selectedProject === 'All' ? 'this workspace' : projectById.get(selectedProject)?.code || 'this project'} · {today}</span></div>
          {attention.queue.length > 0 && <button type="button" className="pmo-board-queue-toggle" aria-expanded={attentionQueueOpen} onClick={() => setAttentionQueueOpen(open => !open)}>{attentionQueueOpen ? 'Hide' : 'Show'} priority queue ({Math.min(attention.queue.length, 3)})</button>}
        </div>
        <div className="pmo-board-metrics">
          {[
            ['overdue', 'Overdue', attention.counts.overdue],
            ['blocked', 'Blocked / paused', attention.counts.blocked],
            effectiveScope === 'team' ? ['unassigned', 'Unassigned', attention.counts.unassigned] : ['today', 'Today', attention.counts.today],
            ['dueSoon', 'Due in 2 days', attention.counts.dueSoon]
          ].map(([category, label, count]) => <button key={category} type="button" className={`pmo-board-metric ${category}`} onClick={() => focusAttention(category)} aria-label={`Show ${count} ${label.toLowerCase()} tasks`}>
            <span>{label}</span><strong>{count}</strong>
          </button>)}
        </div>
        {attentionQueueOpen && attention.queue.length > 0 && <div className="pmo-board-queue">
          <span className="pmo-board-queue-label">Next to review</span>
          {attention.queue.slice(0, 3).map(item => {
            const project = projectById.get(item.task.projectId);
            const owner = userById.get(item.task.assigneeId);
            const blocker = blockerByTask.get(item.task.id)?.[0];
            const ownerLabel = owner?.name || (taskSourceOwner(item.task) ? `${taskSourceOwner(item.task)} (source)` : 'Unassigned');
            return <button key={item.task.id} type="button" className="pmo-board-queue-item" onClick={() => handleOpenDetail(item.task.id)}>
              <strong title={item.task.title}>{item.task.title}</strong>
              <span>{project?.code || 'Project'} · {ownerLabel}{item.due ? ` · Due ${item.due}` : ''}</span>
              {blocker && <span className="pmo-board-blocker">Blocked by {blocker.title}</span>}
            </button>;
          })}
        </div>}
      </section>

      {view === 'list' && <div style={{ overflowX: 'auto', border: '1px solid var(--border)', borderRadius: 10 }}>
        <table style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse', minWidth: 680 }}>
          <thead><tr><th style={{ padding: 10 }}>Task</th><th>Project</th><th>Owner</th><th>Due</th><th>Status</th><th>Priority</th><th>Action</th></tr></thead>
          <tbody>{pagedTasks.map(task => {
            const project = projectById.get(task.projectId);
            const owner = userById.get(task.assigneeId);
            const sourceOwner = !owner ? taskSourceOwner(task) : '';
            return <tr key={task.id} style={{ borderTop: '1px solid var(--border)' }}>
              <td style={{ padding: 10, maxWidth: 300 }}><button type="button" onClick={() => handleOpenDetail(task.id)} style={{ border: 0, background: 'none', color: 'var(--text-primary)', cursor: 'pointer', textAlign: 'left', fontWeight: 600 }}>{task.title}</button></td>
              <td>{project?.code || '—'}</td><td>{owner?.name || (sourceOwner ? <span title="Workbook Activity Owner; not assigned to a workspace member">{sourceOwner} <small>(source)</small></span> : 'Unassigned')}</td>
              <td style={{ color: isOverdue(task) ? 'var(--danger)' : undefined }}>{taskDue(task) || 'No date'}</td>
              <td>{task.status}{blockerByTask.has(task.id) && <small style={{ display: 'block', color: 'var(--danger)' }}>Blocked by {blockerByTask.get(task.id).map(item => item.title).join(', ')}</small>}</td><td>{task.priority || 'Medium'}</td>
              <td>{delayActionFor(task) && <button type="button" className="btn btn-ghost" onClick={() => setReportTask(task)}>{taskDelayActionLabel[delayActionFor(task)]}</button>}</td>
            </tr>;
          })}</tbody>
        </table>
        {!pagedTasks.length && <p style={{ padding: 18, color: 'var(--text-muted)' }}>No tasks match these filters.</p>}
      </div>}

      {view === 'board' && <div className="kanban-board" role="region" aria-label="Task Kanban board" tabIndex={0}>
        {columns.map(col => {
          const colTasks = pagedTasks.filter(t => t.status === col);
          const isTarget = dragOverCol === col;
          return (
            <div 
              key={col} 
              className={`kanban-column ${isTarget ? 'kanban-column-drop-target' : ''}`}
              data-status={col}
              onDragOver={(e) => handleDragOver(e, col)}
              onDragLeave={(e) => handleDragLeave(e, col)}
              onDrop={(e) => handleDrop(e, col)}
            >
              <div className="kanban-column-header">
                <span className="kanban-column-title">
                  <span className="kanban-column-dot" aria-hidden="true" />
                  {col}
                </span>
                <span className="kanban-column-count">{colTasks.length}</span>
              </div>

              <div className="kanban-cards">
                {colTasks.length === 0 && <div className="kanban-empty-state">
                  <span>No tasks</span>
                </div>}

                {colTasks.map(task => {
                  const proj = projectById.get(task.projectId);
                  const user = userById.get(task.assigneeId);
                  const sourceOwner = !user ? taskSourceOwner(task) : '';
                  const overdue = isOverdue(task);
                  const due = taskDue(task);
                  const blockers = blockerByTask.get(task.id) || [];
                  
                  return (
                    <div 
                      key={task.id} 
                      className="kanban-card"
                      role="button"
                      tabIndex={0}
                      draggable={String(currentUser?.role || '').toLowerCase() !== 'leadership' && (task.status !== 'On Hold' || ['manager', 'pmo'].includes(String(currentUser?.role || '').toLowerCase()))}
                      onDragStart={(e) => handleDragStart(e, task.id)}
                      onClick={() => handleOpenDetail(task.id)}
                      onKeyDown={event => { if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); handleOpenDetail(task.id); } }}
                    >
                      <div className="kanban-card-top">
                        <span className="kanban-card-project" title={proj?.name || 'No project'}>{proj?.code || 'NO PROJECT'}</span>
                        <span className="kanban-card-priority" data-priority={task.priority || 'Low'}>{task.priority || 'Low'}</span>
                      </div>

                      <div className="kanban-card-title">{task.title}</div>
                      {blockers.length > 0 && <div className="kanban-card-blocker" title={`Blocked by ${blockers.map(item => item.title).join(', ')}`}><AlertCircle size={13} aria-hidden="true" /><span>Waiting on {blockers[0].title}{blockers.length > 1 ? ` (+${blockers.length - 1})` : ''}</span></div>}

                      <div className="kanban-card-footer">
                        <div className="kanban-card-owner" title={sourceOwner ? `Workbook Activity Owner: ${sourceOwner}. This task is not assigned to a workspace member.` : user?.name || 'Unassigned'}>
                          <span className="kanban-card-owner-avatar">{user?.avatar || user?.name?.[0]?.toUpperCase() || sourceOwner?.[0]?.toUpperCase() || '?'}</span>
                          <span>{sourceOwner ? `${sourceOwner} (source)` : user?.name || 'Unassigned'}</span>
                        </div>
                        <span className={`kanban-card-due ${overdue ? 'is-overdue' : ''}`} title={due ? `${overdue ? 'Overdue' : 'Due'} · ${due}` : 'No due date'} aria-label={due ? `${overdue ? 'Overdue' : 'Due'} ${due}` : 'No due date'}>
                          {overdue ? <AlertCircle size={13} aria-hidden="true" /> : <Calendar size={13} aria-hidden="true" />}
                          {due ? kanbanDueFormatter.format(new Date(`${due}T12:00:00Z`)) : 'No date'}
                        </span>
                      </div>
                      {delayActionFor(task) && <button type="button" className="kanban-card-action" onClick={event => { event.stopPropagation(); setReportTask(task); }}>{taskDelayActionLabel[delayActionFor(task)]}</button>}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>}

      <TaskStatusReasonDialog
        task={statusChange?.task}
        status={statusChange?.status}
        onClose={() => setStatusChange(null)}
        onConfirm={({ reason, blocked_cause }) => dispatch({ type: 'UPDATE_TASK_STATUS', payload: { id: statusChange.task.id, status: statusChange.status, reason, blocked_cause } })}
      />

      <TaskDelayReportModal
        key={reportTask?.id || 'empty'}
        task={reportTask}
        project={projects.find(project => project.id === reportTask?.projectId)}
        timezone={timezone}
        onSaved={report => setActiveReports(previous => [report, ...previous.filter(item => item.id !== report.id && item.taskId !== report.taskId)])}
        onClose={() => setReportTask(null)}
      />

      <CreateTaskModal 
        isOpen={createModalOpen} 
        onClose={() => setCreateModalOpen(false)} 
        defaultProjectId={selectedProject !== 'All' ? selectedProject : ''}
      />

      <ImportKanbanModal
        isOpen={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        projects={projects}
        workspaceId={state.activeWorkspaceId}
        defaultProjectId={selectedProject !== 'All' ? selectedProject : ''}
        onImported={async projectId => {
          const [freshTasks, freshDependencies] = await Promise.all([api.get('/tasks'), api.get('/dependencies')]);
          dispatch({ type: 'INITIALIZE_DATA', payload: { tasks: freshTasks, dependencies: freshDependencies } });
          setSelectedProject(projectId);
          setSelectedPriority('All');
          setSelectedAssignee('All');
          setSearchQuery('');
          setSelectedScope('team');
          setSelectedDate('all');
          setView('board');
          setPage(1);
        }}
      />

      <TaskDetailModal 
        isOpen={detailModalOpen && !reportTask}
        readOnly={String(currentUser?.role || '').toLowerCase() === 'leadership'}
        activeDelayReport={activeReportByTask.get(activeTaskId)}
        onDelayReport={setReportTask}
        onClose={() => {
          navigate(location.pathname, { replace: true });
        }}
        taskId={activeTaskId}
      />
    </div>
  );
}
