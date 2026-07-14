import React, { useState, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import CreateTaskModal from '../components/CreateTaskModal';
import TaskDetailModal from '../components/TaskDetailModal';
import { Plus, Filter, AlertCircle } from 'lucide-react';

export default function Tasks() {
  const { state, dispatch } = useApp();
  const { tasks, projects, users, currentUser } = state;

  const [selectedProject, setSelectedProject] = useState('All');
  const [selectedPriority, setSelectedPriority] = useState('All');
  const [selectedAssignee, setSelectedAssignee] = useState('All');
  
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [activeTaskId, setActiveTaskId] = useState(null);

  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const queryTaskId = params.get('taskId');
    if (queryTaskId) {
      setActiveTaskId(queryTaskId);
      setDetailModalOpen(true);
    } else {
      setDetailModalOpen(false);
      setActiveTaskId(null);
    }
  }, [location.search]);

  const columns = ['To Do', 'In Progress', 'Blocked', 'Review', 'Completed'];

  // Handle HTML5 Drag and Drop
  const handleDragStart = (e, taskId) => {
    e.dataTransfer.setData('text/plain', taskId);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
  };

  const handleDrop = (e, targetStatus) => {
    e.preventDefault();
    const taskId = e.dataTransfer.getData('text/plain');
    if (!taskId) return;

    const task = tasks.find(t => t.id === taskId);
    if (task && task.status !== targetStatus) {
      dispatch({
        type: 'UPDATE_TASK_STATUS',
        payload: { id: taskId, status: targetStatus }
      });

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

  const getPriorityColor = (priority) => {
    switch (priority) {
      case 'Critical': return 'var(--danger)';
      case 'High': return 'var(--warning)';
      case 'Medium': return 'var(--info)';
      default: return 'var(--text-muted)';
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', height: '100%' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1 style={{ fontSize: '18px', fontWeight: 600, letterSpacing: '-0.02em' }}>Task Board</h1>
          <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>Track and progress deliverables. Drag and drop cards to update status.</p>
        </div>
        {currentUser?.role !== 'Team Member' && (
          <button className="btn btn-primary" onClick={() => setCreateModalOpen(true)}>
            <Plus size={14} /> Add Task
          </button>
        )}
      </div>

      {/* Filter Bar */}
      <div style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: '12px',
        alignItems: 'center',
        padding: '12px',
        border: '1px solid var(--border)',
        borderRadius: '6px',
        backgroundColor: 'var(--bg-surface)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600 }}>
          <Filter size={12} />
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
          return (
            <div 
              key={col} 
              className="kanban-column"
              onDragOver={handleDragOver}
              onDrop={(e) => handleDrop(e, col)}
            >
              <div className="kanban-column-header">
                <span className="kanban-column-title">
                  <span style={{ 
                    width: '6px', 
                    height: '6px', 
                    borderRadius: '50%',
                    backgroundColor: col === 'Blocked' ? 'var(--danger)' : col === 'Completed' ? 'var(--success)' : 'var(--text-muted)'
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
                      className="kanban-card"
                      draggable
                      onDragStart={(e) => handleDragStart(e, task.id)}
                      onClick={() => handleOpenDetail(task.id)}
                    >
                      <div style={{ display: 'flex', justifySelf: 'flex-start', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
                        <span style={{ 
                          width: '6px', 
                          height: '6px', 
                          borderRadius: '50%',
                          backgroundColor: getPriorityColor(task.priority)
                        }} />
                        <span style={{ fontSize: '9px', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>
                          {task.priority}
                        </span>
                      </div>

                      <div className="kanban-card-title">{task.title}</div>
                      
                      <div className="kanban-card-project">
                        {proj ? proj.code : 'IND'}
                      </div>

                      <div className="kanban-card-footer">
                        <div className="avatar" style={{ width: '18px', height: '18px', fontSize: '8px' }}>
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
          setDetailModalOpen(false);
          setActiveTaskId(null);
          navigate(location.pathname, { replace: true });
        }}
        taskId={activeTaskId}
      />
    </div>
  );
}
