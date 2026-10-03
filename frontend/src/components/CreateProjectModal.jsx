import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import { X, FolderKanban } from 'lucide-react';

export default function CreateProjectModal({ isOpen, onClose, workspaceId, onProjectCreated }) {
  const { state, dispatch } = useApp();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    priority: 'Medium',
    startDate: '2026-06-20',
    endDate: '2026-12-31',
    budget: '5000000',
    clientName: ''
  });

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name.trim()) return;

    setIsSubmitting(true);
    setErrorMsg(null);

    try {
      const words = formData.name.trim().split(' ').filter(Boolean);
      const codePrefix = words.map(w => w[0] || '').join('').toUpperCase().substring(0, 3);
      const code = `IND-${codePrefix || 'PRJ'}-${Math.floor(100 + Math.random() * 900)}`;

      const currentUser = state?.currentUser;
      const managerId = currentUser?.role === 'Manager' ? currentUser.id : null;
      const pmoId = currentUser?.role === 'PMO' ? currentUser.id : null;
      const activeUserId = currentUser?.id;

      const targetWorkspaceId = workspaceId || state?.activeWorkspaceId || state?.activeWorkspace?.id;

      const newId = `p_${Date.now()}`;
      const projectObj = {
        id: newId,
        name: formData.name.trim(),
        code,
        description: formData.description.trim(),
        status: 'Planning',
        health: 'On Track',
        priority: formData.priority,
        progress: 0,
        budget: parseFloat(formData.budget) || 1000000,
        spent: 0,
        startDate: formData.startDate,
        endDate: formData.endDate,
        managerId,
        pmoId,
        clientName: formData.clientName.trim() || 'IndusBank Portfolio Group',
        tags: ['New Project'],
        milestones: [
          { id: `m_${newId}_1`, title: 'Kickoff and Scoping', dueDate: formData.startDate, status: 'In Progress' }
        ],
        teamIds: Array.from(new Set([managerId, pmoId, activeUserId].filter(Boolean))),
        workspace_id: targetWorkspaceId || null
      };

      let createdProject = projectObj;

      if (targetWorkspaceId) {
        // Direct workspace project creation endpoint
        const response = await api.post(`/workspaces/${targetWorkspaceId}/projects`, projectObj);
        createdProject = response?.data || response || projectObj;
      } else {
        const response = await api.post('/projects', projectObj);
        createdProject = response?.data || response || projectObj;
      }

      // CRITICAL: Always dispatch ADD_PROJECT so React Context state updates immediately
      dispatch({
        type: 'ADD_PROJECT',
        payload: {
          ...projectObj,
          ...createdProject,
          workspace_id: targetWorkspaceId || createdProject.workspace_id || null
        }
      });

      if (onProjectCreated) {
        onProjectCreated(createdProject);
      }

      dispatch({
        type: 'ADD_AUDIT_LOG',
        payload: {
          actionType: 'CREATE_PROJECT',
          entity: `Project (${newId})`,
          detail: `Created project: "${formData.name}" (Code: ${code})${targetWorkspaceId ? ' in workspace' : ''}.`,
          ipAddress: '192.168.10.12'
        }
      });

      setIsSubmitting(false);
      onClose();
    } catch (err) {
      console.error('Project creation failed:', err);
      setErrorMsg(err.message || 'Failed to create project. Please try again.');
      setIsSubmitting(false);
    }
  };

  return (
    <div className="modal-overlay">
      <div className="modal">
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{
              width: '32px',
              height: '32px',
              borderRadius: '8px',
              backgroundColor: 'var(--bg-card)',
              border: '1px solid var(--border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--text-primary)'
            }}>
              <FolderKanban size={16} />
            </div>
            <span className="modal-title">Create New Project</span>
          </div>
          <button className="btn btn-ghost btn-icon" onClick={onClose} style={{ width: '28px', height: '28px' }}>
            <X size={15} />
          </button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            {errorMsg && (
              <div style={{ padding: '10px 14px', marginBottom: '14px', borderRadius: '6px', backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)', color: 'var(--danger)', fontSize: '13px' }}>
                {errorMsg}
              </div>
            )}
            <div className="form-group">
              <label className="form-label">Project Name</label>
              <input 
                type="text" 
                className="form-input"
                required
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="e.g. Personal Banking Interface Upgrade"
              />
            </div>
            
            <div className="form-group">
              <label className="form-label">Client Name</label>
              <input 
                type="text" 
                className="form-input"
                value={formData.clientName}
                onChange={(e) => setFormData({ ...formData, clientName: e.target.value })}
                placeholder="e.g. Card Operations Division"
              />
            </div>

            <div className="form-group">
              <label className="form-label">Description</label>
              <textarea 
                className="form-textarea"
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder="Summarize project target..."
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
                <label className="form-label">Budget (INR)</label>
                <input 
                  type="number" 
                  className="form-input"
                  required
                  value={formData.budget}
                  onChange={(e) => setFormData({ ...formData, budget: e.target.value })}
                  placeholder="e.g. 5000000"
                />
              </div>
            </div>

            <div className="grid-2">
              <div className="form-group">
                <label className="form-label">Start Date</label>
                <input 
                  type="date" 
                  className="form-input"
                  value={formData.startDate}
                  onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label className="form-label">End Date</label>
                <input 
                  type="date" 
                  className="form-input"
                  value={formData.endDate}
                  onChange={(e) => setFormData({ ...formData, endDate: e.target.value })}
                />
              </div>
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn" onClick={onClose} disabled={isSubmitting}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={isSubmitting}>
              {isSubmitting ? 'Creating Project...' : 'Create Project'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
