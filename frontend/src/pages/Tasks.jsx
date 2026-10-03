import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import CreateTaskModal from '../components/CreateTaskModal';
import TaskDetailModal from '../components/TaskDetailModal';
import { Plus, Filter, AlertCircle, GripVertical } from 'lucide-react';
import { ShimmerButton } from '../components/ui/shimmer-button';

export default function Tasks() {
  const { state, dispatch } = useApp();
  const { tasks, projects, users, currentUser, escalations = [] } = state;

  const [selectedProject, setSelectedProject] = useState('All');
  const [selectedPriority, setSelectedPriority] = useState('All');
  const [selectedAssignee, setSelectedAssignee] = useState('All');
  const [dragOverCol, setDragOverCol] = useState(null);
  
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const queryParams = new URLSearchParams(location.search);
  const activeTaskId = queryParams.get('taskId');
  const detailModalOpen = !!activeTaskId;

  const columns = ['To Do', 'In Progress', 'Blocked', 'Review', 'Completed'];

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
    const taskId = e.dataTransfer.getData('text/plain');
    if (!taskId) return;

    const task = tasks.find(t => t.id === taskId);
    if (task && task.status !== targetStatus) {
      dispatch({
        type: 'UPDATE_TASK_STATUS',
        payload: { id: taskId, status: targetStatus }
      });

      // Auto-escalate if moved to Blocked
      if (targetStatus === 'Blocked') {
        const existingEsc = (escalations || []).find(esc => (esc.taskId === taskId || esc.title?.includes(task.title)) && esc.status !== 'Resolved');
        if (!existingEsc) {
          const proj = projects.find(p => p.id === task.projectId);
          dispatch({
            type: 'ADD_ESCALATION',
            payload: {
              id: `esc_auto_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
              projectId: task.projectId,
              taskId: task.id,
              title: `Blocked: ${task.title}`,
              detail: `Task "${task.title}" was moved to Blocked on Kanban board. Auto-escalated for immediate PMO clearance.`,
              priority: task.priority === 'Critical' ? 'Critical' : 'High',
              status: 'Open',
              level: 'PMO',
              raisedById: currentUser?.id || 'u1',
              assignedToId: proj?.managerId || 'u1',
              raisedDate: new Date().toISOString().split('T')[0],
              dueDate: task.deadline || new Date().toISOString().split('T')[0]
            }
          });
        }
      }

      // Auto-resolve escalation if moved OUT of Blocked
      if (task.status === 'Blocked' && targetStatus !== 'Blocked') {
        const matchingEsc = (escalations || []).find(esc => (esc.taskId === taskId || esc.title?.includes(task.title)) && esc.status !== 'Resolved');
        if (matchingEsc) {
          dispatch({
            type: 'RESOLVE_ESCALATION',
            payload: matchingEsc.id
          });
        }
      }

      dispatch({
        type: 'ADD_AUDIT_LOG',
        payload: {
          actionType: 'UPDATE_TASK_STATUS',
          entity: `Task (${taskId})`,
          detail: `Dragged task "${task.title}" to status "${targetStatus}".`,
          ipAddress: '192.168.10.12 (Kanban Board)'
        }
      });
    }
  };

  // Filter Tasks
  const filteredTasks = tasks.filter(t => {
    const matchesProj = selectedProject === 'All' || t.projectId === selectedProject;
    const matchesPrio = selectedPriority === 'All' || t.priority === selectedPriority;
    const matchesUser = selectedAssignee === 'All' || t.assigneeId === selectedAssignee;
    return matchesProj && matchesPrio && matchesUser;
  });

  const handleOpenDetail = (taskId) => {
    navigate(`${location.pathname}?taskId=${taskId}`);
  };

  const renderPriorityBadge = (priority) => {
    if (priority === 'Critical') {
      return (
        <div style={{ 
          display: 'inline-flex', 
          alignItems: 'center', 
          gap: '5px',
          padding: '2px 8px',
          borderRadius: '9999px',
          backgroundColor: 'var(--danger-dim)',
          border: '1px solid var(--danger-border)'
        }}>
          <span style={{ 
            width: '5px', 
            height: '5px', 
            borderRadius: '50%',
            backgroundColor: 'var(--danger)',
            boxShadow: '0 0 6px var(--danger)'
          }} />
          <span style={{ 
            fontSize: '10px', 
            fontFamily: 'var(--font-mono)', 
            fontWeight: 700,
            color: 'var(--danger)'
          }}>
            CRITICAL
          </span>
        </div>
      );
    }
    if (priority === 'High') {
      return (
        <div style={{ 
          display: 'inline-flex', 
          alignItems: 'center', 
          gap: '5px',
          padding: '2px 8px',
          borderRadius: '9999px',
          backgroundColor: 'var(--warning-dim)',
          border: '1px solid var(--warning-border)'
        }}>
          <span style={{ 
            width: '5px', 
            height: '5px', 
            borderRadius: '50%',
            backgroundColor: 'var(--warning)',
            boxShadow: '0 0 4px var(--warning)'
          }} />
          <span style={{ 
            fontSize: '10px', 
            fontFamily: 'var(--font-mono)', 
            fontWeight: 600,
            color: 'var(--warning)'
          }}>
            HIGH
          </span>
        </div>
      );
    }
    if (priority === 'Low') {
      return (
        <div style={{ 
          display: 'inline-flex', 
          alignItems: 'center', 
          gap: '5px',
          padding: '2px 8px',
          borderRadius: '9999px',
          backgroundColor: 'var(--brand-dim)',
          border: '1px solid var(--brand-border)'
        }}>
          <span style={{ 
            width: '5px', 
            height: '5px', 
            borderRadius: '50%',
            backgroundColor: 'var(--brand-primary)'
          }} />
          <span style={{ 
            fontSize: '10px', 
            fontFamily: 'var(--font-mono)', 
            fontWeight: 500,
            color: 'var(--brand-primary)'
          }}>
            LOW
          </span>
        </div>
      );
    }
    return (
      <div style={{ 
        display: 'inline-flex', 
        alignItems: 'center', 
        gap: '5px',
        padding: '2px 8px',
        borderRadius: '9999px',
        backgroundColor: 'var(--info-dim)',
        border: '1px solid var(--info-border)'
      }}>
        <span style={{ 
          width: '5px', 
          height: '5px', 
          borderRadius: '50%',
          backgroundColor: 'var(--info)'
        }} />
        <span style={{ 
          fontSize: '10px', 
          fontFamily: 'var(--font-mono)', 
          fontWeight: 500,
          color: 'var(--info)'
        }}>
          {priority || 'MED'}
        </span>
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', height: '100%' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1 style={{ fontSize: '18px', fontWeight: 600, letterSpacing: '-0.02em' }}>Task Board</h1>
          <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>Track and progress deliverables. Drag and drop cards to update status.</p>
        </div>
        {currentUser?.role !== 'Team Member' && (
          <ShimmerButton onClick={() => setCreateModalOpen(true)} className="px-3.5 py-1.5 text-xs font-semibold">
            <Plus size={14} /> Add Task
          </ShimmerButton>
        )}
      </div>

      {/* Filter Bar */}
      <div style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: '12px',
        alignItems: 'center',
        padding: '12px 18px',
        border: '1px solid var(--border)',
        borderRadius: '10px',
        backgroundColor: 'var(--bg-elevated)',
        boxShadow: '0 2px 8px rgba(0, 0, 0, 0.04)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: 'var(--text-primary)', fontWeight: 700, letterSpacing: '0.05em' }}>
          <Filter size={13} style={{ filter: 'none' }} />
          <span>FILTERS</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Project:</span>
          <select 
            className="form-select" 
            style={{ padding: '4px 8px', fontSize: '11px', minWidth: '120px' }}
            value={selectedProject}
            onChange={(e) => setSelectedProject(e.target.value)}
          >
            <option value="All">All Projects</option>
            {projects.map(p => (
              <option key={p.id} value={p.id}>{p.code}</option>
            ))}
          </select>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Priority:</span>
          <select 
            className="form-select" 
            style={{ padding: '4px 8px', fontSize: '11px' }}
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

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>Assignee:</span>
          <select 
            className="form-select" 
            style={{ padding: '4px 8px', fontSize: '11px', minWidth: '120px' }}
            value={selectedAssignee}
            onChange={(e) => setSelectedAssignee(e.target.value)}
          >
            <option value="All">All Assignees</option>
            {users.map(u => (
              <option key={u.id} value={u.id}>{u.name}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Kanban Board Container */}
      <div className="kanban-board">
        {columns.map(col => {
          const colTasks = filteredTasks.filter(t => t.status === col);
          const isTarget = dragOverCol === col;
          return (
            <div 
              key={col} 
              className={`kanban-column transition-all duration-200 ${isTarget ? 'ring-1 ring-[var(--border-focus)] bg-[var(--bg-elevated)]' : ''}`}
              onDragOver={(e) => handleDragOver(e, col)}
              onDragLeave={(e) => handleDragLeave(e, col)}
              onDrop={(e) => handleDrop(e, col)}
            >
              <div 
                className="kanban-column-header"
                style={{
                  background: 'var(--bg-surface)',
                  borderBottom: '1px solid var(--border)'
                }}
              >
                <span className="kanban-column-title">
                  <span style={{ 
                    width: '6px', 
                    height: '6px', 
                    borderRadius: '50%',
                    backgroundColor: col === 'In Progress' ? '#86bc25' :
                                     col === 'Completed' ? '#10b981' :
                                     col === 'Blocked' ? '#ef4444' :
                                     col === 'Review' ? '#f59e0b' : 'var(--text-muted)',
                    boxShadow: col === 'In Progress' ? '0 0 8px #86bc25' :
                               col === 'Completed' ? '0 0 8px #10b981' :
                               col === 'Blocked' ? '0 0 8px #ef4444' : 'none'
                  }} />
                  {col}
                </span>
                <span className="kanban-column-count">{colTasks.length}</span>
              </div>

              <div className="kanban-cards">
                {colTasks.map(task => {
                  const proj = projects.find(p => p.id === task.projectId);
                  const user = users.find(u => u.id === task.assigneeId);
                  const isOverdue = col !== 'Completed' && new Date(task.deadline) < new Date();
                  
                  return (
                    <div 
                      key={task.id} 
                      className="kanban-card group cursor-grab active:cursor-grabbing hover:border-[var(--border-hover)] transition-all duration-200"
                      draggable
                      onDragStart={(e) => handleDragStart(e, task.id)}
                      onClick={() => handleOpenDetail(task.id)}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                        {renderPriorityBadge(task.priority)}
                        <span className="text-[var(--text-muted)] group-hover:text-[var(--text-secondary)] transition-colors">
                          <GripVertical size={12} />
                        </span>
                      </div>

                      <div className="kanban-card-title group-hover:text-[var(--text-primary)] transition-colors">{task.title}</div>
                      
                      <div className="kanban-card-project">
                        {proj ? proj.code : 'IND'}
                      </div>

                      {/* Lightweight Progress Bar */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', marginTop: '6px', marginBottom: '4px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '9px', color: 'var(--text-muted)' }}>
                          <span>Progress</span>
                          <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{task.progress || 0}%</span>
                        </div>
                        <div className="progress-bar" style={{ height: '3px' }}>
                          <div 
                            className="progress-fill" 
                            style={{ 
                              width: `${task.progress || 0}%`,
                              backgroundColor: (task.progress || 0) === 100 ? 'var(--success)' : task.status === 'Blocked' ? 'var(--danger)' : 'var(--accent)'
                            }} 
                          />
                        </div>
                      </div>

                      <div className="kanban-card-footer">
                        <div className="avatar ring-1 ring-[var(--border)]" style={{ width: '20px', height: '20px', fontSize: '8.5px' }}>
                          {user ? user.avatar : '?'}
                        </div>

                        <span style={{ 
                          fontSize: '9px', 
                          fontFamily: 'var(--font-mono)',
                          color: isOverdue ? 'var(--danger)' : 'var(--text-muted)',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '2px'
                        }}>
                          {isOverdue && <AlertCircle size={10} />}
                          {task.deadline}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <CreateTaskModal 
        isOpen={createModalOpen} 
        onClose={() => setCreateModalOpen(false)} 
        defaultProjectId={selectedProject !== 'All' ? selectedProject : ''}
      />

      <TaskDetailModal 
        isOpen={detailModalOpen} 
        onClose={() => {
          navigate(location.pathname, { replace: true });
        }}
        taskId={activeTaskId}
      />
    </div>
  );
}
