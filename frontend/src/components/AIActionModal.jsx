import { useState, useEffect, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { useToast } from './Toast';
import { X, CheckCircle2, AlertTriangle, ShieldAlert, ArrowRight, RefreshCw } from 'lucide-react';
import useAssignmentCandidates from '../hooks/useAssignmentCandidates';
import { assignmentLabel } from '../utils/assignmentIdentity';

export default function AIActionModal({ isOpen, onClose, insight }) {
  const { state, dispatch } = useApp();
  const { showToast } = useToast();
  const {
  users = [],
  tasks = [],
  escalations = []
} = state;

  const [selectedUserId, setSelectedUserId] = useState('');
  const [selectedTaskId, setSelectedTaskId] = useState('');
  const [notes, setNotes] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const targetTask = tasks.find(task => task.id === (selectedTaskId || insight?.taskId));
  const workspaceId = state.projects?.find(project => project.id === targetTask?.projectId)?.workspace_id;
  const canViewAssignmentIds = ['pmo', 'manager'].includes(state.currentUser?.role);
  const { candidates, byId, loaded: identitiesLoaded } = useAssignmentCandidates(workspaceId, Boolean(isOpen && canViewAssignmentIds));
  const eligibleUsers = useMemo(() => identitiesLoaded ? candidates.map(candidate => users.find(user => user.id === candidate.id) || candidate) : users, [identitiesLoaded, candidates, users]);

  useEffect(() => {
    if (identitiesLoaded && !eligibleUsers.some(user => user.id === selectedUserId)) {
      setSelectedUserId(eligibleUsers[0]?.id || '');
    }
  }, [identitiesLoaded, eligibleUsers, selectedUserId]);

  useEffect(() => {
    if (!insight) return;
    
    // Set sensible defaults based on action type
    if (insight.actionType === 'reassign_task') {
      const task = tasks.find(t => t.id === insight.taskId);
      const availableUser = users.find(u => u.available && u.id !== task?.assigneeId && u.workload < 80);
      setSelectedUserId(availableUser ? availableUser.id : (users[0]?.id || ''));
      setSelectedTaskId(insight.taskId || '');
    } else if (insight.actionType === 'offload_resource') {
      const overloadedId = insight.userId;
      const preferredUser = users.find(u => u.id !== overloadedId && (u.name.includes('Sachin') || u.name.includes('Sneha')));
      const targetUser = preferredUser || users.find(u => u.id !== overloadedId && u.workload < 75);
      setSelectedUserId(targetUser ? targetUser.id : (users.find(u => u.id !== overloadedId)?.id || ''));
      const candidateTask = tasks.find(t => t.assigneeId === overloadedId && t.status !== 'Completed');
      setSelectedTaskId(candidateTask ? candidateTask.id : '');
    }
    setNotes(`Approved via Active Agent Advisory on ${new Date().toLocaleDateString()}`);
  }, [insight, users, tasks]);

  if (!isOpen || !insight) return null;

  const handleExecute = (e) => {
    e.preventDefault();
    setIsProcessing(true);

    const timestamp = new Date().toISOString();

    try {
      if (insight.actionType === 'reassign_task') {
        const targetTaskId = selectedTaskId || insight.taskId;
        const task = tasks.find(t => t.id === targetTaskId);
        const newUser = users.find(u => u.id === selectedUserId);

        if (task && newUser) {
          const wasBlocked = task.status === 'Blocked';
          dispatch({
            type: 'UPDATE_TASK',
            payload: {
              ...task,
              assigneeId: newUser.id,
              status: wasBlocked ? 'In Progress' : task.status,
              lastUpdated: timestamp
            }
          });

          // Resolve matching open escalation if task was unblocked
          if (wasBlocked) {
            const matchingEsc = escalations.find(e => (e.taskId === task.id || e.title?.includes(task.title)) && e.status !== 'Resolved');
            if (matchingEsc) {
              dispatch({
                type: 'RESOLVE_ESCALATION',
                payload: matchingEsc.id
              });
            }
          }

          dispatch({
            type: 'ADD_AUDIT_LOG',
            payload: {
              actionType: 'REASSIGN_TASK',
              entity: `Task (${task.id})`,
              detail: `AI Advisory approval: Reassigned "${task.title}" to ${newUser.name}. Unblocked workflow.`,
              ipAddress: '127.0.0.1 (PMO Copilot Approval)'
            }
          });

          dispatch({
            type: 'ADD_ACTIVITY',
            payload: {
              id: `act_${Date.now()}`,
              userId: state.currentUser?.id || 'u1',
              userName: state.currentUser?.name || 'PMO Lead',
              action: `reassigned task "${task.title}" to`,
              target: newUser.name,
              detail: `Mitigated AI advisory blocker: ${notes}`,
              projectId: task.projectId || 'p1',
              timestamp
            }
          });

          showToast(`Task "${task.title}" reassigned to ${newUser.name}. Blocker mitigated.`, 'success');
        }
      } else if (insight.actionType === 'offload_resource') {
        const taskToShift = tasks.find(t => t.id === selectedTaskId) || tasks.find(t => t.assigneeId === insight.userId && t.status !== 'Completed');
        const newUser = users.find(u => u.id === selectedUserId);

        if (taskToShift && newUser) {
          const wasBlocked = taskToShift.status === 'Blocked';
          dispatch({
            type: 'UPDATE_TASK',
            payload: {
              ...taskToShift,
              assigneeId: newUser.id,
              status: wasBlocked ? 'In Progress' : taskToShift.status,
              lastUpdated: timestamp
            }
          });

          if (wasBlocked) {
            const matchingEsc = escalations.find(e => (e.taskId === taskToShift.id || e.title?.includes(taskToShift.title)) && e.status !== 'Resolved');
            if (matchingEsc) {
              dispatch({
                type: 'RESOLVE_ESCALATION',
                payload: matchingEsc.id
              });
            }
          }

          dispatch({
            type: 'ADD_AUDIT_LOG',
            payload: {
              actionType: 'OFFLOAD_RESOURCE',
              entity: `Resource (${insight.userName || 'Member'})`,
              detail: `AI Advisory approval: Shifted task "${taskToShift.title}" to ${newUser.name} to reduce burnout.`,
              ipAddress: '127.0.0.1 (Workload Rebalancer)'
            }
          });

          showToast(`Workload rebalanced: "${taskToShift.title}" reassigned to ${newUser.name}.`, 'success');
        } else {
          showToast(`Workload advisory noted and logged to ledger.`, 'info');
        }
      } else if (insight.actionType === 'expedite_escalation') {
        const escId = insight.escalationId;
        const esc = escalations.find(e => e.id === escId) || escalations[0];
        if (esc) {
          dispatch({
            type: 'UPDATE_ESCALATION',
            payload: {
              ...esc,
              priority: 'Critical',
              status: 'Open',
              detail: `${esc.detail || ''} [EXPEDITED BY LEADERSHIP: ${notes}]`
            }
          });

          dispatch({
            type: 'ADD_AUDIT_LOG',
            payload: {
              actionType: 'EXPEDITE_ESCALATION',
              entity: `Escalation (${esc.id})`,
              detail: `AI Advisory approval: Expedited escalation "${esc.title}" to Critical priority.`,
              ipAddress: '127.0.0.1'
            }
          });

          showToast(`Escalation "${esc.title}" expedited to senior leadership.`, 'success');
        }
      } else {
        // Generic mitigation action approval
        dispatch({
          type: 'ADD_AUDIT_LOG',
          payload: {
            actionType: 'AI_ADVISORY_ACTION',
            entity: `Advisory (${insight.id || 'ins'})`,
            detail: `Approved AI recommendation: "${insight.action}". Note: ${notes}`,
            ipAddress: '127.0.0.1'
          }
        });

        showToast(`Advisory action approved and logged into audit ledger.`, 'success');
      }

      onClose();
    } catch (err) {
      console.error('Error executing advisory action:', err);
      showToast('Failed to apply advisory action.', 'error');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="modal-overlay" style={{ zIndex: 1100 }}>
      <div className="modal" style={{ width: '520px', maxWidth: '95vw' }}>
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <div style={{
              width: '28px', height: '28px', borderRadius: '6px',
              backgroundColor: '#18181b',
              border: '1px solid #27272a',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: '#fafafa'
            }}>
              {insight.priority === 'Critical' ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} />}
            </div>
            <div>
              <div className="modal-title" style={{ fontSize: '14px', fontWeight: 600 }}>
                Approve AI Advisory Recommendation
              </div>
              <span style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                Approval-gated action dispatch for active portfolio risk
              </span>
            </div>
          </div>
          <button className="btn btn-ghost btn-icon" onClick={onClose} style={{ width: '24px', height: '24px' }}>
            <X size={14} />
          </button>
        </div>

        <form onSubmit={handleExecute}>
          <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {/* Advisory summary card */}
            <div style={{
              border: '1px solid var(--border)',
              borderRadius: '8px',
              padding: '12px 14px',
              backgroundColor: 'var(--bg-elevated)',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)' }}>
                  {insight.title}
                </span>
                <span className={`badge ${insight.priority === 'Critical' ? 'badge-danger' : 'badge-warning'}`} style={{ fontSize: '9px' }}>
                  {insight.priority}
                </span>
              </div>
              <p style={{ fontSize: '11px', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.4 }}>
                {insight.detail}
              </p>
              <div style={{
                marginTop: '4px',
                paddingTop: '8px',
                borderTop: '1px solid var(--border)',
                fontSize: '11px',
                color: 'var(--accent-cyan)',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}>
                <ArrowRight size={12} />
                <span><strong>Recommended Action:</strong> {insight.action}</span>
              </div>
            </div>

            {/* Action-specific interactive parameters */}
            {insight.actionType === 'reassign_task' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label" style={{ fontSize: '11px' }}>Task to Reassign</label>
                  <input
                    type="text"
                    className="form-input"
                    value={tasks.find(t => t.id === (selectedTaskId || insight.taskId))?.title || insight.taskTitle || 'Blocked Project Deliverable'}
                    disabled
                    style={{ fontSize: '12px', opacity: 0.85, backgroundColor: 'var(--bg-page)' }}
                  />
                </div>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label" style={{ fontSize: '11px' }}>Select Target Assignee to Mitigate Blocker</label>
                  <select 
                    className="form-select"
                    value={selectedUserId}
                    onChange={(e) => setSelectedUserId(e.target.value)}
                    style={{ fontSize: '12px' }}
                    required
                  >
                    {eligibleUsers.map(u => (
                      <option key={u.id} value={u.id}>
                        {canViewAssignmentIds ? assignmentLabel(u, byId.get(u.id)) : u.name} ({u.role}) — {u.workload}% current workload {u.available ? '· Available' : '· Busy'}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {insight.actionType === 'offload_resource' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label" style={{ fontSize: '11px' }}>Task to Transfer from {insight.userName}</label>
                  <select
                    className="form-select"
                    value={selectedTaskId}
                    onChange={(e) => setSelectedTaskId(e.target.value)}
                    style={{ fontSize: '12px' }}
                  >
                    {tasks.filter(t => t.assigneeId === insight.userId && t.status !== 'Completed').map(t => (
                      <option key={t.id} value={t.id}>{t.title} ({t.priority})</option>
                    ))}
                  </select>
                </div>

                <div className="form-group" style={{ margin: 0 }}>
                  <label className="form-label" style={{ fontSize: '11px' }}>Reassign To Team Member</label>
                  <select
                    className="form-select"
                    value={selectedUserId}
                    onChange={(e) => setSelectedUserId(e.target.value)}
                    style={{ fontSize: '12px' }}
                    required
                  >
                    {eligibleUsers.filter(u => u.id !== insight.userId).map(u => (
                      <option key={u.id} value={u.id}>
                        {canViewAssignmentIds ? assignmentLabel(u, byId.get(u.id)) : u.name} ({u.role}) — {u.workload}% workload
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label" style={{ fontSize: '11px' }}>Approval Audit Note</label>
              <input
                type="text"
                className="form-input"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional explanation for compliance trail..."
                style={{ fontSize: '12px' }}
              />
            </div>

            <div style={{
              fontSize: '11px',
              color: 'var(--text-muted)',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              backgroundColor: 'rgba(255,255,255,0.02)',
              padding: '8px 10px',
              borderRadius: '6px',
              border: '1px solid var(--border)'
            }}>
              <ShieldAlert size={13} style={{ color: 'var(--accent)' }} />
              <span>Execution is logged to the immutable PMO audit trail.</span>
            </div>
          </div>

          <div className="modal-footer" style={{ borderTop: '1px solid var(--border)', paddingTop: '12px' }}>
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={isProcessing}>
              Dismiss
            </button>
            <button 
              type="submit" 
              className={`btn ${insight.priority === 'Critical' ? 'btn-danger' : 'btn-primary'}`} 
              disabled={isProcessing}
              style={{ display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              {isProcessing ? <RefreshCw size={13} className="spinner" /> : <CheckCircle2 size={13} />}
              <span>Approve & Execute</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
