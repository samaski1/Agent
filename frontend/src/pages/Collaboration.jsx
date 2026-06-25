import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { MessageSquare, Send, Calendar, User } from 'lucide-react';

export default function Collaboration() {
  const { state, dispatch } = useApp();
  const { activityFeed, currentUser, projects } = state;
  
  const [commentText, setCommentText] = useState('');
  const [selectedProject, setSelectedProject] = useState('All');

  const filteredFeed = activityFeed.filter(act => {
    if (selectedProject === 'All') return true;
    return act.projectId === selectedProject;
  });

  const handlePostComment = (e) => {
    e.preventDefault();
    if (!commentText.trim()) return;

    const newComment = {
      id: `act_${Date.now()}`,
      userId: currentUser?.id || 'u1',
      userName: currentUser?.name || 'Thrishin Anchan',
      action: 'posted comment',
      target: selectedProject !== 'All' ? projects.find(p => p.id === selectedProject)?.name || 'General' : 'General Board',
      detail: commentText,
      projectId: selectedProject !== 'All' ? selectedProject : 'p1',
      timestamp: new Date().toISOString()
    };

    dispatch({
      type: 'ADD_ACTIVITY',
      payload: newComment
    });

    dispatch({
      type: 'ADD_AUDIT_LOG',
      payload: {
        actionType: 'POST_COMMENT',
        entity: 'Activity Feed',
        detail: `Posted comment on: ${newComment.target}.`,
        ipAddress: '192.168.10.12'
      }
    });

    setCommentText('');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div>
        <h1 style={{ fontSize: '18px', fontWeight: 600, letterSpacing: '-0.02em' }}>Collaboration Board</h1>
        <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>Real-time team updates, discussions, and audit logs.</p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '2fr 1.2fr', gap: '20px' }}>
        
        {/* Left Side: Activity list */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ fontSize: '13px', fontWeight: 600 }}>Feed Audit Trails</h2>
            <select 
              className="form-select"
              style={{ padding: '4px 8px', fontSize: '11px' }}
              value={selectedProject}
              onChange={(e) => setSelectedProject(e.target.value)}
            >
              <option value="All">All Contexts</option>
              {projects.map(p => (
                <option key={p.id} value={p.id}>{p.code}</option>
              ))}
            </select>
          </div>

          <div style={{
            border: '1px solid var(--border)',
            borderRadius: '8px',
            backgroundColor: 'var(--bg-surface)',
            padding: '16px',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px'
          }}>
            {filteredFeed.map((act) => (
              <div key={act.id} style={{
                display: 'flex',
                gap: '12px',
                borderBottom: '1px solid var(--border)',
                paddingBottom: '12px'
              }}>
                <div className="avatar">
                  {act.userName.split(' ').map(n => n[0]).join('')}
                </div>
                <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                    <strong style={{ color: 'var(--text-primary)' }}>{act.userName}</strong> {act.action} <span style={{ color: 'var(--text-primary)', fontWeight: 500 }}>{act.target}</span>
                  </div>
                  <div style={{ 
                    fontSize: '11px', 
                    color: 'var(--text-muted)',
                    backgroundColor: 'var(--bg-page)',
                    border: '1px solid var(--border)',
                    padding: '8px 12px',
                    borderRadius: '6px',
                    marginTop: '4px',
                    lineHeight: 1.4
                  }}>
                    {act.detail}
                  </div>
                  <span style={{ fontSize: '9px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px', marginTop: '4px' }}>
                    <Calendar size={10} /> {new Date(act.timestamp).toLocaleString()}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right Side: Post Comment */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <h2 style={{ fontSize: '13px', fontWeight: 600 }}>Post Announcement</h2>
          <div className="card">
            <form onSubmit={handlePostComment} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Scope Project</label>
                <select 
                  className="form-select"
                  value={selectedProject}
                  onChange={(e) => setSelectedProject(e.target.value)}
                >
                  <option value="All">General Board</option>
                  {projects.map(p => (
                    <option key={p.id} value={p.id}>{p.code} — {p.name}</option>
                  ))}
                </select>
              </div>

              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Comment</label>
                <textarea 
                  className="form-textarea"
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="Type updates or announcements..."
                  required
                />
              </div>

              <button type="submit" className="btn btn-primary" style={{ display: 'flex', alignSelf: 'flex-end' }}>
                <Send size={12} /> Post Update
              </button>
            </form>
          </div>
        </div>

      </div>
    </div>
  );
}
