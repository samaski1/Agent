import React from 'react';
import { NavLink, useNavigate, Link } from 'react-router-dom';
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
    <div className={`sidebar ${sidebarCollapsed ? 'collapsed' : ''}`}>
      <Link to="/" className="sidebar-header" style={{ textDecoration: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '10px', padding: '8px', marginBottom: '16px' }}>
        <div style={{
          width: '32px',
          height: '32px',
          borderRadius: '8px',
          backgroundColor: 'var(--bg-elevated)',
          border: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0
        }}>
          <Cpu size={18} style={{ color: 'var(--text-primary)' }} />
        </div>
        {!sidebarCollapsed && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', lineHeight: 1 }}>
            <span style={{ 
              fontWeight: 700, 
              fontSize: '17px', 
              letterSpacing: '-0.02em', 
              color: 'var(--text-primary)'
            }}>
              Deloitte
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
        className="btn btn-ghost btn-icon" 
        onClick={() => dispatch({ type: 'TOGGLE_SIDEBAR' })}
        style={{ 
          alignSelf: sidebarCollapsed ? 'center' : 'flex-end', 
          marginBottom: '16px',
          width: '28px',
          height: '28px',
          borderRadius: '6px',
          border: '1px solid var(--border)',
          background: 'rgba(255, 255, 255, 0.03)'
        }}
      >
        {sidebarCollapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
      </button>

      <div className="sidebar-nav-container">
        {filteredNavSections.map((section, idx) => (
          <div key={idx} className="sidebar-section">
            {!sidebarCollapsed && <div className="sidebar-section-title">{section.title}</div>}
            {section.links.map((link, linkIdx) => {
              const Icon = link.icon;
              return (
                <NavLink 
                  key={linkIdx} 
                  to={link.path}
                  end={link.path === '/'}
                  className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
                  title={sidebarCollapsed ? link.label : ''}
                >
                  <div className="sidebar-link-content">
                    <Icon size={16} />
                    {!sidebarCollapsed && <span>{link.label}</span>}
                  </div>
                  {!sidebarCollapsed && (
                    <>
                      {link.badge > 0 ? (
                        <span className={`sidebar-badge ${link.highlight ? 'highlight' : ''}`}>
                          {link.badge}
                        </span>
                      ) : link.shortcut ? (
                        <span className="shortcut-badge">{link.shortcut}</span>
                      ) : null}
                    </>
                  )}
                </NavLink>
              );
            })}
          </div>
        ))}
      </div>

      <div className="sidebar-footer">
        <div className="user-profile" style={{ cursor: 'pointer' }} onClick={() => navigate('/settings')}>
          {currentUser.avatar_url ? (
            <img 
              src={currentUser.avatar_url} 
              alt={currentUser.name} 
              style={{ width: '28px', height: '28px', borderRadius: '6px', objectFit: 'cover', flexShrink: 0, border: '1px solid #27272a' }} 
            />
          ) : (
            <div className="avatar">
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
                  color: '#a1a1aa'
                }}>{currentUser.role}</span>
              </div>
            </div>
          )}
          {!sidebarCollapsed && (
            <button className="btn btn-ghost btn-icon" onClick={(e) => { e.stopPropagation(); handleLogout(); }} title="Sign Out">
              <LogOut size={14} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
