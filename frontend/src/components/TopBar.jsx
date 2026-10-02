import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { Search, Bell, Bot, HelpCircle, Sun, Moon, Sparkles, Video, X, FileText, User, FolderKanban, CheckSquare, BookOpen, UserCheck } from 'lucide-react';
import { useToast } from './Toast';
import WorkspaceSwitcher from './WorkspaceSwitcher';

export default function TopBar() {
  const { showToast } = useToast();
  const { state, dispatch } = useApp();
  const navigate = useNavigate();
  const { notifications, currentUser, meetings = [], integrations = { teamsConnected: false, outlookConnected: false }, projects = [], tasks = [], users = [], knowledgeBase = [] } = state;

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState({ projects: [], tasks: [], users: [], articles: [] });
  const searchInputRef = useRef(null);

  const hasUnread = notifications.some(n => !n.read);

  // Monitor keyboard shortcut (Ctrl+K or Cmd+K)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
      if (e.key === 'Escape') {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Focus search input when modal opens
  useEffect(() => {
    if (searchOpen && searchInputRef.current) {
      setTimeout(() => {
        searchInputRef.current.focus();
      }, 50);
    } else {
      setSearchQuery('');
      setSearchResults({ projects: [], tasks: [], users: [], articles: [] });
    }
  }, [searchOpen]);

  // Handle live search matching
  const handleSearchChange = (e) => {
    const q = e.target.value.toLowerCase();
    setSearchQuery(e.target.value);

    if (!q.trim()) {
      setSearchResults({ projects: [], tasks: [], users: [], articles: [] });
      return;
    }

    const matchedProjects = projects.filter(p => 
      p.name.toLowerCase().includes(q) || 
      p.code.toLowerCase().includes(q) ||
      (p.clientName && p.clientName.toLowerCase().includes(q))
    );

    const matchedTasks = tasks.filter(t => 
      t.title.toLowerCase().includes(q) || 
      (t.description && t.description.toLowerCase().includes(q))
    );

    const matchedUsers = users.filter(u => 
      u.name.toLowerCase().includes(q) || 
      u.role.toLowerCase().includes(q) || 
      u.department.toLowerCase().includes(q) ||
      (u.skills && u.skills.some(s => s.toLowerCase().includes(q)))
    );

    const matchedArticles = knowledgeBase.filter(kb => 
      kb.title.toLowerCase().includes(q) || 
      (kb.tags && kb.tags.some(tag => tag.toLowerCase().includes(q)))
    );

    setSearchResults({
      projects: matchedProjects,
      tasks: matchedTasks,
      users: matchedUsers,
      articles: matchedArticles
    });
  };

  const handleNavigateResult = (path) => {
    setSearchOpen(false);
    navigate(path);
  };

  // Check if there is an active meeting reminder starting soon
  const [statusDismissed, setStatusDismissed] = useState(false);

  // Real-time task visibility (replaces scheduled daily standup reminders)
  const blockedTasks = (tasks || []).filter(t => t.status === 'Blocked');
  const criticalBlockers = blockedTasks.filter(t => t.priority === 'Critical' || t.severity === 'Critical');
  const inProgressCount = (tasks || []).filter(t => t.status === 'In Progress').length;

  const totalResultsCount = searchResults.projects.length + searchResults.tasks.length + searchResults.users.length + searchResults.articles.length;

  return (
    <div className="topbar" style={{ height: '52px' }}>
      <div style={{ display: 'flex', alignItems: 'center', flex: 1 }}>
        <div 
          className="topbar-search-wrapper" 
          onClick={() => setSearchOpen(true)} 
          style={{ width: '240px', cursor: 'pointer' }}
        >
          <Search size={16} className="text-secondary" />
          <input 
            type="text" 
            placeholder="Search workspace..." 
            className="topbar-search-input"
            style={{ cursor: 'pointer' }}
            readOnly
          />
          <span className="shortcut-badge">⌘K</span>
        </div>

        {/* Real-Time Async Status Visibility HUD (Standup Elimination Applied) */}
        {!statusDismissed && (blockedTasks.length > 0 || inProgressCount > 0) && (
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            backgroundColor: criticalBlockers.length > 0 ? 'rgba(239, 68, 68, 0.10)' : 'rgba(59, 130, 246, 0.10)',
            border: `1px solid ${criticalBlockers.length > 0 ? 'rgba(239, 68, 68, 0.3)' : 'rgba(59, 130, 246, 0.25)'}`,
            borderRadius: '4px',
            padding: '4px 10px',
            fontSize: '11px',
            marginLeft: '16px',
            maxWidth: '430px',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap'
          }}>
            <span style={{ 
              width: '6px', 
              height: '6px', 
              backgroundColor: criticalBlockers.length > 0 ? '#ef4444' : '#3b82f6', 
              borderRadius: '50%',
              display: 'inline-block',
              boxShadow: criticalBlockers.length > 0 ? '0 0 6px #ef4444' : 'none'
            }} />
            <span style={{ color: 'var(--text-secondary)' }}>
              <strong style={{ color: criticalBlockers.length > 0 ? '#ef4444' : 'var(--text-primary)' }}>Live Pulse:</strong>{' '}
              {criticalBlockers.length > 0 
                ? `${criticalBlockers.length} critical blocker${criticalBlockers.length > 1 ? 's' : ''} surfaced · ${inProgressCount} in flight`
                : `${blockedTasks.length} blocker(s) surfaced directly · ${inProgressCount} in flight`}
            </span>
            <div style={{ display: 'flex', gap: '6px', marginLeft: '6px' }}>
              <button 
                onClick={() => navigate('/tasks')}
                className="btn btn-primary"
                style={{ padding: '1px 8px', fontSize: '9px', display: 'flex', alignItems: 'center', gap: '3px', whiteSpace: 'nowrap' }}
              >
                View Tasks →
              </button>
              <button 
                onClick={() => setStatusDismissed(true)}
                className="btn btn-ghost"
                style={{ padding: '1px 6px', fontSize: '9px', color: 'var(--text-muted)' }}
              >
                Dismiss
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="topbar-actions">
        {currentUser && (
          <>
            <WorkspaceSwitcher />

            <button 
              className="btn btn-ghost" 
              onClick={() => navigate('/daily-plan')}
              title="My Smart Daily Plan"
              style={{ 
                display: 'flex', 
                alignItems: 'center', 
                gap: '6px',
                fontSize: '11px', 
                padding: '4px 10px',
                border: '1px solid var(--border)',
                borderRadius: '4px',
                backgroundColor: 'var(--bg-elevated)',
                color: 'var(--text-primary)',
                marginRight: '8px'
              }}
            >
              <Sparkles size={15} style={{ color: 'var(--accent)', marginRight: '2px' }} />
              <span>Daily Plan</span>
            </button>
          </>
        )}
        <button 
          className="btn btn-ghost btn-icon" 
          onClick={() => navigate('/notifications')}
          title="Notifications"
          style={{ position: 'relative' }}
        >
          <Bell size={18} />
          {hasUnread && (
            <span style={{
              position: 'absolute',
              top: '7px',
              right: '7px',
              width: '6px',
              height: '6px',
              backgroundColor: 'var(--danger)',
              borderRadius: '50%'
            }} />
          )}
        </button>

        <button 
          className="btn btn-ghost btn-icon" 
          onClick={() => dispatch({ type: 'TOGGLE_AI_ADVISOR' })}
          title="Toggle AI Advisor Drawer"
        >
          <Bot size={18} />
        </button>

        <button 
          className="btn btn-ghost btn-icon" 
          onClick={() => navigate('/settings')}
          title="Help"
        >
          <HelpCircle size={18} />
        </button>

        <button 
          className="btn btn-ghost btn-icon" 
          onClick={() => dispatch({ type: 'TOGGLE_THEME' })}
          title={`Switch to ${state.theme === 'light' ? 'dark' : 'light'} mode`}
        >
          {state.theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}
        </button>

        <div style={{ 
          height: '16px', 
          width: '1px', 
          backgroundColor: 'var(--border)',
          margin: '0 4px'
        }} />

        {currentUser && (
          <div 
            onClick={() => navigate('/settings')}
            title={`Logged in as ${currentUser.name} (${currentUser.role})`}
            style={{ 
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '3px 10px 3px 4px',
              borderRadius: '20px',
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border)',
              cursor: 'pointer',
              marginLeft: '4px',
              transition: 'all 0.15s ease'
            }}
          >
            {currentUser.avatar_url ? (
              <img 
                src={currentUser.avatar_url} 
                alt={currentUser.name} 
                style={{ width: '24px', height: '24px', borderRadius: '50%', objectFit: 'cover' }} 
              />
            ) : (
              <div style={{
                width: '24px',
                height: '24px',
                borderRadius: '50%',
                backgroundColor: 'var(--accent)',
                color: '#000000',
                fontWeight: 700,
                fontSize: '11px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}>
                {currentUser.avatar || currentUser.name.charAt(0)}
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.1 }}>
              <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--text-primary)' }}>
                {currentUser.name}
              </span>
              <span style={{ 
                fontSize: '10px', 
                fontWeight: 600, 
                color: currentUser.role === 'PMO' ? '#00d4ff' : currentUser.role === 'Manager' ? '#a78bfa' : currentUser.role === 'Leadership' ? '#f472b6' : '#86bc25' 
              }}>
                {currentUser.role}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Workspace Search Modal Overlay */}
      {searchOpen && (
        <div style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(5, 7, 12, 0.75)',
          backdropFilter: 'blur(8px)',
          zIndex: 9999,
          display: 'flex',
          justifyContent: 'center',
          paddingTop: '80px'
        }} onClick={() => setSearchOpen(false)}>
          
          <div style={{
            width: '100%',
            maxWidth: '640px',
            backgroundColor: '#0d1117',
            border: '1px solid #30363d',
            borderRadius: '12px',
            boxShadow: '0 20px 50px rgba(0,0,0,0.6)',
            display: 'flex',
            flexDirection: 'column',
            maxHeight: '80vh',
            overflow: 'hidden'
          }} onClick={(e) => e.stopPropagation()}>
            
            {/* Search Input Box */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              padding: '16px 20px',
              borderBottom: '1px solid #30363d',
              gap: '12px'
            }}>
              <Search size={18} style={{ color: '#8b949e' }} />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={handleSearchChange}
                placeholder="Search projects, tasks, team members, knowledge articles..."
                style={{
                  flex: 1,
                  background: 'transparent',
                  border: 'none',
                  color: '#f0f6fc',
                  fontSize: '14px',
                  outline: 'none',
                  fontFamily: 'inherit'
                }}
              />
              <button 
                onClick={() => setSearchOpen(false)}
                style={{ background: 'transparent', border: 'none', color: '#8b949e', cursor: 'pointer', display: 'flex' }}
              >
                <X size={16} />
              </button>
            </div>

            {/* Results Body */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '16px 20px' }}>
              {!searchQuery.trim() ? (
                <div style={{ textAlign: 'center', color: '#8b949e', padding: '40px 0', fontSize: '13px' }}>
                  Type to search workspace data. Shortcut: press <span style={{ fontFamily: 'var(--font-mono)', padding: '2px 6px', border: '1px solid #30363d', borderRadius: '4px', fontSize: '11px', backgroundColor: '#161b22' }}>Esc</span> to close.
                </div>
              ) : totalResultsCount === 0 ? (
                <div style={{ textAlign: 'center', color: '#8b949e', padding: '40px 0', fontSize: '13px' }}>
                  No workspace items match "<strong>{searchQuery}</strong>"
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                  
                  {/* Category: Projects */}
                  {searchResults.projects.length > 0 && (
                    <div>
                      <div style={{ fontSize: '10.5px', fontWeight: 700, color: '#8b949e', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '8px' }}>
                        Projects ({searchResults.projects.length})
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        {searchResults.projects.map(p => (
                          <div 
                            key={p.id}
                            onClick={() => handleNavigateResult(`/projects/${p.id}`)}
                            style={{
                              padding: '10px 14px', borderRadius: '6px', backgroundColor: '#161b22', border: '1px solid #30363d',
                              display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', transition: 'all 0.15s'
                            }}
                            onMouseEnter={e => e.currentTarget.style.borderColor = 'var(--accent-cyan)'}
                            onMouseLeave={e => e.currentTarget.style.borderColor = '#30363d'}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                              <FolderKanban size={14} style={{ color: '#00d4ff' }} />
                              <span style={{ fontSize: '13px', fontWeight: 600, color: '#f0f6fc' }}>{p.code} — {p.name}</span>
                            </div>
                            <span style={{ fontSize: '11px', color: '#8b949e' }}>Client: {p.clientName || 'N/A'}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Category: Tasks */}
                  {searchResults.tasks.length > 0 && (
                    <div>
                      <div style={{ fontSize: '10.5px', fontWeight: 700, color: '#8b949e', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '8px' }}>
                        Tasks ({searchResults.tasks.length})
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        {searchResults.tasks.map(t => (
                          <div 
                            key={t.id}
                            onClick={() => handleNavigateResult(`/tasks`)}
                            style={{
                              padding: '10px 14px', borderRadius: '6px', backgroundColor: '#161b22', border: '1px solid #30363d',
                              display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', transition: 'all 0.15s'
                            }}
                            onMouseEnter={e => e.currentTarget.style.borderColor = 'var(--accent-cyan)'}
                            onMouseLeave={e => e.currentTarget.style.borderColor = '#30363d'}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
                              <CheckSquare size={14} style={{ color: '#7c3aed', flexShrink: 0 }} />
                              <span style={{ fontSize: '13px', fontWeight: 500, color: '#f0f6fc', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {t.title}
                              </span>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexShrink: 0 }}>
                              <span style={{ fontSize: '11px', color: '#8b949e' }}>{t.status}</span>
                              <span style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', padding: '1px 5px', backgroundColor: '#21262d', borderRadius: '3px', color: '#8b949e' }}>
                                {t.priority}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Category: Resources */}
                  {searchResults.users.length > 0 && (
                    <div>
                      <div style={{ fontSize: '10.5px', fontWeight: 700, color: '#8b949e', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '8px' }}>
                        Team Roster ({searchResults.users.length})
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        {searchResults.users.map(u => (
                          <div 
                            key={u.id}
                            onClick={() => handleNavigateResult(`/resources`)}
                            style={{
                              padding: '10px 14px', borderRadius: '6px', backgroundColor: '#161b22', border: '1px solid #30363d',
                              display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', transition: 'all 0.15s'
                            }}
                            onMouseEnter={e => e.currentTarget.style.borderColor = 'var(--accent-cyan)'}
                            onMouseLeave={e => e.currentTarget.style.borderColor = '#30363d'}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                              <User size={14} style={{ color: '#e040fb' }} />
                              <span style={{ fontSize: '13px', fontWeight: 600, color: '#f0f6fc' }}>{u.name}</span>
                            </div>
                            <span style={{ fontSize: '11px', color: '#8b949e' }}>{u.role} · {u.department}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Category: Knowledge Articles */}
                  {searchResults.articles.length > 0 && (
                    <div>
                      <div style={{ fontSize: '10.5px', fontWeight: 700, color: '#8b949e', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '8px' }}>
                        Knowledge Base ({searchResults.articles.length})
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        {searchResults.articles.map(kb => (
                          <div 
                            key={kb.id}
                            onClick={() => handleNavigateResult(`/knowledge-base`)}
                            style={{
                              padding: '10px 14px', borderRadius: '6px', backgroundColor: '#161b22', border: '1px solid #30363d',
                              display: 'flex', justifyContent: 'space-between', cursor: 'pointer', transition: 'all 0.15s'
                            }}
                            onMouseEnter={e => e.currentTarget.style.borderColor = 'var(--accent-cyan)'}
                            onMouseLeave={e => e.currentTarget.style.borderColor = '#30363d'}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                              <BookOpen size={14} style={{ color: '#58a6ff' }} />
                              <span style={{ fontSize: '13px', fontWeight: 500, color: '#f0f6fc' }}>{kb.title}</span>
                            </div>
                            <span style={{ fontSize: '11px', color: '#8b949e', textTransform: 'uppercase', fontFamily: 'var(--font-mono)' }}>{kb.category}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                </div>
              )}
            </div>

            {/* Footer hints */}
            <div style={{
              padding: '12px 20px',
              borderTop: '1px solid #30363d',
              backgroundColor: '#161b22',
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: '11px',
              color: '#8b949e'
            }}>
              <span>Press <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>⏎</span> to select</span>
              <span>Use <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>⌘K</span> anywhere to search</span>
            </div>

          </div>
        </div>
      )}
    </div>
  );
}
