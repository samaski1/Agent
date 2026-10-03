import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import CreateTaskModal from '../components/CreateTaskModal';
import TaskDetailModal from '../components/TaskDetailModal';
import { Plus, Filter, AlertCircle, GripVertical, Search, X, Calendar } from 'lucide-react';

export default function Tasks() {
  const { state, dispatch } = useApp();
  const { tasks, projects, users, currentUser, escalations = [] } = state;

  const [selectedProject, setSelectedProject] = useState('All');
  const [selectedPriority, setSelectedPriority] = useState('All');
  const [selectedAssignee, setSelectedAssignee] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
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
    const matchesSearch = !searchQuery || 
      t.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
      (projects.find(p => p.id === t.projectId)?.code || '').toLowerCase().includes(searchQuery.toLowerCase());
    return matchesProj && matchesPrio && matchesUser && matchesSearch;
  });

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
          backgroundColor: 'rgba(239, 68, 68, 0.12)',
          border: '1px solid rgba(239, 68, 68, 0.3)',
          color: '#ef4444',
          fontSize: '9.5px',
          fontFamily: 'var(--font-mono)',
          fontWeight: 700
        }}>
          <span style={{ width: '4.5px', height: '4.5px', borderRadius: '50%', backgroundColor: '#ef4444', boxShadow: '0 0 5px #ef4444' }} />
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
          backgroundColor: 'rgba(245, 158, 11, 0.12)',
          border: '1px solid rgba(245, 158, 11, 0.3)',
          color: '#f59e0b',
          fontSize: '9.5px',
          fontFamily: 'var(--font-mono)',
          fontWeight: 600
        }}>
          <span style={{ width: '4.5px', height: '4.5px', borderRadius: '50%', backgroundColor: '#f59e0b', boxShadow: '0 0 4px #f59e0b' }} />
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
          backgroundColor: 'rgba(134, 188, 37, 0.12)',
          border: '1px solid rgba(134, 188, 37, 0.3)',
          color: '#86bc25',
          fontSize: '9.5px',
          fontFamily: 'var(--font-mono)',
          fontWeight: 600
        }}>
          <span style={{ width: '4.5px', height: '4.5px', borderRadius: '50%', backgroundColor: '#86bc25', boxShadow: '0 0 5px #86bc25' }} />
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
        backgroundColor: 'rgba(255, 255, 255, 0.05)',
        border: '1px solid rgba(255, 255, 255, 0.08)',
        color: '#94a3b8',
        fontSize: '9.5px',
        fontFamily: 'var(--font-mono)',
        fontWeight: 500
      }}>
        <span style={{ width: '4.5px', height: '4.5px', borderRadius: '50%', backgroundColor: '#94a3b8' }} />
        {priority ? priority.toUpperCase() : 'LOW'}
      </span>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', height: '100%' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1 style={{ fontSize: '18px', fontWeight: 600, letterSpacing: '-0.02em', color: '#ffffff' }}>Task Board</h1>
          <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>Track deliverables across workflow stages. Drag and drop cards to update status.</p>
        </div>
        {currentUser?.role !== 'Team Member' && (
          <button 
            onClick={() => setCreateModalOpen(true)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '7px 15px',
              borderRadius: '8px',
              backgroundColor: 'var(--brand-primary, #86bc25)',
              border: '1px solid #98d12b',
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

      {/* Sleek Minimalist Filter Bar */}
      <div style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: '10px',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '10px 14px',
        border: '1px solid rgba(255, 255, 255, 0.07)',
        borderRadius: '12px',
        backgroundColor: 'rgba(14, 19, 28, 0.7)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', flex: 1 }}>
          {/* Quick Search */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '6px',
            backgroundColor: 'rgba(255, 255, 255, 0.04)',
            border: '1px solid rgba(255, 255, 255, 0.08)',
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
                color: '#ffffff',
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
                backgroundColor: 'rgba(255, 255, 255, 0.04)',
                borderColor: selectedProject !== 'All' ? 'rgba(134, 188, 37, 0.5)' : 'rgba(255, 255, 255, 0.08)',
                color: selectedProject !== 'All' ? '#ffffff' : 'var(--text-secondary)'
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
                backgroundColor: 'rgba(255, 255, 255, 0.04)',
                borderColor: selectedPriority !== 'All' ? 'rgba(134, 188, 37, 0.5)' : 'rgba(255, 255, 255, 0.08)',
                color: selectedPriority !== 'All' ? '#ffffff' : 'var(--text-secondary)'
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
                backgroundColor: 'rgba(255, 255, 255, 0.04)',
                borderColor: selectedAssignee !== 'All' ? 'rgba(134, 188, 37, 0.5)' : 'rgba(255, 255, 255, 0.08)',
                color: selectedAssignee !== 'All' ? '#ffffff' : 'var(--text-secondary)'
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

          {(selectedProject !== 'All' || selectedPriority !== 'All' || selectedAssignee !== 'All' || searchQuery) && (
            <button
              onClick={() => {
                setSelectedProject('All');
                setSelectedPriority('All');
                setSelectedAssignee('All');
                setSearchQuery('');
              }}
              style={{
                background: 'transparent',
                border: '1px solid rgba(255, 255, 255, 0.1)',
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
      </div>

      {/* Kanban Board Container */}
      <div className="kanban-board">
        {columns.map(col => {
          const colTasks = filteredTasks.filter(t => t.status === col);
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
                    backgroundColor: col === 'In Progress' ? '#86bc25' :
                                     col === 'Completed' ? '#10b981' :
                                     col === 'Blocked' ? '#ef4444' :
                                     col === 'Review' ? '#f59e0b' : '#71717a',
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
                    border: '1px dashed rgba(255, 255, 255, 0.07)',
                    borderRadius: '10px',
                    margin: '4px 0',
                    backgroundColor: 'rgba(255, 255, 255, 0.01)',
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
                  const isOverdue = col !== 'Completed' && new Date(task.deadline) < new Date();
                  
                  return (
                    <div 
                      key={task.id} 
                      className="kanban-card group cursor-grab active:cursor-grabbing hover:border-[rgba(134,188,37,0.45)] transition-all duration-200"
                      draggable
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
                      
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '8px' }}>
                        <span style={{
                          fontSize: '10px',
                          fontFamily: 'var(--font-mono)',
                          fontWeight: 600,
                          color: '#94a3b8',
                          padding: '1px 6px',
                          borderRadius: '4px',
                          backgroundColor: 'rgba(255, 255, 255, 0.04)',
                          border: '1px solid rgba(255, 255, 255, 0.07)'
                        }}>
                          {proj ? proj.code : 'IND'}
                        </span>
                      </div>

                      {/* Lightweight Deloitte Green Progress Bar */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginTop: '6px', marginBottom: '10px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '9.5px', color: '#94a3b8' }}>
                          <span>Progress</span>
                          <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, color: '#ffffff' }}>{task.progress || 0}%</span>
                        </div>
                        <div style={{ width: '100%', height: '4px', backgroundColor: 'rgba(255, 255, 255, 0.06)', borderRadius: '9999px', overflow: 'hidden' }}>
                          <div 
                            style={{ 
                              width: `${task.progress || 0}%`,
                              height: '100%',
                              borderRadius: '9999px',
                              background: (task.progress || 0) === 100 ? '#10b981' : task.status === 'Blocked' ? '#ef4444' : 'linear-gradient(90deg, #86bc25, #98d12b)',
                              boxShadow: task.status === 'Blocked' ? '0 0 8px rgba(239, 68, 68, 0.4)' : '0 0 8px rgba(134, 188, 37, 0.4)',
                              transition: 'width 0.3s ease'
                            }} 
                          />
                        </div>
                      </div>

                      <div className="kanban-card-footer" style={{ borderTop: '1px solid rgba(255, 255, 255, 0.05)', paddingTop: '8px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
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
                          color: isOverdue ? '#ef4444' : 'var(--text-muted)',
                          backgroundColor: isOverdue ? 'rgba(239, 68, 68, 0.1)' : 'transparent',
                          padding: isOverdue ? '1px 5px' : '0',
                          borderRadius: '4px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '3px'
                        }}>
                          {isOverdue ? <AlertCircle size={10} /> : <Calendar size={10} style={{ opacity: 0.7 }} />}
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
