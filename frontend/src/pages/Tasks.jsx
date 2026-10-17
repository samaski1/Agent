import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import CreateTaskModal from '../components/CreateTaskModal';
import TaskDetailModal from '../components/TaskDetailModal';
import TaskDelayReportModal from '../components/TaskDelayReportModal';
import TaskStatusReasonDialog from '../components/TaskStatusReasonDialog';
import { requiresStatusReason } from '../utils/taskStatus';
import { api } from '../services/api';
import { taskDueDate, taskDelayAction, taskDelayActionLabel } from '../utils/taskDelay';
import { Plus, AlertCircle, GripVertical, Search, X, Calendar, ListFilter } from 'lucide-react';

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
  const [view, setView] = useState('list');
  const [dragOverCol, setDragOverCol] = useState(null);
  
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const activeTaskId = queryParams.get('taskId');
  const detailModalOpen = !!activeTaskId;

  const columns = ['Backlog', 'To Do', 'In Progress', 'Blocked', 'Paused', 'On Hold', 'Review', 'Completed'];
  const canViewTeam = ['manager', 'pmo', 'leadership'].includes(String(currentUser?.role || '').toLowerCase());
  const effectiveScope = canViewTeam && selectedScope === 'team' ? 'team' : 'mine';
  const activeReportByTask = new Map(activeReports.map(report => [report.taskId, report]));
  useEffect(() => {
    if (!state.activeWorkspaceId || !currentUser?.id) { setActiveReports([]); return; }
    let active = true;
    const load = () => api.get('/task-delay-reports/mine?workspaceId=' + encodeURIComponent(state.activeWorkspaceId))
      .then(data => { if (active) setActiveReports(data); })
      .catch(() => { if (active) setActiveReports([]); });
    void load();
    const timer = setInterval(load, 30000);
    return () => { active = false; clearInterval(timer); };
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
    if (['pending', 'today', 'tomorrow', 'nextTwoDays', 'overdue', 'blocked', 'upcoming', 'all'].includes(filter)) { setSelectedDate(filter); setPage(1); }
    if (['mine', 'team'].includes(params.get('scope'))) { setSelectedScope(params.get('scope')); setPage(1); }
  }, [location.search]);
  const timezone = state.activeWorkspace?.timezone || state.workspaces?.find(workspace => workspace.id === state.activeWorkspaceId)?.timezone || 'Asia/Kolkata';
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
  const today = `${parts.year}-${parts.month}-${parts.day}`;
  const nextDate = days => { const date = new Date(`${today}T00:00:00Z`); date.setUTCDate(date.getUTCDate() + days); return date.toISOString().slice(0, 10); };
  const taskDue = taskDueDate;
  const isPending = task => task.status !== 'Completed' && task.approvalStatus !== 'Rejected';
  const isOverdue = task => isPending(task) && taskDue(task) && taskDue(task) < today;
  const delayActionFor = task => taskDelayAction(task, currentUser?.id, today, activeReportByTask.get(task.id));
  const taskById = new Map(tasks.map(task => [task.id, task]));
  const blockerByTask = new Map();
  for (const link of state.dependencies || []) {
    const prerequisite = taskById.get(link.fromTaskId);
    if (link.status === 'Active' && prerequisite && isPending(prerequisite) && taskById.has(link.toTaskId)) {
      if (!blockerByTask.has(link.toTaskId)) blockerByTask.set(link.toTaskId, []);
      blockerByTask.get(link.toTaskId).push(prerequisite);
    }
  }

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
  const filteredTasks = tasks.filter(t => {
    const project = projects.find(p => p.id === t.projectId);
    if (state.activeWorkspaceId && project?.workspace_id !== state.activeWorkspaceId) return false;
    if (effectiveScope === 'mine' && t.assigneeId !== currentUser?.id) return false;
    const due = taskDue(t);
    const planned = t.plannedWorkDate;
    const matchesDate = selectedDate === 'all' ||
      (selectedDate === 'today' && isPending(t) && (due === today || planned === today)) ||
      (selectedDate === 'tomorrow' && isPending(t) && (due === nextDate(1) || planned === nextDate(1))) ||
      (selectedDate === 'nextTwoDays' && isPending(t) && ([nextDate(1), nextDate(2)].includes(due) || [nextDate(1), nextDate(2)].includes(planned))) ||
      (selectedDate === 'overdue' && isOverdue(t)) ||
      (selectedDate === 'blocked' && isPending(t) && (['Blocked', 'Paused', 'On Hold'].includes(t.status) || blockerByTask.has(t.id))) ||
      (selectedDate === 'upcoming' && isPending(t) && due > nextDate(2)) ||
      (selectedDate === 'pending' && isPending(t));
    const matchesProj = selectedProject === 'All' || t.projectId === selectedProject;
    const matchesPrio = selectedPriority === 'All' || t.priority === selectedPriority;
    const matchesUser = selectedAssignee === 'All' || t.assigneeId === selectedAssignee;
    const matchesSearch = !searchQuery || 
      t.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
      (projects.find(p => p.id === t.projectId)?.code || '').toLowerCase().includes(searchQuery.toLowerCase());
    return matchesDate && matchesProj && matchesPrio && matchesUser && matchesSearch;
  }).sort((a, b) => (taskDue(a) || '9999-12-31').localeCompare(taskDue(b) || '9999-12-31') || ({ Critical: 0, High: 1, Medium: 2, Low: 3 }[a.priority] ?? 4) - ({ Critical: 0, High: 1, Medium: 2, Low: 3 }[b.priority] ?? 4));
  const pageCount = Math.max(1, Math.ceil(filteredTasks.length / 20));
  const currentPage = Math.min(page, pageCount);
  const pagedTasks = filteredTasks.slice((currentPage - 1) * 20, currentPage * 20);

  const handleOpenDetail = (taskId) => {
    navigate(`${location.pathname}?taskId=${taskId}`);
  };

  const renderPriorityBadge = (priority) => {
    if (priority === 'Critical') {
      return (
        <span style={{ 
          display: 'inline-flex', 
          alignItems: 'center', 
          gap: '4px',
          padding: '2px 7px',
          borderRadius: '9999px',
          backgroundColor: 'var(--danger-dim)',
          border: '1px solid var(--danger-border)',
          color: 'var(--danger)',
          fontSize: '9.5px',
          fontFamily: 'var(--font-mono)',
          fontWeight: 700
        }}>
          <span style={{ width: '4.5px', height: '4.5px', borderRadius: '50%', backgroundColor: 'var(--danger)', boxShadow: '0 0 5px #ef4444' }} />
          CRITICAL
        </span>
      );
    }
    if (priority === 'High') {
      return (
        <span style={{ 
          display: 'inline-flex', 
          alignItems: 'center', 
          gap: '4px',
          padding: '2px 7px',
          borderRadius: '9999px',
          backgroundColor: 'var(--warning-dim)',
          border: '1px solid var(--warning-border)',
          color: 'var(--warning)',
          fontSize: '9.5px',
          fontFamily: 'var(--font-mono)',
          fontWeight: 600
        }}>
          <span style={{ width: '4.5px', height: '4.5px', borderRadius: '50%', backgroundColor: 'var(--warning)', boxShadow: '0 0 4px #f59e0b' }} />
          HIGH
        </span>
      );
    }
    if (priority === 'Medium') {
      return (
        <span style={{ 
          display: 'inline-flex', 
          alignItems: 'center', 
          gap: '4px',
          padding: '2px 7px',
          borderRadius: '9999px',
          backgroundColor: 'var(--brand-dim)',
          border: '1px solid var(--brand-border)',
          color: 'var(--brand-primary)',
          fontSize: '9.5px',
          fontFamily: 'var(--font-mono)',
          fontWeight: 600
        }}>
          <span style={{ width: '4.5px', height: '4.5px', borderRadius: '50%', backgroundColor: 'var(--brand-primary)', boxShadow: '0 0 5px #86bc25' }} />
          MED
        </span>
      );
    }
    return (
      <span style={{ 
        display: 'inline-flex', 
        alignItems: 'center', 
        gap: '4px',
        padding: '2px 7px',
        borderRadius: '9999px',
        backgroundColor: 'var(--bg-elevated)',
        border: '1px solid var(--border)',
        color: 'var(--text-muted)',
        fontSize: '9.5px',
        fontFamily: 'var(--font-mono)',
        fontWeight: 500
      }}>
        <span style={{ width: '4.5px', height: '4.5px', borderRadius: '50%', backgroundColor: 'var(--text-muted)' }} />
        {priority ? priority.toUpperCase() : 'LOW'}
      </span>
    );
  };

  return (
    <div className="task-board-page" style={{ display: 'flex', flexDirection: 'column', gap: '16px', height: '100%' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1 style={{ fontSize: '18px', fontWeight: 600, letterSpacing: '-0.02em', color: 'var(--text-primary)' }}>Task Board</h1>
          <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>Track deliverables across workflow stages. Drag and drop cards to update status.</p>
        </div>
        {['manager', 'pmo'].includes(String(currentUser?.role || '').toLowerCase()) && (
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
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button type="button" className="btn btn-ghost" aria-expanded={filterOpen} onClick={() => setFilterOpen(value => !value)}><ListFilter size={15} /> Filters</button>
          <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{filteredTasks.length} tasks · {effectiveScope === 'mine' ? 'My tasks' : 'Team'} · {selectedDate}</span>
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
        backgroundColor: 'var(--bg-surface)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', flex: 1 }}>
          <label style={{ fontSize: 12 }}>Show <select value={effectiveScope} onChange={event => { setSelectedScope(event.target.value); setPage(1); }}>
            <option value="mine">My tasks</option>{canViewTeam && <option value="team">Team tasks</option>}
          </select></label>
          <label style={{ fontSize: 12 }}>When <select value={selectedDate} onChange={event => { setSelectedDate(event.target.value); setPage(1); }}>
            {[['pending', 'Pending'], ['today', 'Today'], ['tomorrow', 'Tomorrow'], ['nextTwoDays', 'Next 2 days'], ['overdue', 'Overdue'], ['blocked', 'Blocked / paused'], ['upcoming', 'Upcoming'], ['all', 'All']].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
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

      {pageCount > 1 && <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 8 }}>
        <button type="button" className="btn btn-ghost" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Previous</button>
        <span style={{ fontSize: 12 }}>Page {currentPage} of {pageCount}</span>
        <button type="button" className="btn btn-ghost" disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)}>Next</button>
      </div>}

      {view === 'list' && <div style={{ overflowX: 'auto', border: '1px solid var(--border)', borderRadius: 10 }}>
        <table style={{ width: '100%', textAlign: 'left', borderCollapse: 'collapse', minWidth: 680 }}>
          <thead><tr><th style={{ padding: 10 }}>Task</th><th>Project</th><th>Owner</th><th>Due</th><th>Status</th><th>Priority</th><th>Action</th></tr></thead>
          <tbody>{pagedTasks.map(task => {
            const project = projects.find(item => item.id === task.projectId);
            const owner = users.find(item => item.id === task.assigneeId);
            return <tr key={task.id} style={{ borderTop: '1px solid var(--border)' }}>
              <td style={{ padding: 10, maxWidth: 300 }}><button type="button" onClick={() => handleOpenDetail(task.id)} style={{ border: 0, background: 'none', color: 'var(--text-primary)', cursor: 'pointer', textAlign: 'left', fontWeight: 600 }}>{task.title}</button></td>
              <td>{project?.code || '—'}</td><td>{owner?.name || 'Unassigned'}</td>
              <td style={{ color: isOverdue(task) ? 'var(--danger)' : undefined }}>{taskDue(task) || 'No date'}</td>
              <td>{task.status}{blockerByTask.has(task.id) && <small style={{ display: 'block', color: 'var(--danger)' }}>Blocked by {blockerByTask.get(task.id).map(item => item.title).join(', ')}</small>}</td><td>{task.priority || 'Medium'}</td>
              <td>{delayActionFor(task) && <button type="button" className="btn btn-ghost" onClick={() => setReportTask(task)}>{taskDelayActionLabel[delayActionFor(task)]}</button>}</td>
            </tr>;
          })}</tbody>
        </table>
        {!pagedTasks.length && <p style={{ padding: 18, color: 'var(--text-muted)' }}>No tasks match these filters.</p>}
      </div>}

      {/* Kanban Board Container */}
      {view === 'board' && <div className="kanban-board">
        {columns.map(col => {
          const colTasks = pagedTasks.filter(t => t.status === col);
          const isTarget = dragOverCol === col;
          return (
            <div 
              key={col} 
              className={`kanban-column ${isTarget ? 'ring-1 ring-[var(--brand-primary)] bg-[rgba(134,188,37,0.05)]' : ''}`}
              onDragOver={(e) => handleDragOver(e, col)}
              onDragLeave={(e) => handleDragLeave(e, col)}
              onDrop={(e) => handleDrop(e, col)}
            >
              <div className="kanban-column-header">
                <span className="kanban-column-title">
                  <span style={{ 
                    width: '6px', 
                    height: '6px', 
                    borderRadius: '50%',
                    backgroundColor: col === 'In Progress' ? 'var(--brand-primary)' :
                                     col === 'Completed' ? 'var(--success)' :
                                     col === 'Blocked' ? 'var(--danger)' :
                                     col === 'Review' ? 'var(--warning)' : '#71717a',
                    boxShadow: col === 'In Progress' ? '0 0 8px #86bc25' :
                               col === 'Completed' ? '0 0 8px #10b981' :
                               col === 'Blocked' ? '0 0 8px #ef4444' : 'none'
                  }} />
                  {col}
                </span>
                <span className="kanban-column-count">{colTasks.length}</span>
              </div>

              <div className="kanban-cards">
                {colTasks.length === 0 && (
                  <div style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '36px 16px',
                    border: '1px dashed var(--border)',
                    borderRadius: '10px',
                    margin: '4px 0',
                    backgroundColor: 'var(--bg-elevated)',
                    color: 'var(--text-muted)',
                    gap: '4px'
                  }}>
                    <span style={{ fontSize: '11.5px', fontWeight: 500, color: 'var(--text-muted)' }}>No {col.toLowerCase()} tasks</span>
                    <span style={{ fontSize: '10px', opacity: 0.6 }}>Drag and drop items here</span>
                  </div>
                )}

                {colTasks.map(task => {
                  const proj = projects.find(p => p.id === task.projectId);
                  const user = users.find(u => u.id === task.assigneeId);
                  const overdue = isOverdue(task);
                  
                  return (
                    <div 
                      key={task.id} 
                      className="kanban-card group cursor-grab active:cursor-grabbing hover:border-[rgba(134,188,37,0.45)] transition-all duration-200"
                      draggable={String(currentUser?.role || '').toLowerCase() !== 'leadership' && (task.status !== 'On Hold' || ['manager', 'pmo'].includes(String(currentUser?.role || '').toLowerCase()))}
                      onDragStart={(e) => handleDragStart(e, task.id)}
                      onClick={() => handleOpenDetail(task.id)}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                        {renderPriorityBadge(task.priority)}
                        <span className="text-slate-500 group-hover:text-slate-300 transition-colors">
                          <GripVertical size={13} />
                        </span>
                      </div>

                      <div className="kanban-card-title group-hover:text-white transition-colors">
                        {task.title}
                      </div>
                      {blockerByTask.has(task.id) && <div style={{ color: 'var(--danger)', fontSize: 10, marginBottom: 6 }}>Blocked by {blockerByTask.get(task.id).map(item => item.title).join(', ')}</div>}
                      
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '8px' }}>
                        <span style={{
                          fontSize: '10px',
                          fontFamily: 'var(--font-mono)',
                          fontWeight: 600,
                          color: 'var(--text-muted)',
                          padding: '1px 6px',
                          borderRadius: '4px',
                          backgroundColor: 'var(--bg-elevated)',
                          border: '1px solid var(--border)'
                        }}>
                          {proj ? proj.code : 'IND'}
                        </span>
                      </div>

                      {/* Lightweight Deloitte Green Progress Bar */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginTop: '6px', marginBottom: '10px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '9.5px', color: 'var(--text-muted)' }}>
                          <span>Progress</span>
                          <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, color: 'var(--text-primary)' }}>{task.progress || 0}%</span>
                        </div>
                        <div style={{ width: '100%', height: '4px', backgroundColor: 'var(--bg-subtle)', borderRadius: '9999px', overflow: 'hidden' }}>
                          <div 
                            style={{ 
                              width: `${task.progress || 0}%`,
                              height: '100%',
                              borderRadius: '9999px',
                              background: (task.progress || 0) === 100 ? 'var(--success)' : task.status === 'Blocked' ? 'var(--danger)' : 'linear-gradient(90deg, var(--brand-primary), var(--brand-primary-hover))',
                              boxShadow: task.status === 'Blocked' ? '0 0 8px rgba(239, 68, 68, 0.4)' : '0 0 8px rgba(134, 188, 37, 0.4)',
                              transition: 'width 0.3s ease'
                            }} 
                          />
                        </div>
                      </div>

                      <div className="kanban-card-footer" style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: '8px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <div className="avatar ring-1 ring-[var(--border)]" style={{ width: '22px', height: '22px', fontSize: '9px', fontWeight: 600 }}>
                            {user ? user.avatar : '?'}
                          </div>
                          <span style={{ fontSize: '11px', color: 'var(--text-secondary)', maxWidth: '90px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {user?.name?.split(' ')[0] || ''}
                          </span>
                        </div>

                        <span style={{ 
                          fontSize: '10px', 
                          fontFamily: 'var(--font-mono)',
                          color: overdue ? 'var(--danger)' : 'var(--text-muted)',
                          backgroundColor: overdue ? 'var(--danger-dim)' : 'transparent',
                          padding: overdue ? '1px 5px' : '0',
                          borderRadius: '4px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '3px'
                        }}>
                          {overdue ? <AlertCircle size={10} /> : <Calendar size={10} style={{ opacity: 0.7 }} />}
                          {taskDue(task)}
                        </span>
                      </div>
                      {delayActionFor(task) && <button type="button" className="btn btn-ghost" onClick={event => { event.stopPropagation(); setReportTask(task); }}>{taskDelayActionLabel[delayActionFor(task)]}</button>}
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
