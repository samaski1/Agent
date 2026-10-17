import { useState, useEffect, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { X, Calendar, CalendarClock, Clock, AlertTriangle, HeartPulse, UserPlus, Play, Pause, RotateCcw, CheckCircle2 } from 'lucide-react';
import { recommendBestResource, getSelfHealingActions, predictETA } from '../utils/learningEngine';
import { api } from '../services/api';
import { todayInTimezone } from '../utils/workspaceDate';
import { taskDelayAction, taskDelayActionLabel, taskDueDate } from '../utils/taskDelay';
import { requiresStatusReason } from '../utils/taskStatus';

export default function TaskDetailModal({ isOpen, onClose, taskId, readOnly = false, onDelayReport, activeDelayReport }) {
  const { state, dispatch } = useApp();
  const { tasks, projects, users, dependencies, currentUser, taskCompletionHistory = [] } = state;

  const task = tasks.find(t => t.id === taskId);
  const project = task ? projects.find(p => p.id === task.projectId) : null;
  const workspaceTimezone = state.workspaces?.find(workspace => workspace.id === project?.workspace_id)?.timezone || 'Asia/Kolkata';
  const delayAction = onDelayReport ? taskDelayAction(task, currentUser?.id, todayInTimezone(workspaceTimezone), activeDelayReport) : null;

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

  useEffect(() => {
    if (isOpen) { setLogDate(todayInTimezone(workspaceTimezone)); setLogHours(''); setLogError(''); }
  }, [isOpen, task?.id, workspaceTimezone]);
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
              const r = await fetch(`${apiBase}/predict-eta`, {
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
      <div className="modal task-detail-modal" style={{ width: '560px' }}>
        <div className="modal-header">
          <div>
            <span style={{ 
              fontSize: '11px', 
              color: 'var(--text-muted)', 
              fontFamily: 'var(--font-mono)',
              fontWeight: 500,
              backgroundColor: 'var(--bg-elevated)',
              padding: '2px 6px',
              borderRadius: '4px',
              border: '1px solid var(--border)'
            }}>
              {project ? `${project.code} / ${task.id}` : task.id}
            </span>
            <div className="modal-title" style={{ marginTop: '6px' }}>{task.title}</div>
          </div>
          <button className="btn btn-ghost btn-icon" onClick={onClose} style={{ width: '28px', height: '28px' }}>
            <X size={15} />
          </button>
        </div>
        
        <form onSubmit={handleSubmit}>
          <div className="task-detail-scroll">
          <fieldset className="task-detail-fieldset" disabled={readOnly}>
          <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
              {task.description || 'No description provided.'}
            </div>

            {/* AI Self-Healing Corrective Suggestions Widget */}
            {healingActions?.actions && healingActions.actions.length > 0 && healingActions.actions[0].action !== 'No corrective action required at this stage.' && (
              <div style={{
                border: '1px solid var(--border)',
                borderRadius: '8px',
                padding: '12px 14px',
                backgroundColor: 'var(--bg-elevated)',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11.5px', fontWeight: 600, color: 'var(--text-primary)', letterSpacing: '0.04em' }}>
                  <HeartPulse size={14} style={{ color: 'var(--accent)' }} />
                  <span>AI CORRECTIVE OPTIONS</span>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '2px' }}>
                  {healingActions.actions.map((act, actIdx) => (
                    <div key={actIdx} style={{
                      display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                      fontSize: '11px', color: 'var(--text-secondary)'
                    }}>
                      <span>• {act.action}</span>
                      <span style={{
                        fontSize: '9px', fontWeight: 600, padding: '1px 6px', borderRadius: 4,
                        backgroundColor: 'var(--bg-card)',
                        color: 'var(--text-primary)',
                        border: '1px solid var(--border)'
                      }}>
                        {act.impact} Impact
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Blockers alert */}
            {blockerTasks.length > 0 && (
              <div style={{
                border: '1px solid var(--border)',
                borderRadius: '6px',
                padding: '10px 12px',
                backgroundColor: 'var(--bg-elevated)',
                display: 'flex',
                flexDirection: 'column',
                gap: '6px'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', fontWeight: 600, color: 'var(--text-primary)' }}>
                  <AlertTriangle size={13} style={{ color: 'var(--danger)' }} />
                  <span>DEPENDENCY FLAGS</span>
                </div>
                {blockerTasks.map((blocker, bIdx) => (
                  <div key={bIdx} style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                    • Blocked by <strong>{blocker.task.title}</strong> (Status: {blocker.task.status}) - Impact: <span style={{ color: 'var(--danger)' }}>{blocker.impact}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Task Tracking Action Controls */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '10px 14px',
              borderRadius: '8px',
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border)',
              flexWrap: 'wrap',
              gap: '8px'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Status:</span>
                <span className={`badge ${formData.status === 'Completed' ? 'badge-success' : formData.status === 'Blocked' ? 'badge-danger' : formData.status === 'In Progress' ? 'badge-info' : formData.status === 'Paused' ? 'badge-warning' : 'badge-ghost'}`} style={{ fontSize: '10px' }}>
                  {formData.status || 'To Do'}
                </span>
                <span style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)' }}>
                  ({formData.progress || 0}%)
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                {formData.status !== 'In Progress' && formData.status !== 'Completed' && (formData.status !== 'On Hold' || ['manager', 'pmo'].includes(currentUser?.role)) && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ fontSize: '11px', padding: '4px 10px', display: 'flex', alignItems: 'center', gap: '4px' }}
                    onClick={handleQuickStart}
                  >
                    <Play size={12} fill="currentColor" /> Start Task
                  </button>
                )}
                {formData.status === 'In Progress' && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ fontSize: '11px', padding: '4px 10px', display: 'flex', alignItems: 'center', gap: '4px' }}
                    onClick={handleQuickPause}
                  >
                    <Pause size={12} /> Pause Task
                  </button>
                )}
                {formData.status === 'Paused' && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    style={{ fontSize: '11px', padding: '4px 10px', display: 'flex', alignItems: 'center', gap: '4px' }}
                    onClick={handleQuickResume}
                  >
                    <RotateCcw size={12} /> Resume Task
                  </button>
                )}
                {formData.status !== 'Completed' && (formData.status !== 'On Hold' || ['manager', 'pmo'].includes(currentUser?.role)) && (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    style={{ fontSize: '11px', padding: '4px 10px', color: 'var(--success)', display: 'flex', alignItems: 'center', gap: '4px' }}
                    onClick={handleQuickComplete}
                  >
                    <CheckCircle2 size={12} /> Complete Task
                  </button>
                )}
              </div>
            </div>

            <div className="grid-2" style={{ marginBottom: '4px' }}>
              <div className="form-group">
                <label className="form-label">Task Status</label>
                <select 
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
                <label className="form-label">Assignee</label>
                <select 
                  className="form-select"
                  value={formData.assigneeId}
                  onChange={(e) => setFormData({ ...formData, assigneeId: e.target.value })}
                  disabled={currentUser?.role === 'user'}
                >
                  <option value="">Unassigned</option>
                  {users.map(u => (
                    <option key={u.id} value={u.id}>{u.name} ({u.role})</option>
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
              <div style={{
                marginTop: '-8px', marginBottom: '8px', display: 'flex', flexDirection: 'column', gap: '8px',
                padding: '10px 12px', borderRadius: '8px', border: '1px solid var(--border)',
                background: 'var(--bg-elevated)',
                opacity: currentUser?.role === 'user' ? 0.6 : 1
              }}>
                <div style={{ fontSize: '11px', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
                  <UserPlus size={12} style={{ color: 'var(--text-primary)' }} />
                  <span>AI Resource Suggestions & Python-Estimated ETAs:</span>
                </div>
                
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '8px', marginTop: '2px' }}>
                  {/* Primary Suggestion Option */}
                  <button
                    type="button"
                    style={{
                      border: formData.assigneeId === resourceRecommendations.recommended.userId ? '1.5px solid var(--accent)' : '1px solid var(--border)',
                      borderRadius: '6px', padding: '6px 8px',
                      background: formData.assigneeId === resourceRecommendations.recommended.userId ? 'var(--bg-elevated)' : 'transparent',
                      color: 'var(--text-primary)', cursor: (currentUser?.role === 'user' || isAssigning) ? 'not-allowed' : 'pointer', display: 'flex', flexDirection: 'column', gap: '2px', textAlign: 'left',
                      opacity: isAssigning ? 0.7 : 1
                    }}
                    onClick={() => {
                      if (currentUser?.role !== 'user' && !isAssigning) {
                        setIsAssigning(true);
                        setFormData({ ...formData, assigneeId: resourceRecommendations.recommended.userId });
                        setTimeout(() => setIsAssigning(false), 500);
                      }
                    }}
                    disabled={currentUser?.role === 'user' || isAssigning}
                  >
                    <span style={{ fontSize: '10.5px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                      {resourceRecommendations.recommended.isSuggested && (resourceRecommendations.recommended.score || resourceRecommendations.recommended.matchScore) >= 90 ? '⭐' : '👤'} {resourceRecommendations.recommended.name}
                      {resourceRecommendations.recommended.isSuggested && (resourceRecommendations.recommended.score || resourceRecommendations.recommended.matchScore) >= 90 && (
                        <span style={{ fontSize: '8.5px', padding: '0 4px', borderRadius: '3px', background: 'var(--bg-card)', color: 'var(--text-primary)', border: '1px solid var(--border)' }}>Suggested</span>
                      )}
                    </span>
                    <span style={{ fontSize: '9px', color: 'var(--text-muted)' }}>Match: {resourceRecommendations.recommended.score || resourceRecommendations.recommended.matchScore}%</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap', marginTop: '2px' }}>
                      <span style={{ fontSize: '10px', color: 'var(--text-primary)', fontWeight: 600 }}>
                        Estimate: {resourceRecommendations.recommended.predictedHours} hrs
                      </span>
                      {resourceRecommendations.recommended.isInsufficientData ? (
                        <span style={{ fontSize: '8px', padding: '1px 4px', borderRadius: '3px', background: 'var(--bg-card)', color: 'var(--text-secondary)', border: '1px solid var(--border)', fontWeight: 600 }}>
                          ℹ️ Insufficient Data
                        </span>
                      ) : resourceRecommendations.recommended.isLowConfidence ? (
                        <span style={{ fontSize: '8px', padding: '1px 4px', borderRadius: '3px', background: 'var(--bg-card)', color: 'var(--text-secondary)', border: '1px solid var(--border)', fontWeight: 600 }}>
                          ⚠️ Low Confidence (Team Avg)
                        </span>
                      ) : (
                        <span style={{ fontSize: '8px', padding: '1px 4px', borderRadius: '3px', background: 'var(--bg-card)', color: 'var(--text-primary)', border: '1px solid var(--border)', fontWeight: 600 }}>
                          ✓ Confident
                        </span>
                      )}
                    </div>
                  </button>

                  {/* Alternative Suggestion Options */}
                  {resourceRecommendations.alternatives.map((alt, altIdx) => (
                    <button
                      key={altIdx}
                      type="button"
                      style={{
                        border: formData.assigneeId === alt.userId ? '1.5px solid var(--accent)' : '1px solid var(--border)',
                        borderRadius: '6px', padding: '6px 8px',
                        background: formData.assigneeId === alt.userId ? 'var(--bg-elevated)' : 'transparent',
                        color: 'var(--text-primary)', cursor: (currentUser?.role === 'user' || isAssigning) ? 'not-allowed' : 'pointer', display: 'flex', flexDirection: 'column', gap: '2px', textAlign: 'left',
                        opacity: isAssigning ? 0.7 : 1
                      }}
                      onClick={() => {
                        if (currentUser?.role !== 'user' && !isAssigning) {
                          setIsAssigning(true);
                          setFormData({ ...formData, assigneeId: alt.userId });
                          setTimeout(() => setIsAssigning(false), 500);
                        }
                      }}
                      disabled={currentUser?.role === 'user' || isAssigning}
                    >
                      <span style={{ fontSize: '10.5px', fontWeight: 600 }}>👤 {alt.name}</span>
                      <span style={{ fontSize: '9px', color: 'var(--text-muted)' }}>Match: {alt.score || alt.matchScore}%</span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap', marginTop: '2px' }}>
                        <span style={{ fontSize: '10px', color: 'var(--text-primary)', fontWeight: 600 }}>
                          Estimate: {alt.predictedHours} hrs
                        </span>
                        {alt.isInsufficientData ? (
                          <span style={{ fontSize: '8px', padding: '1px 4px', borderRadius: '3px', background: 'var(--bg-card)', color: 'var(--text-secondary)', border: '1px solid var(--border)', fontWeight: 600 }}>
                            ℹ️ Insufficient Data
                          </span>
                        ) : alt.isLowConfidence ? (
                          <span style={{ fontSize: '8px', padding: '1px 4px', borderRadius: '3px', background: 'var(--bg-card)', color: 'var(--text-secondary)', border: '1px solid var(--border)', fontWeight: 600 }}>
                            ⚠️ Low Confidence
                          </span>
                        ) : null}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="form-group">
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '4px' }}>
                <label className="form-label">Progress</label>
                <span style={{ fontSize: '11px', fontFamily: 'var(--font-mono)' }}>{formData.progress}%</span>
              </div>
              <input 
                type="range" 
                min="0" 
                max="100" 
                className="form-range"
                value={formData.progress}
                onChange={(e) => setFormData({ ...formData, progress: parseInt(e.target.value) })}
                disabled={formData.status === 'Completed'}
                style={{ width: '100%' }}
              />
            </div>

            <div className="grid-3" style={{ borderTop: '1px solid var(--border)', paddingTop: '16px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <span style={{ fontSize: '10px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <Calendar size={11} /> DUE DATE
                </span>
                <span style={{ fontSize: '12px', fontWeight: 500 }}>{taskDueDate(task) || 'No deadline'}</span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <span style={{ fontSize: '10px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <Clock size={11} /> HOURS TRACKED
                </span>
                <span style={{ fontSize: '12px', fontWeight: 500 }}>
                  {formData.loggedHours} / {task.estimatedHours == null ? 'No estimate' : `${task.estimatedHours} hrs`}
                </span>
              </div>

              {['user', 'manager', 'pmo'].includes(currentUser?.role) && <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label" style={{ fontSize: '9px' }}>Log hours</label>
                <input type="date" className="form-input" aria-label="Work date" value={logDate} onChange={event => setLogDate(event.target.value)} />
                <input type="number" min="0.25" max="12" step="0.25" className="form-input" aria-label="Hours worked" value={logHours} onChange={event => setLogHours(event.target.value)} />
                <small>{dailyTotal == null ? 'Daily total unavailable' : `${dailyTotal} hours logged on this date`}</small>
                {logError && <small role="alert">{logError}</small>}
                <button type="button" className="btn" disabled={logging || !logHours || !logDate} onClick={saveHours}>Save hours</button>
              </div>}
            </div>
          </div>
          </fieldset>
          </div>
          
          <div className="modal-footer" style={{ flexWrap: 'wrap' }}>
            <button type="button" className="btn" onClick={onClose}>Close</button>
            {delayAction && <button type="button" className="btn btn-ghost" onClick={() => onDelayReport(task)}><CalendarClock size={14} /> {taskDelayActionLabel[delayAction]}</button>}
            {!readOnly && <button type="submit" className="btn btn-primary">Save Changes</button>}
          </div>
        </form>
      </div>
    </div>
  );
}
