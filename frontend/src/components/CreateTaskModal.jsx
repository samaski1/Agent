import React, { useState, useMemo, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { X, Clock, UserPlus, HeartPulse, CheckSquare } from 'lucide-react';
import { recommendBestResource, getSelfHealingActions, predictETA } from '../utils/learningEngine';

export default function CreateTaskModal({ isOpen, onClose, defaultProjectId = '' }) {
  const { state, dispatch } = useApp();
  const projects = state?.projects || [];
  const users = state?.users || [];
  const taskCompletionHistory = state?.taskCompletionHistory || [];

  const [formData, setFormData] = useState({
    title: '',
    description: '',
    projectId: defaultProjectId || (projects[0]?.id || ''),
    priority: 'Medium',
    complexity: 'Medium',
    assigneeId: users[0]?.id || '',
    deadline: '2026-06-30',
    estimatedHours: '20',
    tagsInput: ''
  });

  useEffect(() => {
    if (defaultProjectId && projects.some(p => p.id === defaultProjectId)) {
      setFormData(prev => ({ ...prev, projectId: defaultProjectId }));
    } else if (projects.length > 0 && (!formData.projectId || !projects.some(p => p.id === formData.projectId))) {
      setFormData(prev => ({ ...prev, projectId: projects[0].id }));
    } else if (projects.length === 0) {
      setFormData(prev => ({ ...prev, projectId: '' }));
    }
  }, [projects, defaultProjectId]);

  useEffect(() => {
    if (users.length > 0 && (!formData.assigneeId || !users.some(u => u.id === formData.assigneeId))) {
      setFormData(prev => ({ ...prev, assigneeId: users[0]?.id || '' }));
    }
  }, [users]);

  const [etaSuggestion, setEtaSuggestion] = useState(null);
  const [resourceRecommendations, setResourceRecommendations] = useState(null);
  const [loadingPrediction, setLoadingPrediction] = useState(false);
  const [isAssigning, setIsAssigning] = useState(false);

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

  const selectedProject = useMemo(() => {
    return projects.find(p => p.id === formData.projectId) || null;
  }, [formData.projectId, projects]);

  // AI Task Optimization & Pre-emptive Risk Mitigations
  const healingActions = useMemo(() => {
    if (!formData.title) return null;
    
    // Construct a temporary task object to feed to the learning engine
    const tempTask = {
      id: 't_new',
      projectId: formData.projectId,
      title: formData.title,
      description: formData.description,
      status: 'To Do',
      priority: formData.priority,
      complexity: formData.complexity,
      taskType: derivedType,
      assigneeId: formData.assigneeId,
      deadline: formData.deadline,
      progress: 0,
      estimatedHours: parseInt(formData.estimatedHours) || 20,
      loggedHours: 0
    };
    
    return getSelfHealingActions(tempTask, selectedProject, state.tasks, taskCompletionHistory, users);
  }, [formData, derivedType, selectedProject, state.tasks, taskCompletionHistory, users]);

  // Load predictions and suggestions from Python API asynchronously
  useEffect(() => {
    if (!formData.title) {
      setEtaSuggestion(null);
      setResourceRecommendations(null);
      return;
    }

    const controller = new AbortController();
    const fetchPredictions = async () => {
      setLoadingPrediction(true);
      try {
        const taskInput = {
          taskType: derivedType || 'Backend',
          complexity: formData.complexity,
          priority: formData.priority === 'Critical' ? 1 : formData.priority === 'High' ? 2 : formData.priority === 'Medium' ? 3 : 4,
          title: formData.title,
          description: formData.description
        };

        // 1. Compute matching resources
        const rec = recommendBestResource(taskInput, taskCompletionHistory, users, selectedProject);
        let recommendedWithETA = null;
        let alternativesWithETA = [];

        if (rec && rec.recommended) {
          // Pre-fill default in case API fails
          recommendedWithETA = { ...rec.recommended, predictedHours: 20.0 };
          alternativesWithETA = rec.alternatives.map(alt => ({ ...alt, predictedHours: 20.0 }));

          setResourceRecommendations({
            recommended: recommendedWithETA,
            alternatives: alternativesWithETA,
            reasoning: rec.reasoning
          });
        }

        // 2. Fetch main ETA Prediction from Python microservice with local fallback
        const computeLocalETAFallback = () => {
          const localPred = predictETA({ ...taskInput, assigneeId: formData.assigneeId || undefined }, taskCompletionHistory, users);
          setEtaSuggestion(localPred);

          if (rec && rec.recommended) {
            const recEta = predictETA({ ...taskInput, assigneeId: rec.recommended.userId }, taskCompletionHistory, users);
            const recommendedWithETA = { 
              ...rec.recommended, 
              predictedHours: recEta?.predictedHours || 20.0,
              isLowConfidence: Boolean(recEta?.isLowConfidence),
              isInsufficientData: Boolean(recEta?.isInsufficientData),
              confidenceLabel: recEta?.confidenceLabel || 'confident'
            };
            const alternativesWithETA = rec.alternatives.map(alt => {
              const altEta = predictETA({ ...taskInput, assigneeId: alt.userId }, taskCompletionHistory, users);
              return {
                ...alt,
                predictedHours: altEta?.predictedHours || 20.0,
                isLowConfidence: Boolean(altEta?.isLowConfidence),
                isInsufficientData: Boolean(altEta?.isInsufficientData),
                confidenceLabel: altEta?.confidenceLabel || 'confident'
              };
            });
            setResourceRecommendations({
              recommended: recommendedWithETA,
              alternatives: alternativesWithETA,
              reasoning: rec.reasoning
            });
          }
        };

        try {
          const apiBase = import.meta.env.VITE_API_URL || '/api';
          const response = await fetch(`${apiBase}/predict-eta`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              task: { ...taskInput, assigneeId: formData.assigneeId || undefined },
              history: taskCompletionHistory,
              users: users
            }),
            signal: controller.signal
          });

          if (response.ok) {
            const predictionData = await response.json();
            setEtaSuggestion(predictionData);

            if (rec && rec.recommended) {
              const getSpecificETA = async (uId) => {
                try {
                  const r = await fetch(`${apiBase}/predict-eta`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      task: { ...taskInput, assigneeId: uId },
                      history: taskCompletionHistory,
                      users: users
                    })
                  });
                  if (r.ok) {
                    const d = await r.json();
                    if (d && typeof d.predictedHours === 'number') {
                      return {
                        predictedHours: d.predictedHours,
                        isLowConfidence: Boolean(d.isLowConfidence || d.status === 'low_confidence' || d.confidenceLabel === 'low confidence'),
                        isInsufficientData: Boolean(d.isInsufficientData || d.status === 'insufficient_data' || d.confidenceLabel === 'insufficient data — first time estimate'),
                        confidenceLabel: d.confidenceLabel || 'confident'
                      };
                    }
                  }
                } catch (e) {}
                const local = predictETA({ ...taskInput, assigneeId: uId }, taskCompletionHistory, users);
                return {
                  predictedHours: local?.predictedHours || 20.0,
                  isLowConfidence: Boolean(local?.isLowConfidence),
                  isInsufficientData: Boolean(local?.isInsufficientData),
                  confidenceLabel: local?.confidenceLabel || 'confident'
                };
              };

              const recEta = await getSpecificETA(rec.recommended.userId);
              recommendedWithETA = { ...rec.recommended, ...recEta };

              alternativesWithETA = await Promise.all(rec.alternatives.map(async alt => {
                const altEta = await getSpecificETA(alt.userId);
                return { ...alt, ...altEta };
              }));

              setResourceRecommendations({
                recommended: recommendedWithETA,
                alternatives: alternativesWithETA,
                reasoning: rec.reasoning
              });
            }
          } else {
            computeLocalETAFallback();
          }
        } catch (fetchErr) {
          if (fetchErr.name !== 'AbortError') {
            computeLocalETAFallback();
          }
        }
      } finally {
        setLoadingPrediction(false);
      }
    };

    // Debounce to prevent multiple API requests when typing
    const timeoutId = setTimeout(fetchPredictions, 300);
    return () => {
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [formData.title, formData.description, derivedType, formData.complexity, formData.priority, formData.assigneeId, taskCompletionHistory, users, selectedProject]);

  // Render check: must be after hooks to satisfy Rules of Hooks!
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
      complexity: formData.complexity,
      taskType: derivedType,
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
          read: false,
          recipientId: formData.assigneeId,
          taskId: newId,
          navigateTo: '/tasks'
        }
      });
    }

    onClose();
  };

  // Find currently selected assignee name to show in title
  const selectedAssignee = users.find(u => u.id === formData.assigneeId);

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

            {/* AI Self-Healing Corrective Suggestions Widget */}
            {healingActions?.actions && healingActions.actions.length > 0 && healingActions.actions[0].action !== 'No corrective action required at this stage.' && (
              <div style={{
                border: '1px solid #27272a',
                borderRadius: '8px',
                padding: '12px 14px',
                backgroundColor: '#18181b',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
                marginTop: '-8px',
                marginBottom: '16px'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', fontWeight: 600, color: 'var(--accent)' }}>
                  <HeartPulse size={14} style={{ color: 'var(--accent)' }} />
                  <span>💡 AI TASK OPTIMIZATION & RISK MITIGATIONS</span>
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

            {/* AI Multi-Resource suggestions widget displaying member specific estimates */}
            {formData.title && resourceRecommendations?.recommended && (
              <div style={{
                marginTop: '-8px', marginBottom: '16px', display: 'flex', flexDirection: 'column', gap: '8px',
                padding: '10px 12px', borderRadius: '8px', border: '1px solid var(--border)',
                background: 'var(--bg-elevated)'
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
                      color: 'var(--text-primary)', cursor: isAssigning ? 'not-allowed' : 'pointer', display: 'flex', flexDirection: 'column', gap: '2px', textAlign: 'left',
                      opacity: isAssigning ? 0.7 : 1
                    }}
                    onClick={() => {
                      if (!isAssigning) {
                        setIsAssigning(true);
                        setFormData({ ...formData, assigneeId: resourceRecommendations.recommended.userId });
                        setTimeout(() => setIsAssigning(false), 500);
                      }
                    }}
                    disabled={isAssigning}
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
                        color: 'var(--text-primary)', cursor: isAssigning ? 'not-allowed' : 'pointer', display: 'flex', flexDirection: 'column', gap: '2px', textAlign: 'left',
                        opacity: isAssigning ? 0.7 : 1
                      }}
                      onClick={() => {
                        if (!isAssigning) {
                          setIsAssigning(true);
                          setFormData({ ...formData, assigneeId: alt.userId });
                          setTimeout(() => setIsAssigning(false), 500);
                        }
                      }}
                      disabled={isAssigning}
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

            {/* AI ETA Estimation Widget */}
            {formData.title && etaSuggestion && (
              <div style={{
                marginTop: '-8px', marginBottom: '16px', display: 'flex', flexDirection: 'column', gap: '6px',
                padding: '8px 12px', borderRadius: '8px', border: '1px solid var(--border)',
                background: 'var(--bg-elevated)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: '11px', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Clock size={12} style={{ color: 'var(--text-muted)' }} />
                    <span>
                      AI Predicted Effort ({selectedAssignee ? selectedAssignee.name : 'Unassigned'}): <strong style={{ color: 'var(--text-primary)' }}>{etaSuggestion.predictedHours} hours</strong> (Conf: {etaSuggestion.confidence}%)
                    </span>
                  </span>
                  {String(formData.estimatedHours) !== String(Math.round(etaSuggestion.predictedHours)) && (
                    <button
                      type="button"
                      style={{
                        border: '1px solid var(--border)', background: 'var(--accent)', color: '#ffffff', fontSize: '10px',
                        fontWeight: 600, padding: '3px 8px', borderRadius: '4px', cursor: 'pointer'
                      }}
                      onClick={() => setFormData({ ...formData, estimatedHours: String(Math.round(etaSuggestion.predictedHours)) })}
                    >
                      Apply AI ETA
                    </button>
                  )}
                </div>
                <div style={{ fontSize: '10px', color: 'var(--text-muted)', fontStyle: 'italic', lineHeight: '1.3' }}>
                  {etaSuggestion.adjustmentReason}
                </div>
              </div>
            )}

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
