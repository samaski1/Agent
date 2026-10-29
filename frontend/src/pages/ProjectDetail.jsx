import { formatRupees } from '../utils/currency.js';
import { useState, useMemo, useEffect } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { getProjectHealthScore, predictProjectDelay } from '../utils/aiEngine';
import { getProjectPlanningInsights, predictProjectRisks } from '../utils/learningEngine';
import TaskDetailModal from '../components/TaskDetailModal';
import PostProjectReview from '../components/PostProjectReview';
import EditProjectModal from '../components/EditProjectModal';
import { 
  ArrowLeft, Calendar,
  CheckCircle2, PlayCircle, Settings, Sparkles
} from 'lucide-react';
import { SpotlightCard } from '../components/ui/spotlight';
import { ShimmerButton } from '../components/ui/shimmer-button';

export default function ProjectDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { state, dispatch } = useApp();
  const { projects, tasks, risks, users, budgetData, currentUser, taskCompletionHistory = [] } = state;

  const project = projects.find(p => p.id === id || p.code === id);
  const [activeTab, setActiveTab] = useState('Overview');
  const [editModalOpen, setEditModalOpen] = useState(false);
  
  const location = useLocation();
  const queryParams = new URLSearchParams(location.search);
  const linkedWorkspaceId = queryParams.get('workspaceId');
  useEffect(() => {
    const workspace = state.workspaces?.find(item => item.id === linkedWorkspaceId);
    if (!workspace) return;
    if (workspace.id !== state.activeWorkspaceId) {
      dispatch({ type: 'SET_ACTIVE_WORKSPACE', payload: workspace });
      return;
    }
    const next = new URLSearchParams(location.search);
    next.delete('workspaceId');
    navigate({ pathname: location.pathname, search: next.toString() ? `?${next}` : '' }, { replace: true });
  }, [linkedWorkspaceId, state.activeWorkspaceId, state.workspaces, dispatch, location.pathname, location.search, navigate]);
  const activeTaskId = queryParams.get('taskId');
  const detailModalOpen = !!activeTaskId;

  const canEdit = ['pmo', 'manager'].includes(String(currentUser?.role || '').toLowerCase());
  const canViewFinancials = ['manager', 'leadership'].includes(String(currentUser?.role || '').toLowerCase());

  const projectTasks = useMemo(() => {
    return project ? tasks.filter(t => t.projectId === project.id) : [];
  }, [project, tasks]);

  const projectRisks = useMemo(() => {
    return project ? risks.filter(r => r.projectId === project.id) : [];
  }, [project, risks]);

  const projectBudget = project ? budgetData[project.id] : null;
  const teamMembers = project ? users.filter(u => project.teamIds?.includes(u.id)) : [];
  const milestones = project ? (project.milestones || []) : [];

  const healthScore = getProjectHealthScore(project, projectTasks);
  const delayProbability = predictProjectDelay(project, projectTasks);

  // AI Learning Engine - Forecast & Planning
  const planningInsights = useMemo(() => {
    return getProjectPlanningInsights(project, projectTasks, users, taskCompletionHistory);
  }, [project, projectTasks, users, taskCompletionHistory]);

  const riskPrediction = useMemo(() => {
    return predictProjectRisks(project, projectTasks, taskCompletionHistory);
  }, [project, projectTasks, taskCompletionHistory]);

  if (!project) {
    if (linkedWorkspaceId && linkedWorkspaceId !== state.activeWorkspaceId && state.workspaces?.some(item => item.id === linkedWorkspaceId)) {
      return <div style={{ padding: '24px', textAlign: 'center' }}>Loading project workspace…</div>;
    }
    return (
      <div style={{ padding: '24px', textAlign: 'center' }}>
        <h2 style={{ color: 'var(--danger)' }}>Project Not Found</h2>
        <button className="btn" onClick={() => navigate('/projects')} style={{ marginTop: '12px' }}>
          Back to Projects
        </button>
      </div>
    );
  }

  const getHealthBadge = (health) => {
    switch (health) {
      case 'On Track': return <span className="badge badge-success">On Track</span>;
      case 'At Risk': return <span className="badge badge-warning">At Risk</span>;
      default: return <span className="badge badge-danger">Delayed</span>;
    }
  };

  const handleOpenTask = (taskId) => {
    const next = new URLSearchParams(location.search);
    next.set('taskId', taskId);
    navigate(`${location.pathname}?${next.toString()}`);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Back & Title */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <button className="btn btn-ghost" onClick={() => navigate(-1)} style={{ alignSelf: 'flex-start', padding: 0, gap: '4px' }}>
          <ArrowLeft size={12} /> Back
        </button>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span className="badge" style={{ fontFamily: 'var(--font-mono)' }}>{project.code}</span>
              {getHealthBadge(project.health)}
              {canEdit && (
                <ShimmerButton 
                  onClick={() => setEditModalOpen(true)}
                  className="px-2.5 py-1 text-[11px] gap-1.5"
                >
                  <Settings size={12} /> Edit Details
                </ShimmerButton>
              )}
            </div>
            <h1 style={{ fontSize: '18px', fontWeight: 600, letterSpacing: '-0.02em', marginTop: '6px' }}>
              {project.name}
            </h1>
          </div>
          <div style={{ textAlign: 'right', display: 'flex', flexDirection: 'column', gap: '4px' }}>
            <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>HEALTH SCORE</span>
            <span style={{ 
              fontSize: '18px', 
              fontWeight: 700, 
              color: healthScore > 75 ? 'var(--success)' : healthScore > 50 ? 'var(--warning)' : 'var(--danger)' 
            }}>
              {healthScore}
            </span>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="tabs-container">
        <div className="tabs">
          {['Overview', 'Tasks', 'Milestones', 'Risks', 'Budget', 'Team'].filter(tab => {
            if (tab === 'Budget' && !canViewFinancials) return false;
            if (state.currentUser?.role === 'user') {
              return tab !== 'Budget' && tab !== 'Risks';
            }
            return true;
          }).map(tab => (
            <div 
              key={tab}
              className={`tab ${activeTab === tab ? 'active' : ''}`}
              onClick={() => setActiveTab(tab)}
            >
              {tab}
            </div>
          ))}
        </div>
      </div>

      {/* Tab Panels */}
      {activeTab === 'Overview' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          {['Completed', 'Cancelled'].includes(project.status) && (
            <PostProjectReview project={project} role={currentUser?.role} userId={currentUser?.id} />
          )}
          <SpotlightCard className="card">
            <span className="card-title">Project Summary</span>
            <span className="card-body" style={{ whiteSpace: 'pre-line' }}>{project.description}</span>
          </SpotlightCard>

          {/* AI Forecast & Planning Audit Panel */}
          <SpotlightCard className="project-forecast">
            <div className="project-forecast-title">
              <Sparkles size={16} style={{ color: 'var(--brand-primary)' }} />
              <span>AI FORECAST & PLANNING AUDIT</span>
            </div>
            <p className="project-forecast-note">Indicative estimates based on recorded progress, task status and schedule.</p>
            
            <div className="project-forecast-metrics">
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <span className="project-forecast-label">ON-TIME COMPLETION ESTIMATE</span>
                <span style={{ fontSize: '20px', fontWeight: 700, color: planningInsights.completionProbability > 70 ? 'var(--success)' : planningInsights.completionProbability > 50 ? 'var(--warning)' : 'var(--danger)', fontFamily: 'var(--font-mono)' }}>
                  {planningInsights.completionProbability}%
                </span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <span className="project-forecast-label">ESTIMATED COMPLETION</span>
                <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)', fontFamily: 'var(--font-mono)', marginTop: '4px' }}>
                  {planningInsights.estimatedCompletionDate ? new Date(`${planningInsights.estimatedCompletionDate.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Not available'}
                </span>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <span className="project-forecast-label">DELAY RISK INDEX</span>
                <span style={{ fontSize: '20px', fontWeight: 700, color: riskPrediction.delayProbability > 50 ? 'var(--danger)' : riskPrediction.delayProbability > 30 ? 'var(--warning)' : 'var(--success)', fontFamily: 'var(--font-mono)' }}>
                  {riskPrediction.delayProbability}%
                </span>
              </div>
            </div>

            <div className="project-forecast-details">
              <div>
                <h3>Early Warning Signals</h3>
                <ul>
                  {riskPrediction.reasons.map((r, idx) => <li key={idx}>{r}</li>)}
                </ul>
              </div>
              <div>
                <h3>Recommended Actions</h3>
                <ul>
                  {planningInsights.recommendations.map((r, idx) => <li key={idx}>{r}</li>)}
                </ul>
              </div>
            </div>
          </SpotlightCard>

          <div className="grid-3">
            <SpotlightCard className="metric-card">
              <span className="metric-label">Schedule Projections</span>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginTop: '4px' }}>
                <span style={{ fontSize: '12px', color: 'var(--text-primary)' }}>Start: {project.startDate}</span>
                <span style={{ fontSize: '12px', color: 'var(--text-primary)' }}>End: {project.endDate}</span>
              </div>
            </SpotlightCard>

            <SpotlightCard className="metric-card">
              <span className="metric-label">Delay Probability</span>
              <span className="metric-value" style={{ 
                color: delayProbability > 50 ? 'var(--danger)' : delayProbability > 30 ? 'var(--warning)' : 'var(--success)' 
              }}>
                {delayProbability}%
              </span>
            </SpotlightCard>

            <SpotlightCard className="metric-card">
              <span className="metric-label">Client Division</span>
              <span style={{ fontSize: '12px', color: 'var(--text-primary)', fontWeight: 500, marginTop: '4px' }}>
                {project.clientName}
              </span>
            </SpotlightCard>
          </div>

          {/* KPI Mini Row */}
          <div className="grid-4">
            <SpotlightCard className="card" style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '4px' }}>
              <span style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600 }}>TOTAL TASKS</span>
              <span style={{ fontSize: '22px', fontWeight: 800, fontFamily: 'var(--font-mono)', color: 'var(--text-primary)', lineHeight: 1 }}>
                {projectTasks.length}
              </span>
            </SpotlightCard>
            <SpotlightCard className="card" style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '4px' }}>
              <span style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600 }}>COMPLETED</span>
              <span style={{ fontSize: '22px', fontWeight: 800, fontFamily: 'var(--font-mono)', color: 'var(--success)', lineHeight: 1 }}>
                {projectTasks.filter(t => t.status === 'Completed').length}
              </span>
            </SpotlightCard>
            <SpotlightCard className="card" style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '4px' }}>
              <span style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600 }}>BLOCKED</span>
              <span style={{ fontSize: '22px', fontWeight: 800, fontFamily: 'var(--font-mono)', color: projectTasks.filter(t => t.status === 'Blocked').length > 0 ? 'var(--danger)' : 'var(--text-muted)', lineHeight: 1 }}>
                {projectTasks.filter(t => t.status === 'Blocked').length}
              </span>
            </SpotlightCard>
            <SpotlightCard className="card" style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '4px' }}>
              <span style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600 }}>OVERDUE</span>
              <span style={{ fontSize: '22px', fontWeight: 800, fontFamily: 'var(--font-mono)', color: projectTasks.filter(t => t.status !== 'Completed' && new Date(t.deadline) < new Date()).length > 0 ? 'var(--warning)' : 'var(--text-muted)', lineHeight: 1 }}>
                {projectTasks.filter(t => t.status !== 'Completed' && new Date(t.deadline) < new Date()).length}
              </span>
            </SpotlightCard>
          </div>
        </div>
      )}

      {activeTab === 'Tasks' && (
        <div className="table-container">
          <table className="table">
            <thead>
              <tr>
                <th>Task ID</th>
                <th>Title</th>
                <th>Priority</th>
                <th>Assignee</th>
                <th>Status</th>
                <th>Due Date</th>
                <th>Progress</th>
              </tr>
            </thead>
            <tbody>
              {projectTasks.map(t => {
                const assignee = users.find(u => u.id === t.assigneeId);
                return (
                  <tr key={t.id} onClick={() => handleOpenTask(t.id)} style={{ cursor: 'pointer' }}>
                    <td style={{ fontFamily: 'var(--font-mono)', fontSize: '11px' }}>{t.id}</td>
                    <td style={{ fontWeight: 500, color: 'var(--text-primary)' }}>{t.title}</td>
                    <td>{t.priority}</td>
                    <td>{assignee ? assignee.name : 'Unassigned'}</td>
                    <td>
                      <span className={`badge ${t.status === 'Blocked' ? 'badge-danger' : t.status === 'Completed' ? 'badge-success' : ''}`}>
                        {t.status}
                      </span>
                    </td>
                    <td style={{ fontFamily: 'var(--font-mono)' }}>{t.deadline}</td>
                    <td style={{ fontFamily: 'var(--font-mono)' }}>{t.progress}%</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'Milestones' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {milestones.map((ms, _msIdx) => (
            <SpotlightCard key={ms.id} style={{
              display: 'flex',
              alignItems: 'center',
              gap: '16px',
              padding: '12px 16px',
              borderRadius: '10px'
            }}>
              {ms.status === 'Completed' ? (
                <CheckCircle2 size={16} style={{ color: 'var(--success)' }} />
              ) : ms.status === 'In Progress' ? (
                <PlayCircle size={16} style={{ color: 'var(--warning)' }} />
              ) : (
                <Calendar size={16} style={{ color: 'var(--text-muted)' }} />
              )}
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)' }}>{ms.title}</span>
                <span style={{ fontSize: '10px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>DUE: {ms.dueDate}</span>
              </div>
              <span className={`badge ${ms.status === 'Completed' ? 'badge-success' : ms.status === 'In Progress' ? 'badge-warning' : ''}`}>
                {ms.status}
              </span>
            </SpotlightCard>
          ))}
        </div>
      )}

      {activeTab === 'Risks' && (
        <div className="table-container">
          <table className="table">
            <thead>
              <tr>
                <th>Risk Title</th>
                <th>Category</th>
                <th>Probability</th>
                <th>Impact</th>
                <th>Mitigation</th>
              </tr>
            </thead>
            <tbody>
              {projectRisks.map(r => (
                <tr key={r.id}>
                  <td style={{ fontWeight: 500, color: 'var(--text-primary)' }}>{r.title}</td>
                  <td>{r.category}</td>
                  <td style={{ fontFamily: 'var(--font-mono)' }}>{r.probability}</td>
                  <td style={{ fontFamily: 'var(--font-mono)' }}>{r.impact}</td>
                  <td style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>{r.mitigation}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'Budget' && canViewFinancials && projectBudget && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
          <div className="card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><span className="card-title">Approved budget vs actual expenditure</span></div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', margin: '8px 0' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                <span>Budget Spent Utilizations</span>
                <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                  {formatRupees(projectBudget.spent, { unit: 'lakh' })} / {formatRupees(projectBudget.total, { unit: 'lakh' })}
                </span>
              </div>
              <div className="progress-bar" style={{ height: '8px' }}>
                <div 
                  className="progress-fill" 
                  style={{ width: `${Math.round((projectBudget.spent / projectBudget.total) * 100)}%` }} 
                />
              </div>
            </div>
          </div>

          <h3 style={{ fontSize: '12px', fontWeight: 600 }}>Budget Distribution Categories</h3>
          <div className="grid-5">
            {Object.keys(projectBudget.categories).map(cat => (
              <div key={cat} className="metric-card">
                <span className="metric-label" style={{ textTransform: 'capitalize' }}>{cat}</span>
                <span className="metric-value" style={{ fontSize: '14px' }}>
                  {formatRupees(projectBudget.categories[cat], { unit: 'lakh' })}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'Team' && (
        <div className="grid-3">
          {teamMembers.map(member => (
            <div key={member.id} className="card" style={{ padding: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div className="avatar">
                  {member.avatar}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  <span style={{ fontSize: '12px', fontWeight: 600 }}>{member.name}</span>
                  <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>{member.role}</span>
                </div>
              </div>
              
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginTop: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px' }}>
                  <span style={{ color: 'var(--text-secondary)' }}>Capacity load</span>
                  <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 500 }}>{member.workload}%</span>
                </div>
                <div className="progress-bar">
                  <div 
                    className="progress-fill" 
                    style={{ 
                      width: `${member.workload}%`,
                      backgroundColor: member.workload > 85 ? 'var(--danger)' : member.workload > 60 ? 'var(--warning)' : 'var(--success)'
                    }} 
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <TaskDetailModal 
        isOpen={detailModalOpen}
        onClose={() => {
          const next = new URLSearchParams(location.search);
          next.delete('taskId');
          navigate(`${location.pathname}${next.size ? '?' + next.toString() : ''}`, { replace: true });
        }}
        taskId={activeTaskId}
      />

      <EditProjectModal
        isOpen={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        onDeleted={() => navigate('/projects')}
        project={project}
      />
    </div>
  );
}
