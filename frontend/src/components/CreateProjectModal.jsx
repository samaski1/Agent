import { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import { X, FolderKanban } from 'lucide-react';
import useAssignmentCandidates from '../hooks/useAssignmentCandidates';
import { assignmentLabel } from '../utils/assignmentIdentity';

export default function CreateProjectModal({ isOpen, onClose, workspaceId, onProjectCreated }) {
  const { state, dispatch } = useApp();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [members, setMembers] = useState([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const currentUser = state.currentUser;
  const currentUserIsPmo = String(currentUser?.role || '').toLowerCase() === 'pmo';
  const targetWorkspaceId = workspaceId || state.activeWorkspaceId || state.activeWorkspace?.id;
  const { byId: assignmentById } = useAssignmentCandidates(targetWorkspaceId, Boolean(isOpen && ['pmo', 'manager'].includes(currentUser?.role)));
  const memberLabel = person => assignmentLabel(person, assignmentById.get(person?.id) || (person?.id === currentUser?.id ? currentUser : null));
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    priority: 'Medium',
    startDate: '2026-06-20',
    endDate: '2026-12-31',
    budget: '5000000',
    clientName: '',
    managerId: '',
    pmoId: ''
  });

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setMembers([]); setLoadingMembers(true); setErrorMsg(null);
    if (!targetWorkspaceId) { setErrorMsg('Select a workspace before creating a project.'); setLoadingMembers(false); return; }
    api.get('/workspaces/' + targetWorkspaceId + '/members').then(records => {
      if (!active) return;
      const users = records.filter(member => member.status === 'active' && member.user).map(member => member.user);
      setMembers(users);
      const selfIsMember = users.some(user => user.id === currentUser?.id);
      setFormData(form => ({ ...form, managerId: selfIsMember && currentUser?.role === 'manager' ? currentUser.id : '', pmoId: selfIsMember && currentUser?.role === 'pmo' ? currentUser.id : '' }));
    }).catch(error => { if (active) setErrorMsg(error.message); })
      .finally(() => { if (active) setLoadingMembers(false); });
    return () => { active = false; };
  }, [isOpen, targetWorkspaceId, currentUser?.id, currentUser?.role]);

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

      if (!targetWorkspaceId || loadingMembers) throw new Error('Select a workspace and wait for its members to load.');
      const managerId = formData.managerId || null;
      const pmoId = formData.pmoId || null;
      const activeUserId = members.some(user => user.id === currentUser?.id) ? currentUser.id : null;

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
        ...(!currentUserIsPmo ? { budget: formData.budget === '' ? 0 : Number(formData.budget), spent: 0 } : {}),
        startDate: formData.startDate,
        endDate: formData.endDate,
        managerId,
        pmoId,
        clientName: formData.clientName.trim(),
        tags: ['New Project'],
        milestones: [
          { id: `m_${newId}_1`, title: 'Kickoff and Scoping', dueDate: formData.startDate, status: 'In Progress' }
        ],
        teamIds: Array.from(new Set([managerId, pmoId, activeUserId].filter(Boolean))),
        workspace_id: targetWorkspaceId || null
      };

      const result = await dispatch({ type: 'ADD_PROJECT', payload: projectObj });
      if (result?.success === false) throw new Error(result.error || 'Project creation failed.');
      const createdProject = result.data;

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
                <label className="form-label" htmlFor="project-manager">Project Manager</label>
                <select id="project-manager" className="form-select" disabled={loadingMembers} value={formData.managerId} onChange={e => setFormData({ ...formData, managerId: e.target.value })}>
                  <option value="">Unassigned</option>
                  {members.filter(user => user.role === 'manager').map(user => <option key={user.id} value={user.id}>{memberLabel(user)}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="project-pmo">PMO Owner</label>
                <select id="project-pmo" className="form-select" disabled={loadingMembers} value={formData.pmoId} onChange={e => setFormData({ ...formData, pmoId: e.target.value })}>
                  <option value="">Unassigned</option>
                  {currentUserIsPmo && <option value={currentUser.id}>Assign to me ({memberLabel(currentUser)})</option>}
                  {members.filter(user => String(user.role || '').toLowerCase() === 'pmo' && user.id !== (currentUserIsPmo ? currentUser.id : null)).map(user => <option key={user.id} value={user.id}>{memberLabel(user)}</option>)}
                </select>
              </div>
            </div>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', marginBottom: '16px' }}>{loadingMembers ? 'Loading workspace members…' : currentUserIsPmo && formData.pmoId === currentUser.id && !members.some(user => user.id === currentUser.id) ? 'Assigning yourself also adds you as an active member of this workspace.' : 'Project owners must be active members of this workspace. You can assign owners later.'}</p>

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
              
              {!currentUserIsPmo && <div className="form-group">
                <label className="form-label">Budget (₹)</label>
                <input 
                  type="number" 
                  className="form-input"
                  required
                  value={formData.budget}
                  onChange={(e) => setFormData({ ...formData, budget: e.target.value })}
                  placeholder="e.g. 5000000"
                />
              </div>}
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
            <button type="submit" className="btn btn-primary" disabled={isSubmitting || loadingMembers || !targetWorkspaceId}>
              {isSubmitting ? 'Creating Project...' : 'Create Project'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
