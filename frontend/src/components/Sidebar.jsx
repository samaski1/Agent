import { useState } from 'react';
import { NavLink, useNavigate, Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { 
  LayoutGrid, LayoutDashboard, FolderKanban, CheckSquare, Users, 
  MessageSquare, ShieldAlert, AlertOctagon, Bell,
  IndianRupee, FileSpreadsheet, Database, BookOpen, Sparkles,
  Settings, LogOut, ChevronLeft, ChevronRight, Bot, Calendar,
  BarChart3, Eye, Building2, UserCheck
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

  const isAccessAdmin = currentUser?.role === 'access_admin' && currentUser?.is_access_approver === true;

  const isLinkAllowed = (path, role) => {
    if (path === '/admin/account-requests') {
      return false; // Handled separately: in navigation only for access_admin
    }
    if (isAccessAdmin) {
      return false; // Access admin has no access to any work route
    }
    if (path === '/workspaces' || path.startsWith('/workspaces')) {
      return true; // Workspaces is accessible for all authenticated roles
    }
    const normalizedRole = String(role || '').toLowerCase();
    if (normalizedRole === 'team member' || normalizedRole === 'user') {
      const blocked = ['/resources', '/dependencies', '/risks', '/escalations', '/budget', '/reports', '/audit-log', '/analytics', '/board-deck', '/planning', '/raid', '/governance'];
      return !blocked.includes(path);
    }
    if (normalizedRole === 'leadership') {
      const blocked = ['/dependencies'];
      return !blocked.includes(path);
    }
    if (normalizedRole === 'pmo' && path === '/budget') return false;
    return true; // PMO and Manager access
  };

  const navSections = [
    {
      title: 'Core',
      links: [
        { path: currentUser?.role === 'pmo' ? '/dashboard/pmo' : '/', label: currentUser?.role === 'pmo' ? 'PMO Dashboard' : 'Overview', icon: LayoutDashboard },
        { path: '/pmo-actions', label: 'PMO Actions', icon: CheckSquare, dot: '#86bc25' },
        { path: '/workspaces', label: 'Workspaces', icon: Building2, dot: '#86bc25' },
        { path: '/projects', label: 'Projects', icon: FolderKanban },
        { path: '/tasks', label: 'Tasks & Sprints', icon: CheckSquare },
        { path: '/calendar', label: 'Calendar', icon: Calendar },
        { path: '/collaboration', label: 'Chat & Collab', icon: MessageSquare, dot: '#86bc25' },
        { path: '/agent', label: 'PMO Copilot', icon: Bot, dot: '#86bc25' },
      ]
    },
    {
      title: 'Delivery & Governance',
      links: [
        { path: '/planning', label: 'Schedule & Capacity', icon: Calendar },
        { path: '/raid', label: 'RAID Register', icon: ShieldAlert },
        { path: '/governance', label: 'Change Control', icon: CheckSquare },
        { path: '/resources', label: 'Resources', icon: Users },
        { path: '/escalations', label: 'Escalations', icon: AlertOctagon, dot: openEscalationsCount > 0 ? '#ef4444' : null, badge: openEscalationsCount },
        { path: '/notifications', label: 'Notifications', icon: Bell, dot: unreadNotificationsCount > 0 ? '#86bc25' : null, badge: unreadNotificationsCount },
      ]
    },
    {
      title: 'Enterprise',
      links: [
        { path: '/budget', label: 'Budget', icon: IndianRupee },
        { path: '/expenses', label: ['user', 'team member', 'pmo'].includes(String(currentUser?.role || '').toLowerCase()) ? 'Expenses & Billability' : 'Project Expenses', icon: IndianRupee },
        { path: '/analytics', label: 'Analytics', icon: BarChart3 },
        { path: '/reports', label: 'Reports', icon: FileSpreadsheet },
        { path: '/silent-monitor', label: 'Silent Monitor', icon: Eye, dot: '#86bc25' },
        { path: '/audit-log', label: 'Audit Trail', icon: Database },
        { path: '/knowledge-base', label: 'Knowledge Base', icon: BookOpen },
        { path: '/daily-plan', label: 'Daily Plan', icon: Sparkles, dot: '#86bc25' },
        { path: '/settings', label: 'Settings', icon: Settings },
      ]
    }
  ];

  const allWorkLinks = navSections.flatMap(section => section.links);
  const leadershipPrimary = new Set(['/', '/projects', '/budget', '/board-deck']);
  const leadershipNavSections = [
    { title: 'Leadership', links: [
      { ...allWorkLinks.find(link => link.path === '/'), label: 'Briefing' },
      allWorkLinks.find(link => link.path === '/projects'),
      { ...allWorkLinks.find(link => link.path === '/budget'), label: 'Finance' },
      { path: '/leadership/decisions', label: 'Decisions', icon: CheckSquare },
      { path: '/board-deck', label: 'Board Review', icon: FileSpreadsheet }
    ] },
    { title: 'More', links: allWorkLinks.filter(link => !leadershipPrimary.has(link.path) && isLinkAllowed(link.path, 'leadership')) }
  ];

  // The access admin's navigation shows only "Account requests" and Sign out.
  // For anyone else, "Account requests" is not in navigation.
  const filteredNavSections = isAccessAdmin ? [
    {
      title: 'Administration',
      links: [
        { path: '/admin/account-requests', label: 'Account requests', icon: UserCheck, dot: '#86bc25' }
      ]
    }
  ] : String(currentUser.role || '').toLowerCase() === 'leadership' ? leadershipNavSections : navSections.map(section => ({
    ...section,
    links: section.links.filter(link => isLinkAllowed(link.path, currentUser.role))
  })).filter(section => section.links.length > 0);

  return (
    <aside className={`sidebar ${sidebarCollapsed ? 'collapsed' : ''} select-none`}>
      {/* Brand Header with Deloitte PMO identity */}
      <div className="canvas-sidebar-header">
        <Link to={isAccessAdmin ? "/admin/account-requests" : "/"} className="canvas-brand-link">
          <div className="canvas-logo-icon">
            <LayoutGrid size={20} style={{ color: 'var(--brand-primary, #86bc25)' }} />
          </div>
          {!sidebarCollapsed && (
            <span className="canvas-brand-name flex items-center gap-1">
              Deloitte<span style={{ color: 'var(--brand-primary, #86bc25)', fontWeight: 800 }}>.</span>
              <span style={{
                fontSize: '10px',
                fontFamily: 'var(--font-mono)',
                padding: '1px 5px',
                borderRadius: '4px',
                backgroundColor: 'rgba(134, 188, 37, 0.1)',
                border: '1px solid rgba(134, 188, 37, 0.25)',
                color: 'var(--brand-primary, #86bc25)',
                fontWeight: 600,
                marginLeft: '4px'
              }}>
                PMO
              </span>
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

      {/* Navigation Scroll Area */}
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
                            <Icon size={16} className={`transition-transform duration-150 ${isActive ? 'text-[var(--brand-primary,#86bc25)]' : 'text-slate-400'}`} />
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
                  {sidebarCollapsed && hoveredLink === link.path && (
                      <div
                        className="sidebar-tooltip-pop fixed left-[76px] z-50 flex items-center gap-2 rounded-md bg-[#161b26] px-3 py-1.5 text-xs font-medium text-white border border-white/10 shadow-2xl pointer-events-none whitespace-nowrap -translate-y-1/2"
                        style={{ top: `${tooltipTop}px` }}
                      >
                        <span>{link.label}</span>
                        {link.badge > 0 && (
                          <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-mono font-bold text-white">
                            {link.badge}
                          </span>
                        )}
                      </div>
                  )}
                </div>
              );
            })}
          </div>
        ))}
      </div>

      {/* User Profile & Sign-out Strip */}
      <div className="canvas-user-strip">
        <div 
          className="flex items-center gap-2.5 overflow-hidden flex-1 cursor-pointer"
          onClick={() => isAccessAdmin ? handleLogout() : navigate('/settings')}
          title={isAccessAdmin ? "Sign Out" : "Account Settings"}
        >
          {currentUser.avatar_url ? (
            <img 
              src={currentUser.avatar_url} 
              alt={currentUser.name} 
              className="w-7 h-7 rounded-md object-cover flex-shrink-0 border border-white/10"
            />
          ) : (
            <div className="w-7 h-7 rounded-md bg-[var(--bg-subtle)] text-[var(--text-primary)] flex items-center justify-center text-[11px] font-bold flex-shrink-0 border border-[var(--border)]">
              {currentUser.avatar || currentUser.name.charAt(0)}
            </div>
          )}
          {!sidebarCollapsed && (
            <div className="flex flex-col min-w-0">
              <span className="text-[12px] font-medium text-[var(--text-primary)] truncate leading-tight">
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
            className="w-7 h-7 rounded flex items-center justify-center text-slate-400 hover:text-rose-400 hover:bg-white/5 transition-colors cursor-pointer border-none bg-transparent"
            onClick={handleLogout} 
            title="Sign Out"
          >
            <LogOut size={14} />
          </button>
        )}
      </div>
    </aside>
  );
}
