import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { X } from 'lucide-react';

export default function CreateProjectModal({ isOpen, onClose }) {
  const { dispatch } = useApp();
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    priority: 'Medium',
    startDate: '2026-06-20',
    endDate: '2026-12-31',
    budget: '',
    clientName: ''
  });

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!formData.name) return;

    // Generate project code from name
    const words = formData.name.split(' ');
    const codePrefix = words.map(w => w[0] || '').join('').toUpperCase().substring(0, 3);
    const code = `IND-${codePrefix || 'PRJ'}`;

    const newId = `p_${Date.now()}`;
    const projectObj = {
      id: newId,
      name: formData.name,
      code,
      description: formData.description,
      status: 'Planning',
      health: 'On Track',
      priority: formData.priority,
      progress: 0,
      budget: parseFloat(formData.budget) || 1000000,
      spent: 0,
      startDate: formData.startDate,
      endDate: formData.endDate,
      managerId: 'u2', // Default assignee manager
      pmoId: 'u1',
      clientName: formData.clientName || 'IndusBank Portfolio Group',
      tags: ['New Project'],
      milestones: [
        { id: `m_${newId}_1`, title: 'Kickoff and Scoping', dueDate: formData.startDate, status: 'In Progress' }
      ],
      teamIds: ['u2', 'u3']
    };

    dispatch({
      type: 'ADD_PROJECT',
      payload: projectObj
    });

    dispatch({
      type: 'ADD_AUDIT_LOG',
      payload: {
        actionType: 'CREATE_PROJECT',
        entity: `Project (${newId})`,
        detail: `Created project: "${formData.name}" (Code: ${code}).`,
        ipAddress: '192.168.10.12'
      }
    });

    onClose();
  };

  return (
    <div className="modal-overlay">
      <div className="modal">
        <div className="modal-header">
          <span className="modal-title">Create New Project</span>
          <button className="btn btn-ghost btn-icon" onClick={onClose} style={{ width: '24px', height: '24px' }}>
            <X size={14} />
          </button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body">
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
            <button type="button" className="btn" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary">Create Project</button>
          </div>
        </form>
      </div>
    </div>
  );
}
