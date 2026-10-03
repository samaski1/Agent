import React, { useState } from 'react';
import { NavLink, useNavigate, Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { useApp } from '../context/AppContext';
import { 
  Cpu, LayoutDashboard, FolderKanban, CheckSquare, Users, 
  MessageSquare, GitMerge, ShieldAlert, AlertOctagon, Bell, 
  DollarSign, FileSpreadsheet, Database, BookOpen, Sparkles, 
  Settings, LogOut, ChevronLeft, ChevronRight, Bot, Calendar,
  BarChart3, Presentation, Eye, UserCheck, Building2
} from 'lucide-react';

export default function Sidebar() {
  const { state, dispatch } = useApp();
  const navigate = useNavigate();
  const { currentUser, sidebarCollapsed, notifications, escalations } = state;
  const [hoveredLink, setHoveredLink] = useState(null);
  const [tooltipTop, setTooltipTop] = useState(0);

  if (!currentUser) return null;

  const unreadNotificationsCount = notifications.filter(n => !n.read).length;
  const openEscalationsCount = escalations.filter(e => e.status === 'Open').length;

  const handleLogout = () => {
    dispatch({ type: 'LOGOUT' });
    navigate('/login');
  };

  const isLinkAllowed = (path, role) => {
    if (path === '/workspaces' || path.startsWith('/workspaces')) {
      return true; // Workspaces is accessible for all authenticated roles
    }
    if (role === 'Team Member') {
      const blocked = ['/resources', '/dependencies', '/risks', '/escalations', '/budget', '/reports', '/audit-log', '/analytics', '/board-deck'];
      return !blocked.includes(path);
    }
    if (role === 'Manager') {
      const blocked = ['/budget'];
      return !blocked.includes(path);
    }
    if (role === 'Leadership') {
      const blocked = ['/tasks', '/dependencies'];
      return !blocked.includes(path);
    }
    return true; // PMO has full access
  };

  const navSections = [
    {
      title: 'Core',
      links: [
        { path: '/', label: 'Overview', icon: LayoutDashboard, badge: null, shortcut: 'D' },
        { path: '/workspaces', label: 'Workspaces', icon: Building2, badge: null, shortcut: 'W' },
        { path: '/projects', label: 'Projects', icon: FolderKanban, badge: null, shortcut: 'P' },
        { path: '/tasks', label: 'Tasks & Sprints', icon: CheckSquare, badge: null, shortcut: 'T' },
        { path: '/calendar', label: 'Calendar', icon: Calendar, badge: null },
        { path: '/collaboration', label: 'Chat & Collab', icon: MessageSquare, badge: null, shortcut: 'C' },
        { path: '/agent', label: 'PMO Copilot', icon: Bot, badge: null, highlight: true },
      ]
    },
    {
      title: 'Delivery & Governance',
      links: [
        { path: '/resources', label: 'Resources', icon: Users, badge: null },
        { path: '/dependencies', label: 'Dependencies', icon: GitMerge, badge: null },
        { path: '/risks', label: 'Risks', icon: ShieldAlert, badge: null },
        { path: '/escalations', label: 'Escalations', icon: AlertOctagon, badge: openEscalationsCount, highlight: true },
        { path: '/notifications', label: 'Notifications', icon: Bell, badge: unreadNotificationsCount, highlight: true },
      ]
    },
    {
      title: 'Enterprise',
      links: [
        { path: '/budget', label: 'Budget', icon: DollarSign, badge: null },
        { path: '/analytics', label: 'Analytics', icon: BarChart3, badge: null, shortcut: 'N' },
        { path: '/reports', label: 'Reports', icon: FileSpreadsheet, badge: null },
        { path: '/board-deck', label: 'Board Deck', icon: Presentation, badge: null },
        { path: '/silent-monitor', label: 'Silent Monitor', icon: Eye, badge: null },
        { path: '/audit-log', label: 'Audit Trail', icon: Database, badge: null },
        { path: '/knowledge-base', label: 'Knowledge Base', icon: BookOpen, badge: null },
        { path: '/daily-plan', label: 'Daily Plan', icon: Sparkles, badge: null },
        { path: '/settings', label: 'Settings', icon: Settings, badge: null },
      ]
    }
  ];

  const filteredNavSections = navSections.map(section => ({
    ...section,
    links: section.links.filter(link => isLinkAllowed(link.path, currentUser.role))
  })).filter(section => section.links.length > 0);

  return (
    <aside className={`sidebar ${sidebarCollapsed ? 'collapsed' : ''} transition-all duration-300 relative select-none`}>
      <Link 
        to="/" 
        className="sidebar-header group" 
        style={{ 
          textDecoration: 'none', 
          cursor: 'pointer', 
          display: 'flex', 
          alignItems: 'center', 
          gap: '10px', 
          padding: '8px', 
          marginBottom: '16px',
          borderRadius: '8px',
          transition: 'all 0.2s ease'
        }}
      >
        <div style={{
          width: '32px',
          height: '32px',
          borderRadius: '8px',
          backgroundColor: 'var(--bg-elevated)',
          border: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          boxShadow: '0 2px 8px rgba(0, 0, 0, 0.2)'
        }}>
          <Cpu size={18} style={{ color: 'var(--brand-primary, #86bc25)' }} className="transition-transform duration-300 group-hover:rotate-12" />
        </div>
        {!sidebarCollapsed && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', lineHeight: 1 }}>
            <span style={{ 
              fontWeight: 700, 
              fontSize: '17px', 
              letterSpacing: '-0.02em', 
              color: 'var(--text-primary)'
            }}>
              Deloitte<span style={{ color: 'var(--brand-primary, #86bc25)' }}>.</span>
            </span>
            <span style={{ 
              fontSize: '11px', 
              fontWeight: 600, 
              color: 'var(--text-muted)',
              letterSpacing: '0.05em',
              fontFamily: 'var(--font-mono)',
              padding: '2px 6px',
              borderRadius: '4px',
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border)'
            }}>
              PMO
            </span>
          </div>
        )}
      </Link>

      <button 
        className="btn btn-ghost btn-icon group" 
        onClick={() => dispatch({ type: 'TOGGLE_SIDEBAR' })}
        title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        style={{ 
          alignSelf: sidebarCollapsed ? 'center' : 'flex-end', 
          marginBottom: '16px',
          width: '28px',
          height: '28px',
          borderRadius: '6px',
          border: '1px solid var(--border)',
          background: 'rgba(255, 255, 255, 0.03)',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          transition: 'all 0.2s ease'
        }}
      >
        {sidebarCollapsed ? (
          <ChevronRight size={14} className="transition-transform group-hover:translate-x-0.5" />
        ) : (
          <ChevronLeft size={14} className="transition-transform group-hover:-translate-x-0.5" />
        )}
      </button>

      <div className="sidebar-nav-container">
        {filteredNavSections.map((section, idx) => (
          <div key={idx} className="sidebar-section">
            {!sidebarCollapsed && (
              <div className="sidebar-section-title flex items-center justify-between">
                <span>{section.title}</span>
              </div>
            )}
            {section.links.map((link, linkIdx) => {
              const Icon = link.icon;
              return (
                <div 
                  key={linkIdx} 
                  className="relative"
                  onMouseEnter={(e) => {
                    setHoveredLink(link.path);
                    const r = e.currentTarget.getBoundingClientRect();
                    setTooltipTop(r.top + r.height / 2);
                  }}
                  onMouseLeave={() => setHoveredLink(null)}
                >
                  <NavLink 
                    to={link.path}
                    end={link.path === '/'}
                    className={({ isActive }) => `sidebar-link group ${isActive ? 'active' : ''}`}
                  >
                    {({ isActive }) => (
                      <>
                        {isActive && (
                          <motion.div 
                            layoutId="activeSidebarIndicator"
                            className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-5 rounded-r bg-[var(--brand-primary)] shadow-[0_0_10px_var(--brand-primary)]"
                            transition={{ type: "spring", stiffness: 350, damping: 30 }}
                          />
                        )}
                        <div className="sidebar-link-content">
                          <Icon size={16} className="transition-transform duration-200 group-hover:scale-110 flex-shrink-0" />
                          {!sidebarCollapsed && <span>{link.label}</span>}
                        </div>
                        {!sidebarCollapsed && (
                          <>
                            {link.badge > 0 ? (
                              <span className={`sidebar-badge ${link.highlight ? 'highlight' : ''}`}>
                                {link.badge}
                              </span>
                            ) : link.shortcut ? (
                              <span className="shortcut-badge font-mono text-[10px]">{link.shortcut}</span>
                            ) : null}
                          </>
                        )}
                      </>
                    )}
                  </NavLink>

                  {/* Tooltip for collapsed mode */}
                  <AnimatePresence>
                    {sidebarCollapsed && hoveredLink === link.path && (
                      <motion.div
                        initial={{ opacity: 0, x: -6 }}
                        animate={{ opacity: 1, x: 0 }}
                        exit={{ opacity: 0, x: -6 }}
                        transition={{ duration: 0.15 }}
                        className="fixed left-[72px] z-50 flex items-center gap-2 rounded-md bg-[var(--bg-card)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] border border-[var(--border)] shadow-xl pointer-events-none whitespace-nowrap -translate-y-1/2"
                        style={{ top: `${tooltipTop}px` }}
                      >
                        <span>{link.label}</span>
                        {link.badge > 0 && (
                          <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-mono font-bold text-[var(--text-primary)]">
                            {link.badge}
                          </span>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        ))}
      </div>

      <div className="sidebar-footer">
        <div 
          className="user-profile transition-all duration-200 hover:border-[var(--border-hover)]" 
          style={{ cursor: 'pointer' }} 
          onClick={() => navigate('/settings')}
        >
          {currentUser.avatar_url ? (
            <img 
              src={currentUser.avatar_url} 
              alt={currentUser.name} 
              style={{ width: '28px', height: '28px', borderRadius: '6px', objectFit: 'cover', flexShrink: 0, border: '1px solid var(--border)' }} 
            />
          ) : (
            <div className="avatar ring-1 ring-[var(--border)]">
              {currentUser.avatar || currentUser.name.charAt(0)}
            </div>
          )}
          {!sidebarCollapsed && (
            <div className="user-info" style={{ flex: 1, minWidth: 0 }}>
              <div className="user-name" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: '13px', fontWeight: 600 }}>{currentUser.name}</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '5px', marginTop: '2px' }}>
                <span className="user-role" style={{ 
                  fontSize: '11px', 
                  fontWeight: 500, 
                  color: 'var(--text-muted)'
                }}>{currentUser.role}</span>
              </div>
            </div>
          )}
          {!sidebarCollapsed && (
            <button 
              className="btn btn-ghost btn-icon hover:bg-[var(--bg-subtle)] transition-colors" 
              onClick={(e) => { e.stopPropagation(); handleLogout(); }} 
              title="Sign Out"
            >
              <LogOut size={14} />
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
