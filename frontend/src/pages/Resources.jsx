import { useApp } from '../context/AppContext';
import { useToast } from '../components/Toast';
import { Mail, Bell, Sparkles, Users, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { getResourceProfiles } from '../utils/learningEngine';
import { SpotlightCard } from '../components/ui/spotlight';

export default function Resources() {
  const { state, dispatch } = useApp();
  const { users, currentUser, tasks, taskCompletionHistory = [] } = state;
  const { showToast } = useToast();

  const isManager = currentUser && (currentUser.role === 'Manager' || currentUser.role === 'PMO');

  const handleNotifyPendingWork = async (member) => {
    const memberPendingTasks = tasks.filter(t => t.assigneeId === member.id && t.status !== 'Completed');
    if (memberPendingTasks.length === 0) {
      showToast(`${member.name} has no pending tasks!`, 'info');
      return;
    }

    const result = await dispatch({
      type: 'ADD_NOTIFICATION',
      payload: {
        type: 'deadline',
        title: `Pending Work Reminder`,
        message: `${currentUser.name} (Manager) sent a reminder to check your pending tasks: ${memberPendingTasks.map(t => t.title).join(', ')}.`,
        projectId: memberPendingTasks[0].projectId || null,
        timestamp: new Date().toISOString(),
        priority: 'High',
        read: false,
        recipientId: member.id,
        navigateTo: '/daily-plan'
      }
    });

    if (!result?.success) { showToast(result?.error || 'Reminder could not be sent.', 'error'); return; }
    showToast(`Notification sent to ${member.name}!`, 'success');
  };

  const getWorkloadColor = (workload) => {
    if (workload >= 85) return 'var(--danger)';
    if (workload >= 60) return 'var(--warning)';
    return 'var(--success)';
  };

  const activeEngineeringCount = users.filter(u => u.available && u.role !== 'Leadership').length;
  const overloadedCount = users.filter(u => u.workload >= 85).length;
  const availableCount = users.filter(u => u.available).length;

  // AI Learning Engine - Fetch performance profiles
  const profiles = getResourceProfiles(taskCompletionHistory, users);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1 style={{ fontSize: '18px', fontWeight: 600, letterSpacing: '-0.02em' }}>Resource Capacities</h1>
          <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>Monitor resource load distributions, active assignments, and skill sets.</p>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid-3">
        <SpotlightCard className="metric-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-label">Active Developers</span>
            <Users size={16} style={{ color: 'var(--brand-primary)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
            <span className="metric-value">{activeEngineeringCount}</span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>engineers</span>
          </div>
          <div className="metric-progress-track">
            <div className="metric-progress-fill" style={{ width: `${Math.min(100, activeEngineeringCount * 20)}%`, background: 'var(--brand-primary)' }} />
          </div>
        </SpotlightCard>

        <SpotlightCard className="metric-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-label">Overloaded Team Members</span>
            <AlertTriangle size={16} style={{ color: overloadedCount > 0 ? 'var(--danger)' : 'var(--text-muted)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
            <span className="metric-value" style={{ color: overloadedCount > 0 ? 'var(--danger)' : 'inherit' }}>
              {overloadedCount}
            </span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
              {overloadedCount > 0 ? 'capacity risk' : 'balanced'}
            </span>
          </div>
          <div className="metric-progress-track">
            <div className="metric-progress-fill" style={{ width: `${Math.min(100, overloadedCount * 33)}%`, background: overloadedCount > 0 ? 'var(--danger)' : 'var(--success)' }} />
          </div>
        </SpotlightCard>

        <SpotlightCard className="metric-card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span className="metric-label">Available Capacity</span>
            <CheckCircle2 size={16} style={{ color: 'var(--success)' }} />
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
            <span className="metric-value" style={{ color: 'var(--success)' }}>
              {availableCount} <span style={{ fontSize: '14px', color: 'var(--text-muted)' }}>/ {users.length}</span>
            </span>
            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>available</span>
          </div>
          <div className="metric-progress-track">
            <div className="metric-progress-fill" style={{ width: `${users.length > 0 ? Math.round((availableCount / users.length) * 100) : 0}%`, background: 'var(--success)' }} />
          </div>
        </SpotlightCard>
      </div>

      {/* Resources list */}
      <div className="grid-3">
        {users.map(user => {
          const wColor = getWorkloadColor(user.workload);
          const skills = Array.isArray(user.skills) ? user.skills : [];
          const workload = user.workload != null && Number.isFinite(Number(user.workload)) ? Math.max(0, Math.min(100, Number(user.workload))) : null;
          const profile = profiles.find(p => p.userId === user.id) || { totalCompleted: 0, avgAccuracy: 80, avgVelocity: 1.0, strengths: {} };

          return (
            <div key={user.id} className="card" style={{ padding: '16px', gap: '10px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <div className="avatar">
                    {user.avatar}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)' }}>{user.name}</span>
                    <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{user.role} · {user.department}</span>
                  </div>
                </div>
                
                <span className={`badge ${user.available ? 'badge-success' : 'badge-danger'}`} style={{ fontSize: '9px' }}>
                  {user.available ? 'Active' : 'OOF'}
                </span>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11px', color: 'var(--text-secondary)' }}>
                <Mail size={12} />
                <span>{user.email}</span>
              </div>

              {/* Skills */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', margin: '4px 0' }}>
                {skills.map((skill, sIdx) => (
                  <span key={sIdx} className="badge" style={{ fontSize: '9px', padding: '1px 6px' }}>
                    {String(skill)}
                  </span>
                ))}
                {skills.length === 0 && <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Skills not recorded</span>}
              </div>

              {/* Workload Progress */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', borderTop: '1px solid var(--border)', paddingTop: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Allocation Capacity</span>
                  <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, color: wColor }}>{workload === null ? 'Not recorded' : `${workload}%`}</span>
                </div>
                <div className="progress-bar">
                  <div 
                    className="progress-fill" 
                    style={{ 
                      width: `${workload ?? 0}%`,
                      backgroundColor: wColor
                    }} 
                  />
                </div>
              </div>

              {/* AI Performance profile stats */}
              {profile.totalCompleted > 0 && (
                <div style={{
                  marginTop: '8px', padding: '10px 12px', borderRadius: '8px',
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border)',
                  display: 'flex', flexDirection: 'column', gap: '6px'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '10px', fontWeight: 600, color: 'var(--text-primary)' }}>
                    <Sparkles size={11} style={{ color: 'var(--text-primary)' }} />
                    <span>AI PERFORMANCE METRICS</span>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10.5px', color: 'var(--text-secondary)' }}>
                    <span>Accuracy: <strong style={{ color: 'var(--text-primary)' }}>{profile.avgAccuracy}%</strong></span>
                    <span>Velocity: <strong style={{ color: 'var(--text-primary)' }}>{profile.avgVelocity}x</strong></span>
                    <span>Completed: <strong style={{ color: 'var(--text-primary)' }}>{profile.totalCompleted}</strong></span>
                  </div>
                </div>
              )}

              {isManager && user.role === 'Team Member' && (
                <div style={{ borderTop: '1px solid var(--border)', paddingTop: '10px', display: 'flex', justifyContent: 'flex-end', marginTop: '4px' }}>
                  <button
                    className="btn btn-ghost"
                    style={{ fontSize: '10px', padding: '2px 8px', display: 'flex', alignItems: 'center', gap: '4px' }}
                    onClick={() => handleNotifyPendingWork(user)}
                  >
                    <Bell size={11} /> Remind Pending Work
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
