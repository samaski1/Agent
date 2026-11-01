import { useState, useMemo, useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { X, CheckSquare } from 'lucide-react';
import { api } from '../services/api';
import TaskAssignmentForecast from './TaskAssignmentForecast';
import useAssignmentCandidates from '../hooks/useAssignmentCandidates';
import { assignmentLabel } from '../utils/assignmentIdentity';
import { todayInTimezone } from '../utils/workspaceDate';
import masterDataSkills from '../../../shared/master-data-skills.json';

const EMPTY_LIST = [];
const governanceNames = new Set(masterDataSkills.governance);
const managementNames = new Set(masterDataSkills.management);
const skillLabel = name => governanceNames.has(name) || managementNames.has(name)
  ? name.replace(/\b\w/g, letter => letter.toUpperCase())
  : name;
const primarySkillLabel = name => governanceNames.has(name) ? `MDG · ${skillLabel(name)}`
  : managementNames.has(name) ? `MDM · ${skillLabel(name)}`
    : skillLabel(name);
const groupSkills = skills => [
  { label: 'Master Data Governance (MDG)', items: skills.filter(skill => governanceNames.has(skill.name)) },
  { label: 'Master Data Management (MDM)', items: skills.filter(skill => managementNames.has(skill.name)) }
].filter(group => group.items.length);
export default function CreateTaskModal({ isOpen, onClose, defaultProjectId = '' }) {
  const { state, dispatch } = useApp();
  const projects = state?.projects || EMPTY_LIST;
  const users = state?.users || EMPTY_LIST;
  const workspaceTimezone = state?.workspaces?.find(workspace => workspace.id === state.activeWorkspaceId)?.timezone || 'Asia/Kolkata';
  const selectedTypeManually = useRef(false);
  const [taskTypes, setTaskTypes] = useState([]);
  const [skills, setSkills] = useState([]);
  const [catalogError, setCatalogError] = useState('');
  const [suggestionResponse, setSuggestionResponse] = useState(null);
  const [suggestionRefresh, setSuggestionRefresh] = useState(0);
  const [refreshPending, setRefreshPending] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const [saveError, setSaveError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [formData, setFormData] = useState({
    title: '',
    description: '',
    projectId: defaultProjectId || (projects[0]?.id || ''),
    priority: 'Medium',
    complexity: 'Medium',
    assigneeId: '',
    taskTypeCode: '',
    primarySkillId: '',
    plannedStart: todayInTimezone(workspaceTimezone),
    deadline: todayInTimezone(workspaceTimezone),
    estimatedHours: '',
    tagsInput: ''
  });

  useEffect(() => {
    setFormData(prev => {
      const projectId = defaultProjectId && projects.some(project => project.id === defaultProjectId)
        ? defaultProjectId
        : projects.some(project => project.id === prev.projectId)
          ? prev.projectId
          : projects[0]?.id || '';
      return prev.projectId === projectId ? prev : { ...prev, projectId };
    });
  }, [projects, defaultProjectId]);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    Promise.all([api.get('/task-types'), api.get('/skills')])
      .then(([types, list]) => { if (active) { setTaskTypes(types || []); setSkills(list || []); setCatalogError(''); } })
      .catch(() => { if (active) setCatalogError('Task types and skills could not be loaded.'); });
    return () => { active = false; };
  }, [isOpen]);

  // Helper to categorize taskType based on title keyword matches
  const getTaskTypeFromTitle = (title) => {
    const t = title.toLowerCase();
    if (t.includes('api') || t.includes('endpoint')) return 'API';
    if (t.includes('ui') || t.includes('ux') || t.includes('form') || t.includes('screen') || t.includes('figma') || t.includes('page') || t.includes('react') || t.includes('view') || t.includes('frontend')) return 'Frontend';
    if (t.includes('test') || t.includes('qa') || t.includes('selenium') || t.includes('coverage')) return 'Testing';
    if (t.includes('db') || t.includes('database') || t.includes('schema') || t.includes('table') || t.includes('sql')) return 'Database';
    if (t.includes('devops') || t.includes('ci/cd') || t.includes('vpc') || t.includes('aws') || t.includes('docker') || t.includes('deploy') || t.includes('infrastructure')) return 'DevOps';
    if (t.includes('doc') || t.includes('guide') || t.includes('write')) return 'Documentation';
    if (t.includes('back') || t.includes('server') || t.includes('microservice') || t.includes('controller') || t.includes('logic')) return 'Backend';
    return 'Backend'; // Default
  };

  const derivedType = useMemo(() => getTaskTypeFromTitle(formData.title), [formData.title]);
  useEffect(() => {
    if (selectedTypeManually.current || !formData.title || !taskTypes.length) return;
    const map = { API: 'backend_api', Backend: 'backend_api', Frontend: 'frontend_ui', Testing: 'qa_testing', Database: 'data_migration', DevOps: 'integration', Documentation: 'documentation' };
    const code = map[derivedType];
    if (taskTypes.some(type => type.code === code)) setFormData(previous => previous.taskTypeCode === code ? previous : { ...previous, taskTypeCode: code });
  }, [derivedType, formData.title, taskTypes]);

  const selectedProject = useMemo(() => {
    return projects.find(p => p.id === formData.projectId) || null;
  }, [formData.projectId, projects]);
  const selectedWorkspace = state.workspaces?.find(workspace => workspace.id === selectedProject?.workspace_id);
  const canSeeSuggestions = state.currentUser?.role === 'pmo' || (state.currentUser?.role === 'manager' && selectedWorkspace?.created_by === state.currentUser.id);
  const { candidates: assignmentCandidates, byId: assignmentById, loaded: assignmentLoaded } = useAssignmentCandidates(selectedProject?.workspace_id, Boolean(isOpen && ['pmo', 'manager'].includes(state.currentUser?.role)));

  const localMembers = useMemo(() => {
    const workspaceMembers = selectedProject?.workspace_id === state.activeWorkspaceId ? state.workspaceMembers : state.workspaces?.find(workspace => workspace.id === selectedProject?.workspace_id)?.members || [];
    const activeIds = new Set((workspaceMembers || []).filter(member => member.status === 'active').map(member => member.user_id || member.user?.id));
    return users.filter(user => activeIds.has(user.id) && user.status === 'active' && ['user', 'manager', 'pmo'].includes(user.role)).sort((a, b) => a.name.localeCompare(b.name));
  }, [state.activeWorkspaceId, state.workspaceMembers, state.workspaces, selectedProject?.workspace_id, users]);
  const draftKey = JSON.stringify({ project_id: formData.projectId, task_type: formData.taskTypeCode, primary_skill_id: formData.primarySkillId, required_skill_ids: [], complexity: formData.complexity, priority: formData.priority, start_date: formData.plannedStart || null, due_date: formData.deadline || null, estimated_hours: formData.estimatedHours === '' ? null : Number(formData.estimatedHours), refresh: suggestionRefresh });
  const currentSuggestion = suggestionResponse?.draftKey === draftKey ? suggestionResponse : null;
  const topUserId = currentSuggestion?.recommended?.[0]?.id || null;
  const needsOverride = Boolean(canSeeSuggestions && formData.assigneeId && currentSuggestion && formData.assigneeId !== topUserId);
  useEffect(() => {
    if (currentSuggestion?.all_members && formData.assigneeId && !currentSuggestion.all_members.some(member => member.id === formData.assigneeId)) {
      setFormData(previous => ({ ...previous, assigneeId: '' }));
      setSaveError('That person is no longer available. Choose again.');
    }
  }, [currentSuggestion, formData.assigneeId]);

  // Render check: must be after hooks to satisfy Rules of Hooks!
  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.title || !formData.projectId || !formData.taskTypeCode || !formData.primarySkillId || needsOverride && !overrideReason || submitting || refreshPending) return;
    setSubmitting(true);
    setSaveError('');

    const newId = `t_${Date.now()}`;
    const tags = formData.tagsInput.split(',').map(t => t.trim()).filter(t => t !== '');
    
    const taskObj = {
      id: newId,
      projectId: formData.projectId,
      title: formData.title,
      description: formData.description,
      status: 'To Do',
      priority: formData.priority,
      complexity: formData.complexity,
      taskType: derivedType,
      task_type: formData.taskTypeCode,
      primary_skill_id: formData.primarySkillId,
      required_skill_ids: [formData.primarySkillId],
      start_date: formData.plannedStart || null,
      due_date: formData.deadline || null,
      suggestion_id: currentSuggestion?.suggestion_id || null,
      override_reason: needsOverride ? overrideReason : null,
      assigneeId: formData.assigneeId,
      plannedStart: formData.plannedStart,
      deadline: formData.deadline,
      progress: 0,
      estimatedHours: formData.estimatedHours === '' ? null : Number(formData.estimatedHours),
      loggedHours: 0,
      tags,
      dependsOn: []
    };

    const result = await dispatch({
      type: 'ADD_TASK',
      payload: taskObj
    });
    if (result?.success === false) {
      setSubmitting(false);
      setSaveError(result.error || 'Task could not be created.');
      if (result.code === 'SUGGESTION_EXPIRED' || /Suggestion expired/i.test(result.error || '')) { setRefreshPending(true); setSuggestionRefresh(value => value + 1); }
      if (result.status === 409 && /no longer available/i.test(result.error || '')) setFormData(previous => ({ ...previous, assigneeId: '' }));
      return;
    }

    dispatch({
      type: 'ADD_AUDIT_LOG',
      payload: {
        actionType: 'CREATE_TASK',
        entity: `Task (${newId})`,
        detail: `Created task: "${formData.title}" under project ID ${formData.projectId}.`,
        ipAddress: '192.168.10.12'
      }
    });

    setSubmitting(false);
    onClose();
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
              backgroundColor: '#18181b',
              border: '1px solid #27272a',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#fafafa'
            }}>
              <CheckSquare size={16} />
            </div>
            <span className="modal-title">Create New Task</span>
          </div>
          <button className="btn btn-ghost btn-icon" onClick={onClose} style={{ width: '28px', height: '28px' }}>
            <X size={15} />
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
                disabled={projects.length === 0}
              >
                {projects.length === 0 ? (
                  <option value="" disabled>No projects in this workspace</option>
                ) : (
                  projects.map(p => (
                    <option key={p.id} value={p.id}>{p.code} — {p.name}</option>
                  ))
                )}
              </select>
            </div>

            <div className="form-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label className="form-label">Task Title</label>
                {formData.title && (
                  <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                    Derived Type: <strong style={{ color: 'var(--accent-cyan)' }}>{derivedType}</strong>
                  </span>
                )}
              </div>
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

            <div className="grid-2 create-task-taxonomy-grid">
              <div className="form-group">
                <label className="form-label" htmlFor="create-task-type">Task type</label>
                <select id="create-task-type" className="form-select" required value={formData.taskTypeCode} onChange={event => { selectedTypeManually.current = true; setFormData(previous => ({ ...previous, taskTypeCode: event.target.value })); }}>
                  <option value="">Choose task type</option>
                  {taskTypes.map(type => <option key={type.code} value={type.code}>{type.label}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label className="form-label" htmlFor="create-primary-skill">Primary skill</label>
                <select id="create-primary-skill" className="form-select task-primary-skill-select" required value={formData.primarySkillId} onChange={event => setFormData(previous => ({ ...previous, primarySkillId: event.target.value }))}>
                  <option value="">Choose primary skill</option>
                  {groupSkills(skills).flatMap(group => group.items.map(skill => <option key={skill.id} value={skill.id}>{primarySkillLabel(skill.name)}</option>))}
                </select>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '12px' }}>
              <div className="form-group">
                <label className="form-label">Complexity</label>
                <select 
                  className="form-select"
                  value={formData.complexity}
                  onChange={(e) => setFormData({ ...formData, complexity: e.target.value })}
                >
                  <option value="Low">Low</option>
                  <option value="Medium">Medium</option>
                  <option value="High">High</option>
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

              {canSeeSuggestions ? <TaskAssignmentForecast workspaceId={selectedProject?.workspace_id || state.activeWorkspaceId} draftKey={draftKey} localMembers={localMembers} assignmentCandidates={assignmentCandidates} assignmentLoaded={assignmentLoaded} assigneeId={formData.assigneeId} onSelect={id => { setFormData(previous => ({ ...previous, assigneeId: id })); setOverrideReason(''); }} onRetry={() => setSuggestionRefresh(value => value + 1)} onSuggestionChange={result => { setSuggestionResponse(result ? { ...result, draftKey } : null); if (result) setRefreshPending(false); }} /> : <div className="form-group">
                <label className="form-label">Assignee</label>
                <select className="form-select" value={formData.assigneeId} onChange={event => setFormData(previous => ({ ...previous, assigneeId: event.target.value }))}>
                  <option value="">Select assignee</option>
                  {(assignmentLoaded ? assignmentCandidates : localMembers).map(user => <option key={user.id} value={user.id}>{assignmentLabel(user, assignmentById.get(user.id))} ({user.role})</option>)}
                </select>
              </div>}
            </div>
            {needsOverride && <div className="form-group"><label className="form-label" htmlFor="task-override-reason">Reason for choosing a different person</label><select id="task-override-reason" className="form-select" required value={overrideReason} onChange={event => setOverrideReason(event.target.value)}><option value="">Choose a reason</option><option value="domain_knowledge">Domain knowledge</option><option value="unavailable_not_recorded">Unavailable but not in the system</option><option value="workload">Workload</option><option value="client_preference">Client preference</option><option value="other">Other</option></select></div>}

            <div className="grid-2">
              <div className="form-group">
                <label className="form-label">Start Date</label>
                <input
                  type="date"
                  className="form-input"
                  value={formData.plannedStart}
                  onChange={(e) => setFormData({ ...formData, plannedStart: e.target.value })}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Due Date</label>
                <input 
                  type="date" 
                  className="form-input"
                  value={formData.deadline}
                  onChange={(e) => setFormData({ ...formData, deadline: e.target.value })}
                />
              </div>
            </div>

            <div className="grid-2">
              <div className="form-group">
                <label className="form-label">Estimated Hours</label>
                <input 
                  type="number" 
                  min="0.01"
                  max="500"
                  step="any"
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
            {catalogError && <p role="alert">{catalogError}</p>}
            {saveError && <p role="alert">{saveError}</p>}
          </div>
          <div className="modal-footer">
            <button type="button" className="btn" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={submitting || refreshPending || !formData.taskTypeCode || !formData.primarySkillId || needsOverride && !overrideReason}>{submitting ? 'Creating…' : refreshPending ? 'Refreshing suggestions…' : 'Create Task'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
