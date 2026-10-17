import { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { X } from 'lucide-react';
import TwoStepDeleteDialog from './TwoStepDeleteDialog';

export default function EditProjectModal({ isOpen, onClose, onDeleted, project }) {
  const { state, dispatch } = useApp();
  const canEdit = ['pmo', 'manager'].includes(String(state.currentUser?.role || '').toLowerCase());
  const canEditFinancials = String(state.currentUser?.role || '').toLowerCase() === 'manager';
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [error, setError] = useState('');
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    status: 'Planning',
    priority: 'Medium',
    startDate: '',
    endDate: '',
    budget: '',
    spent: '',
    progress: 0,
    clientName: ''
  });

  useEffect(() => {
    if (project) {
      setError('');
      setDeleteError('');
      setDeleteOpen(false);
      setFormData({
        name: project.name || '',
        description: project.description || '',
        status: project.status || 'Planning',
        priority: project.priority || 'Medium',
        startDate: project.startDate || '',
        endDate: project.endDate || '',
        budget: project.budget ?? 0,
        spent: project.spent ?? 0,
        progress: project.progress ?? 0,
        clientName: project.clientName || ''
      });
    }
  }, [project, isOpen]);

  if (!isOpen || !project || !canEdit) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name || saving) return;
    setError('');
    if (formData.progress === '' || !Number.isInteger(Number(formData.progress)) || Number(formData.progress) < 0 || Number(formData.progress) > 100) {
      setError('Project progress must be a whole percentage from 0 to 100.'); return;
    }
    if (canEditFinancials && [formData.budget, formData.spent].some(value => value === '' || !Number.isSafeInteger(Number(value)) || Number(value) < 0)) {
      setError('Budget and spent must be non-negative whole rupee amounts.');
      return;
    }

    const updatedProject = {
      id: project.id,
      name: formData.name,
      description: formData.description,
      status: formData.status,
      priority: formData.priority,
      ...(canEditFinancials ? { budget: Number(formData.budget), spent: Number(formData.spent) } : {}),
      progress: Number(formData.progress),
      startDate: formData.startDate,
      endDate: formData.endDate,
      clientName: formData.clientName
    };

    setSaving(true);
    const result = await dispatch({
      type: 'UPDATE_PROJECT',
      payload: updatedProject
    });
    setSaving(false);
    if (result?.success === false) { setError(result.error || 'Project could not be saved.'); return; }

    onClose();
  };

  const handleDelete = async confirmName => {
    setDeleting(true);
    setDeleteError('');
    const result = await dispatch({ type: 'DELETE_PROJECT', payload: { id: project.id, confirmName } });
    setDeleting(false);
    if (result?.success === false) { setDeleteError(result.error || 'Project could not be deleted.'); return; }
    setDeleteOpen(false);
    onDeleted?.(project.id);
  };

  return (
    <div className="modal-overlay">
      <div className="modal">
        <div className="modal-header">
          <span className="modal-title">Configure Project Details</span>
          <button className="btn btn-ghost btn-icon" onClick={onClose} style={{ width: '24px', height: '24px' }}>
            <X size={14} />
          </button>
        </div>
        <form onSubmit={handleSubmit}>
          <div className="modal-body">
            {error && <div role="alert" className="pmo-error">{error}</div>}
            <div className="form-group">
              <label className="form-label" htmlFor="project-progress">Project Progress (%)</label>
              <input id="project-progress" type="number" className="form-input" required min="0" max="100" step="1" value={formData.progress} onChange={e => setFormData({ ...formData, progress: e.target.value })} />
              <small style={{ color: 'var(--text-secondary)' }}>PMO and Managers set the overall delivery progress here.</small>
            </div>
            <div className="form-group">
              <label className="form-label">Project Name</label>
              <input 
                type="text" 
                className="form-input"
                required
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              />
            </div>
            
            <div className="form-group">
              <label className="form-label">Client Name</label>
              <input 
                type="text" 
                className="form-input"
                value={formData.clientName}
                onChange={(e) => setFormData({ ...formData, clientName: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label className="form-label">Description</label>
              <textarea 
                className="form-textarea"
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                rows={3}
              />
            </div>

            <div className="grid-2">
              <div className="form-group">
                <label className="form-label">Status</label>
                <select 
                  className="form-select"
                  value={formData.status}
                  onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                >
                  <option value="Planning">Planning</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>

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
            </div>

            {canEditFinancials && <div className="grid-2">
              <div className="form-group">
                <label className="form-label">Budget (₹)</label>
                <input 
                  type="number" 
                  className="form-input"
                  required
                  min="0"
                  step="1"
                  disabled={!!project.baselineCapturedAt}
                  value={formData.budget}
                  onChange={(e) => setFormData({ ...formData, budget: e.target.value })}
                />
                {project.baselineCapturedAt && <small style={{ color: 'var(--text-secondary)' }}>Approved budget changes require Change Control.</small>}
              </div>

              <div className="form-group">
                <label className="form-label">Spent (₹)</label>
                <input type="number" className="form-input" required min="0" step="1" value={formData.spent} onChange={e => setFormData({ ...formData, spent: e.target.value })} />
              </div>
            </div>}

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
            </div>

            <div className="form-group">
              <label className="form-label">End Date</label>
              <input 
                type="date" 
                className="form-input"
                disabled={!!project.baselineCapturedAt}
                value={formData.endDate}
                onChange={(e) => setFormData({ ...formData, endDate: e.target.value })}
              />
            </div>
          </div>
          <div className="modal-footer">
            <button type="button" className="btn btn-danger" style={{ marginRight: 'auto' }} onClick={() => setDeleteOpen(true)}>Delete Project</button>
            <button type="button" className="btn" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save Changes'}</button>
          </div>
        </form>
      </div>
      {deleteOpen && <TwoStepDeleteDialog itemType="project" itemName={project.name} impact="Its tasks, milestones, risks, budget records, files, and PMO follow-ups will also be deleted." busy={deleting} error={deleteError} onClose={() => setDeleteOpen(false)} onConfirm={handleDelete} />}
    </div>
  );
}
