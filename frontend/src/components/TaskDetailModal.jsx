import { useState, useEffect, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { X, Calendar, CalendarClock, Clock, AlertTriangle, HeartPulse, UserPlus, Play, Pause, RotateCcw, CheckCircle2 } from 'lucide-react';
import { recommendBestResource, getSelfHealingActions, predictETA } from '../utils/learningEngine';
import { api, tabFetch } from '../services/api';
import { todayInTimezone } from '../utils/workspaceDate';
import { plannedDateLabel, plannedTimeLabel } from '../utils/taskPlanDisplay';
import { taskDelayAction, taskDelayActionLabel, taskDueDate } from '../utils/taskDelay';
import { requiresStatusReason } from '../utils/taskStatus';
import useAssignmentCandidates from '../hooks/useAssignmentCandidates';
import { assignmentLabel } from '../utils/assignmentIdentity';

const workbookLabels = new Set(['Activity ID', 'Source sheet', 'Phase', 'Team', 'Source owner', 'Functional SPOC', 'Technical SPOC', 'Tier', 'Last volume reference', 'Data volume', 'Consideration', 'Primary loading sequence', 'Secondary loading sequence', 'Source reference', 'Source status', 'Remarks']);

function importedDescriptionFields(description) {
  const lines = String(description || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (lines.length < 2) return null;
  const fields = lines.map(line => {
    const separator = line.indexOf(':');
    if (separator < 0) return null;
    const label = line.slice(0, separator).trim();
    return workbookLabels.has(label) ? { label, value: line.slice(separator + 1).trim() } : null;
  });
  return fields.every(field => field?.value) ? fields : null;
}

export default function TaskDetailModal({ isOpen, onClose, taskId, readOnly = false, onDelayReport, activeDelayReport }) {
  const { state, dispatch } = useApp();
  const { tasks, projects, users, dependencies, currentUser, taskCompletionHistory = [] } = state;

  const task = tasks.find(t => t.id === taskId);
  const project = task ? projects.find(p => p.id === task.projectId) : null;
  const canViewAssignmentIds = ['pmo', 'manager'].includes(currentUser?.role);
  const { candidates: assignmentCandidates, byId: assignmentById, loaded: assignmentLoaded } = useAssignmentCandidates(project?.workspace_id, Boolean(isOpen && canViewAssignmentIds));
  const personLabel = person => canViewAssignmentIds ? assignmentLabel(person, assignmentById.get(person?.id || person?.userId)) : person?.name;
  const workspaceTimezone = state.workspaces?.find(workspace => workspace.id === project?.workspace_id)?.timezone || 'Asia/Kolkata';
  const planTimezone = task?.plannedTimeZone || workspaceTimezone;
  const delayAction = onDelayReport ? taskDelayAction(task, currentUser?.id, todayInTimezone(workspaceTimezone), activeDelayReport) : null;
  const descriptionFields = useMemo(() => importedDescriptionFields(task?.description), [task?.description]);

  const [formData, setFormData] = useState({
    status: '',
    progress: 0,
    assigneeId: '',
    loggedHours: 0,
    delayReason: '',
    blocked_cause: ''
  });
  const [statusFormError, setStatusFormError] = useState('');
  const [statusHistory, setStatusHistory] = useState([]);
  const [logDate, setLogDate] = useState(() => todayInTimezone(workspaceTimezone));
  const [logHours, setLogHours] = useState('');
  const [dailyTotal, setDailyTotal] = useState(null);
  const [logError, setLogError] = useState('');
  const [logging, setLogging] = useState(false);
  const [descriptionExpanded, setDescriptionExpanded] = useState(false);

  useEffect(() => {
    if (isOpen) { setLogDate(todayInTimezone(workspaceTimezone)); setLogHours(''); setLogError(''); }
  }, [isOpen, task?.id, workspaceTimezone]);
  useEffect(() => { setDescriptionExpanded(false); }, [task?.id]);
  useEffect(() => {
    if (!isOpen || !task?.id) { setStatusHistory([]); return; }
    let active = true;
    api.get(`/tasks/${encodeURIComponent(task.id)}/status-history`)
      .then(events => { if (active) setStatusHistory(Array.isArray(events) ? events : []); })
      .catch(() => { if (active) setStatusHistory([]); });
    return () => { active = false; };
  }, [isOpen, task?.id, task?.status]);

  const [isAssigning, setIsAssigning] = useState(false);
  const [resourceRecommendations, setResourceRecommendations] = useState(null);
  const [, setLoadingPrediction] = useState(false);

  const handleQuickStart = () => {
    setFormData(prev => ({ ...prev, status: 'In Progress' }));
    dispatch({
      type: 'START_TASK',
      payload: { taskId: task?.id, assigneeName: currentUser?.name || 'Assignee' }
    });
  };

  const handleQuickPause = () => {
    setFormData(prev => ({ ...prev, status: 'Paused', delayReason: '', blocked_cause: '' }));
    setStatusFormError('Enter a reason, then save the task.');
  };

  const handleQuickResume = () => {
    setFormData(prev => ({ ...prev, status: 'In Progress' }));
    dispatch({
      type: 'RESUME_TASK',
      payload: { taskId: task?.id, assigneeName: currentUser?.name || 'Assignee' }
    });
  };

  const handleQuickComplete = () => {
    setFormData(prev => ({ ...prev, status: 'Completed', progress: 100 }));
    dispatch({
      type: 'COMPLETE_TASK',
      payload: { taskId: task?.id, assigneeName: currentUser?.name || 'Assignee' }
    });
  };

  useEffect(() => {
    if (task) {
      setFormData({
        status: task.status,
        progress: task.progress,
        assigneeId: task.assigneeId || '',
        loggedHours: task.loggedHours,
        delayReason: task.delayReason || '',
        blocked_cause: task.blocked_cause || ''
      });
      setStatusFormError('');
    }
  }, [task]);

  useEffect(() => {
    if (!isOpen || !logDate) return;
    let active = true;
    api.get(`/time-entries/daily-total?date=${encodeURIComponent(logDate)}`)
      .then(result => { if (active) setDailyTotal(result.hours); })
      .catch(() => { if (active) setDailyTotal(null); });
    return () => { active = false; };
  }, [isOpen, logDate]);

  const saveHours = async () => {
    if (!task || !project) return;
    setLogging(true);
    setLogError('');
    try {
      const result = await api.post('/time-entries', { workspace_id: project.workspace_id, task_id: task.id, entry_date: logDate, hours: Number(logHours) });
      setDailyTotal(result.daily_total);
      setLogHours('');
      await dispatch({ type: 'LOAD_PAGE_DATA' });
    } catch (error) { setLogError(error.message || 'Hours could not be logged.'); }
    finally { setLogging(false); }
  };

  // Derived Task Type (safe fallback if task is undefined)
  const derivedType = task ? (task.taskType || 'Backend') : 'Backend';

  // Load predictions and suggestions from Python API asynchronously
  useEffect(() => {
    if (!isOpen || !task) {
      setResourceRecommendations(null);
      return;
    }

    const fetchPredictions = async () => {
      setLoadingPrediction(true);
      try {
        const taskInput = {
          taskType: derivedType || 'Backend',
          complexity: task.complexity || 'Medium',
          title: task.title,
          description: task.description
        };

        const rec = recommendBestResource(taskInput, taskCompletionHistory, users, project);
        if (rec && rec.recommended) {
          
          // Helper to get ETA for specific suggested user with self-learning offline fallback
          const getSpecificETA = async (uId) => {
            try {
              const apiBase = import.meta.env.VITE_API_URL || '/api';
              const controller = new AbortController();
              const tid = setTimeout(() => controller.abort(), 2000);
              const r = await tabFetch(`${apiBase}/predict-eta`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  task: { ...taskInput, assigneeId: uId },
                  history: taskCompletionHistory,
                  users: users
                }),
                signal: controller.signal
              });
              clearTimeout(tid);
              if (r.ok) {
                const d = await r.json();
                if (d && typeof d.predictedHours === 'number') {
                  return {
                    predictedHours: d.predictedHours,
                    isLowConfidence: d.status === 'low_confidence' || d.confidenceLabel === 'low confidence',
                    isInsufficientData: d.status === 'insufficient_data' || d.confidenceLabel === 'insufficient data — first time estimate',
                    confidenceLabel: d.confidenceLabel || 'confident'
                  };
                }
              }
            } catch (e) { /* Optional fallback handled by the surrounding workflow. */ }
            // Offline heuristic fallback: compute via built-in self-learning ETA prediction model
            const localPred = predictETA({ ...taskInput, assigneeId: uId }, taskCompletionHistory, users);
            return {
              predictedHours: localPred?.predictedHours || 20.0,
              isLowConfidence: Boolean(localPred?.isLowConfidence),
              isInsufficientData: Boolean(localPred?.isInsufficientData),
              confidenceLabel: localPred?.confidenceLabel || 'confident'
            };
          };

          const recEta = await getSpecificETA(rec.recommended.userId);
          const recommendedWithETA = { ...rec.recommended, ...recEta };

          const alternativesWithETA = await Promise.all(rec.alternatives.map(async alt => {
            const altEta = await getSpecificETA(alt.userId);
            return { ...alt, ...altEta };
          }));

          setResourceRecommendations({
            recommended: recommendedWithETA,
            alternatives: alternativesWithETA,
            reasoning: rec.reasoning
          });
        }
      } catch (err) {
        console.error('[TaskDetailModal] Error loading predictions:', err);
      } finally {
        setLoadingPrediction(false);
      }
    };

    fetchPredictions();
  }, [isOpen, task, derivedType, taskCompletionHistory, users, project]);

  // AI Self Healing Corrective Actions (safe fallback if task is undefined)
  const healingActions = useMemo(() => {
    if (!task) return null;
    return getSelfHealingActions(task, project, tasks, taskCompletionHistory, users);
  }, [task, project, tasks, taskCompletionHistory, users]);

  // Render check: must be after hooks to satisfy Rules of Hooks!
  if (!isOpen || !task) return null;

  const taskDependencies = dependencies.filter(d => d.toTaskId === task.id);
  const blockerTasks = taskDependencies.map(dep => {
    const fromTask = tasks.find(t => t.id === dep.fromTaskId);
    return {
      task: fromTask,
      impact: dep.impact,
      status: dep.status
    };
  }).filter(b => b.task);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (readOnly) return;
    const changedToStopped = task.status !== formData.status && requiresStatusReason(formData.status);
    const reason = formData.delayReason.trim();
    if (changedToStopped && (reason.length < 10 || reason.length > 1000)) {
      setStatusFormError('Enter a reason of 10 to 1000 characters.');
      return;
    }
    
    const updatedTask = {
      ...task,
      status: formData.status,
      progress: formData.status === 'Completed' ? 100 : parseInt(formData.progress),
      assigneeId: formData.assigneeId,
      delayReason: changedToStopped ? reason : formData.delayReason,
      blocked_cause: formData.status === 'Blocked' ? formData.blocked_cause || null : null
    };

    const saved = await dispatch({
      type: 'UPDATE_TASK',
      payload: updatedTask
    });

    if (saved?.success === false) return;
    // Persisted PMO automation follows the actual blocked source condition.
    // Determine details for audit logging
    const changes = [];
    if (task.status !== formData.status) changes.push(`status to "${formData.status}"`);
    if (task.progress !== updatedTask.progress) changes.push(`progress to ${updatedTask.progress}%`);
    if (task.assigneeId !== formData.assigneeId) {
      const uName = users.find(u => u.id === formData.assigneeId)?.name || 'Unassigned';
      changes.push(`assignee to "${uName}"`);
    }

    if (changes.length > 0) {
      dispatch({
        type: 'ADD_AUDIT_LOG',
        payload: {
          actionType: 'UPDATE_TASK',
          entity: `Task (${task.id})`,
          detail: `Modified task "${task.title}": ${changes.join(', ')}.`,
          ipAddress: '192.168.10.12'
        }
      });
    }

    onClose();
  };

  return (
    <div className="modal-overlay">
      <div className="modal task-detail-modal" role="dialog" aria-modal="true" aria-labelledby="task-detail-title">
        <div className="modal-header">
          <div className="task-detail-heading">
            <span className="task-detail-reference">
              {project ? `${project.code} / ${task.id}` : task.id}
            </span>
            <div className="modal-title" id="task-detail-title">{task.title}</div>
            {project && <span className="task-detail-project">{project.name}</span>}
          </div>
          <button type="button" className="btn btn-ghost btn-icon task-detail-close" onClick={onClose} aria-label="Close task details">
            <X size={17} />
          </button>
        </div>
        
        <form onSubmit={handleSubmit}>
          <div className="task-detail-scroll">
            <div className="task-detail-description task-detail-description-top">
              <div className="task-detail-section-label">Description</div>
              {descriptionFields ? <dl className="task-detail-import-fields">
                {descriptionFields.map(({ label, value }) => <div className={`task-detail-import-field${['Activity ID', 'Remarks', 'Consideration'].includes(label) || value.length > 95 ? ' task-detail-import-field-wide' : ''}`} key={label}>
                  <dt>{label}</dt><dd>{value}</dd>
                </div>)}
              </dl> : <>
                <p className={(task.description?.length || 0) > 240 && !descriptionExpanded ? 'task-detail-description-clamped' : ''}>{task.description || 'No description provided.'}</p>
                {(task.description?.length || 0) > 240 && <button type="button" className="task-detail-expand" onClick={() => setDescriptionExpanded(value => !value)} aria-expanded={descriptionExpanded}>
                  {descriptionExpanded ? 'Show less' : 'Show full description'}
                </button>}
              </>}
            </div>
          <fieldset className="task-detail-fieldset" disabled={readOnly}>
          <div className="modal-body task-detail-body">

            {/* AI Self-Healing Corrective Suggestions Widget */}
            {healingActions?.actions && healingActions.actions.length > 0 && healingActions.actions[0].action !== 'No corrective action required at this stage.' && (
              <div className="task-detail-panel task-detail-advice">
                <div className="task-detail-panel-heading">
                  <HeartPulse size={16} aria-hidden="true" />
                  <span>Suggested next steps</span>
                </div>
                <div className="task-detail-advice-list">
                  {healingActions.actions.map((act, actIdx) => (
                    <div key={actIdx} className="task-detail-advice-item">
                      <span>{act.action}</span>
                      <span className="task-detail-impact">{act.impact} impact</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Blockers alert */}
            {blockerTasks.length > 0 && (
              <div className="task-detail-panel task-detail-blockers">
                <div className="task-detail-panel-heading">
                  <AlertTriangle size={16} aria-hidden="true" />
                  <span>Dependencies</span>
                </div>
                {blockerTasks.map((blocker, bIdx) => (
                  <div key={bIdx} className="task-detail-blocker-item">
                    Blocked by <strong>{blocker.task.title}</strong> · {blocker.task.status} · {blocker.impact} impact
                  </div>
                ))}
              </div>
            )}

            {/* Task Tracking Action Controls */}
            <div className="task-detail-actions">
              <div className="task-detail-current-status">
                <span className="task-detail-section-label">Current status</span>
                <span className={`badge ${formData.status === 'Completed' ? 'badge-success' : formData.status === 'Blocked' ? 'badge-danger' : formData.status === 'In Progress' ? 'badge-info' : formData.status === 'Paused' ? 'badge-warning' : 'badge-ghost'}`} style={{ fontSize: '10px' }}>
                  {formData.status || 'To Do'}
                </span>
                <span className="task-detail-status-progress">{formData.progress || 0}%</span>
              </div>

              <div className="task-detail-quick-actions">
                {formData.status !== 'In Progress' && formData.status !== 'Completed' && (formData.status !== 'On Hold' || ['manager', 'pmo'].includes(currentUser?.role)) && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleQuickStart}
                  >
                    <Play size={12} fill="currentColor" /> Start Task
                  </button>
                )}
                {formData.status === 'In Progress' && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={handleQuickPause}
                  >
                    <Pause size={12} /> Pause Task
                  </button>
                )}
                {formData.status === 'Paused' && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleQuickResume}
                  >
                    <RotateCcw size={12} /> Resume Task
                  </button>
                )}
                {formData.status !== 'Completed' && (formData.status !== 'On Hold' || ['manager', 'pmo'].includes(currentUser?.role)) && (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={handleQuickComplete}
                  >
                    <CheckCircle2 size={12} /> Complete Task
                  </button>
                )}
              </div>
            </div>

            <div className="grid-2 task-detail-edit-fields">
              <div className="form-group">
                <label className="form-label" htmlFor="task-detail-status">Task status</label>
                <select 
                  id="task-detail-status"
                  className="form-select"
                  value={formData.status}
                  disabled={task.status === 'On Hold' && !['manager', 'pmo'].includes(currentUser?.role)}
                  onChange={(e) => {
                    const nextStatus = e.target.value;
                    const nextProgress = nextStatus === 'Completed' ? 100 : formData.progress;
                    setFormData({ ...formData, status: nextStatus, progress: nextProgress,
                      delayReason: nextStatus !== task.status && requiresStatusReason(nextStatus) ? '' : formData.delayReason,
                      blocked_cause: nextStatus !== task.status ? '' : formData.blocked_cause });
                    setStatusFormError('');
                  }}
                >
                  <option value="Backlog">Backlog</option>
                  <option value="To Do">To Do</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Paused">Paused</option>
                  <option value="Blocked">Blocked</option>
                  {(['manager', 'pmo'].includes(currentUser?.role) || task.status === 'On Hold') && <option value="On Hold">On Hold</option>}
                  <option value="Review">Review</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="task-detail-assignee">Assignee</label>
                <select 
                  id="task-detail-assignee"
                  className="form-select"
                  value={formData.assigneeId}
                  onChange={(e) => setFormData({ ...formData, assigneeId: e.target.value })}
                  disabled={currentUser?.role === 'user'}
                >
                  <option value="">Unassigned</option>
                  {canViewAssignmentIds && assignmentLoaded && formData.assigneeId && !assignmentById.has(formData.assigneeId) && <option value={formData.assigneeId} disabled>Current assignee is no longer eligible</option>}
                  {(canViewAssignmentIds && assignmentLoaded ? assignmentCandidates : users).map(u => (
                    <option key={u.id} value={u.id}>{personLabel(u)} ({u.role})</option>
                  ))}
                </select>
              </div>
            </div>

            {requiresStatusReason(formData.status) && <div className="form-group" style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 12, background: 'var(--bg-elevated)' }}>
              {formData.status === 'Blocked' && <>
                <label className="form-label" htmlFor="task-blocked-cause">Blocker type (optional)</label>
                <select id="task-blocked-cause" className="form-select" value={formData.blocked_cause} onChange={event => setFormData(previous => ({ ...previous, blocked_cause: event.target.value }))}>
                  <option value="">Choose a type</option><option value="dependency">Dependency</option><option value="approval">Approval</option><option value="resource">Resource</option><option value="client">Client</option>
                </select>
              </>}
              <label className="form-label" htmlFor="task-status-reason" style={{ marginTop: 8 }}>Reason {task.status !== formData.status ? '(required)' : ''}</label>
              <textarea id="task-status-reason" className="form-input" rows="3" maxLength="1000" value={formData.delayReason} onChange={event => { setFormData(previous => ({ ...previous, delayReason: event.target.value })); setStatusFormError(''); }} placeholder="Explain what happened and what is needed next" />
              {task.status !== formData.status && <small style={{ color: 'var(--text-muted)' }}>The PMO and project manager will be notified. The deadline stays the same.</small>}
              {statusFormError && <small role="alert" style={{ display: 'block', color: 'var(--danger)' }}>{statusFormError}</small>}
            </div>}

            {statusHistory.length > 0 && <details style={{ border: '1px solid var(--border)', borderRadius: 8, padding: '10px 12px' }}>
              <summary style={{ cursor: 'pointer', fontSize: 12, fontWeight: 600 }}>Status history ({statusHistory.length})</summary>
              <div style={{ display: 'grid', gap: 10, marginTop: 10, maxHeight: 180, overflowY: 'auto' }}>
                {statusHistory.map(event => <div key={event.id} style={{ borderTop: '1px solid var(--border)', paddingTop: 8, fontSize: 11 }}>
                  <strong>{event.from_status || 'Created'} → {event.to_status}</strong>
                  <span style={{ marginLeft: 8, color: 'var(--text-muted)' }}>{users.find(person => person.id === event.changed_by)?.name || 'Previous update'} · {new Date(event.occurred_at).toLocaleString()}</span>
                  {event.reason && <div style={{ marginTop: 4, color: 'var(--text-secondary)' }}>{event.reason}</div>}
                </div>)}
              </div>
            </details>}

            {/* AI Multi-Resource suggestions widget displaying member specific estimates */}
            {resourceRecommendations?.recommended && (
              <details className="task-detail-panel task-detail-recommendations">
                <summary className="task-detail-panel-heading">
                  <UserPlus size={16} aria-hidden="true" />
                  <span>Resource suggestions</span>
                  <span className="task-detail-recommendation-count">{1 + resourceRecommendations.alternatives.length}</span>
                </summary>
                
                <div className="task-detail-resource-grid">
                  {/* Primary Suggestion Option */}
                  <button
                    type="button"
                    className={`task-detail-resource-card ${formData.assigneeId === resourceRecommendations.recommended.userId ? 'is-selected' : ''}`}
                    onClick={() => {
                      if (currentUser?.role !== 'user' && !isAssigning) {
                        setIsAssigning(true);
                        setFormData({ ...formData, assigneeId: resourceRecommendations.recommended.userId });
                        setTimeout(() => setIsAssigning(false), 500);
                      }
                    }}
                    disabled={currentUser?.role === 'user' || isAssigning}
                  >
                    <span className="task-detail-resource-name">
                      <UserPlus size={14} aria-hidden="true" /> {personLabel(resourceRecommendations.recommended)}
                      {resourceRecommendations.recommended.isSuggested && (resourceRecommendations.recommended.score || resourceRecommendations.recommended.matchScore) >= 90 && (
                        <span className="task-detail-resource-tag">Suggested</span>
                      )}
                    </span>
                    <span className="task-detail-resource-match">{resourceRecommendations.recommended.score || resourceRecommendations.recommended.matchScore}% match</span>
                    <span className="task-detail-resource-estimate">{resourceRecommendations.recommended.predictedHours} hrs estimated</span>
                      {resourceRecommendations.recommended.isInsufficientData ? (
                        <span className="task-detail-resource-confidence">Insufficient data</span>
                      ) : resourceRecommendations.recommended.isLowConfidence ? (
                        <span className="task-detail-resource-confidence">Low confidence · team average</span>
                      ) : (
                        <span className="task-detail-resource-confidence">Confident</span>
                      )}
                  </button>

                  {/* Alternative Suggestion Options */}
                  {resourceRecommendations.alternatives.map((alt, altIdx) => (
                    <button
                      key={altIdx}
                      type="button"
                      className={`task-detail-resource-card ${formData.assigneeId === alt.userId ? 'is-selected' : ''}`}
                      onClick={() => {
                        if (currentUser?.role !== 'user' && !isAssigning) {
                          setIsAssigning(true);
                          setFormData({ ...formData, assigneeId: alt.userId });
                          setTimeout(() => setIsAssigning(false), 500);
                        }
                      }}
                      disabled={currentUser?.role === 'user' || isAssigning}
                    >
                      <span className="task-detail-resource-name"><UserPlus size={14} aria-hidden="true" /> {personLabel(alt)}</span>
                      <span className="task-detail-resource-match">{alt.score || alt.matchScore}% match</span>
                      <span className="task-detail-resource-estimate">{alt.predictedHours} hrs estimated</span>
                        {alt.isInsufficientData ? (
                          <span className="task-detail-resource-confidence">Insufficient data</span>
                        ) : alt.isLowConfidence ? (
                          <span className="task-detail-resource-confidence">Low confidence</span>
                        ) : null}
                    </button>
                  ))}
                </div>
              </details>
            )}

            <div className="task-detail-progress">
              <div className="task-detail-progress-heading">
                <label className="form-label" htmlFor="task-detail-progress">Progress</label>
                <strong>{formData.progress}%</strong>
              </div>
              <input 
                id="task-detail-progress"
                type="range" 
                min="0" 
                max="100" 
                className="form-range"
                value={formData.progress}
                onChange={(e) => setFormData({ ...formData, progress: parseInt(e.target.value) })}
                disabled={formData.status === 'Completed'}
              />
            </div>

            <div className="task-detail-tracking">
              <div className="task-detail-metric">
                <span className="task-detail-section-label">
                  <Calendar size={14} aria-hidden="true" /> Planned start
                </span>
                <strong>{plannedDateLabel(task.plannedStart || task.start_date) || 'No start date'}</strong>
                <span>{task.plannedStartTime ? plannedTimeLabel(task.plannedStartTime, planTimezone) : 'Time not set'}</span>
              </div>

              <div className="task-detail-metric">
                <span className="task-detail-section-label">
                  <CalendarClock size={14} aria-hidden="true" /> Planned finish / due
                </span>
                <strong>{plannedDateLabel(taskDueDate(task)) || 'No deadline'}</strong>
                <span>{task.plannedEndTime ? plannedTimeLabel(task.plannedEndTime, planTimezone) : 'Time not set'}</span>
              </div>

              <div className="task-detail-metric">
                <span className="task-detail-section-label">
                  <Clock size={14} aria-hidden="true" /> Hours tracked
                </span>
                <strong>
                  {formData.loggedHours} / {task.estimatedHours == null ? 'No estimate' : `${task.estimatedHours} hrs`}
                </strong>
              </div>

              {['user', 'manager', 'pmo'].includes(currentUser?.role) && <div className="task-detail-log-hours">
                <div className="task-detail-section-label">Log hours</div>
                <div className="task-detail-log-controls">
                  <label className="form-label" htmlFor="task-detail-work-date">Work date
                    <input id="task-detail-work-date" type="date" className="form-input" value={logDate} onChange={event => setLogDate(event.target.value)} />
                  </label>
                  <label className="form-label" htmlFor="task-detail-hours-worked">Hours worked
                    <input id="task-detail-hours-worked" type="number" min="0.25" max="12" step="0.25" className="form-input" value={logHours} onChange={event => setLogHours(event.target.value)} placeholder="0.0" />
                  </label>
                  <button type="button" className="btn" disabled={logging || !logHours || !logDate} onClick={saveHours}>Save hours</button>
                </div>
                <small>{dailyTotal == null ? 'Daily total unavailable' : `${dailyTotal} hours logged on this date`}</small>
                {logError && <small role="alert" className="task-detail-error">{logError}</small>}
              </div>}
            </div>
          </div>
          </fieldset>
          </div>
          
          <div className="modal-footer">
            <button type="button" className="btn" onClick={onClose}>Close</button>
            {delayAction && <button type="button" className="btn btn-ghost" onClick={() => onDelayReport(task)}><CalendarClock size={14} /> {taskDelayActionLabel[delayAction]}</button>}
            {!readOnly && <button type="submit" className="btn btn-primary">Save Changes</button>}
          </div>
        </form>
      </div>
    </div>
  );
}
