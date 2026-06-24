import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { X } from 'lucide-react';

export default function CreateTaskModal({ isOpen, onClose, defaultProjectId = '' }) {
  const { state, dispatch } = useApp();
  const { projects, users } = state;

  const [formData, setFormData] = useState({
    title: '',
    description: '',
    projectId: defaultProjectId || (projects[0]?.id || ''),
    priority: 'Medium',
    assigneeId: users[0]?.id || '',
    deadline: '2026-06-30',
    estimatedHours: '20',
    tagsInput: ''
  });

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!formData.title || !formData.projectId) return;

    const newId = `t_${Date.now()}`;
    const tags = formData.tagsInput.split(',').map(t => t.trim()).filter(t => t !== '');
    
    const taskObj = {
      id: newId,
      projectId: formData.projectId,
      title: formData.title,
      description: formData.description,
      status: 'To Do',
      priority: formData.priority,
      assigneeId: formData.assigneeId,
      deadline: formData.deadline,
      progress: 0,
      estimatedHours: parseInt(formData.estimatedHours) || 20,
      loggedHours: 0,
      tags,
      dependsOn: []
    };

    dispatch({
      type: 'ADD_TASK',
      payload: taskObj
    });

    dispatch({
      type: 'ADD_AUDIT_LOG',
      payload: {
        actionType: 'CREATE_TASK',
        entity: `Task (${newId})`,
        detail: `Created task: "${formData.title}" under project ID ${formData.projectId}.`,
        ipAddress: '192.168.10.12'
      }
    });

    if (formData.assigneeId) {
      dispatch({
        type: 'ADD_NOTIFICATION',
        payload: {
          id: `n_${Date.now()}`,
          type: 'task_update',
          title: 'Task Assigned',
          message: `Assigned task: "${formData.title}" by PMO administrator.`,
          projectId: formData.projectId,
          timestamp: new Date().toISOString(),
          priority: 'Normal',
          read: false
        }
      });
    }

    onClose();
  };

  return (
    <div className="modal-overlay">
      <div className="modal">
        <div className="modal-header">
          <span className="modal-title">Create New Task</span>
          <button className="btn btn-ghost btn-icon" onClick={onClose} style={{ width: '24px', height: '24px' }}>
            <X size={14} />
          </button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            <div className="form-group">
              <label className="form-label">Project Context</label>
              <select 
                className="form-select"
                value={formData.projectId}
                onChange={(e) => setFormData({ ...formData, projectId: e.target.value })}
              >
                {projects.map(p => (
                  <option key={p.id} value={p.id}>{p.code} — {p.name}</option>
                ))}
              </select>
            </div>

            <div className="form-group">
              <label className="form-label">Task Title</label>
              <input 
                type="text" 
                className="form-input"
                required
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                placeholder="e.g. Implement schema indexes"
              />
            </div>

            <div className="form-group">
              <label className="form-label">Description</label>
              <textarea 
                className="form-textarea"
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder="Explain the task objective..."
              />
            </div>

            <div className="grid-2">
              <div className="form-group">
                <label className="form-label">Priority</label>
                <select 
                  className="form-select"
                  value={formData.priority}
                  onChange={(e) => setFormData({ ...formData, priority: e.target.value })}
                >
                  <option value="Critical">Critical</option>
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
              </div>

              <div className="form-group">
                <label className="form-label">Assignee</label>
                <select 
                  className="form-select"
                  value={formData.assigneeId}
                  onChange={(e) => setFormData({ ...formData, assigneeId: e.target.value })}
                >
                  <option value="">Unassigned</option>
                  {users.map(u => (
                    <option key={u.id} value={u.id}>{u.name} ({u.role})</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid-2">
              <div className="form-group">
                <label className="form-label">Due Date</label>
                <input 
                  type="date" 
                  className="form-input"
                  value={formData.deadline}
                  onChange={(e) => setFormData({ ...formData, deadline: e.target.value })}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Estimated Hours</label>
                <input 
                  type="number" 
                  className="form-input"
                  value={formData.estimatedHours}
                  onChange={(e) => setFormData({ ...formData, estimatedHours: e.target.value })}
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Tags (comma-separated)</label>
              <input 
                type="text" 
                className="form-input"
                value={formData.tagsInput}
                onChange={(e) => setFormData({ ...formData, tagsInput: e.target.value })}
                placeholder="e.g. Database, AWS, Infosec"
              />
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary">Create Task</button>
          </div>
        </form>
      </div>
    </div>
  );
}
