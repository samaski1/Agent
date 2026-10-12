import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import { canCreateWorkspace } from '../utils/workspacePermissions';
import { 
  Building2, 
  ChevronDown, 
  Check, 
  UserPlus, 
  Layers, 
  FolderPlus,
  Search
} from 'lucide-react';

export default function WorkspaceSwitcher() {
  const { state, dispatch } = useApp();
  const { currentUser, workspaces = [], activeWorkspaceId, activeWorkspace } = state;
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [, setLoading] = useState(false);
  const dropdownRef = useRef(null);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Fetch workspaces user is a member of
  useEffect(() => {
    if (!currentUser) return;

    let isMounted = true;
    async function loadWorkspaces() {
      try {
        setLoading(true);
        const data = await api.get('/workspaces');
        if (!isMounted) return;

        const wsList = Array.isArray(data) ? data : [];
        dispatch({ type: 'SET_WORKSPACES', payload: wsList });

        // Check if there's a stored active workspace
        const storedWsId = localStorage.getItem('pmo_active_workspace_id');
        const matched = wsList.find(w => w.id === storedWsId);

        if (matched) {
          dispatch({ type: 'SET_ACTIVE_WORKSPACE', payload: matched });
        } else if (wsList.length > 0) {
          dispatch({ type: 'SET_ACTIVE_WORKSPACE', payload: wsList[0] });
        } else {
          dispatch({ type: 'SET_ACTIVE_WORKSPACE', payload: null });
        }
      } catch (err) {
        console.error('[WorkspaceSwitcher] Error fetching user workspaces:', err);
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    loadWorkspaces();
    return () => { isMounted = false; };
  }, [currentUser, dispatch]);

  const handleSelectWorkspace = (ws) => {
    dispatch({ type: 'SET_ACTIVE_WORKSPACE', payload: ws });
    setIsOpen(false);
    setSearchQuery('');
  };

  const handleNavigate = (path) => {
    setIsOpen(false);
    navigate(path);
  };

  if (!currentUser) return null;

  const canCreate = canCreateWorkspace(currentUser?.role);
  const isPMO = String(currentUser?.role || '').toLowerCase() === 'pmo';
  const currentWsName = activeWorkspace ? activeWorkspace.name : 'All Workspaces';
  const visibleWorkspaces = workspaces.filter(ws =>
    (ws.name || '').toLowerCase().includes(searchQuery.trim().toLowerCase())
  );

  return (
    <div ref={dropdownRef} style={{ position: 'relative', display: 'inline-block', marginRight: '8px' }}>
      {/* Workspace Switcher Trigger Button */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          padding: '5px 12px',
          borderRadius: '8px',
          border: '1px solid var(--border)',
          backgroundColor: isOpen ? 'var(--bg-subtle)' : 'var(--bg-elevated)',
          color: 'var(--text-primary)',
          fontSize: '12px',
          fontWeight: 600,
          cursor: 'pointer',
          transition: 'all 0.15s ease',
          outline: 'none'
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.borderColor = 'var(--border-hover)';
          e.currentTarget.style.backgroundColor = 'var(--bg-subtle)';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.borderColor = isOpen ? 'var(--border-hover)' : 'var(--border)';
          e.currentTarget.style.backgroundColor = isOpen ? 'var(--bg-subtle)' : 'var(--bg-elevated)';
        }}
      >
        <Building2 size={14} style={{ color: 'var(--text-primary)', flexShrink: 0 }} />
        
        <span style={{ 
          maxWidth: '160px', 
          overflow: 'hidden', 
          textOverflow: 'ellipsis', 
          whiteSpace: 'nowrap',
          fontSize: '12px',
          fontWeight: 600
        }}>
          {currentWsName}
        </span>

        <ChevronDown 
          size={13} 
          style={{ 
            color: 'var(--text-muted)', 
            transform: isOpen ? 'rotate(180deg)' : 'none',
            transition: 'transform 0.2s ease'
          }} 
        />
      </button>

      {/* Dropdown Menu */}
      {isOpen && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            left: 0,
            width: '280px',
            backgroundColor: 'var(--bg-surface)',
            border: '1px solid var(--border)',
            borderRadius: '8px',
            boxShadow: '0 12px 32px rgba(0,0,0,0.25)',
            zIndex: 1000,
            padding: '6px',
            display: 'flex',
            flexDirection: 'column',
            gap: '2px'
          }}
        >
          <div style={{
            padding: '6px 10px',
            fontSize: '10.5px',
            fontWeight: 700,
            color: 'var(--text-muted)',
            textTransform: 'uppercase',
            letterSpacing: '0.07em'
          }}>
            {isPMO ? 'All Workspaces' : 'My Workspaces'} ({workspaces.length})
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: '7px', padding: '6px 9px', border: '1px solid var(--border)', borderRadius: '6px', backgroundColor: 'var(--bg-elevated)', color: 'var(--text-muted)' }}>
            <Search size={13} aria-hidden="true" />
            <input
              type="search"
              aria-label="Find workspace"
              placeholder="Find workspace..."
              value={searchQuery}
              onChange={event => setSearchQuery(event.target.value)}
              style={{ width: '100%', minWidth: 0, border: 0, outline: 0, background: 'transparent', color: 'var(--text-primary)', fontSize: '12px' }}
            />
          </label>

          {/* List of active workspaces */}
          <div style={{ maxHeight: 'min(55vh, 440px)', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '2px' }}>
            {/* All Workspaces (Unfiltered) option */}
            <button
              type="button"
              onClick={() => handleSelectWorkspace(null)}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                width: '100%',
                padding: '8px 10px',
                borderRadius: '6px',
                border: !activeWorkspaceId ? '1px solid var(--border-hover)' : '1px solid transparent',
                backgroundColor: !activeWorkspaceId ? 'var(--bg-subtle)' : 'transparent',
                color: !activeWorkspaceId ? 'var(--text-primary)' : 'var(--text-secondary)',
                fontSize: '12.5px',
                fontWeight: !activeWorkspaceId ? 600 : 500,
                cursor: 'pointer',
                textAlign: 'left',
                transition: 'all 0.15s ease'
              }}
              onMouseEnter={(e) => {
                if (activeWorkspaceId) {
                  e.currentTarget.style.backgroundColor = 'var(--bg-subtle)';
                  e.currentTarget.style.color = 'var(--text-primary)';
                }
              }}
              onMouseLeave={(e) => {
                if (activeWorkspaceId) {
                  e.currentTarget.style.backgroundColor = 'transparent';
                  e.currentTarget.style.color = 'var(--text-secondary)';
                }
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Layers size={13} style={{ flexShrink: 0, color: !activeWorkspaceId ? 'var(--text-primary)' : 'var(--text-muted)' }} />
                <span>All Workspaces (Unfiltered)</span>
              </div>
              {!activeWorkspaceId && <Check size={14} style={{ color: 'var(--text-primary)', flexShrink: 0, marginLeft: '6px' }} />}
            </button>

            {visibleWorkspaces.length === 0 ? (
              <div style={{
                padding: '12px 10px',
                textAlign: 'center',
                color: 'var(--text-muted)',
                fontSize: '12px'
              }}>
                {searchQuery ? 'No matching workspaces.' : 'No workspaces available.'}
              </div>
            ) : (
              visibleWorkspaces.map(ws => {
                const isActive = (activeWorkspace?.id || activeWorkspaceId) === ws.id;

                return (
                  <button
                    key={ws.id}
                    type="button"
                    onClick={() => handleSelectWorkspace(ws)}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      width: '100%',
                      padding: '8px 10px',
                      borderRadius: '6px',
                      border: isActive ? '1px solid var(--border-hover)' : '1px solid transparent',
                      backgroundColor: isActive ? 'var(--bg-subtle)' : 'transparent',
                      color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)',
                      fontSize: '12.5px',
                      fontWeight: isActive ? 600 : 500,
                      cursor: 'pointer',
                      textAlign: 'left',
                      transition: 'all 0.15s ease'
                    }}
                    onMouseEnter={(e) => {
                      if (!isActive) {
                        e.currentTarget.style.backgroundColor = 'var(--bg-subtle)';
                        e.currentTarget.style.color = 'var(--text-primary)';
                      }
                    }}
                    onMouseLeave={(e) => {
                      if (!isActive) {
                        e.currentTarget.style.backgroundColor = 'transparent';
                        e.currentTarget.style.color = 'var(--text-secondary)';
                      }
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', overflow: 'hidden' }}>
                      <Layers size={13} style={{ flexShrink: 0, color: isActive ? 'var(--accent)' : 'var(--text-muted)' }} />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {ws.name}
                      </span>
                    </div>

                    {isActive && <Check size={14} style={{ color: 'var(--accent)', flexShrink: 0, marginLeft: '6px' }} />}
                  </button>
                );
              })
            )}
          </div>

          <div style={{ height: '1px', backgroundColor: 'var(--border)', margin: '4px 0' }} />

          {/* Quick Actions */}
          <button
            type="button"
            onClick={() => handleNavigate('/workspaces/request')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              width: '100%',
              padding: '7px 10px',
              borderRadius: '6px',
              border: 'none',
              backgroundColor: 'transparent',
              color: 'var(--text-secondary)',
              fontSize: '12px',
              fontWeight: 500,
              cursor: 'pointer',
              textAlign: 'left',
              transition: 'all 0.15s ease'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = 'var(--accent-dim)';
              e.currentTarget.style.color = 'var(--text-primary)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent';
              e.currentTarget.style.color = 'var(--text-secondary)';
            }}
          >
            <UserPlus size={13} style={{ color: 'var(--accent)' }} />
            <span>Request Workspace Access</span>
          </button>

          {canCreate && (
            <button
              type="button"
              onClick={() => handleNavigate('/workspaces/create')}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                width: '100%',
                padding: '7px 10px',
                borderRadius: '6px',
                border: 'none',
                backgroundColor: 'transparent',
                color: 'var(--text-secondary)',
                fontSize: '12px',
                fontWeight: 500,
                cursor: 'pointer',
                textAlign: 'left',
                transition: 'all 0.15s ease'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.backgroundColor = 'var(--accent-dim)';
                e.currentTarget.style.color = 'var(--text-primary)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.backgroundColor = 'transparent';
                e.currentTarget.style.color = 'var(--text-secondary)';
              }}
            >
              <FolderPlus size={13} style={{ color: 'var(--accent)' }} />
              <span>Create New Workspace</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => handleNavigate('/workspaces')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              width: '100%',
              padding: '7px 10px',
              borderRadius: '6px',
              border: 'none',
              backgroundColor: 'transparent',
              color: 'var(--text-secondary)',
              fontSize: '12px',
              fontWeight: 500,
              cursor: 'pointer',
              textAlign: 'left',
              transition: 'all 0.15s ease'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = 'var(--accent-dim)';
              e.currentTarget.style.color = 'var(--text-primary)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent';
              e.currentTarget.style.color = 'var(--text-secondary)';
            }}
          >
            <Building2 size={13} style={{ color: 'var(--text-muted)' }} />
            <span>Manage All Workspaces</span>
          </button>
        </div>
      )}
    </div>
  );
}
