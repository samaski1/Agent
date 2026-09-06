import React, { useState, useEffect, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { X, Calendar, Clock, AlertTriangle, HeartPulse, UserPlus } from 'lucide-react';
import { recommendBestResource, getSelfHealingActions, predictETA } from '../utils/learningEngine';

export default function TaskDetailModal({ isOpen, onClose, taskId }) {
  const { state, dispatch } = useApp();
  const { tasks, projects, users, dependencies, currentUser, taskCompletionHistory = [] } = state;

  const task = tasks.find(t => t.id === taskId);
  const project = task ? projects.find(p => p.id === task.projectId) : null;

  const [formData, setFormData] = useState({
    status: '',
    progress: 0,
    assigneeId: '',
    loggedHoursToAdd: 0,
    loggedHours: 0
  });

  const [resourceRecommendations, setResourceRecommendations] = useState(null);
  const [loadingPrediction, setLoadingPrediction] = useState(false);

  useEffect(() => {
    if (task) {
      setFormData({
        status: task.status,
        progress: task.progress,
        assigneeId: task.assigneeId || '',
        loggedHoursToAdd: 0,
        loggedHours: task.loggedHours
      });
    }
  }, [task]);

  // Derived Task Type (safe fallback if task is undefined)
  const derivedType = task ? (task.taskType || 'Backend') : 'Backend';

  // Load predictions and suggestions from Python API asynchronously
  useEffect(() => {
    if (!task) {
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
                  return d.predictedHours;
                }
              }
            } catch (e) {}
            // Offline heuristic fallback: compute via built-in self-learning ETA prediction model
            const localPred = predictETA({ ...taskInput, assigneeId: uId }, taskCompletionHistory, users);
            return localPred?.predictedHours || 20.0;
          };

          const recHours = await getSpecificETA(rec.recommended.userId);
          const recommendedWithETA = { ...rec.recommended, predictedHours: recHours };

          const alternativesWithETA = await Promise.all(rec.alternatives.map(async alt => {
            const altHours = await getSpecificETA(alt.userId);
            return { ...alt, predictedHours: altHours };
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
  }, [task, derivedType, taskCompletionHistory, users, project]);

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

  const handleSubmit = (e) => {
    e.preventDefault();
    
    const newLoggedHours = task.loggedHours + (parseInt(formData.loggedHoursToAdd) || 0);

    const updatedTask = {
      ...task,
      status: formData.status,
      progress: formData.status === 'Completed' ? 100 : parseInt(formData.progress),
      assigneeId: formData.assigneeId,
      loggedHours: newLoggedHours
    };

    dispatch({
      type: 'UPDATE_TASK',
      payload: updatedTask
    });

    // Determine details for audit logging
    const changes = [];
    if (task.status !== formData.status) changes.push(`status to "${formData.status}"`);
    if (task.progress !== updatedTask.progress) changes.push(`progress to ${updatedTask.progress}%`);
    if (task.assigneeId !== formData.assigneeId) {
      const uName = users.find(u => u.id === formData.assigneeId)?.name || 'Unassigned';
      changes.push(`assignee to "${uName}"`);
    }
    if (formData.loggedHoursToAdd > 0) changes.push(`logged hours added +${formData.loggedHoursToAdd}`);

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
      <div className="modal" style={{ width: '550px' }}>
        <div className="modal-header">
          <div>
            <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
              {project ? `${project.code} / ${task.id}` : task.id}
            </span>
            <div className="modal-title" style={{ marginTop: '2px' }}>{task.title}</div>
          </div>
          <button className="btn btn-ghost btn-icon" onClick={onClose} style={{ width: '24px', height: '24px' }}>
            <X size={14} />
          </button>
        </div>
        
        <form onSubmit={handleSubmit}>
          <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
              {task.description || 'No description provided.'}
            </div>

            {/* AI Self-Healing Corrective Suggestions Widget */}
            {healingActions?.actions && healingActions.actions.length > 0 && healingActions.actions[0].action !== 'No corrective action required at this stage.' && (
              <div style={{
                border: '1px solid rgba(139,92,246,0.22)',
                borderRadius: '8px',
                padding: '12px 14px',
                backgroundColor: 'rgba(139,92,246,0.04)',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 600, color: 'var(--accent)' }}>
                  <HeartPulse size={14} style={{ color: 'var(--accent)' }} />
                  <span>💡 AI SELF-HEALING CORRECTION OPTIONS</span>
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
                        backgroundColor: act.impact === 'High' ? 'rgba(239,68,68,0.12)' : 'rgba(245,158,11,0.12)',
                        color: act.impact === 'High' ? 'var(--danger)' : 'var(--warning)',
                        border: act.impact === 'High' ? '1px solid rgba(239,68,68,0.2)' : '1px solid rgba(245,158,11,0.2)'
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
                border: '1px solid rgba(239, 68, 68, 0.2)',
                borderRadius: '6px',
                padding: '10px 12px',
                backgroundColor: 'var(--danger-dim)',
                display: 'flex',
                flexDirection: 'column',
                gap: '6px'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', fontWeight: 600, color: 'var(--danger)' }}>
                  <AlertTriangle size={13} />
                  <span>DEPENDENCY FLAGS</span>
                </div>
                {blockerTasks.map((blocker, bIdx) => (
                  <div key={bIdx} style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                    • Blocked by <strong>{blocker.task.title}</strong> (Status: {blocker.task.status}) - Impact: <span style={{ color: 'var(--danger)' }}>{blocker.impact}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="grid-2" style={{ marginBottom: '4px' }}>
              <div className="form-group">
                <label className="form-label">Task Status</label>
                <select 
                  className="form-select"
                  value={formData.status}
                  onChange={(e) => {
                    const nextStatus = e.target.value;
                    const nextProgress = nextStatus === 'Completed' ? 100 : formData.progress;
                    setFormData({ ...formData, status: nextStatus, progress: nextProgress });
                  }}
                >
                  <option value="To Do">To Do</option>
                  <option value="In Progress">In Progress</option>
                  <option value="Blocked">Blocked</option>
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
                  disabled={currentUser?.role === 'Team Member'}
                >
                  <option value="">Unassigned</option>
                  {users.map(u => (
                    <option key={u.id} value={u.id}>{u.name} ({u.role})</option>
                  ))}
                </select>
              </div>
            </div>

            {/* AI Multi-Resource suggestions widget displaying member specific estimates */}
            {resourceRecommendations?.recommended && (
              <div style={{
                marginTop: '-8px', marginBottom: '8px', display: 'flex', flexDirection: 'column', gap: '8px',
                padding: '10px 12px', borderRadius: '8px', border: '1px solid rgba(6,182,212,0.18)',
                background: 'rgba(6,182,212,0.04)',
                opacity: currentUser?.role === 'Team Member' ? 0.6 : 1
              }}>
                <div style={{ fontSize: '11px', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
                  <UserPlus size={12} style={{ color: 'var(--accent-cyan)' }} />
                  <span>AI Resource Suggestions & Python-Estimated ETAs:</span>
                </div>
                
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '8px', marginTop: '2px' }}>
                  {/* Primary Suggestion Option */}
                  <button
                    type="button"
                    style={{
                      border: formData.assigneeId === resourceRecommendations.recommended.userId ? '1.5px solid var(--accent-cyan)' : '1px solid rgba(6,182,212,0.22)',
                      borderRadius: '6px', padding: '6px 8px',
                      background: formData.assigneeId === resourceRecommendations.recommended.userId ? 'rgba(6,182,212,0.12)' : 'rgba(255,255,255,0.01)',
                      color: '#fff', cursor: currentUser?.role === 'Team Member' ? 'not-allowed' : 'pointer', display: 'flex', flexDirection: 'column', gap: '2px', textAlign: 'left'
                    }}
                    onClick={() => {
                      if (currentUser?.role !== 'Team Member') {
                        setFormData({ ...formData, assigneeId: resourceRecommendations.recommended.userId });
                      }
                    }}
                    disabled={currentUser?.role === 'Team Member'}
                  >
                    <span style={{ fontSize: '10.5px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
                      ⭐ {resourceRecommendations.recommended.name}
                    </span>
                    <span style={{ fontSize: '9px', color: 'var(--text-muted)' }}>Match: {resourceRecommendations.recommended.score}%</span>
                    <span style={{ fontSize: '10px', color: 'var(--accent-cyan)', fontWeight: 600, marginTop: '2px' }}>
                      Estimate: {resourceRecommendations.recommended.predictedHours} hrs
                    </span>
                  </button>

                  {/* Alternative Suggestion Options */}
                  {resourceRecommendations.alternatives.map((alt, altIdx) => (
                    <button
                      key={altIdx}
                      type="button"
                      style={{
                        border: formData.assigneeId === alt.userId ? '1.5px solid var(--accent-cyan)' : '1px solid rgba(255,255,255,0.06)',
                        borderRadius: '6px', padding: '6px 8px',
                        background: formData.assigneeId === alt.userId ? 'rgba(6,182,212,0.12)' : 'rgba(255,255,255,0.01)',
                        color: '#fff', cursor: currentUser?.role === 'Team Member' ? 'not-allowed' : 'pointer', display: 'flex', flexDirection: 'column', gap: '2px', textAlign: 'left'
                      }}
                      onClick={() => {
                        if (currentUser?.role !== 'Team Member') {
                          setFormData({ ...formData, assigneeId: alt.userId });
                        }
                      }}
                      disabled={currentUser?.role === 'Team Member'}
                    >
                      <span style={{ fontSize: '10.5px', fontWeight: 600 }}>👤 {alt.name}</span>
                      <span style={{ fontSize: '9px', color: 'var(--text-muted)' }}>Match: {alt.score}%</span>
                      <span style={{ fontSize: '10px', color: 'var(--success)', fontWeight: 600, marginTop: '2px' }}>
                        Estimate: {alt.predictedHours} hrs
                      </span>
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
                <span style={{ fontSize: '12px', fontWeight: 500 }}>{task.deadline}</span>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <span style={{ fontSize: '10px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <Clock size={11} /> HOURS TRACKED
                </span>
                <span style={{ fontSize: '12px', fontWeight: 500 }}>
                  {formData.loggedHours} / {task.estimatedHours} hrs
                </span>
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label" style={{ fontSize: '9px' }}>LOG WORK (HRS)</label>
                <input 
                  type="number" 
                  min="0"
                  className="form-input"
                  style={{ padding: '4px 8px', fontSize: '11px' }}
                  value={formData.loggedHoursToAdd}
                  onChange={(e) => setFormData({ ...formData, loggedHoursToAdd: parseInt(e.target.value) || 0 })}
                />
              </div>
            </div>
          </div>
          
          <div className="modal-footer">
            <button type="button" className="btn" onClick={onClose}>Close</button>
            <button type="submit" className="btn btn-primary">Save Changes</button>
          </div>
        </form>
      </div>
    </div>
  );
}
