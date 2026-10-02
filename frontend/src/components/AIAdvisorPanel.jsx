import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { generateAIInsights } from '../utils/aiEngine';
import AIActionModal from './AIActionModal';
import { 
  Bot, X, AlertTriangle, UserMinus, TrendingUp, Zap, DollarSign 
} from 'lucide-react';

export default function AIAdvisorPanel() {
  const { state, dispatch } = useApp();
  const { aiAdvisorOpen, projects, tasks, risks, escalations, users } = state;
  const [selectedInsight, setSelectedInsight] = useState(null);

  if (!aiAdvisorOpen) return null;

  const insights = generateAIInsights(projects, tasks, risks, escalations, users);

  const getInsightIcon = (type) => {
    switch (type) {
      case 'blocker': return <AlertTriangle size={15} style={{ color: 'var(--danger)' }} />;
      case 'resource': return <UserMinus size={15} style={{ color: 'var(--warning)' }} />;
      case 'delay': return <TrendingUp size={15} style={{ color: 'var(--warning)' }} />;
      case 'escalation': return <Zap size={15} style={{ color: 'var(--danger)' }} />;
      case 'budget': return <DollarSign size={15} style={{ color: 'var(--info)' }} />;
      default: return <Bot size={15} style={{ color: 'var(--accent)' }} />;
    }
  };

  const getPriorityBadge = (priority) => {
    switch (priority) {
      case 'Critical': return <span className="badge badge-danger">Critical</span>;
      case 'High': return <span className="badge badge-warning">High</span>;
      default: return <span className="badge badge-info">Normal</span>;
    }
  };

  return (
    <div className="ai-drawer">
      <div className="ai-drawer-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Bot size={18} style={{ color: 'var(--accent)' }} />
          <span style={{ fontSize: '13px', fontWeight: 600 }}>AI Advisor</span>
        </div>
        <button 
          className="btn btn-ghost btn-icon" 
          onClick={() => dispatch({ type: 'TOGGLE_AI_ADVISOR' })}
          style={{ width: '24px', height: '24px' }}
        >
          <X size={14} />
        </button>
      </div>

      <div className="ai-drawer-body">
        {insights.length === 0 ? (
          <div style={{ 
            display: 'flex', 
            flexDirection: 'column', 
            alignItems: 'center', 
            justifyContent: 'center', 
            height: '100%',
            color: 'var(--text-muted)',
            gap: '8px',
            fontSize: '12px'
          }}>
            <Bot size={24} />
            <span>No warnings flagged in portfolio.</span>
          </div>
        ) : (
          insights.map(ins => (
            <div key={ins.id} style={{
              border: '1px solid var(--border)',
              borderRadius: '6px',
              padding: '12px',
              backgroundColor: 'var(--bg-elevated)',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  {getInsightIcon(ins.type)}
                  <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)' }}>
                    {ins.title}
                  </span>
                </div>
                {getPriorityBadge(ins.priority)}
              </div>
              
              <div style={{ fontSize: '11px', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                {ins.detail}
              </div>

              <div style={{ 
                marginTop: '4px',
                paddingTop: '8px',
                borderTop: '1px solid var(--border)',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px'
              }}>
                <div style={{
                  fontSize: '10px',
                  fontFamily: 'var(--font-mono)',
                  color: 'var(--accent)',
                  lineHeight: 1.3
                }}>
                  <span style={{ fontWeight: 600 }}>RECOMMENDED:</span> {ins.action}
                </div>
                <button
                  className={`btn ${ins.priority === 'Critical' ? 'btn-danger' : 'btn-primary'}`}
                  style={{ fontSize: '10.5px', padding: '4px 10px', width: '100%', justifyContent: 'center', fontWeight: 600 }}
                  onClick={() => setSelectedInsight(ins)}
                >
                  {ins.actionType === 'reassign_task' ? (ins.taskTitle ? `Reassign ${ins.taskTitle.length > 24 ? ins.taskTitle.substring(0, 22) + '...' : ins.taskTitle}` : 'Reassign & Mitigate') :
                   ins.actionType === 'offload_resource' ? 'Offload Workload' :
                   ins.actionType === 'expedite_escalation' ? 'Expedite Escalation' :
                   'Approve Recommendation'}
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="ai-drawer-footer">
        nexus_advisor_agent_v1.0
      </div>

      <AIActionModal
        isOpen={!!selectedInsight}
        onClose={() => setSelectedInsight(null)}
        insight={selectedInsight}
      />
    </div>
  );
}
