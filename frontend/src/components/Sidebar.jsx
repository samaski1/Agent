import React, { useState } from 'react';
import { NavLink, useNavigate, Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { useApp } from '../context/AppContext';
import { 
  LayoutGrid, Compass, LayoutDashboard, FolderKanban, CheckSquare, Users, 
  MessageSquare, GitMerge, ShieldAlert, AlertOctagon, Bell, 
  DollarSign, FileSpreadsheet, Database, BookOpen, Sparkles, 
  Settings, LogOut, ChevronLeft, ChevronRight, Bot, Calendar,
  BarChart3, Presentation, Eye, Building2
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
        { path: '/', label: 'Overview', icon: LayoutDashboard },
        { path: '/workspaces', label: 'Workspaces', icon: Building2, dot: '#38bdf8' },
        { path: '/projects', label: 'Projects', icon: FolderKanban },
        { path: '/tasks', label: 'Tasks & Sprints', icon: CheckSquare },
        { path: '/calendar', label: 'Calendar', icon: Calendar },
        { path: '/collaboration', label: 'Chat & Collab', icon: MessageSquare, dot: '#38bdf8' },
        { path: '/agent', label: 'PMO Copilot', icon: Bot, dot: '#86bc25' },
      ]
    },
    {
      title: 'Delivery & Governance',
      links: [
        { path: '/resources', label: 'Resources', icon: Users },
        { path: '/dependencies', label: 'Dependencies', icon: GitMerge },
        { path: '/risks', label: 'Risks', icon: ShieldAlert },
        { path: '/escalations', label: 'Escalations', icon: AlertOctagon, dot: openEscalationsCount > 0 ? '#ef4444' : null, badge: openEscalationsCount },
        { path: '/notifications', label: 'Notifications', icon: Bell, dot: unreadNotificationsCount > 0 ? '#38bdf8' : null, badge: unreadNotificationsCount },
      ]
    },
    {
      title: 'Enterprise',
      links: [
        { path: '/budget', label: 'Budget', icon: DollarSign },
        { path: '/analytics', label: 'Analytics', icon: BarChart3 },
        { path: '/reports', label: 'Reports', icon: FileSpreadsheet },
        { path: '/board-deck', label: 'Board Deck', icon: Presentation },
        { path: '/silent-monitor', label: 'Silent Monitor', icon: Eye, dot: '#86bc25' },
        { path: '/audit-log', label: 'Audit Trail', icon: Database },
        { path: '/knowledge-base', label: 'Knowledge Base', icon: BookOpen },
        { path: '/daily-plan', label: 'Daily Plan', icon: Sparkles, dot: '#38bdf8' },
        { path: '/settings', label: 'Settings', icon: Settings },
      ]
    }
  ];

  const filteredNavSections = navSections.map(section => ({
    ...section,
    links: section.links.filter(link => isLinkAllowed(link.path, currentUser.role))
  })).filter(section => section.links.length > 0);

  return (
    <aside className={`sidebar ${sidebarCollapsed ? 'collapsed' : ''} select-none`}>
      {/* Canvas UI Header */}
      <div className="canvas-sidebar-header">
        <Link to="/" className="canvas-brand-link">
          <div className="canvas-logo-icon">
            <LayoutGrid size={21} className="text-white" />
          </div>
          {!sidebarCollapsed && (
            <span className="canvas-brand-name">
              Canvas PMO
            </span>
          )}
        </Link>
        <button 
          className="canvas-collapse-btn" 
          onClick={() => dispatch({ type: 'TOGGLE_SIDEBAR' })}
          title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {sidebarCollapsed ? <ChevronRight size={13} /> : <ChevronLeft size={13} />}
        </button>
      </div>

      {/* Canvas UI Navigation Scroll Area */}
      <div className="sidebar-nav-container">
        {filteredNavSections.map((section, idx) => (
          <div key={idx} className="canvas-section">
            {!sidebarCollapsed && (
              <div className="canvas-section-title">
                {section.title}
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
                    className={({ isActive }) => `canvas-nav-item ${isActive ? 'active' : ''}`}
                  >
                    {({ isActive }) => (
                      <>
                        {sidebarCollapsed ? (
                          <div className="flex items-center justify-center w-full py-1">
                            <Icon size={16} className={`transition-transform duration-150 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                          </div>
                        ) : (
                          <>
                            <span className="truncate">{link.label}</span>
                            <div className="flex items-center gap-1.5 flex-shrink-0">
                              {link.dot && (
                                <span 
                                  className="canvas-dot" 
                                  style={{ backgroundColor: link.dot }} 
                                />
                              )}
                              {link.badge > 0 && !link.dot && (
                                <span className="canvas-badge">
                                  {link.badge}
                                </span>
                              )}
                            </div>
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
                        className="fixed left-[76px] z-50 flex items-center gap-2 rounded-md bg-[#161b26] px-3 py-1.5 text-xs font-medium text-white border border-white/10 shadow-2xl pointer-events-none whitespace-nowrap -translate-y-1/2"
                        style={{ top: `${tooltipTop}px` }}
                      >
                        <span>{link.label}</span>
                        {link.badge > 0 && (
                          <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-mono font-bold text-white">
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

      {/* Signature Canvas UI White Rounded Button */}
      <Link 
        to="/agent" 
        className={`canvas-playground-btn ${sidebarCollapsed ? 'collapsed' : ''}`}
        title="Open PMO Copilot Playground"
      >
        <Compass size={17} />
        {!sidebarCollapsed && <span>Playground</span>}
      </Link>

      {/* User Profile & Sign-out Strip */}
      <div className="canvas-user-strip">
        <div 
          className="flex items-center gap-2.5 overflow-hidden flex-1 cursor-pointer"
          onClick={() => navigate('/settings')}
          title="Account Settings"
        >
          {currentUser.avatar_url ? (
            <img 
              src={currentUser.avatar_url} 
              alt={currentUser.name} 
              className="w-6 h-6 rounded-md object-cover flex-shrink-0 border border-white/10"
            />
          ) : (
            <div className="w-6 h-6 rounded-md bg-white/10 text-white flex items-center justify-center text-[11px] font-bold flex-shrink-0 border border-white/10">
              {currentUser.avatar || currentUser.name.charAt(0)}
            </div>
          )}
          {!sidebarCollapsed && (
            <div className="flex flex-col min-w-0">
              <span className="text-[12px] font-medium text-white truncate leading-tight">
                {currentUser.name}
              </span>
              <span className="text-[10px] text-slate-400 font-mono truncate leading-tight">
                {currentUser.role}
              </span>
            </div>
          )}
        </div>
        {!sidebarCollapsed && (
          <button 
            className="w-6 h-6 rounded flex items-center justify-center text-slate-400 hover:text-rose-400 hover:bg-white/5 transition-colors cursor-pointer border-none bg-transparent"
            onClick={handleLogout} 
            title="Sign Out"
          >
            <LogOut size={13} />
          </button>
        )}
      </div>
    </aside>
  );
}
