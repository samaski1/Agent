import React, { useState, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { X, Clock, UserPlus } from 'lucide-react';
import { predictETA, recommendBestResource } from '../utils/learningEngine';

export default function CreateTaskModal({ isOpen, onClose, defaultProjectId = '' }) {
  const { state, dispatch } = useApp();
  const { projects, users, taskCompletionHistory = [] } = state;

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

  // AI Estimation
  const etaSuggestion = useMemo(() => {
    if (!formData.title) return null; // Hide if title is empty
    const taskInput = {
      taskType: derivedType || 'Backend',
      complexity: formData.complexity,
      priority: formData.priority === 'Critical' ? 1 : formData.priority === 'High' ? 2 : formData.priority === 'Medium' ? 3 : 4,
      assigneeId: formData.assigneeId || undefined
    };
    return predictETA(taskInput, taskCompletionHistory, users);
  }, [formData.title, derivedType, formData.complexity, formData.priority, formData.assigneeId, taskCompletionHistory, users]);

  // AI Resource Suggestions (Primary + Alternatives with their respective estimates)
  const resourceRecommendations = useMemo(() => {
    if (!formData.title) return null; // Hide if title is empty
    const taskInput = {
      taskType: derivedType || 'Backend',
      complexity: formData.complexity,
      title: formData.title,
      description: formData.description
    };
    const rec = recommendBestResource(taskInput, taskCompletionHistory, users, selectedProject);
    if (!rec || !rec.recommended) return null;

    // Calculate individual ETAs for suggestions
    const recETA = predictETA({ ...taskInput, assigneeId: rec.recommended.userId }, taskCompletionHistory, users);
    const recommendedWithETA = { ...rec.recommended, predictedHours: recETA.predictedHours };

    const alternativesWithETA = rec.alternatives.map(alt => {
      const altETA = predictETA({ ...taskInput, assigneeId: alt.userId }, taskCompletionHistory, users);
      return { ...alt, predictedHours: altETA.predictedHours };
    });

    return {
      recommended: recommendedWithETA,
      alternatives: alternativesWithETA,
      reasoning: rec.reasoning
    };
  }, [formData.title, formData.description, derivedType, formData.complexity, taskCompletionHistory, users, selectedProject]);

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
          read: false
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
                padding: '10px 12px', borderRadius: '8px', border: '1px solid rgba(6,182,212,0.18)',
                background: 'rgba(6,182,212,0.04)'
              }}>
                <div style={{ fontSize: '11px', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
                  <UserPlus size={12} style={{ color: 'var(--accent-cyan)' }} />
                  <span>AI Resource Suggestions & Specific ETAs:</span>
                </div>
                
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '8px', marginTop: '2px' }}>
                  {/* Primary Suggestion Option */}
                  <button
                    type="button"
                    style={{
                      border: formData.assigneeId === resourceRecommendations.recommended.userId ? '1.5px solid var(--accent-cyan)' : '1px solid rgba(6,182,212,0.22)',
                      borderRadius: '6px', padding: '6px 8px',
                      background: formData.assigneeId === resourceRecommendations.recommended.userId ? 'rgba(6,182,212,0.12)' : 'rgba(255,255,255,0.01)',
                      color: '#fff', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: '2px', textAlign: 'left'
                    }}
                    onClick={() => setFormData({ ...formData, assigneeId: resourceRecommendations.recommended.userId })}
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
                        color: '#fff', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: '2px', textAlign: 'left'
                      }}
                      onClick={() => setFormData({ ...formData, assigneeId: alt.userId })}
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
                padding: '8px 12px', borderRadius: '8px', border: '1px solid rgba(16,185,129,0.18)',
                background: 'rgba(16,185,129,0.04)'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: '11px', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <Clock size={12} style={{ color: 'var(--success)' }} />
                    <span>
                      AI Predicted Effort ({selectedAssignee ? selectedAssignee.name : 'Unassigned'}): <strong style={{ color: 'var(--success)' }}>{etaSuggestion.predictedHours} hours</strong> (Conf: {etaSuggestion.confidence}%)
                    </span>
                  </span>
                  {String(formData.estimatedHours) !== String(Math.round(etaSuggestion.predictedHours)) && (
                    <button
                      type="button"
                      style={{
                        border: 'none', background: 'var(--success)', color: '#000', fontSize: '10px',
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
