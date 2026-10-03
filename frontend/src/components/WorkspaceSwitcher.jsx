import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import { canCreateWorkspace } from '../utils/workspacePermissions';
import { 
  Building2, 
  ChevronDown, 
  Check, 
  Plus, 
  UserPlus, 
  Layers, 
  FolderPlus,
  ShieldAlert
} from 'lucide-react';

export default function WorkspaceSwitcher() {
  const { state, dispatch } = useApp();
  const { currentUser, workspaces = [], activeWorkspaceId, activeWorkspace } = state;
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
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
  };

  const handleNavigate = (path) => {
    setIsOpen(false);
    navigate(path);
  };

  if (!currentUser) return null;

  const canCreate = canCreateWorkspace(currentUser?.role);
  const currentWsName = activeWorkspace ? activeWorkspace.name : 'All Workspaces';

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
          borderRadius: '9px',
          border: isOpen ? '1px solid rgba(134, 188, 37, 0.4)' : '1px solid rgba(255, 255, 255, 0.08)',
          backgroundColor: isOpen ? 'rgba(255, 255, 255, 0.08)' : 'rgba(255, 255, 255, 0.04)',
          color: 'var(--text-primary)',
          fontSize: '12px',
          fontWeight: 600,
          cursor: 'pointer',
          transition: 'all 0.18s cubic-bezier(0.16, 1, 0.3, 1)',
          outline: 'none',
          boxShadow: isOpen ? '0 0 14px rgba(134, 188, 37, 0.15)' : 'none'
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.borderColor = 'rgba(134, 188, 37, 0.4)';
          e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.08)';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.borderColor = isOpen ? 'rgba(134, 188, 37, 0.4)' : 'rgba(255, 255, 255, 0.08)';
          e.currentTarget.style.backgroundColor = isOpen ? 'rgba(255, 255, 255, 0.08)' : 'rgba(255, 255, 255, 0.04)';
        }}
      >
        <Building2 size={14} style={{ color: 'var(--brand-primary, #86bc25)', flexShrink: 0 }} />
        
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
            top: 'calc(100% + 8px)',
            left: 0,
            width: '280px',
            backgroundColor: 'rgba(12, 16, 26, 0.96)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            borderRadius: '14px',
            backdropFilter: 'blur(28px)',
            WebkitBackdropFilter: 'blur(28px)',
            boxShadow: '0 16px 40px rgba(0, 0, 0, 0.7), 0 0 24px rgba(134, 188, 37, 0.1)',
            zIndex: 1000,
            padding: '8px',
            display: 'flex',
            flexDirection: 'column',
            gap: '3px'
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
            My Workspaces ({workspaces.length})
          </div>

          {/* List of active workspaces */}
          <div style={{ maxHeight: '220px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '2px' }}>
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
                borderRadius: '8px',
                border: !activeWorkspaceId ? '1px solid rgba(134, 188, 37, 0.35)' : '1px solid transparent',
                backgroundColor: !activeWorkspaceId ? 'rgba(134, 188, 37, 0.12)' : 'transparent',
                color: !activeWorkspaceId ? '#ffffff' : 'var(--text-secondary)',
                fontSize: '12.5px',
                fontWeight: !activeWorkspaceId ? 600 : 500,
                cursor: 'pointer',
                textAlign: 'left',
                transition: 'all 0.15s ease'
              }}
              onMouseEnter={(e) => {
                if (activeWorkspaceId) {
                  e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.05)';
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
                <Layers size={13} style={{ flexShrink: 0, color: !activeWorkspaceId ? '#86bc25' : 'var(--text-muted)' }} />
                <span>All Workspaces (Unfiltered)</span>
              </div>
              {!activeWorkspaceId && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#86bc25', boxShadow: '0 0 8px #86bc25' }} />
                  <Check size={14} style={{ color: '#86bc25', flexShrink: 0 }} />
                </div>
              )}
            </button>

            {workspaces.length === 0 ? (
              <div style={{
                padding: '12px 10px',
                textAlign: 'center',
                color: 'var(--text-muted)',
                fontSize: '12px'
              }}>
                No workspace memberships yet.
              </div>
            ) : (
              workspaces.map(ws => {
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
                      borderRadius: '8px',
                      border: isActive ? '1px solid rgba(134, 188, 37, 0.35)' : '1px solid transparent',
                      backgroundColor: isActive ? 'rgba(134, 188, 37, 0.12)' : 'transparent',
                      color: isActive ? '#ffffff' : 'var(--text-secondary)',
                      fontSize: '12.5px',
                      fontWeight: isActive ? 600 : 500,
                      cursor: 'pointer',
                      textAlign: 'left',
                      transition: 'all 0.15s ease'
                    }}
                    onMouseEnter={(e) => {
                      if (!isActive) {
                        e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.05)';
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
                      <Layers size={13} style={{ flexShrink: 0, color: isActive ? '#86bc25' : 'var(--text-muted)' }} />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {ws.name}
                      </span>
                    </div>

                    {isActive && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: '#86bc25', boxShadow: '0 0 8px #86bc25', flexShrink: 0 }} />
                        <Check size={14} style={{ color: '#86bc25', flexShrink: 0 }} />
                      </div>
                    )}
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
