import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { useApp } from '../context/AppContext';
import { Search, Bell, Bot, HelpCircle, Sun, Moon, Sparkles, Video, X, FileText, User, FolderKanban, CheckSquare, BookOpen, UserCheck } from 'lucide-react';
import { useToast } from './Toast';
import WorkspaceSwitcher from './WorkspaceSwitcher';
import { Spotlight } from './ui/spotlight';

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
    <header className="topbar backdrop-blur-md bg-zinc-950/70 border-b border-zinc-800/80 transition-all duration-200" style={{ height: '52px' }}>
      <div style={{ display: 'flex', alignItems: 'center', flex: 1, minWidth: 0 }}>
        <div 
          className="topbar-search-wrapper group hover:border-zinc-700 transition-all duration-200" 
          onClick={() => setSearchOpen(true)} 
          style={{ width: '240px', cursor: 'pointer' }}
        >
          <Search size={15} className="text-zinc-400 group-hover:text-zinc-200 transition-colors" />
          <input 
            type="text" 
            placeholder="Search workspace..." 
            className="topbar-search-input"
            style={{ cursor: 'pointer' }}
            readOnly
          />
          <span className="shortcut-badge font-mono text-[10px] border border-zinc-800 bg-zinc-900 text-zinc-400">⌘K</span>
        </div>

        {/* Real-Time Async Status Visibility HUD */}
        {!statusDismissed && (blockedTasks.length > 0 || inProgressCount > 0) && (
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            backgroundColor: 'var(--bg-elevated)',
            border: '1px solid var(--border)',
            borderRadius: '9999px',
            padding: '4px 12px',
            fontSize: '11px',
            marginLeft: '16px',
            maxWidth: '460px',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
            boxShadow: '0 2px 8px rgba(0,0,0,0.2)'
          }}>
            <span className="relative flex h-2 w-2">
              <span className={`animate-ping absolute inline-flex h-full w-full rounded-full ${criticalBlockers.length > 0 ? 'bg-rose-500' : 'bg-emerald-500'} opacity-75`} />
              <span className={`relative inline-flex rounded-full h-2 w-2 ${criticalBlockers.length > 0 ? 'bg-rose-500' : 'bg-emerald-500'}`} />
            </span>
            <span style={{ color: 'var(--text-secondary)' }}>
              <strong style={{ color: 'var(--text-primary)' }}>Live Pulse:</strong>{' '}
              {criticalBlockers.length > 0 
                ? `${criticalBlockers.length} critical blocker${criticalBlockers.length > 1 ? 's' : ''} surfaced · ${inProgressCount} in flight`
                : `${blockedTasks.length} blocker(s) surfaced directly · ${inProgressCount} in flight`}
            </span>
            <div style={{ display: 'flex', gap: '6px', marginLeft: '6px' }}>
              <button 
                onClick={() => navigate('/tasks')}
                className="btn btn-primary"
                style={{ padding: '2px 8px', fontSize: '10px', display: 'flex', alignItems: 'center', gap: '3px', whiteSpace: 'nowrap', borderRadius: '9999px' }}
              >
                View Tasks →
              </button>
              <button 
                onClick={() => setStatusDismissed(true)}
                className="btn btn-ghost"
                style={{ padding: '2px 6px', fontSize: '10px', color: 'var(--text-muted)' }}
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
              className="btn hover:border-zinc-700 transition-all duration-200" 
              onClick={() => navigate('/daily-plan')}
              title="My Smart Daily Plan"
              style={{ 
                display: 'flex', 
                alignItems: 'center', 
                gap: '6px',
                fontSize: '12px', 
                fontWeight: 500,
                padding: '5px 12px',
                border: '1px solid var(--border)',
                borderRadius: '6px',
                backgroundColor: 'var(--bg-elevated)',
                color: 'var(--text-primary)',
                marginRight: '6px'
              }}
            >
              <Sparkles size={14} style={{ color: 'var(--brand-primary)' }} />
              <span>Daily Plan</span>
            </button>
          </>
        )}
        <button 
          className="btn btn-ghost btn-icon hover:bg-[var(--bg-subtle)] transition-colors" 
          onClick={() => navigate('/notifications')}
          title="Notifications"
          style={{ position: 'relative' }}
        >
          <Bell size={17} />
          {hasUnread && (
            <span style={{
              position: 'absolute',
              top: '6px',
              right: '6px',
              width: '6px',
              height: '6px',
              backgroundColor: 'var(--brand-primary)',
              borderRadius: '50%',
              boxShadow: '0 0 6px var(--brand-primary)'
            }} />
          )}
        </button>

        <button 
          className="btn btn-ghost btn-icon hover:bg-[var(--bg-subtle)] transition-colors" 
          onClick={() => dispatch({ type: 'TOGGLE_AI_ADVISOR' })}
          title="Toggle AI Advisor Drawer"
        >
          <Bot size={18} style={{ color: 'var(--ai-accent)' }} />
        </button>

        <button 
          className="btn btn-ghost btn-icon hover:bg-[var(--bg-subtle)] transition-colors" 
          onClick={() => navigate('/settings')}
          title="Help"
        >
          <HelpCircle size={18} />
        </button>

        <button 
          className="btn btn-ghost btn-icon hover:bg-[var(--bg-subtle)] transition-colors" 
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
            className="hover:border-[var(--border-hover)] transition-colors"
            style={{ 
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '3px 8px',
              borderRadius: '6px',
              cursor: 'pointer',
              border: '1px solid transparent'
            }}
          >
            {currentUser.avatar_url ? (
              <img 
                src={currentUser.avatar_url} 
                alt={currentUser.name} 
                style={{ width: '22px', height: '22px', borderRadius: '4px', objectFit: 'cover', border: '1px solid var(--border)' }} 
              />
            ) : (
              <div style={{
                width: '22px',
                height: '22px',
                borderRadius: '4px',
                backgroundColor: 'var(--bg-subtle)',
                color: 'var(--text-primary)',
                fontWeight: 600,
                fontSize: '11px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: '1px solid var(--border)'
              }}>
                {currentUser.avatar || currentUser.name.charAt(0)}
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.1 }}>
              <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)' }}>
                {currentUser.name}
              </span>
              <span style={{ 
                fontSize: '10px', 
                fontWeight: 500, 
                color: 'var(--text-muted)'
              }}>
                {currentUser.role}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Workspace Search Modal Overlay with Aceternity Spotlight HUD */}
      <AnimatePresence>
        {searchOpen && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'rgba(0, 0, 0, 0.8)',
              backdropFilter: 'blur(16px)',
              WebkitBackdropFilter: 'blur(16px)',
              zIndex: 9999,
              display: 'flex',
              justifyContent: 'center',
              paddingTop: '80px'
            }} 
            onClick={() => setSearchOpen(false)}
          >
            <motion.div 
              initial={{ scale: 0.96, opacity: 0, y: -10 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.96, opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
              style={{
                width: '100%',
                maxWidth: '640px',
                backgroundColor: 'rgba(12, 16, 26, 0.96)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '16px',
                boxShadow: '0 24px 60px rgba(0, 0, 0, 0.75), 0 0 30px rgba(134, 188, 37, 0.1)',
                display: 'flex',
                flexDirection: 'column',
                maxHeight: '80vh',
                overflow: 'hidden',
                position: 'relative',
                backdropFilter: 'blur(28px)',
                WebkitBackdropFilter: 'blur(28px)'
              }} 
              onClick={(e) => e.stopPropagation()}
            >
              {/* Aceternity Spotlight Effect in Deloitte Green */}
              <Spotlight className="-top-40 left-0 md:left-20 md:-top-20" fill="#86bc25" />
              
              {/* Search Input Box */}
              <div style={{
                display: 'flex',
                alignItems: 'center',
                padding: '16px 20px',
                borderBottom: '1px solid var(--border)',
                gap: '12px',
                backgroundColor: 'var(--bg-elevated)',
                position: 'relative',
                zIndex: 10
              }}>
                <Search size={18} style={{ color: 'var(--text-muted)' }} />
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
                    color: 'var(--text-primary)',
                    fontSize: '14px',
                    outline: 'none',
                    fontFamily: 'inherit'
                  }}
                />
                <button 
                  onClick={() => setSearchOpen(false)}
                  style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex' }}
                >
                  <X size={18} />
                </button>
              </div>

              {/* Results Body */}
              <div style={{ flex: 1, overflowY: 'auto', padding: '16px 20px', position: 'relative', zIndex: 10 }}>
                {!searchQuery.trim() ? (
                  <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '40px 0', fontSize: '13px' }}>
                    Type to search workspace data. Shortcut: press <span style={{ fontFamily: 'var(--font-mono)', padding: '2px 6px', border: '1px solid var(--border)', borderRadius: '4px', fontSize: '11px', backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }}>Esc</span> to close.
                  </div>
                ) : totalResultsCount === 0 ? (
                  <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '40px 0', fontSize: '13px' }}>
                    No workspace items match "<strong>{searchQuery}</strong>"
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                    
                    {/* Category: Projects */}
                    {searchResults.projects.length > 0 && (
                      <div>
                        <div style={{ fontSize: '10.5px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '8px' }}>
                          Projects ({searchResults.projects.length})
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                          {searchResults.projects.map(p => (
                            <div 
                              key={p.id}
                              onClick={() => handleNavigateResult(`/projects/${p.id}`)}
                              style={{
                                padding: '10px 14px', borderRadius: '6px', backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)',
                                display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', transition: 'all 0.15s'
                              }}
                              onMouseEnter={e => e.currentTarget.style.borderColor = 'var(--border-hover)'}
                              onMouseLeave={e => e.currentTarget.style.borderColor = 'var(--border)'}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <FolderKanban size={14} style={{ color: 'var(--text-primary)' }} />
                                <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>{p.code} — {p.name}</span>
                              </div>
                              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Client: {p.clientName || 'N/A'}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Category: Tasks */}
                    {searchResults.tasks.length > 0 && (
                      <div>
                        <div style={{ fontSize: '10.5px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '8px' }}>
                          Tasks ({searchResults.tasks.length})
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                          {searchResults.tasks.map(t => (
                            <div 
                              key={t.id}
                              onClick={() => handleNavigateResult(`/tasks`)}
                              style={{
                                padding: '10px 14px', borderRadius: '6px', backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)',
                                display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', transition: 'all 0.15s'
                              }}
                              onMouseEnter={e => e.currentTarget.style.borderColor = 'var(--border-hover)'}
                              onMouseLeave={e => e.currentTarget.style.borderColor = 'var(--border)'}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
                                <CheckSquare size={14} style={{ color: 'var(--text-primary)', flexShrink: 0 }} />
                                <span style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                  {t.title}
                                </span>
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexShrink: 0 }}>
                                <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{t.status}</span>
                                <span style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', padding: '1px 5px', backgroundColor: 'var(--bg-subtle)', borderRadius: '3px', color: 'var(--text-muted)' }}>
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
                        <div style={{ fontSize: '10.5px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '8px' }}>
                          Team Roster ({searchResults.users.length})
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                          {searchResults.users.map(u => (
                            <div 
                              key={u.id}
                              onClick={() => handleNavigateResult(`/resources`)}
                              style={{
                                padding: '10px 14px', borderRadius: '6px', backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)',
                                display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', transition: 'all 0.15s'
                              }}
                              onMouseEnter={e => e.currentTarget.style.borderColor = 'var(--border-hover)'}
                              onMouseLeave={e => e.currentTarget.style.borderColor = 'var(--border)'}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <User size={14} style={{ color: 'var(--text-primary)' }} />
                                <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)' }}>{u.name}</span>
                              </div>
                              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{u.role} · {u.department}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Category: Knowledge Articles */}
                    {searchResults.articles.length > 0 && (
                      <div>
                        <div style={{ fontSize: '10.5px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '8px' }}>
                          Knowledge Base ({searchResults.articles.length})
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                          {searchResults.articles.map(kb => (
                            <div 
                              key={kb.id}
                              onClick={() => handleNavigateResult(`/knowledge-base`)}
                              style={{
                                padding: '10px 14px', borderRadius: '6px', backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)',
                                display: 'flex', justifyContent: 'space-between', cursor: 'pointer', transition: 'all 0.15s'
                              }}
                              onMouseEnter={e => e.currentTarget.style.borderColor = 'var(--border-hover)'}
                              onMouseLeave={e => e.currentTarget.style.borderColor = 'var(--border)'}
                            >
                              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <BookOpen size={14} style={{ color: 'var(--text-primary)' }} />
                                <span style={{ fontSize: '13px', fontWeight: 500, color: 'var(--text-primary)' }}>{kb.title}</span>
                              </div>
                              <span style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontFamily: 'var(--font-mono)' }}>{kb.category}</span>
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
                borderTop: '1px solid var(--border)',
                backgroundColor: 'var(--bg-elevated)',
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: '11px',
                color: 'var(--text-muted)',
                position: 'relative',
                zIndex: 10
              }}>
                <span>Press <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, color: 'var(--text-primary)' }}>⏎</span> to select</span>
                <span>Use <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, color: 'var(--text-primary)' }}>⌘K</span> anywhere to search</span>
              </div>

            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
