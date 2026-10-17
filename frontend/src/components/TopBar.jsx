import { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { useApp } from '../context/AppContext';
import { Search, Bell, Bot, HelpCircle, Sun, Moon, Sparkles, X, User, FolderKanban, CheckSquare, BookOpen, CornerDownLeft, Layers, ReceiptText } from 'lucide-react';
import WorkspaceSwitcher from './WorkspaceSwitcher';
import { Spotlight } from './ui/spotlight';

export default function TopBar() {

  const { state, rawState, dispatch } = useApp();
  const navigate = useNavigate();
  const {
  notifications,
  currentUser,
  projects = [],
  tasks = [],
  users = [],
  knowledgeBase = [],
  activeWorkspaceId
} = state;

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState({ projects: [], tasks: [], users: [], articles: [] });
  const [selectedIndex, setSelectedIndex] = useState(0);
  const searchInputRef = useRef(null);

  const activeWorkspace = useMemo(() => {
    const list = rawState?.workspaces || state?.workspaces || [];
    return list.find(w => w.id === activeWorkspaceId) || null;
  }, [rawState?.workspaces, state?.workspaces, activeWorkspaceId]);

  const hasUnread = notifications.some(n => !n.read);

  // Monitor keyboard shortcut (Ctrl+K or Cmd+K)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen(true);
      }
      if (e.key === 'Escape' && searchOpen) {
        e.preventDefault();
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [searchOpen]);

  // Focus search input when modal opens
  useEffect(() => {
    if (searchOpen) {
      setSelectedIndex(0);
      const timer = setTimeout(() => {
        if (searchInputRef.current) {
          searchInputRef.current.focus();
        }
      }, 60);
      return () => clearTimeout(timer);
    } else {
      setSearchQuery('');
      setSearchResults({ projects: [], tasks: [], users: [], articles: [] });
      setSelectedIndex(0);
    }
  }, [searchOpen]);

  // Handle live search matching with defensive null safety
  const handleSearchChange = (e) => {
    const rawVal = e.target.value;
    setSearchQuery(rawVal);
    const q = rawVal.trim().toLowerCase();
    setSelectedIndex(0);

    if (!q) {
      setSearchResults({ projects: [], tasks: [], users: [], articles: [] });
      return;
    }

    const matchedProjects = (projects || []).filter(p => {
      if (!p) return false;
      const name = String(p.name || '').toLowerCase();
      const code = String(p.code || '').toLowerCase();
      const client = String(p.clientName || '').toLowerCase();
      return name.includes(q) || code.includes(q) || client.includes(q);
    });

    const matchedTasks = (tasks || []).filter(t => {
      if (!t) return false;
      const title = String(t.title || '').toLowerCase();
      const desc = String(t.description || '').toLowerCase();
      const id = String(t.id || '').toLowerCase();
      return title.includes(q) || desc.includes(q) || id.includes(q);
    });

    const matchedUsers = (users || []).filter(u => {
      if (!u) return false;
      const name = String(u.name || '').toLowerCase();
      const role = String(u.role || '').toLowerCase();
      const dept = String(u.department || '').toLowerCase();
      const email = String(u.email || '').toLowerCase();
      const skillsMatch = Array.isArray(u.skills) && u.skills.some(s => String(s || '').toLowerCase().includes(q));
      return name.includes(q) || role.includes(q) || dept.includes(q) || email.includes(q) || skillsMatch;
    });

    const matchedArticles = (knowledgeBase || []).filter(kb => {
      if (!kb) return false;
      const title = String(kb.title || '').toLowerCase();
      const cat = String(kb.category || '').toLowerCase();
      const tagsMatch = Array.isArray(kb.tags) && kb.tags.some(tag => String(tag || '').toLowerCase().includes(q));
      return title.includes(q) || cat.includes(q) || tagsMatch;
    });

    setSearchResults({
      projects: matchedProjects,
      tasks: matchedTasks,
      users: matchedUsers,
      articles: matchedArticles
    });
  };

  // Flattened items for unified keyboard navigation
  const flatResults = useMemo(() => {
    const list = [];
    (searchResults.projects || []).forEach(p => {
      list.push({
        type: 'project',
        id: p.id,
        category: 'Projects',
        title: `${p.code} — ${p.name}`,
        subtitle: `Client: ${p.clientName || 'Deloitte Enterprise'}`,
        path: `/projects/${p.id}`,
        icon: FolderKanban
      });
    });
    (searchResults.tasks || []).forEach(t => {
      list.push({
        type: 'task',
        id: t.id,
        category: 'Tasks',
        title: t.title,
        subtitle: `${t.status} · Priority: ${t.priority || 'Normal'}`,
        path: `/tasks?taskId=${t.id}`,
        icon: CheckSquare
      });
    });
    (searchResults.users || []).forEach(u => {
      list.push({
        type: 'user',
        id: u.id,
        category: 'Team Members',
        title: u.name,
        subtitle: `${u.role} · ${u.department || 'Delivery Team'}`,
        path: `/resources`,
        icon: User
      });
    });
    (searchResults.articles || []).forEach(kb => {
      list.push({
        type: 'article',
        id: kb.id,
        category: 'Knowledge Base',
        title: kb.title,
        subtitle: `Category: ${(kb.category || 'General').toUpperCase()}`,
        path: `/knowledge-base`,
        icon: BookOpen
      });
    });
    return list;
  }, [searchResults]);

  const handleNavigateResult = (path) => {
    setSearchOpen(false);
    navigate(path);
  };

  const handleInputKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex(prev => (flatResults.length > 0 ? (prev + 1) % flatResults.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex(prev => (flatResults.length > 0 ? (prev - 1 + flatResults.length) % flatResults.length : 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (flatResults.length > 0 && flatResults[selectedIndex]) {
        handleNavigateResult(flatResults[selectedIndex].path);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setSearchOpen(false);
    }
  };

  // Check if there is an active meeting reminder starting soon
  const [statusDismissed, setStatusDismissed] = useState(false);

  // Real-time task visibility (replaces scheduled daily standup reminders)
  const blockedTasks = (tasks || []).filter(t => t.status === 'Blocked');
  const criticalBlockers = blockedTasks.filter(t => t.priority === 'Critical' || t.severity === 'Critical');
  const inProgressCount = (tasks || []).filter(t => t.status === 'In Progress').length;

  searchResults.projects.length + searchResults.tasks.length + searchResults.users.length + searchResults.articles.length;

  return (
    <>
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
            <button className="btn btn-primary" onClick={() => navigate('/expenses?new=1')} title="Raise a project expense" style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, padding: '5px 10px', whiteSpace: 'nowrap' }}>
              <ReceiptText size={14} /> Raise Expense
            </button>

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
    </header>

    {/* Workspace Search Modal Overlay with Aceternity Spotlight HUD rendered via Portal to escape header containing block */}
    {typeof document !== 'undefined' && createPortal(
      <AnimatePresence>
        {searchOpen && (
          <motion.div 
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'rgba(4, 6, 9, 0.78)',
              backdropFilter: 'blur(16px)',
              WebkitBackdropFilter: 'blur(16px)',
              zIndex: 999999,
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'flex-start',
              paddingTop: '80px',
              paddingLeft: '16px',
              paddingRight: '16px'
            }} 
            onClick={() => setSearchOpen(false)}
          >
            <motion.div 
              initial={{ scale: 0.96, opacity: 0, y: -14 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.96, opacity: 0, y: -14 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              style={{
                width: '100%',
                maxWidth: '680px',
                backgroundColor: 'var(--bg-surface)',
                border: '1px solid var(--border)',
                borderRadius: '14px',
                boxShadow: '0 25px 70px -10px rgba(0, 0, 0, 0.8), 0 0 0 1px rgba(255, 255, 255, 0.08), 0 0 35px rgba(134, 188, 37, 0.15)',
                display: 'flex',
                flexDirection: 'column',
                maxHeight: '82vh',
                overflow: 'hidden',
                position: 'relative'
              }} 
              onClick={(e) => e.stopPropagation()}
            >
              {/* Aceternity Spotlight Effect */}
              <Spotlight className="-top-40 left-0 md:left-20 md:-top-20" fill="var(--brand-primary)" />
              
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
                <Search size={18} style={{ color: 'var(--brand-primary)' }} />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={searchQuery}
                  onChange={handleSearchChange}
                  onKeyDown={handleInputKeyDown}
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
                {activeWorkspace && (
                  <span style={{
                    fontSize: '10.5px',
                    fontWeight: 600,
                    padding: '2px 8px',
                    borderRadius: '4px',
                    backgroundColor: 'rgba(134, 188, 37, 0.12)',
                    color: 'var(--brand-primary)',
                    border: '1px solid var(--brand-border)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    whiteSpace: 'nowrap'
                  }}>
                    <Layers size={10} />
                    {activeWorkspace.name}
                  </span>
                )}
                <button 
                  onClick={() => setSearchOpen(false)}
                  title="Close (Esc)"
                  style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex', alignItems: 'center', padding: '4px' }}
                >
                  <X size={18} />
                </button>
              </div>

              {/* Results Body */}
              <div style={{ flex: 1, overflowY: 'auto', padding: '16px 20px', position: 'relative', zIndex: 10 }}>
                {!searchQuery.trim() ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '16px', padding: '16px 8px' }}>
                    <div style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      Quick Navigation
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '10px' }}>
                      {[
                        { label: 'Projects', path: '/projects', icon: FolderKanban },
                        { label: 'Task Board', path: '/tasks', icon: CheckSquare },
                        { label: 'Daily Plan', path: '/daily-plan', icon: Sparkles },
                        { label: 'Knowledge Base', path: '/knowledge-base', icon: BookOpen },
                        { label: 'Team Roster', path: '/resources', icon: User },
                      ].map((item, idx) => {
                        const Icon = item.icon;
                        return (
                          <div
                            key={idx}
                            onClick={() => handleNavigateResult(item.path)}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '8px',
                              padding: '10px 12px',
                              borderRadius: '8px',
                              backgroundColor: 'var(--bg-elevated)',
                              border: '1px solid var(--border)',
                              cursor: 'pointer',
                              transition: 'all 0.15s ease'
                            }}
                            onMouseEnter={e => {
                              e.currentTarget.style.borderColor = 'var(--brand-border)';
                              e.currentTarget.style.backgroundColor = 'var(--bg-subtle)';
                            }}
                            onMouseLeave={e => {
                              e.currentTarget.style.borderColor = 'var(--border)';
                              e.currentTarget.style.backgroundColor = 'var(--bg-elevated)';
                            }}
                          >
                            <Icon size={14} style={{ color: 'var(--brand-primary)' }} />
                            <span style={{ fontSize: '12px', fontWeight: 500, color: 'var(--text-primary)' }}>{item.label}</span>
                          </div>
                        );
                      })}
                    </div>
                    <div style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '11.5px', marginTop: '12px' }}>
                      Tip: Type project names, tasks, or member skills. Use <span style={{ fontFamily: 'var(--font-mono)', padding: '2px 5px', border: '1px solid var(--border)', borderRadius: '4px', backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }}>↑</span> <span style={{ fontFamily: 'var(--font-mono)', padding: '2px 5px', border: '1px solid var(--border)', borderRadius: '4px', backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }}>↓</span> to navigate and <span style={{ fontFamily: 'var(--font-mono)', padding: '2px 5px', border: '1px solid var(--border)', borderRadius: '4px', backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }}>Enter</span> to select.
                    </div>
                  </div>
                ) : flatResults.length === 0 ? (
                  <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '40px 16px', fontSize: '13px' }}>
                    <Search size={24} style={{ margin: '0 auto 10px', opacity: 0.3 }} />
                    <div>No workspace items match "<strong>{searchQuery}</strong>"</div>
                    <div style={{ fontSize: '11px', marginTop: '6px', color: 'var(--text-subtle)' }}>Try searching for a project code (e.g. IND), a task keyword, or team member name.</div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                    {/* Render by Category */}
                    {['Projects', 'Tasks', 'Team Members', 'Knowledge Base'].map(category => {
                      const items = flatResults.filter(r => r.category === category);
                      if (items.length === 0) return null;

                      return (
                        <div key={category}>
                          <div style={{ fontSize: '10.5px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '8px' }}>
                            {category} ({items.length})
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                            {items.map(item => {
                              const globalIdx = flatResults.findIndex(r => r.id === item.id && r.type === item.type);
                              const isSelected = globalIdx === selectedIndex;
                              const IconComponent = item.icon;

                              return (
                                <div 
                                  key={`${item.type}-${item.id}`}
                                  onClick={() => handleNavigateResult(item.path)}
                                  onMouseEnter={() => setSelectedIndex(globalIdx)}
                                  style={{
                                    padding: '10px 14px',
                                    borderRadius: '8px',
                                    backgroundColor: isSelected ? 'rgba(134, 188, 37, 0.08)' : 'var(--bg-elevated)',
                                    border: isSelected ? '1px solid var(--brand-border)' : '1px solid var(--border)',
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                    cursor: 'pointer',
                                    transition: 'all 0.12s ease'
                                  }}
                                >
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
                                    <IconComponent size={15} style={{ color: isSelected ? 'var(--brand-primary)' : 'var(--text-secondary)', flexShrink: 0 }} />
                                    <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                                      <span style={{ fontSize: '13px', fontWeight: 600, color: isSelected ? 'var(--brand-primary)' : 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                        {item.title}
                                      </span>
                                      <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                                        {item.subtitle}
                                      </span>
                                    </div>
                                  </div>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                                    {isSelected && (
                                      <span style={{
                                        fontSize: '10px',
                                        fontWeight: 600,
                                        fontFamily: 'var(--font-mono)',
                                        color: 'var(--brand-primary)',
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '3px',
                                        backgroundColor: 'var(--bg-card)',
                                        padding: '2px 6px',
                                        borderRadius: '4px',
                                        border: '1px solid var(--brand-border)'
                                      }}>
                                        Select <CornerDownLeft size={10} />
                                      </span>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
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
                alignItems: 'center',
                fontSize: '11px',
                color: 'var(--text-muted)',
                position: 'relative',
                zIndex: 10
              }}>
                <div style={{ display: 'flex', gap: '14px', alignItems: 'center' }}>
                  <span><span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, color: 'var(--text-primary)' }}>↑↓</span> navigate</span>
                  <span><span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, color: 'var(--text-primary)' }}>⏎</span> open</span>
                  <span><span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600, color: 'var(--text-primary)' }}>Esc</span> close</span>
                </div>
                <span>Workspace Command Palette</span>
              </div>

            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>,
      document.body
    )}
    </>
  );
}
