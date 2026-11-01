import React, { createContext, useContext, useReducer, useEffect, useState, useCallback } from 'react';
import FullPageLoader from '../components/FullPageLoader';
import { api, getTabId } from '../services/api';
import { openVisibleEventStream } from '../services/liveEvents';
import { routeExtraEndpoint, routeExtraKeys } from './routeData';
import { canReadChangeRequests, liveRefreshPlan } from './liveRefresh';

const AppContext = createContext();

const STORAGE_KEY_STATE = 'pmo_state_linear_v2';
const STORAGE_KEY_USER = 'pmo_user_linear_v2';
const workspaceStorageKey = userId => `pmo_active_workspace_id:${userId}`;
const readStoredWorkspace = userId => {
  try { return userId ? sessionStorage.getItem(workspaceStorageKey(userId)) : null; }
  catch { return null; }
};
const storeWorkspace = (userId, workspaceId) => {
  if (!userId) return;
  try {
    if (workspaceId) sessionStorage.setItem(workspaceStorageKey(userId), workspaceId);
    else sessionStorage.removeItem(workspaceStorageKey(userId));
  } catch { /* Workspace selection remains usable for this page. */ }
};
const workspaceEndpoint = (path, workspaceId) => workspaceId ? `${path}?workspaceId=${encodeURIComponent(workspaceId)}` : path;

const defaultState = {
  currentUser: null,
  workspaces: [],
  activeWorkspaceId: null,
  activeWorkspace: null,
  allWorkspacesSelected: false,
  workspaceMembers: [],
  projects: [],
  tasks: [],
  users: [],
  risks: [],
  escalations: [],
  notifications: [],
  dependencies: [],
  activityFeed: [],
  auditLog: [],
  knowledgeBase: [],
  budgetData: {},
  vendors: [],
  changeRequests: [],
  dailyPlanItems: [],
  taskCompletionHistory: [],
  silentMonitorAlerts: [],
  meetings: [],
  activityRequests: [],
  assumptions: [],
  issues: [],
  programs: [],
  benefits: [],
  documents: [],
  contracts: [],
  integrations: { teamsConnected: false, outlookConnected: false },
  lastSyncTime: new Date().toISOString(),
  sidebarCollapsed: false,
  aiAdvisorOpen: false,
  activeProjectId: null,
  theme: 'dark'
};

// Load UI preferences & session state from localStorage/sessionStorage
const getInitialState = () => {
  const stateObj = { ...defaultState };
  try {
    const storedState = localStorage.getItem(STORAGE_KEY_STATE);
    if (storedState) {
      const parsed = JSON.parse(storedState);
      if (parsed.theme) stateObj.theme = parsed.theme;
      if (parsed.sidebarCollapsed !== undefined) stateObj.sidebarCollapsed = parsed.sidebarCollapsed;
      if (parsed.aiAdvisorOpen !== undefined) stateObj.aiAdvisorOpen = parsed.aiAdvisorOpen;
      if (parsed.activeProjectId !== undefined) stateObj.activeProjectId = parsed.activeProjectId;
    }

    // Restore identity only from the server's verified session below.

    if (typeof document !== 'undefined') {
      if (stateObj.theme === 'light') {
        document.body?.classList?.add('light-theme');
        document.documentElement?.classList?.remove('dark');
        document.documentElement?.classList?.add('light');
        document.documentElement?.setAttribute('data-theme', 'light');
      } else {
        document.body?.classList?.remove('light-theme');
        document.documentElement?.classList?.add('dark');
        document.documentElement?.classList?.remove('light');
        document.documentElement?.setAttribute('data-theme', 'dark');
      }
    }
  } catch (error) {
    console.error('Failed to parse localStorage UI/user settings:', error);
  }
  return stateObj;
};

function appReducer(state, action) {
  let newState = { ...state };
  const timestamp = new Date().toISOString();

  switch (action.type) {
    case 'INITIALIZE_DATA':
      return {
        ...state,
        ...action.payload
      };

    case 'SET_USER_DIRECT':
    case 'SET_USER':
      if (state.currentUser?.id !== action.payload.id) {
        newState = { ...defaultState, theme: state.theme, sidebarCollapsed: state.sidebarCollapsed };
        const storedWorkspace = readStoredWorkspace(action.payload.id);
        newState.allWorkspacesSelected = storedWorkspace === 'all';
        newState.activeWorkspaceId = newState.allWorkspacesSelected ? null : storedWorkspace;
      }
      newState.currentUser = action.payload;
      sessionStorage.setItem(STORAGE_KEY_USER, JSON.stringify(action.payload));
      break;

    case 'UPDATE_USER_PROFILE': {
      const updatedUser = { ...state.currentUser, ...action.payload };
      newState.currentUser = updatedUser;
      newState.users = (state.users || []).map(u => u.id === updatedUser.id ? updatedUser : u);
      sessionStorage.setItem(STORAGE_KEY_USER, JSON.stringify(updatedUser));
      break;
    }

    case 'LOGOUT':
      newState = { ...defaultState, theme: state.theme, sidebarCollapsed: state.sidebarCollapsed };
      newState.currentUser = null;
      sessionStorage.removeItem(STORAGE_KEY_USER);
      localStorage.removeItem(STORAGE_KEY_USER);
      break;

    case 'TOGGLE_THEME':
      newState.theme = state.theme === 'light' ? 'dark' : 'light';
      break;

    case 'TOGGLE_SIDEBAR':
      newState.sidebarCollapsed = !state.sidebarCollapsed;
      break;

    case 'TOGGLE_AI_ADVISOR':
      newState.aiAdvisorOpen = !state.aiAdvisorOpen;
      break;

    case 'SET_ACTIVE_PROJECT':
      newState.activeProjectId = action.payload;
      break;

    // Workspaces
    case 'SET_WORKSPACES': {
      const wsList = Array.isArray(action.payload) ? action.payload : [];
      newState.workspaces = wsList;
      if (newState.allWorkspacesSelected) {
        newState.activeWorkspace = null;
        newState.activeWorkspaceId = null;
        newState.workspaceMembers = [];
      } else if (newState.activeWorkspaceId) {
        const found = wsList.find(w => w.id === newState.activeWorkspaceId);
        if (found) {
          newState.activeWorkspace = found;
          if (Array.isArray(found.members) && found.members.length > 0) {
            newState.workspaceMembers = found.members;
          }
        } else if (wsList.length > 0) {
          newState.activeWorkspace = wsList[0];
          newState.activeWorkspaceId = wsList[0].id;
          if (Array.isArray(wsList[0].members) && wsList[0].members.length > 0) {
            newState.workspaceMembers = wsList[0].members;
          }
          storeWorkspace(state.currentUser?.id, wsList[0].id);
        } else {
          newState.activeWorkspace = null;
          newState.activeWorkspaceId = null;
          newState.workspaceMembers = [];
          storeWorkspace(state.currentUser?.id, null);
        }
      } else if (wsList.length > 0) {
        newState.activeWorkspace = wsList[0];
        newState.activeWorkspaceId = wsList[0].id;
        if (Array.isArray(wsList[0].members) && wsList[0].members.length > 0) {
          newState.workspaceMembers = wsList[0].members;
        }
        storeWorkspace(state.currentUser?.id, wsList[0].id);
      } else {
        newState.activeWorkspace = null;
        newState.activeWorkspaceId = null;
        newState.workspaceMembers = [];
        storeWorkspace(state.currentUser?.id, null);
      }
      break;
    }

    case 'SET_ACTIVE_WORKSPACE': {
      const ws = action.payload;
      newState.activeWorkspace = ws || null;
      newState.activeWorkspaceId = ws ? ws.id : null;
      newState.allWorkspacesSelected = !ws;
      if (ws && ws.id) {
        storeWorkspace(state.currentUser?.id, ws.id);
        if (Array.isArray(ws.members) && ws.members.length > 0) {
          newState.workspaceMembers = ws.members;
        }
      } else {
        storeWorkspace(state.currentUser?.id, 'all');
        newState.workspaceMembers = [];
      }
      break;
    }

    case 'SET_WORKSPACE_MEMBERS': {
      newState.workspaceMembers = Array.isArray(action.payload) ? action.payload : [];
      break;
    }

    case 'ADD_WORKSPACE_MEMBER': {
      const member = action.payload;
      const currentMembers = Array.isArray(state.workspaceMembers) ? state.workspaceMembers : [];
      const mUserId = member.user_id || member.userId || member.user?.id || member.id;
      const exists = currentMembers.some(m => (m.user_id || m.userId || m.user?.id || m.id) === mUserId);
      newState.workspaceMembers = exists
        ? currentMembers.map(m => ((m.user_id || m.userId || m.user?.id || m.id) === mUserId ? { ...m, ...member, status: 'active' } : m))
        : [...currentMembers, member];

      newState.workspaces = (state.workspaces || []).map(w => {
        if (w.id === (member.workspace_id || state.activeWorkspaceId)) {
          const wMembers = Array.isArray(w.members) ? w.members : [];
          const wExists = wMembers.some(m => (m.user_id || m.userId || m.user?.id || m.id) === mUserId);
          return {
            ...w,
            memberCount: wExists ? w.memberCount : (w.memberCount || 0) + 1,
            members: wExists
              ? wMembers.map(m => ((m.user_id || m.userId || m.user?.id || m.id) === mUserId ? { ...m, ...member, status: 'active' } : m))
              : [...wMembers, member]
          };
        }
        return w;
      });
      break;
    }

    case 'REMOVE_WORKSPACE_MEMBER': {
      const { workspaceId, userId } = action.payload;
      newState.workspaceMembers = (state.workspaceMembers || []).filter(m => (m.user_id || m.userId || m.user?.id || m.id) !== userId);
      newState.workspaces = (state.workspaces || []).map(w => {
        if (w.id === (workspaceId || state.activeWorkspaceId)) {
          const wMembers = Array.isArray(w.members) ? w.members : [];
          return {
            ...w,
            memberCount: Math.max(0, (w.memberCount || 1) - 1),
            members: wMembers.filter(m => (m.user_id || m.userId || m.user?.id || m.id) !== userId)
          };
        }
        return w;
      });
      break;
    }

    // Projects
    case 'ADD_PROJECT': {
      const newProj = {
        ...action.payload,
        budget: parseInt(action.payload.budget || 0),
        spent: parseInt(action.payload.spent || 0),
        milestones: Array.isArray(action.payload.milestones) ? action.payload.milestones : []
      };
      newState.projects = [newProj, ...state.projects.filter(p => p.id !== newProj.id)];
      // Sync budgetData as well
      newState.budgetData = {
        ...state.budgetData,
        [newProj.id]: {
          total: newProj.budget,
          spent: 0,
          monthlyBurn: Math.round(newProj.budget / 6),
          monthsRemaining: 6,
          categories: { design: 0, development: newProj.budget, qa: 0, infrastructure: 0, management: 0 }
        }
      };
      break;
    }

    case 'UPDATE_PROJECT':
      newState.projects = state.projects.map(p => p.id === action.payload.id ? { ...p, ...action.payload } : p);
      if (newState.budgetData && newState.budgetData[action.payload.id]) {
        newState.budgetData = {
          ...newState.budgetData,
          [action.payload.id]: {
            ...newState.budgetData[action.payload.id],
            ...(action.payload.budget !== undefined ? { total: action.payload.budget } : {}),
            ...(action.payload.spent !== undefined ? { spent: action.payload.spent } : {})
          }
        };
      }
      break;

    case 'UPDATE_BUDGET':
      newState.budgetData = {
        ...state.budgetData,
        [action.payload.projectId]: {
          ...state.budgetData[action.payload.projectId],
          ...action.payload.updates
        }
      };
      if (action.payload.updates.total !== undefined || action.payload.updates.spent !== undefined) {
        newState.projects = state.projects.map(p => 
          p.id === action.payload.projectId ? {
            ...p,
            ...(action.payload.updates.total !== undefined ? { budget: action.payload.updates.total } : {}),
            ...(action.payload.updates.spent !== undefined ? { spent: action.payload.updates.spent } : {})
          } : p
        );
      }
      break;

    case 'DELETE_PROJECT':
      newState.projects = state.projects.filter(p => p.id !== action.payload);
      break;

    case 'SET_MONITOR_ALERTS':
      newState.silentMonitorAlerts = action.payload || [];
      break;

    // Tasks
    case 'ADD_TASK':
      newState.tasks = [...state.tasks, action.payload];
      break;

    case 'UPDATE_TASK':
      newState.tasks = state.tasks.map(t => t.id === action.payload.id ? { ...t, ...action.payload } : t);
      break;

    case 'START_TASK': {
      const { taskId, assigneeName } = action.payload;
      const targetTask = state.tasks.find(t => t.id === taskId);
      if (targetTask) {
        const timeNow = new Date().toISOString();
        const startNote = {
          timestamp: timeNow,
          note: `${assigneeName} started working on the task.`,
          progress: targetTask.progress || 0
        };
        
        newState.tasks = state.tasks.map(t => 
          t.id === taskId 
            ? { 
                ...t, 
                status: 'In Progress', 
                startedAt: timeNow, 
                lastUpdated: timeNow,
                progressNotes: [startNote, ...(t.progressNotes || [])] 
              } 
            : t
        );

        const proj = state.projects.find(p => p.id === targetTask.projectId);
        const newNotifs = [];
        if (proj) {
          const notifMsg = `${assigneeName} has started working on '${targetTask.title}'.`;
          if (proj.managerId) {
            newNotifs.push({
              id: `notif_${Date.now()}_m`,
              type: 'task_update',
              title: 'Task Started',
              message: notifMsg,
              projectId: proj.id,
              taskId: taskId,
              timestamp: timeNow,
              priority: 'Normal',
              read: false,
              recipientId: proj.managerId,
              navigateTo: '/daily-plan'
            });
          }
          if (proj.pmoId && proj.pmoId !== proj.managerId) {
            newNotifs.push({
              id: `notif_${Date.now()}_p`,
              type: 'task_update',
              title: 'Task Started',
              message: notifMsg,
              projectId: proj.id,
              taskId: taskId,
              timestamp: timeNow,
              priority: 'Normal',
              read: false,
              recipientId: proj.pmoId,
              navigateTo: '/daily-plan'
            });
          }
        }
        newState.notifications = [...newNotifs, ...state.notifications];
      }
      break;
    }

    case 'UPDATE_TASK_PROGRESS_WITH_NOTE': {
      const { taskId, progress, note, assigneeName } = action.payload;
      const targetTask = state.tasks.find(t => t.id === taskId);
      if (targetTask) {
        const timeNow = new Date().toISOString();
        const progressNote = {
          timestamp: timeNow,
          note: note || `Progress updated to ${progress}%.`,
          progress: progress
        };

        newState.tasks = state.tasks.map(t => 
          t.id === taskId 
            ? { 
                ...t, 
                progress: progress,
                lastUpdated: timeNow,
                progressNotes: [progressNote, ...(t.progressNotes || [])] 
              } 
            : t
        );

        const proj = state.projects.find(p => p.id === targetTask.projectId);
        const newNotifs = [];
        if (proj) {
          const notifMsg = `${assigneeName} updated the task progress to ${progress}%.`;
          if (proj.managerId) {
            newNotifs.push({
              id: `notif_${Date.now()}_m`,
              type: 'task_update',
              title: 'Task Progress Updated',
              message: notifMsg,
              projectId: proj.id,
              taskId: taskId,
              timestamp: timeNow,
              priority: 'Normal',
              read: false,
              recipientId: proj.managerId,
              navigateTo: '/daily-plan'
            });
          }
          if (proj.pmoId && proj.pmoId !== proj.managerId) {
            newNotifs.push({
              id: `notif_${Date.now()}_p`,
              type: 'task_update',
              title: 'Task Progress Updated',
              message: notifMsg,
              projectId: proj.id,
              taskId: taskId,
              timestamp: timeNow,
              priority: 'Normal',
              read: false,
              recipientId: proj.pmoId,
              navigateTo: '/daily-plan'
            });
          }
        }
        newState.notifications = [...newNotifs, ...state.notifications];
      }
      break;
    }

    case 'COMPLETE_TASK': {
      const { taskId, assigneeName } = action.payload;
      const targetTask = state.tasks.find(t => t.id === taskId);
      if (targetTask) {
        const timeNow = new Date().toISOString();
        const completeNote = {
          timestamp: timeNow,
          note: `Task marked as completed by ${assigneeName}.`,
          progress: 100
        };

        newState.tasks = state.tasks.map(t => 
          t.id === taskId 
            ? { 
                ...t, 
                status: 'Completed',
                progress: 100,
                completedAt: timeNow,
                lastUpdated: timeNow,
                progressNotes: [completeNote, ...(t.progressNotes || [])] 
              } 
            : t
        );

        const completionRecord = {
          ...targetTask,
          status: 'Completed',
          progress: 100,
          completedAt: timeNow,
          loggedHours: targetTask.loggedHours || targetTask.estimatedHours || 8
        };
        newState.taskCompletionHistory = [completionRecord, ...(state.taskCompletionHistory || [])];

        const proj = state.projects.find(p => p.id === targetTask.projectId);
        const newNotifs = [];
        if (proj) {
          const notifMsg = `${assigneeName} has completed '${targetTask.title}'.`;
          if (proj.managerId) {
            newNotifs.push({
              id: `notif_${Date.now()}_m`,
              type: 'task_update',
              title: 'Task Completed',
              message: notifMsg,
              projectId: proj.id,
              taskId: taskId,
              timestamp: timeNow,
              priority: 'High',
              read: false,
              recipientId: proj.managerId,
              navigateTo: '/daily-plan'
            });
          }
          if (proj.pmoId && proj.pmoId !== proj.managerId) {
            newNotifs.push({
              id: `notif_${Date.now()}_p`,
              type: 'task_update',
              title: 'Task Completed',
              message: notifMsg,
              projectId: proj.id,
              taskId: taskId,
              timestamp: timeNow,
              priority: 'High',
              read: false,
              recipientId: proj.pmoId,
              navigateTo: '/daily-plan'
            });
          }
        }
        newState.notifications = [...newNotifs, ...state.notifications];
      }
      break;
    }

    case 'PAUSE_TASK': {
      const { taskId, assigneeName } = action.payload;
      const targetTask = state.tasks.find(t => t.id === taskId);
      if (targetTask) {
        const timeNow = new Date().toISOString();
        const pauseNote = {
          timestamp: timeNow,
          note: `${assigneeName} paused the task.`,
          progress: targetTask.progress || 0
        };

        newState.tasks = state.tasks.map(t => 
          t.id === taskId 
            ? { 
                ...t, 
                status: 'Paused',
                lastUpdated: timeNow,
                progressNotes: [pauseNote, ...(t.progressNotes || [])] 
              } 
            : t
        );

        const proj = state.projects.find(p => p.id === targetTask.projectId);
        const newNotifs = [];
        if (proj) {
          const notifMsg = `${assigneeName} paused working on '${targetTask.title}'.`;
          if (proj.managerId) {
            newNotifs.push({
              id: `notif_${Date.now()}_m`,
              type: 'task_update',
              title: 'Task Paused',
              message: notifMsg,
              projectId: proj.id,
              taskId: taskId,
              timestamp: timeNow,
              priority: 'Normal',
              read: false,
              recipientId: proj.managerId,
              navigateTo: '/daily-plan'
            });
          }
        }
        newState.notifications = [...newNotifs, ...state.notifications];
      }
      break;
    }

    case 'RESUME_TASK': {
      const { taskId, assigneeName } = action.payload;
      const targetTask = state.tasks.find(t => t.id === taskId);
      if (targetTask) {
        const timeNow = new Date().toISOString();
        const resumeNote = {
          timestamp: timeNow,
          note: `${assigneeName} resumed working on the task.`,
          progress: targetTask.progress || 0
        };

        newState.tasks = state.tasks.map(t => 
          t.id === taskId 
            ? { 
                ...t, 
                status: 'In Progress',
                lastUpdated: timeNow,
                progressNotes: [resumeNote, ...(t.progressNotes || [])] 
              } 
            : t
        );

        const proj = state.projects.find(p => p.id === targetTask.projectId);
        const newNotifs = [];
        if (proj) {
          const notifMsg = `${assigneeName} resumed working on '${targetTask.title}'.`;
          if (proj.managerId) {
            newNotifs.push({
              id: `notif_${Date.now()}_m`,
              type: 'task_update',
              title: 'Task Resumed',
              message: notifMsg,
              projectId: proj.id,
              taskId: taskId,
              timestamp: timeNow,
              priority: 'Normal',
              read: false,
              recipientId: proj.managerId,
              navigateTo: '/daily-plan'
            });
          }
        }
        newState.notifications = [...newNotifs, ...state.notifications];
      }
      break;
    }

    case 'UPDATE_TASK_STATUS': {
      newState.tasks = state.tasks.map(t => t.id === action.payload.id ? { ...t, status: action.payload.status } : t);
      if (action.payload.status === 'Completed') {
        const completedTask = state.tasks.find(t => t.id === action.payload.id);
        if (completedTask) {
          const completionRecord = {
            ...completedTask,
            status: 'Completed',
            progress: 100,
            completedAt: new Date().toISOString(),
            loggedHours: completedTask.loggedHours || completedTask.estimatedHours || 8
          };
          newState.taskCompletionHistory = [completionRecord, ...(state.taskCompletionHistory || [])];
        }
      }
      break;
    }

    case 'CLOSE_TASK': {
      const taskToClose = state.tasks.find(t => t.id === action.payload);
      newState.tasks = state.tasks.map(t => t.id === action.payload ? { ...t, status: 'Completed', progress: 100 } : t);
      if (taskToClose) {
        const completionRecord = {
          ...taskToClose,
          status: 'Completed',
          progress: 100,
          completedAt: new Date().toISOString(),
          loggedHours: taskToClose.loggedHours || taskToClose.estimatedHours || 8
        };
        newState.taskCompletionHistory = [completionRecord, ...(state.taskCompletionHistory || [])];
      }
      break;
    }

    case 'RECORD_TASK_COMPLETION':
      newState.taskCompletionHistory = [action.payload, ...(state.taskCompletionHistory || [])];
      break;

    case 'REASSIGN_TASK':
      newState.tasks = state.tasks.map(t => t.id === action.payload.id ? { ...t, assigneeId: action.payload.newAssigneeId } : t);
      break;

    case 'DELETE_TASK':
      newState.tasks = state.tasks.filter(t => t.id !== action.payload);
      break;

    case 'ADD_DEPENDENCY':
      newState.dependencies = [...state.dependencies, action.payload];
      break;

    case 'DELETE_DEPENDENCY':
      newState.dependencies = state.dependencies.filter(d => d.id !== action.payload);
      break;

    case 'ADD_NOTIFICATION': {
      const notif = { ...action.payload };
      if (!notif.id) {
        notif.id = `notif_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
      }
      newState.notifications = [notif, ...state.notifications];
      break;
    }

    case 'MARK_NOTIFICATION_READ':
      newState.notifications = state.notifications.map(n => n.id === action.payload ? { ...n, read: true } : n);
      break;

    case 'MARK_ALL_NOTIFICATIONS_READ':
      newState.notifications = state.notifications.map(n => ({ ...n, read: true }));
      break;

    case 'DELETE_NOTIFICATION':
      newState.notifications = state.notifications.filter(n => n.id !== action.payload);
      break;

    // Escalations
    case 'ADD_ESCALATION':
      newState.escalations = [action.payload, ...state.escalations];
      break;

    case 'UPDATE_ESCALATION':
      newState.escalations = state.escalations.map(esc => esc.id === action.payload.id ? { ...esc, ...action.payload } : esc);
      break;

    case 'RESOLVE_ESCALATION': {
      // The payload may be an ID string directly, or an object. Let's support both
      const escId = typeof action.payload === 'string' ? action.payload : action.payload.id;
      newState.escalations = state.escalations.map(esc => esc.id === escId ? { ...esc, status: 'Resolved' } : esc);
      break;
    }

    // Risks
    case 'ADD_RISK':
      newState.risks = [action.payload, ...state.risks];
      break;

    case 'UPDATE_RISK':
      newState.risks = state.risks.map(r => r.id === action.payload.id ? { ...r, ...action.payload } : r);
      break;

    // Feeds & Logs
    case 'ADD_ACTIVITY':
      newState.activityFeed = [action.payload, ...state.activityFeed];
      break;

    case 'ADD_AUDIT_LOG':
      newState.auditLog = [
        {
          id: `audit_${Date.now()}`,
          timestamp,
          userId: state.currentUser?.id || 'system',
          ...action.payload
        },
        ...state.auditLog
      ];
      break;

    // Vendors
    case 'ADD_VENDOR':
      newState.vendors = [...state.vendors, action.payload];
      break;

    case 'UPDATE_VENDOR':
      newState.vendors = state.vendors.map(v => v.id === action.payload.id ? { ...v, ...action.payload } : v);
      break;

    // Change Requests
    case 'ADD_CHANGE_REQUEST':
      newState.changeRequests = [action.payload, ...state.changeRequests];
      break;

    case 'UPDATE_CHANGE_REQUEST':
      newState.changeRequests = state.changeRequests.map(cr => cr.id === action.payload.id ? { ...cr, ...action.payload } : cr);
      break;

    case 'APPROVE_CHANGE_REQUEST':
      newState.changeRequests = state.changeRequests.map(cr => {
        if (cr.id === action.payload.id) {
          const updatedChain = cr.approvalChain.map(ch => ch.role === action.payload.role ? { ...ch, approved: true, note: action.payload.note } : ch);
          const allApproved = updatedChain.every(ch => ch.approved === true);
          return {
            ...cr,
            approvalChain: updatedChain,
            status: allApproved ? 'Approved' : cr.status
          };
        }
        return cr;
      });
      break;

    // Knowledge Base
    case 'ADD_KNOWLEDGE':
      newState.knowledgeBase = [action.payload, ...state.knowledgeBase];
      break;

    // Daily Plan Items
    case 'ADD_PLAN_ITEM':
      newState.dailyPlanItems = [...(state.dailyPlanItems || []), action.payload];
      break;

    case 'UPDATE_PLAN_ITEM':
      newState.dailyPlanItems = (state.dailyPlanItems || []).map(item => 
        item.id === action.payload.id ? { ...item, ...action.payload } : item
      );
      break;

    case 'DELETE_PLAN_ITEM':
      newState.dailyPlanItems = (state.dailyPlanItems || []).filter(item => item.id !== action.payload);
      break;

    // Activity Requests
    case 'ADD_ACTIVITY_REQUEST':
      newState.activityRequests = [action.payload, ...(state.activityRequests || [])];
      break;

    case 'UPDATE_ACTIVITY_REQUEST':
      newState.activityRequests = (state.activityRequests || []).map(r =>
        r.id === action.payload.id ? { ...r, ...action.payload } : r
      );
      break;

    // Microsoft Outlook & Teams Integrations
    case 'CONNECT_INTEGRATION':
    case 'DISCONNECT_INTEGRATION':
    case 'SYNC_EXTERNAL_CALENDAR':
      // Provider credentials and synchronization will be configured by the organization.
      newState.integrations = { teamsConnected: false, outlookConnected: false };
      break;

    case 'SCHEDULE_MEETING':
      newState.meetings = [action.payload, ...(state.meetings || [])];
      break;

    case 'UPDATE_MEETING':
      newState.meetings = (state.meetings || []).map(m => m.id === action.payload.id ? { ...m, ...action.payload } : m);
      break;

    case 'DELETE_MEETING':
      newState.meetings = (state.meetings || []).filter(m => m.id !== action.payload);
      break;

    case 'ADD_ASSUMPTION':
      newState.assumptions = [action.payload, ...(state.assumptions || [])];
      break;
    case 'UPDATE_ASSUMPTION':
      newState.assumptions = (state.assumptions || []).map(x => x.id === action.payload.id ? action.payload : x);
      break;
    case 'DELETE_ASSUMPTION':
      newState.assumptions = (state.assumptions || []).filter(x => x.id !== action.payload);
      break;

    case 'ADD_ISSUE':
      newState.issues = [action.payload, ...(state.issues || [])];
      break;
    case 'UPDATE_ISSUE':
      newState.issues = (state.issues || []).map(x => x.id === action.payload.id ? action.payload : x);
      break;
    case 'DELETE_ISSUE':
      newState.issues = (state.issues || []).filter(x => x.id !== action.payload);
      break;

    case 'ADD_PROGRAM':
      newState.programs = [action.payload, ...(state.programs || [])];
      break;
    case 'UPDATE_PROGRAM':
      newState.programs = (state.programs || []).map(x => x.id === action.payload.id ? action.payload : x);
      break;
    case 'DELETE_PROGRAM':
      newState.programs = (state.programs || []).filter(x => x.id !== action.payload);
      break;

    case 'ADD_BENEFIT':
      newState.benefits = [action.payload, ...(state.benefits || [])];
      break;
    case 'UPDATE_BENEFIT':
      newState.benefits = (state.benefits || []).map(x => x.id === action.payload.id ? action.payload : x);
      break;
    case 'DELETE_BENEFIT':
      newState.benefits = (state.benefits || []).filter(x => x.id !== action.payload);
      break;

    case 'ADD_DOCUMENT':
      newState.documents = [action.payload, ...(state.documents || [])];
      break;
    case 'UPDATE_DOCUMENT':
      newState.documents = (state.documents || []).map(x => x.id === action.payload.id ? action.payload : x);
      break;
    case 'DELETE_DOCUMENT':
      newState.documents = (state.documents || []).filter(x => x.id !== action.payload);
      break;

    case 'ADD_CONTRACT':
      newState.contracts = [action.payload, ...(state.contracts || [])];
      break;
    case 'UPDATE_CONTRACT':
      newState.contracts = (state.contracts || []).map(x => x.id === action.payload.id ? action.payload : x);
      break;
    case 'DELETE_CONTRACT':
      newState.contracts = (state.contracts || []).filter(x => x.id !== action.payload);
      break;

    default:
      return state;
  }

  // Save UI preferences only to localStorage
  const uiSettings = {
    theme: newState.theme,
    sidebarCollapsed: newState.sidebarCollapsed,
    aiAdvisorOpen: newState.aiAdvisorOpen,
    activeProjectId: newState.activeProjectId
  };
  localStorage.setItem(STORAGE_KEY_STATE, JSON.stringify(uiSettings));

  return newState;
}

export function AppProvider({ children }) {
  const [state, dispatch] = useReducer(appReducer, null, getInitialState);
  const [isLoading, setIsLoading] = useState(true);
  const [loadingProgress, setLoadingProgress] = useState(0);
  const [sessionReady, setSessionReady] = useState(false);
  const [dataError, setDataError] = useState('');
  const dataSequence = React.useRef(0);
  const routeDataSequence = React.useRef(0);
  const lastScrollAt = React.useRef(0);
  const initialLoadInFlight = React.useRef(false);
  const queuedRevision = React.useRef(false);
  useEffect(() => {
    let scrollEndTimer;
    const noteScroll = () => {
      lastScrollAt.current = Date.now();
      document.documentElement.classList.add('pmo-scrolling');
      clearTimeout(scrollEndTimer);
      scrollEndTimer = setTimeout(() => document.documentElement.classList.remove('pmo-scrolling'), 300);
    };
    document.addEventListener('scroll', noteScroll, { capture: true, passive: true });
    return () => {
      document.removeEventListener('scroll', noteScroll, true);
      clearTimeout(scrollEndTimer);
      document.documentElement.classList.remove('pmo-scrolling');
    };
  }, []);
  const waitForScrollIdle = useCallback(async () => {
    while (Date.now() - lastScrollAt.current < 300) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }, []);
  useEffect(() => {
    const expired = () => {
      dataSequence.current++;
      setDataError('');
      dispatch({ type: 'LOGOUT' });
    };
    window.addEventListener('pmo-session-expired', expired);
    return () => window.removeEventListener('pmo-session-expired', expired);
  }, []);

  // Helper to load all PMO entities from database
  const fetchAllData = useCallback(async (onProgress, background = false) => {
    const request = ++dataSequence.current;
    setDataError('');
    const page = window.location.pathname;
    const selectedExtras = new Set(routeExtraKeys(page));
    const extra = key => selectedExtras.has(key);
    const workspaceQuery = state.activeWorkspaceId ? '?workspaceId=' + encodeURIComponent(state.activeWorkspaceId) : '';
    const failedRequests = [];
    let startedRequests = 0;
    let completedRequests = 0;
    const reportProgress = percentage => {
      if (request === dataSequence.current) onProgress?.(percentage);
    };
    const safeGet = endpoint => {
      startedRequests += 1;
      const response = api.get(endpoint).catch(error => {
        failedRequests.push({ endpoint: endpoint.split('?')[0], status: error.status || 'network' });
        throw error;
      });
      if (!onProgress) return response;
      return response.finally(() => {
        completedRequests += 1;
        reportProgress(10 + Math.round((completedRequests / startedRequests) * 75));
      });
    };

    try {
      const responses = await Promise.allSettled([
        safeGet('/projects' + workspaceQuery),
        safeGet('/tasks' + workspaceQuery),
        safeGet('/users' + workspaceQuery),
        safeGet('/risks' + workspaceQuery),
        safeGet('/escalations' + workspaceQuery),
        safeGet('/notifications' + workspaceQuery),
        safeGet('/dependencies' + workspaceQuery),
        (extra('activityFeed') ? safeGet('/activity-feed' + workspaceQuery) : Promise.resolve([])),
        (extra('auditLog') ? safeGet('/audit-logs' + workspaceQuery) : Promise.resolve([])),
        (extra('knowledgeBase') ? safeGet('/knowledge-base' + workspaceQuery) : Promise.resolve([])),
        (['manager', 'leadership'].includes(String(state.currentUser?.role || '').toLowerCase()) ? safeGet('/budget' + workspaceQuery) : Promise.resolve([])),
        (extra('vendors') ? safeGet('/vendors' + workspaceQuery) : Promise.resolve([])),
        (canReadChangeRequests(state.currentUser?.role) ? safeGet('/change-requests' + workspaceQuery) : Promise.resolve([])),
        (extra('meetings') ? safeGet('/meetings' + workspaceQuery) : Promise.resolve([])),
        (extra('dailyPlanItems') ? safeGet('/daily-plan' + workspaceQuery) : Promise.resolve([])),
        safeGet('/task-history' + workspaceQuery),
        (extra('activityRequests') ? safeGet('/activity-requests' + workspaceQuery) : Promise.resolve([])),
        safeGet('/assumptions' + workspaceQuery),
        safeGet('/issues' + workspaceQuery),
        (extra('programs') ? safeGet('/programs' + workspaceQuery) : Promise.resolve([])),
        (extra('benefits') ? safeGet('/benefits' + workspaceQuery) : Promise.resolve([])),
        (extra('documents') ? safeGet('/documents' + workspaceQuery) : Promise.resolve([])),
        (extra('contracts') ? safeGet('/contracts' + workspaceQuery) : Promise.resolve([])),
        safeGet('/workspaces')
      ]);
      reportProgress(85);
      const failedCore = [0, 1, 23].some(index => responses[index].status === 'rejected');
      if (failedCore) throw new Error('Projects, tasks, or workspaces could not be loaded. Please retry.');
      const failedOptional = responses.filter((result, index) => ![0, 1, 23].includes(index) && result.status === 'rejected').length;
      if (failedOptional && request === dataSequence.current) {
        console.warn('[AppContext] Workspace requests failed:', failedRequests);
        const section = failedRequests[0]?.endpoint?.slice(1).replaceAll('-', ' ') || 'workspace data';
        setDataError(`${section} could not be refreshed${failedRequests[0]?.status ? ` (${failedRequests[0].status})` : ''}. Retry loading.`);
      }
      const [
        projects,
        tasks,
        users,
        risks,
        escalations,
        notifications,
        dependencies,
        activityFeed,
        auditLogs,
        knowledgeBase,
        budgets,
        vendors,
        changeRequests,
        meetings,
        dailyPlanItems,
        taskHistory,
        activityRequests,
        assumptions,
        issues,
        programs,
        benefits,
        documents,
        contracts,
        workspaces
      ] = responses.map(result => result.status === 'fulfilled' ? result.value : []);

      const ensureArray = (data) => Array.isArray(data) ? data : [];

      const safeProjects = ensureArray(projects);
      const safeTasks = ensureArray(tasks);
      const safeUsers = ensureArray(users);
      const safeRisks = ensureArray(risks);
      const safeEscalations = ensureArray(escalations);
      const safeNotifications = ensureArray(notifications);
      const safeDependencies = ensureArray(dependencies);
      const safeActivityFeed = ensureArray(activityFeed);
      const safeAuditLogs = ensureArray(auditLogs);
      const safeKnowledgeBase = ensureArray(knowledgeBase);
      const safeVendors = ensureArray(vendors);
      const safeChangeRequests = ensureArray(changeRequests);
      const safeMeetings = ensureArray(meetings);
      const safeDailyPlanItems = ensureArray(dailyPlanItems);
      const safeTaskHistory = ensureArray(taskHistory);
      const safeActivityRequests = ensureArray(activityRequests);
      const safeAssumptions = ensureArray(assumptions);
      const safeIssues = ensureArray(issues);
      const safePrograms = ensureArray(programs);
      const safeBenefits = ensureArray(benefits);
      const safeDocuments = ensureArray(documents);
      const safeContracts = ensureArray(contracts);
      const safeWorkspaces = ensureArray(workspaces);

      // Convert budgets array to budgetData object keyed by project id
      const budgetData = {};
      if (Array.isArray(budgets)) {
        budgets.forEach(b => {
          if (b && b.projectId) {
            budgetData[b.projectId] = {
              total: parseInt(b.total || 0),
              spent: Number(b.spent || 0),
              legacySpent: Number(b.legacySpent || 0),
              monthlyBurn: parseInt(b.monthlyBurn || 0),
              monthsRemaining: b.monthsRemaining || 0,
              categories: b.categories || []
            };
          }
        });
      }
      const financialProjects = safeProjects.map(project => budgetData[project.id]
        ? { ...project, spent: budgetData[project.id].spent, budget: budgetData[project.id].total, legacySpent: budgetData[project.id].legacySpent }
        : project);

      console.log('[fetchAllData] Results - projects:', safeProjects.length, 'tasks:', safeTasks.length, 'users:', safeUsers.length, 'workspaces:', safeWorkspaces.length);

      let activeWs = safeWorkspaces.find(w => w.id === state.activeWorkspaceId) || null;
      let activeWsId = state.activeWorkspaceId;
      if (safeWorkspaces.length > 0 && !state.allWorkspacesSelected) {
        if (!activeWsId || !safeWorkspaces.some(w => w.id === activeWsId)) {
          let visibleProjects = safeProjects;
          if (workspaceQuery) {
            try { visibleProjects = await api.get('/projects'); }
            catch { visibleProjects = safeProjects; }
          }
          const projectCounts = new Map();
          for (const project of Array.isArray(visibleProjects) ? visibleProjects : []) {
            projectCounts.set(project.workspace_id, (projectCounts.get(project.workspace_id) || 0) + 1);
          }
          activeWs = safeWorkspaces.reduce((best, workspace) =>
            (projectCounts.get(workspace.id) || 0) > (projectCounts.get(best.id) || 0) ? workspace : best
          , safeWorkspaces[0]);
          activeWsId = activeWs.id;
          storeWorkspace(state.currentUser?.id, activeWsId);
        } else {
          activeWs = safeWorkspaces.find(w => w.id === activeWsId) || safeWorkspaces[0];
        }
      }

      let activeWsMembers = activeWs?.members || [];
      if (activeWsId) {
        try {
          const memRes = await api.get(`/workspaces/${activeWsId}/members`);
          if (Array.isArray(memRes)) {
            activeWsMembers = memRes;
          }
        } catch (mErr) {
          console.warn('[fetchAllData] Failed to fetch active workspace members:', mErr.message);
        }
      }

      if (request !== dataSequence.current) return { success: false, error: 'Session changed.' };
      if (background) await waitForScrollIdle();
      if (request !== dataSequence.current) return { success: false, error: 'Session changed.' };
      reportProgress(95);
      const update = {
        type: 'INITIALIZE_DATA',
        payload: {
          projects: financialProjects,
          tasks: safeTasks,
          users: safeUsers,
          risks: safeRisks,
          escalations: safeEscalations,
          notifications: safeNotifications,
          dependencies: safeDependencies,
          ...(extra('activityFeed') ? { activityFeed: safeActivityFeed } : {}),
          ...(extra('auditLog') ? { auditLog: safeAuditLogs } : {}),
          ...(extra('knowledgeBase') ? { knowledgeBase: safeKnowledgeBase } : {}),
          budgetData,
          ...(extra('vendors') ? { vendors: safeVendors } : {}),
          changeRequests: safeChangeRequests,
          ...(extra('meetings') ? { meetings: safeMeetings } : {}),
          ...(extra('dailyPlanItems') ? { dailyPlanItems: safeDailyPlanItems } : {}),
          taskCompletionHistory: safeTaskHistory,
          ...(extra('activityRequests') ? { activityRequests: safeActivityRequests } : {}),
          assumptions: safeAssumptions,
          issues: safeIssues,
          ...(extra('programs') ? { programs: safePrograms } : {}),
          ...(extra('benefits') ? { benefits: safeBenefits } : {}),
          ...(extra('documents') ? { documents: safeDocuments } : {}),
          ...(extra('contracts') ? { contracts: safeContracts } : {}),
          workspaces: safeWorkspaces,
          activeWorkspace: activeWs,
          activeWorkspaceId: activeWsId,
          workspaceMembers: activeWsMembers
        }
      };
      if (background) React.startTransition(() => dispatch(update));
      else dispatch(update);
      reportProgress(100);
      return { success: true, activeWorkspaceId: activeWsId };
    } catch (err) {
      if (request !== dataSequence.current) return { success: false, error: 'Session changed.' };
      console.error('[AppContext] Failed to synchronize PMO data:', err);
      setDataError('Workspace data could not be loaded: ' + err.message);
      return { success: false, error: err.message, status: err.status, code: err.data?.code };
    }
  }, [state.activeWorkspaceId, state.currentUser?.role, waitForScrollIdle]);

  // Navigation only needs resources that are not part of the shared workspace snapshot.
  const fetchRouteData = useCallback(async (path) => {
    const sequence = ++routeDataSequence.current;
    const dataRequest = dataSequence.current;
    const keys = routeExtraKeys(path);
    if (!keys.length) return { success: true };
    const results = await Promise.allSettled(keys.map(key => api.get(routeExtraEndpoint(key, state.activeWorkspaceId))));
    if (sequence !== routeDataSequence.current || dataRequest !== dataSequence.current) return { success: false, error: 'Page changed.' };
    const payload = {};
    results.forEach((result, index) => {
      if (result.status === 'fulfilled' && Array.isArray(result.value)) payload[keys[index]] = result.value;
    });
    if (Object.keys(payload).length) React.startTransition(() => dispatch({ type: 'INITIALIZE_DATA', payload }));
    const failed = results.filter(result => result.status === 'rejected').length;
    if (failed) setDataError(`${failed} page section${failed === 1 ? '' : 's'} could not be loaded. Retry to load the missing data.`);
    return { success: failed === 0, error: failed ? 'Some page data could not be loaded.' : undefined };
  }, [state.activeWorkspaceId]);

  const fetchChangedData = useCallback(async resources => {
    const plan = liveRefreshPlan(resources, window.location.pathname, state.activeWorkspaceId, state.currentUser?.role);
    if (plan === null) return fetchAllData(undefined, true);
    if (!plan.length) return { success: true };
    const request = dataSequence.current;
    const results = await Promise.allSettled(plan.map(item => api.get(item.endpoint)));
    if (request !== dataSequence.current) return { success: false, error: 'Workspace changed.' };
    const payload = {};
    results.forEach((result, index) => {
      if (result.status === 'fulfilled' && Array.isArray(result.value)) payload[plan[index].key] = result.value;
    });
    if (Object.keys(payload).length) {
      await waitForScrollIdle();
      if (request !== dataSequence.current) return { success: false, error: 'Workspace changed.' };
      React.startTransition(() => dispatch({ type: 'INITIALIZE_DATA', payload }));
    }
    const failed = results.filter(result => result.status === 'rejected').length;
    if (failed) {
      const problem = results.findIndex(result => result.status === 'rejected');
      const section = plan[problem].key.replace(/([A-Z])/g, ' $1').toLowerCase();
      const status = results[problem].reason?.status;
      console.warn('[AppContext] Live refresh failed:', plan[problem].endpoint, status || results[problem].reason?.message);
      setDataError(`${section} could not be refreshed${status ? ` (${status})` : ''}. Retry loading.`);
    } else {
      setDataError('');
    }
    return { success: failed === 0 };
  }, [fetchAllData, state.activeWorkspaceId, state.currentUser?.role, waitForScrollIdle]);

  // Sync state modifications for UI-only variables to localStorage
  useEffect(() => {
    const uiSettings = {
      theme: state.theme,
      sidebarCollapsed: state.sidebarCollapsed,
      aiAdvisorOpen: state.aiAdvisorOpen,
      activeProjectId: state.activeProjectId
    };
    localStorage.setItem(STORAGE_KEY_STATE, JSON.stringify(uiSettings));
    
    // Synchronize document theme class
    if (state.theme === 'light') {
      document.body.classList.add('light-theme');
      document.documentElement.classList.remove('dark');
      document.documentElement.classList.add('light');
      document.documentElement.setAttribute('data-theme', 'light');
    } else {
      document.body.classList.remove('light-theme');
      document.documentElement.classList.add('dark');
      document.documentElement.classList.remove('light');
      document.documentElement.setAttribute('data-theme', 'dark');
    }
  }, [state.theme, state.sidebarCollapsed, state.aiAdvisorOpen, state.activeProjectId]);

  // Keep workspace members in sync with backend whenever active workspace changes
  useEffect(() => {
    if (!state?.activeWorkspaceId || !state?.currentUser || state.currentUser.role === 'access_admin') return;
    let isMounted = true;
    api.get(`/workspaces/${state.activeWorkspaceId}/members`)
      .then(members => {
        if (isMounted && Array.isArray(members)) {
          dispatch({ type: 'SET_WORKSPACE_MEMBERS', payload: members });
        }
      })
      .catch(err => {
        console.warn('[AppContext] Failed to refresh active workspace members:', err.message);
      });
    return () => { isMounted = false; };
  }, [state?.activeWorkspaceId, state?.currentUser]);

  // Browser storage is a UI cache; the server verifies every session.
  useEffect(() => {
    let active = true;
    const profileEndpoint = window.location.pathname.startsWith('/admin') ? '/auth/admin/me' : '/me';
    api.get(profileEndpoint).then(user => { if (active && user) dispatch({ type: 'SET_USER_DIRECT', payload: user }); })
      .catch(() => { if (active) { sessionStorage.removeItem(STORAGE_KEY_USER); localStorage.removeItem(STORAGE_KEY_USER); dispatch({ type: 'LOGOUT' }); } })
      .finally(() => { if (active) { setLoadingProgress(10); setSessionReady(true); } });
    return () => { active = false; };
  }, []);

  // Fetch all workspace data ONCE when user becomes authenticated
  const fetchedUserRef = React.useRef(null);

  useEffect(() => {
    if (!sessionReady) return;

    if (!state.currentUser) {
      dataSequence.current++;
      initialLoadInFlight.current = false;
      queuedRevision.current = false;
      fetchedUserRef.current = null;
      setDataError('');
      setIsLoading(false);
      return;
    }

    if (state.currentUser.status !== 'active' || state.currentUser.role === 'access_admin') {
      dataSequence.current++;
      initialLoadInFlight.current = false;
      queuedRevision.current = false;
      fetchedUserRef.current = null;
      setDataError('');
      setIsLoading(false);
      return;
    }

    const currentKey = `${state.currentUser.id}:${state.activeWorkspaceId || 'default'}`;
    if (fetchedUserRef.current === currentKey) {
      setIsLoading(false);
      return;
    }

    fetchedUserRef.current = currentKey;
    let active = true;
    initialLoadInFlight.current = true;
    setLoadingProgress(10);
    setIsLoading(true);
    fetchAllData(percentage => { if (active) setLoadingProgress(percentage); }).then(result => {
      if (active && result?.success && result.activeWorkspaceId) fetchedUserRef.current = `${state.currentUser.id}:${result.activeWorkspaceId}`;
    }).finally(() => {
      if (active) {
        initialLoadInFlight.current = false;
        setIsLoading(false);
        if (queuedRevision.current) {
          queuedRevision.current = false;
          window.dispatchEvent(new Event('pmo-refresh-after-load'));
        }
      }
    });
    return () => { active = false; };
  }, [sessionReady, state.currentUser, state.activeWorkspaceId, fetchAllData]);

  // Keep open sessions current when another user changes workspace data.
  useEffect(() => {
    if (!sessionReady || state.currentUser?.status !== 'active' || state.currentUser?.role === 'access_admin') return;

    let refreshTimer;
    let refreshRunning = false;
    const pendingResources = new Set();
    let notificationTimer;
    let notificationRunning = false;
    let notificationAgain = false;
    let disposed = false;
    const runRefresh = async () => {
      if (disposed) return;
      if (initialLoadInFlight.current) { queuedRevision.current = true; return; }
      if (!pendingResources.size) return;
      if (refreshRunning) return;
      refreshRunning = true;
      do {
        const resources = [...pendingResources];
        pendingResources.clear();
        await waitForScrollIdle();
        if (disposed) break;
        window.dispatchEvent(new CustomEvent('pmo-data-revision', { detail: { resources } }));
        if (resources.includes('*')) await fetchAllData(undefined, true);
        else await fetchChangedData(resources);
      } while (!disposed && pendingResources.size && document.visibilityState === 'visible');
      refreshRunning = false;
    };
    const refresh = (resource = '*') => {
      if (document.visibilityState !== 'visible') return;
      if (initialLoadInFlight.current) { queuedRevision.current = true; return; }
      pendingResources.add(resource);
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => { void runRefresh(); }, 750);
    };
    const refreshOnReturn = () => {
      if (document.visibilityState === 'visible') {
        refresh();
        scheduleNotifications();
      }
    };
    const refreshNotifications = async () => {
      if (disposed || document.visibilityState !== 'visible') return;
      if (initialLoadInFlight.current) return;
      if (notificationRunning) { notificationAgain = true; return; }
      notificationRunning = true;
      do {
        notificationAgain = false;
        try {
          const records = await api.get(workspaceEndpoint('/notifications', state.activeWorkspaceId));
          if (!disposed && Array.isArray(records)) {
            React.startTransition(() => dispatch({ type: 'INITIALIZE_DATA', payload: { notifications: records } }));
          }
        } catch (error) { console.warn('[Notifications] Live refresh failed:', error.message); }
      } while (!disposed && notificationAgain && document.visibilityState === 'visible');
      notificationRunning = false;
    };
    const scheduleNotifications = () => {
      clearTimeout(notificationTimer);
      notificationTimer = setTimeout(() => { void refreshNotifications(); }, 120);
    };
    const apiBase = import.meta.env.VITE_API_URL || '/api';
    const events = openVisibleEventStream(`${apiBase}/data/events?tabId=${encodeURIComponent(getTabId() || '')}`, {
      onNotification: scheduleNotifications,
      onReconnect: () => { refresh(); scheduleNotifications(); },
      onMessage: event => {
        let workspaceId = null;
        let resource = '*';
        try {
          const revision = JSON.parse(event.data);
          workspaceId = revision?.workspaceId || null;
          resource = revision?.resource || '*';
        } catch { /* Older servers send a global revision number. */ }
        const isPortfolioPage = window.location.pathname.startsWith('/workspaces') || window.location.pathname.startsWith('/dashboard/pmo');
        if (workspaceId && workspaceId !== state.activeWorkspaceId && !isPortfolioPage) return;
        refresh(resource);
      }
    });
    document.addEventListener('visibilitychange', refreshOnReturn);
    const refreshAfterLoad = () => refresh();
    window.addEventListener('pmo-refresh-after-load', refreshAfterLoad);
    const fallback = setInterval(() => {
      if (!events || events.readyState !== 1) { refresh(); scheduleNotifications(); }
    }, 60000);

    return () => {
      disposed = true;
      clearTimeout(refreshTimer);
      clearTimeout(notificationTimer);
      clearInterval(fallback);
      document.removeEventListener('visibilitychange', refreshOnReturn);
      window.removeEventListener('pmo-refresh-after-load', refreshAfterLoad);
      events?.close();
    };
  }, [sessionReady, state.currentUser?.id, state.currentUser?.status, state.currentUser?.role, state.activeWorkspaceId, fetchAllData, fetchChangedData, waitForScrollIdle]);

  // customDispatch interceptor implementing "wait for DB commit -> update state" flow
  const customDispatch = async (action) => {
    try {
      switch (action.type) {
        case 'UPDATE_USER_PROFILE': {
          const updated = await api.put('/users/' + state.currentUser.id, action.payload);
          dispatch({ type: 'UPDATE_USER_PROFILE', payload: updated });
          break;
        }
        case 'SET_USER_DIRECT': {
          const user = await api.get('/me');
          dataSequence.current++;
          fetchedUserRef.current = null;
          setDataError('');
          setIsLoading(true);
          dispatch({ type: 'SET_USER', payload: user });
          break;
        }
        case 'SET_USER': {
          return await customDispatch({ type: 'SET_USER_DIRECT', payload: action.payload });
        }
        case 'LOGOUT': {
          await api.post('/auth/logout');
          dataSequence.current++;
          setDataError('');
          dispatch(action);
          break;
        }
        case 'ADD_PROJECT': {
          const newProject = await api.post('/projects', action.payload);
          dispatch({ type: 'ADD_PROJECT', payload: newProject });
          return { success: true, data: newProject };
        }
        case 'UPDATE_PROJECT': {
          const updated = await api.put(`/projects/${action.payload.id}`, action.payload);
          dispatch({ type: 'UPDATE_PROJECT', payload: { ...updated, budget: Number(updated.budget) || 0, spent: Number(updated.spent) || 0 } });
          break;
        }
        case 'UPDATE_BUDGET': {
          const updated = await api.put(`/budget/${action.payload.projectId}`, action.payload.updates);
          dispatch({ type: 'UPDATE_BUDGET', payload: { projectId: action.payload.projectId, updates: { ...updated, total: Number(updated.total) || 0, spent: Number(updated.spent) || 0, monthlyBurn: Number(updated.monthlyBurn) || 0 } } });
          break;
        }
        case 'DELETE_PROJECT': {
          const { id, confirmName } = action.payload;
          await api.delete(`/projects/${id}`, { confirmName });
          dispatch({ type: 'DELETE_PROJECT', payload: id });
          await fetchAllData();
          break;
        }
        case 'ADD_TASK': {
          const newTask = await api.post('/tasks', action.payload);
          dispatch({ type: 'ADD_TASK', payload: newTask });
          break;
        }
        case 'UPDATE_TASK': {
          const { id } = action.payload;
          const existing = state.tasks.find(task => task.id === id) || {};
          const editable = ['title','description','status','priority','assigneeId','deadline','plannedStart','progress','estimatedHours','loggedHours','remainingHours','tags','complexity','taskType','delayReason','blocked_cause','progressNotes','approvalStatus'];
          const updates = Object.fromEntries(Object.entries(action.payload).filter(([key, value]) => editable.includes(key) && JSON.stringify(value) !== JSON.stringify(existing[key])));
          const updated = await api.put(`/tasks/${id}`, updates);
          dispatch({ type: 'UPDATE_TASK', payload: updated });
          if (['Blocked', 'Paused', 'On Hold'].includes(updates.status)) {
            api.get(workspaceEndpoint('/notifications', state.activeWorkspaceId)).then(notifs => dispatch({ type: 'INITIALIZE_DATA', payload: { notifications: notifs } })).catch(() => {});
          }
          break;
        }
        case 'START_TASK': {
          const updated = await api.post(`/tasks/${action.payload.taskId}/start`);
          dispatch({ type: 'UPDATE_TASK', payload: updated });
          const [notifs, logs] = await Promise.all([api.get(workspaceEndpoint('/notifications', state.activeWorkspaceId)), api.get(workspaceEndpoint('/audit-logs', state.activeWorkspaceId))]);
          dispatch({ type: 'INITIALIZE_DATA', payload: { notifications: notifs, auditLog: logs } });
          break;
        }
        case 'UPDATE_TASK_PROGRESS_WITH_NOTE': {
          const updated = await api.post(`/tasks/${action.payload.taskId}/progress`, {
            progress: action.payload.progress,
            note: action.payload.note
          });
          dispatch({ type: 'UPDATE_TASK', payload: updated });
          const [notifs, logs] = await Promise.all([api.get(workspaceEndpoint('/notifications', state.activeWorkspaceId)), api.get(workspaceEndpoint('/audit-logs', state.activeWorkspaceId))]);
          dispatch({ type: 'INITIALIZE_DATA', payload: { notifications: notifs, auditLog: logs } });
          break;
        }
        case 'COMPLETE_TASK': {
          const updated = await api.post(`/tasks/${action.payload.taskId}/complete`);
          dispatch({ type: 'UPDATE_TASK', payload: updated });
          const [notifs, logs, history] = await Promise.all([
            api.get(workspaceEndpoint('/notifications', state.activeWorkspaceId)),
            api.get(workspaceEndpoint('/audit-logs', state.activeWorkspaceId)),
            api.get('/task-history')
          ]);
          dispatch({ type: 'INITIALIZE_DATA', payload: { notifications: notifs, auditLog: logs, taskCompletionHistory: history } });
          break;
        }
        case 'PAUSE_TASK': {
          const updated = await api.post(`/tasks/${action.payload.taskId}/pause`, { reason: action.payload.reason });
          dispatch({ type: 'UPDATE_TASK', payload: updated });
          const [notifs, logs] = await Promise.allSettled([api.get(workspaceEndpoint('/notifications', state.activeWorkspaceId)), api.get(workspaceEndpoint('/audit-logs', state.activeWorkspaceId))]);
          dispatch({ type: 'INITIALIZE_DATA', payload: {
            ...(notifs.status === 'fulfilled' ? { notifications: notifs.value } : {}),
            ...(logs.status === 'fulfilled' ? { auditLog: logs.value } : {})
          } });
          break;
        }
        case 'RESUME_TASK': {
          const updated = await api.post(`/tasks/${action.payload.taskId}/resume`);
          dispatch({ type: 'UPDATE_TASK', payload: updated });
          const [notifs, logs] = await Promise.all([api.get(workspaceEndpoint('/notifications', state.activeWorkspaceId)), api.get(workspaceEndpoint('/audit-logs', state.activeWorkspaceId))]);
          dispatch({ type: 'INITIALIZE_DATA', payload: { notifications: notifs, auditLog: logs } });
          break;
        }
        case 'UPDATE_TASK_STATUS': {
          const updated = await api.put(`/tasks/${action.payload.id}`, {
            status: action.payload.status,
            ...(['Blocked', 'Paused', 'On Hold'].includes(action.payload.status)
              ? { delayReason: action.payload.reason, blocked_cause: action.payload.blocked_cause || null }
              : {})
          });
          dispatch({ type: 'UPDATE_TASK', payload: updated });
          if (['Blocked', 'Paused', 'On Hold'].includes(action.payload.status)) {
            api.get(workspaceEndpoint('/notifications', state.activeWorkspaceId)).then(notifs => dispatch({ type: 'INITIALIZE_DATA', payload: { notifications: notifs } })).catch(() => {});
          }
          if (action.payload.status === 'Completed') {
            api.get('/task-history')
              .then(history => dispatch({ type: 'INITIALIZE_DATA', payload: { taskCompletionHistory: history } }))
              .catch(() => {});
          }
          break;
        }
        case 'CLOSE_TASK': {
          const updated = await api.post(`/tasks/${action.payload}/complete`);
          dispatch({ type: 'UPDATE_TASK', payload: updated });
          const history = await api.get('/task-history');
          dispatch({ type: 'INITIALIZE_DATA', payload: { taskCompletionHistory: history } });
          break;
        }
        case 'REASSIGN_TASK': {
          const updated = await api.put(`/tasks/${action.payload.id}`, { assigneeId: action.payload.newAssigneeId });
          dispatch({ type: 'UPDATE_TASK', payload: updated });
          break;
        }
        case 'DELETE_TASK': {
          await api.delete(`/tasks/${action.payload}`);
          dispatch(action);
          break;
        }
        case 'ADD_DEPENDENCY': {
          const newDep = await api.post('/dependencies', action.payload);
          dispatch({ type: 'ADD_DEPENDENCY', payload: newDep });
          break;
        }
        case 'DELETE_DEPENDENCY': {
          await api.delete(`/dependencies/${action.payload}`);
          dispatch(action);
          break;
        }
        case 'ADD_NOTIFICATION': {
          const newNotif = await api.post('/notifications', action.payload);
          dispatch({ type: 'ADD_NOTIFICATION', payload: newNotif });
          break;
        }
        case 'MARK_NOTIFICATION_READ': {
          await api.put(`/notifications/${action.payload}/read`);
          dispatch({ type: 'MARK_NOTIFICATION_READ', payload: action.payload });
          break;
        }
        case 'MARK_ALL_NOTIFICATIONS_READ': {
          await api.put(workspaceEndpoint('/notifications/read-all', state.activeWorkspaceId));
          dispatch(action);
          break;
        }
        case 'DELETE_NOTIFICATION': {
          await api.delete(`/notifications/${action.payload}`);
          dispatch({ type: 'DELETE_NOTIFICATION', payload: action.payload });
          break;
        }
        case 'ADD_ESCALATION': {
          const newEsc = await api.post('/escalations', action.payload);
          dispatch({ type: 'ADD_ESCALATION', payload: newEsc });
          break;
        }
        case 'UPDATE_ESCALATION': {
          const updated = await api.put(`/escalations/${action.payload.id}`, action.payload);
          dispatch({ type: 'UPDATE_ESCALATION', payload: updated });
          break;
        }
        case 'RESOLVE_ESCALATION': {
          const escId = typeof action.payload === 'string' ? action.payload : action.payload.id;
          const updated = await api.post(`/escalations/${escId}/resolve`, { note: action.payload.note });
          dispatch({ type: 'UPDATE_ESCALATION', payload: updated });
          break;
        }
        case 'ADD_RISK': {
          const newRisk = await api.post('/risks', action.payload);
          dispatch({ type: 'ADD_RISK', payload: newRisk });
          break;
        }
        case 'UPDATE_RISK': {
          const updated = await api.put(`/risks/${action.payload.id}`, action.payload);
          dispatch({ type: 'UPDATE_RISK', payload: updated });
          break;
        }
        case 'ADD_PLAN_ITEM': {
          const newItem = await api.post('/daily-plan', { ...action.payload, workspaceId: state.activeWorkspaceId });
          dispatch({ type: 'ADD_PLAN_ITEM', payload: newItem });
          break;
        }
        case 'UPDATE_PLAN_ITEM': {
          const updated = await api.put(workspaceEndpoint(`/daily-plan/${action.payload.id}`, state.activeWorkspaceId), action.payload);
          dispatch({ type: 'UPDATE_PLAN_ITEM', payload: updated });
          break;
        }
        case 'DELETE_PLAN_ITEM': {
          await api.delete(workspaceEndpoint(`/daily-plan/${action.payload}`, state.activeWorkspaceId));
          dispatch(action);
          break;
        }
        case 'ADD_ACTIVITY_REQUEST': {
          const newReq = await api.post('/activity-requests', action.payload);
          dispatch({ type: 'ADD_ACTIVITY_REQUEST', payload: newReq });
          break;
        }
        case 'UPDATE_ACTIVITY_REQUEST': {
          const updated = await api.put(`/activity-requests/${action.payload.id}`, action.payload);
          dispatch({ type: 'UPDATE_ACTIVITY_REQUEST', payload: updated });
          break;
        }
        case 'SCHEDULE_MEETING': {
          const newMeeting = await api.post('/meetings', { ...action.payload, workspace_id: state.activeWorkspaceId });
          dispatch({ type: 'SCHEDULE_MEETING', payload: newMeeting });
          break;
        }
        case 'UPDATE_MEETING': {
          const updated = await api.put(`/meetings/${action.payload.id}`, action.payload);
          dispatch({ type: 'UPDATE_MEETING', payload: updated });
          break;
        }
        case 'DELETE_MEETING': {
          await api.delete(`/meetings/${action.payload}`);
          dispatch(action);
          break;
        }
        case 'ADD_ACTIVITY': {
          const newAct = await api.post('/activity-feed', action.payload);
          dispatch({ type: 'ADD_ACTIVITY', payload: newAct });
          break;
        }
        case 'ADD_KNOWLEDGE': {
          const created = await api.post('/knowledge-base', { ...action.payload, workspace_id: state.activeWorkspaceId });
          dispatch({ type: 'ADD_KNOWLEDGE', payload: created });
          break;
        }
        case 'ADD_VENDOR': {
          const created = await api.post('/vendors', { ...action.payload, workspace_id: state.activeWorkspaceId });
          dispatch({ type: 'ADD_VENDOR', payload: created });
          break;
        }
        case 'ADD_ASSUMPTION': {
          const res = await api.post('/assumptions', action.payload);
          dispatch({ type: 'ADD_ASSUMPTION', payload: res });
          break;
        }
        case 'UPDATE_ASSUMPTION': {
          const res = await api.put(`/assumptions/${action.payload.id}`, action.payload);
          dispatch({ type: 'UPDATE_ASSUMPTION', payload: res });
          break;
        }
        case 'DELETE_ASSUMPTION': {
          await api.delete(`/assumptions/${action.payload}`);
          dispatch(action);
          break;
        }
        case 'ADD_ISSUE': {
          const res = await api.post('/issues', action.payload);
          dispatch({ type: 'ADD_ISSUE', payload: res });
          break;
        }
        case 'UPDATE_ISSUE': {
          const res = await api.put(`/issues/${action.payload.id}`, action.payload);
          dispatch({ type: 'UPDATE_ISSUE', payload: res });
          break;
        }
        case 'DELETE_ISSUE': {
          await api.delete(`/issues/${action.payload}`);
          dispatch(action);
          break;
        }
        case 'ADD_PROGRAM': {
          const res = await api.post('/programs', { ...action.payload, workspace_id: state.activeWorkspaceId });
          dispatch({ type: 'ADD_PROGRAM', payload: res });
          break;
        }
        case 'UPDATE_PROGRAM': {
          const res = await api.put(`/programs/${action.payload.id}`, action.payload);
          dispatch({ type: 'UPDATE_PROGRAM', payload: res });
          break;
        }
        case 'DELETE_PROGRAM': {
          await api.delete(`/programs/${action.payload}`);
          dispatch(action);
          break;
        }
        case 'ADD_BENEFIT': {
          const res = await api.post('/benefits', action.payload);
          dispatch({ type: 'ADD_BENEFIT', payload: res });
          break;
        }
        case 'UPDATE_BENEFIT': {
          const res = await api.put(`/benefits/${action.payload.id}`, action.payload);
          dispatch({ type: 'UPDATE_BENEFIT', payload: res });
          break;
        }
        case 'DELETE_BENEFIT': {
          await api.delete(`/benefits/${action.payload}`);
          dispatch(action);
          break;
        }
        case 'ADD_DOCUMENT': {
          const res = await api.post('/documents', action.payload);
          dispatch({ type: 'ADD_DOCUMENT', payload: res });
          break;
        }
        case 'ADD_DOCUMENT_VERSION': {
          const res = await api.post(`/documents/${action.payload.documentId}/version`, action.payload);
          dispatch({ type: 'UPDATE_DOCUMENT', payload: res });
          break;
        }
        case 'DELETE_DOCUMENT': {
          await api.delete(`/documents/${action.payload}`);
          dispatch(action);
          break;
        }
        case 'ADD_CONTRACT': {
          const res = await api.post('/contracts', action.payload);
          dispatch({ type: 'ADD_CONTRACT', payload: res });
          break;
        }
        case 'UPDATE_CONTRACT': {
          const res = await api.put(`/contracts/${action.payload.id}`, action.payload);
          dispatch({ type: 'UPDATE_CONTRACT', payload: res });
          break;
        }
        case 'DELETE_CONTRACT': {
          await api.delete(`/contracts/${action.payload}`);
          dispatch(action);
          break;
        }
        case 'SET_WORKSPACE_MEMBERS': {
          dispatch(action);
          break;
        }
        case 'REFRESH_WORKSPACES': {
          const wsList = await api.get('/workspaces');
          dispatch({ type: 'SET_WORKSPACES', payload: wsList });
          if (state.activeWorkspaceId) {
            const members = await api.get(`/workspaces/${state.activeWorkspaceId}/members`);
            dispatch({ type: 'SET_WORKSPACE_MEMBERS', payload: members });
          }
          break;
        }
        case 'ADD_CHANGE_REQUEST': {
          const created = await api.post('/change-requests', action.payload);
          dispatch({ type: 'ADD_CHANGE_REQUEST', payload: created });
          break;
        }
        case 'UPDATE_CHANGE_REQUEST': {
          const updated = await api.put('/change-requests/' + action.payload.id, action.payload);
          dispatch({ type: 'UPDATE_CHANGE_REQUEST', payload: updated });
          break;
        }
        case 'APPROVE_CHANGE_REQUEST': {
          const updated = await api.post('/change-requests/' + action.payload.id + '/approve', action.payload);
          dispatch({ type: 'UPDATE_CHANGE_REQUEST', payload: updated });
          break;
        }
        case 'REMOVE_WORKSPACE_MEMBER': {
          const { workspaceId, userId } = action.payload;
          await api.delete(`/workspaces/${workspaceId}/members/${userId}`);
          dispatch({ type: 'REMOVE_WORKSPACE_MEMBER', payload: { workspaceId, userId } });
          break;
        }
        case 'ADD_AUDIT_LOG': {
          const logs = await api.get(workspaceEndpoint('/audit-logs', state.activeWorkspaceId));
          dispatch({ type: 'INITIALIZE_DATA', payload: { auditLog: logs } });
          break;
        }
        case 'LOAD_PAGE_DATA': {
          return (await fetchAllData()) || { success: true };
        }
        case 'LOAD_ROUTE_DATA': {
          return await fetchRouteData(action.payload);
        }
        case 'REFRESH_PMO_DATA': {
          await fetchAllData();
          break;
        }
        default: {
          dispatch(action);
          break;
        }
      }
    } catch (err) {
      console.error(`[AppContext Action Failed] ${action.type}:`, err.message);
      window.dispatchEvent(new CustomEvent('pmo-action-error', { detail: err.message }));
      return { success: false, error: err.message };
    }
    return { success: true };
  };

  if (!sessionReady || (isLoading && state?.currentUser?.status === 'active')) {
    return <FullPageLoader theme={state?.theme || 'dark'} progress={loadingProgress} />;
  }

  return (
    <AppContext.Provider value={{ state, dispatch: customDispatch }}>
      {dataError && state.currentUser?.status === 'active' && state.currentUser.role !== 'access_admin' && <div role="alert" style={{ padding: 16, background: 'var(--bg-card)', color: 'var(--danger)' }}>{dataError} <button onClick={() => void fetchAllData()}>Retry loading</button></div>}
      {children}
    </AppContext.Provider>
  );
}

export function selectProjects(state) {
  if (!state) return [];
  const { currentUser, projects, activeWorkspaceId, workspaces, tasks } = state;
  let safeProjects = Array.isArray(projects) ? projects : [];
  
  if (activeWorkspaceId) {
    // When inside an active workspace, all projects belonging to that workspace are accessible to its members
    return safeProjects.filter(p => p.workspace_id === activeWorkspaceId);
  }

  if (!currentUser) return safeProjects;
  
  if (currentUser.role === 'user') {
    const userWsIds = new Set((workspaces || []).map(w => w.id));
    const safeTasks = Array.isArray(tasks) ? tasks : [];
    const taskProjectIds = new Set(safeTasks.filter(t => t.assigneeId === currentUser.id).map(t => t.projectId));
    return safeProjects.filter(p =>
      (p.workspace_id && userWsIds.has(p.workspace_id)) ||
      p.teamIds?.includes(currentUser.id) ||
      taskProjectIds.has(p.id)
    );
  }
  if (currentUser.role === 'manager') {
    const userWsIds = new Set((workspaces || []).map(w => w.id));
    return safeProjects.filter(p =>
      (p.workspace_id && userWsIds.has(p.workspace_id)) ||
      p.managerId === currentUser.id ||
      p.pmoId === currentUser.id ||
      p.teamIds?.includes(currentUser.id)
    );
  }
  return safeProjects;
}

export function selectTasks(state) {
  if (!state) return [];
  const { currentUser, tasks, projects, activeWorkspaceId } = state;
  let safeTasks = Array.isArray(tasks) ? tasks : [];
  const safeProjects = Array.isArray(projects) ? projects : [];
  
  let wsProjectIds = null;
  if (activeWorkspaceId) {
    wsProjectIds = new Set(
      safeProjects.filter(p => p.workspace_id === activeWorkspaceId).map(p => p.id)
    );
    safeTasks = safeTasks.filter(t => wsProjectIds.has(t.projectId) || t.workspace_id === activeWorkspaceId);
  }

  if (!currentUser) return safeTasks;
  
  if (currentUser.role === 'user') {
    return safeTasks.filter(t => t.assigneeId === currentUser.id);
  }
  if (currentUser.role === 'manager') {
    const managedProjectIds = safeProjects
      .filter(p => p.managerId === currentUser.id || p.pmoId === currentUser.id || p.teamIds?.includes(currentUser.id) || (activeWorkspaceId && p.workspace_id === activeWorkspaceId))
      .map(p => p.id);
    return safeTasks.filter(t => managedProjectIds.includes(t.projectId) || t.assigneeId === currentUser.id || (wsProjectIds && wsProjectIds.has(t.projectId)));
  }
  return safeTasks;
}

export function selectRisks(state) {
  if (!state) return [];
  const { currentUser, risks, projects, activeWorkspaceId } = state;
  let safeRisks = Array.isArray(risks) ? risks : [];
  const safeProjects = Array.isArray(projects) ? projects : [];
  
  if (activeWorkspaceId) {
    const wsProjectIds = new Set(
      safeProjects.filter(p => p.workspace_id === activeWorkspaceId).map(p => p.id)
    );
    return safeRisks.filter(r => wsProjectIds.has(r.projectId));
  }

  if (!currentUser) return safeRisks;
  
  if (currentUser.role === 'user') {
    const assignedProjectIds = safeProjects.filter(p => p.teamIds?.includes(currentUser.id)).map(p => p.id);
    return safeRisks.filter(r => assignedProjectIds.includes(r.projectId) || r.ownerId === currentUser.id);
  }
  if (currentUser.role === 'manager') {
    const managedProjectIds = safeProjects.filter(p => p.managerId === currentUser.id || p.teamIds?.includes(currentUser.id)).map(p => p.id);
    return safeRisks.filter(r => managedProjectIds.includes(r.projectId) || r.ownerId === currentUser.id);
  }
  return safeRisks;
}

export function selectEscalations(state) {
  if (!state) return [];
  const { currentUser, escalations, projects, activeWorkspaceId } = state;
  let safeEscalations = Array.isArray(escalations) ? escalations : [];
  const safeProjects = Array.isArray(projects) ? projects : [];

  if (activeWorkspaceId) {
    const wsProjectIds = new Set(
      safeProjects.filter(p => p.workspace_id === activeWorkspaceId).map(p => p.id)
    );
    return safeEscalations.filter(e => wsProjectIds.has(e.projectId));
  }

  if (!currentUser) return safeEscalations;
  
  if (currentUser.role === 'user') {
    const assignedProjectIds = safeProjects.filter(p => p.teamIds?.includes(currentUser.id)).map(p => p.id);
    return safeEscalations.filter(e => assignedProjectIds.includes(e.projectId) || e.raisedById === currentUser.id || e.assignedToId === currentUser.id);
  }
  if (currentUser.role === 'manager') {
    const managedProjectIds = safeProjects.filter(p => p.managerId === currentUser.id || p.teamIds?.includes(currentUser.id)).map(p => p.id);
    return safeEscalations.filter(e => managedProjectIds.includes(e.projectId) || e.raisedById === currentUser.id || e.assignedToId === currentUser.id);
  }
  return safeEscalations;
}

export function selectUsers(state) {
  if (!state) return [];
  const { currentUser, users, projects, activeWorkspaceId, workspaces, workspaceMembers } = state;
  const safeUsers = Array.isArray(users) ? users : [];
  const safeProjects = Array.isArray(projects) ? projects : [];

  // Build a comprehensive lookup map of all available user profiles
  const userMap = new Map();
  safeUsers.forEach(u => {
    if (u && u.id) userMap.set(u.id, u);
  });

  // Also harvest user objects embedded in workspace members / activeWorkspace
  const harvestMemberUser = (m) => {
    if (!m) return;
    if (m.user && m.user.id && !userMap.has(m.user.id)) {
      userMap.set(m.user.id, m.user);
    }
  };

  if (Array.isArray(workspaceMembers)) {
    workspaceMembers.forEach(harvestMemberUser);
  }
  if (Array.isArray(workspaces)) {
    workspaces.forEach(ws => {
      if (ws.creator && ws.creator.id && !userMap.has(ws.creator.id)) {
        userMap.set(ws.creator.id, ws.creator);
      }
      if (Array.isArray(ws.members)) {
        ws.members.forEach(harvestMemberUser);
      }
    });
  }
  if (currentUser && currentUser.id && !userMap.has(currentUser.id)) {
    userMap.set(currentUser.id, currentUser);
  }

  // --- CASE 1: ACTIVE WORKSPACE IS SELECTED ---
  if (activeWorkspaceId) {
    const wsMemberUserIds = new Set();

    // 1. From workspaceMembers state (active members of current workspace)
    if (Array.isArray(workspaceMembers)) {
      workspaceMembers.forEach(m => {
        if (!m) return;
        const isActive = !m.status || m.status === 'active';
        const matchesWs = !m.workspace_id || m.workspace_id === activeWorkspaceId;
        if (isActive && matchesWs) {
          const uId = m.user_id || m.userId || m.user?.id || (typeof m === 'string' ? m : null);
          if (uId) wsMemberUserIds.add(uId);
        }
      });
    }

    // 2. From workspaces array matching activeWorkspaceId
    const currentWs = (workspaces || []).find(w => w.id === activeWorkspaceId) || state.activeWorkspace;
    if (currentWs) {
      if (currentWs.created_by) wsMemberUserIds.add(currentWs.created_by);
      if (Array.isArray(currentWs.members)) {
        currentWs.members.forEach(m => {
          if (!m) return;
          const isActive = !m.status || m.status === 'active';
          if (isActive) {
            const uId = m.user_id || m.userId || m.user?.id || (typeof m === 'string' ? m : null);
            if (uId) wsMemberUserIds.add(uId);
          }
        });
      }
    }

    // 3. From projects belonging to this workspace (only add members who are part of this workspace)
    const wsProjects = safeProjects.filter(p => p.workspace_id === activeWorkspaceId);
    wsProjects.forEach(p => {
      if (p.managerId && (wsMemberUserIds.has(p.managerId) || currentWs?.created_by === p.managerId)) {
        wsMemberUserIds.add(p.managerId);
      }
    });

    // 4. If currentUser is an active member or creator of this workspace
    if (currentUser && currentUser.id) {
      const isMember = wsMemberUserIds.has(currentUser.id) || 
                       (currentWs && currentWs.created_by === currentUser.id);
      if (isMember) {
        wsMemberUserIds.add(currentUser.id);
      }
    }

    // Collect all unique member user objects
    const scopedWorkspaceUsers = [];
    wsMemberUserIds.forEach(uId => {
      const userObj = userMap.get(uId);
      if (userObj) {
        scopedWorkspaceUsers.push(userObj);
      }
    });

    // Apply role privacy: Team Members see co-members with masked workload for others
    if (currentUser?.role === 'user') {
      return scopedWorkspaceUsers.map(u => 
        u.id === currentUser.id ? u : { ...u, workload: null }
      );
    }

    // For PMO, Manager, Leadership: return all active workspace members
    return scopedWorkspaceUsers;
  }

  // --- CASE 2: NO ACTIVE WORKSPACE SELECTED (GLOBAL / CROSS-WORKSPACE VIEW) ---
  if (!currentUser) return Array.from(userMap.values());

  if (currentUser.role === 'user') {
    // TM sees members of workspaces they belong to + co-workers on assigned projects + self
    const userWsIds = new Set((workspaces || []).map(w => w.id));
    const userProjects = safeProjects.filter(p => 
      (p.workspace_id && userWsIds.has(p.workspace_id)) ||
      p.teamIds?.includes(currentUser.id)
    );
    const coWorkerIds = new Set();
    userProjects.forEach(p => {
      p.teamIds?.forEach(id => coWorkerIds.add(id));
      if (p.managerId) coWorkerIds.add(p.managerId);
      if (p.pmoId) coWorkerIds.add(p.pmoId);
    });
    // Add workspace members from user's workspaces
    (workspaces || []).forEach(ws => {
      if (ws.created_by) coWorkerIds.add(ws.created_by);
      if (Array.isArray(ws.members)) {
        ws.members.forEach(m => {
          const uId = m.user_id || m.userId || m.user?.id;
          if (uId && (!m.status || m.status === 'active')) coWorkerIds.add(uId);
        });
      }
    });
    coWorkerIds.add(currentUser.id);

    return Array.from(userMap.values())
      .filter(u => coWorkerIds.has(u.id))
      .map(u => u.id === currentUser.id ? u : { ...u, workload: null });
  }

  if (currentUser.role === 'manager') {
    // Manager sees members of their managed/created workspaces & projects + self
    const managedWsIds = new Set(
      (workspaces || []).filter(w => w.created_by === currentUser.id || w.isAdmin).map(w => w.id)
    );
    const teamUserIds = new Set();
    safeProjects.forEach(p => {
      if (p.managerId === currentUser.id || (p.workspace_id && managedWsIds.has(p.workspace_id))) {
        p.teamIds?.forEach(id => teamUserIds.add(id));
        if (p.managerId) teamUserIds.add(p.managerId);
        if (p.pmoId) teamUserIds.add(p.pmoId);
      }
    });
    (workspaces || []).forEach(ws => {
      if (managedWsIds.has(ws.id) || ws.created_by === currentUser.id) {
        if (ws.created_by) teamUserIds.add(ws.created_by);
        if (Array.isArray(ws.members)) {
          ws.members.forEach(m => {
            const uId = m.user_id || m.userId || m.user?.id;
            if (uId && (!m.status || m.status === 'active')) teamUserIds.add(uId);
          });
        }
      }
    });
    teamUserIds.add(currentUser.id);

    return Array.from(userMap.values()).filter(u => teamUserIds.has(u.id));
  }

  // PMO & Leadership see all users
  return Array.from(userMap.values());
}

export function selectDailyPlanItems(state) {
  if (!state) return [];
  const { currentUser, dailyPlanItems, activeWorkspaceId } = state;
  const safeDailyPlanItems = Array.isArray(dailyPlanItems) ? dailyPlanItems : [];
  if (!currentUser) return safeDailyPlanItems;
  return safeDailyPlanItems.filter(item => item.userId === currentUser.id && (!activeWorkspaceId || item.workspaceId === activeWorkspaceId));
}

function selectActivityRequests(state) {
  if (!state) return [];
  const requests = Array.isArray(state.activityRequests) ? state.activityRequests : [];
  if (!state.activeWorkspaceId) return requests;
  const projectIds = new Set((state.projects || []).filter(project => project.workspace_id === state.activeWorkspaceId).map(project => project.id));
  return requests.filter(request => projectIds.has(request.projectId));
}

export function selectNotifications(state) {
  if (!state) return [];
  const { currentUser, notifications, activeWorkspaceId, projects } = state;
  const safeNotifications = Array.isArray(notifications) ? notifications : [];
  if (!currentUser) return safeNotifications;
  const projectIds = new Set((projects || []).filter(project => project.workspace_id === activeWorkspaceId).map(project => project.id));
  return safeNotifications.filter(notification => {
    if (notification.recipientId && notification.recipientId !== currentUser.id && notification.senderId !== currentUser.id) return false;
    if (!activeWorkspaceId) return true;
    if (notification.workspace_id) return notification.workspace_id === activeWorkspaceId;
    if (notification.projectId) return projectIds.has(notification.projectId);
    return true;
  });
}

export function selectDependencies(state) {
  if (!state) return [];
  const { dependencies, projects, tasks, activeWorkspaceId } = state;
  const safeDeps = Array.isArray(dependencies) ? dependencies : [];
  if (!activeWorkspaceId) return safeDeps;
  const wsProjectIds = new Set(
    (projects || []).filter(p => p.workspace_id === activeWorkspaceId).map(p => p.id)
  );
  const wsTaskIds = new Set(
    (tasks || []).filter(t => wsProjectIds.has(t.projectId)).map(t => t.id)
  );
  return safeDeps.filter(d => wsTaskIds.has(d.fromTaskId) && wsTaskIds.has(d.toTaskId));
}

export function selectActivityFeed(state) {
  if (!state) return [];
  const { activityFeed, activeWorkspaceId, projects } = state;
  const safeFeed = Array.isArray(activityFeed) ? activityFeed : [];
  if (!activeWorkspaceId) return safeFeed;
  const wsProjectIds = new Set(
    (projects || []).filter(p => p.workspace_id === activeWorkspaceId).map(p => p.id)
  );
  return safeFeed.filter(act => wsProjectIds.has(act.projectId));
}

export function selectBudgetData(state) {
  if (!state) return {};
  const { budgetData, activeWorkspaceId, projects } = state;
  if (!activeWorkspaceId) return budgetData || {};
  const wsProjects = (projects || []).filter(p => p.workspace_id === activeWorkspaceId);
  let totalBudget = 0;
  let totalSpent = 0;
  wsProjects.forEach(p => {
    totalBudget += Number(p.budget) || 0;
    totalSpent += Number(p.spent) || 0;
  });
  const scopedBudgets = Object.fromEntries(wsProjects.filter(project => budgetData?.[project.id]).map(project => [project.id, budgetData[project.id]]));
  return {
    ...scopedBudgets,
    totalBudget,
    totalSpent,
    variance: totalBudget - totalSpent
  };
}

export function selectMeetings(state) {
  if (!state) return [];
  const { meetings, activeWorkspaceId, projects } = state;
  const safeMeetings = Array.isArray(meetings) ? meetings : [];
  if (!activeWorkspaceId) return safeMeetings;
  const wsProjectIds = new Set(
    (projects || []).filter(p => p.workspace_id === activeWorkspaceId).map(p => p.id)
  );
  return safeMeetings.filter(m => m.workspace_id ? m.workspace_id === activeWorkspaceId : m.projectId && wsProjectIds.has(m.projectId));
}

export function selectChangeRequests(state) {
  if (!state) return [];
  const { changeRequests, activeWorkspaceId, projects } = state;
  const safeCRs = Array.isArray(changeRequests) ? changeRequests : [];
  if (!activeWorkspaceId) return safeCRs;
  const wsProjectIds = new Set(
    (projects || []).filter(p => p.workspace_id === activeWorkspaceId).map(p => p.id)
  );
  return safeCRs.filter(cr => wsProjectIds.has(cr.projectId));
}

export function selectAssumptions(state) {
  if (!state) return [];
  const { assumptions, activeWorkspaceId, projects } = state;
  const safeAssump = Array.isArray(assumptions) ? assumptions : [];
  if (!activeWorkspaceId) return safeAssump;
  const wsProjectIds = new Set(
    (projects || []).filter(p => p.workspace_id === activeWorkspaceId).map(p => p.id)
  );
  return safeAssump.filter(a => wsProjectIds.has(a.projectId));
}

export function selectIssues(state) {
  if (!state) return [];
  const { issues, activeWorkspaceId, projects } = state;
  const safeIssues = Array.isArray(issues) ? issues : [];
  if (!activeWorkspaceId) return safeIssues;
  const wsProjectIds = new Set(
    (projects || []).filter(p => p.workspace_id === activeWorkspaceId).map(p => p.id)
  );
  return safeIssues.filter(i => wsProjectIds.has(i.projectId));
}

export function selectDocuments(state) {
  if (!state) return [];
  const { documents, activeWorkspaceId, projects } = state;
  const safeDocs = Array.isArray(documents) ? documents : [];
  if (!activeWorkspaceId) return safeDocs;
  const wsProjectIds = new Set(
    (projects || []).filter(p => p.workspace_id === activeWorkspaceId).map(p => p.id)
  );
  return safeDocs.filter(d => wsProjectIds.has(d.projectId));
}

export function selectContracts(state) {
  if (!state) return [];
  const { contracts, activeWorkspaceId, projects } = state;
  const safeContracts = Array.isArray(contracts) ? contracts : [];
  if (!activeWorkspaceId) return safeContracts;
  const wsProjectIds = new Set(
    (projects || []).filter(p => p.workspace_id === activeWorkspaceId).map(p => p.id)
  );
  return safeContracts.filter(c => wsProjectIds.has(c.projectId));
}

export function selectKnowledgeBase(state) {
  if (!state) return [];
  const { knowledgeBase, activeWorkspaceId } = state;
  const safeKB = Array.isArray(knowledgeBase) ? knowledgeBase : [];
  if (!activeWorkspaceId) return safeKB;
  return safeKB.filter(kb => kb.workspace_id === activeWorkspaceId);
}

function selectWorkspaceRecords(state, key) {
  if (!state) return [];
  const records = Array.isArray(state[key]) ? state[key] : [];
  if (!state.activeWorkspaceId) return records;
  return records.filter(record => record.workspace_id === state.activeWorkspaceId);
}

export function selectAuditLog(state) {
  if (!state) return [];
  const { currentUser, auditLog, activeWorkspaceId } = state;
  const safeAudit = Array.isArray(auditLog) ? auditLog : [];
  if (!currentUser) return safeAudit;
  if (!activeWorkspaceId) return safeAudit;
  return safeAudit.filter(entry => entry.scopeWorkspaceId === activeWorkspaceId);
}

const scopedStateCache = new WeakMap();

export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  const { state, dispatch } = context;
  if (!state) return context;
  
  let scopedState = scopedStateCache.get(state);
  if (!scopedState) {
    scopedState = {
      ...state,
      projects: selectProjects(state),
      tasks: selectTasks(state),
      risks: selectRisks(state),
      escalations: selectEscalations(state),
      users: selectUsers(state),
      dailyPlanItems: selectDailyPlanItems(state),
      activityRequests: selectActivityRequests(state),
      notifications: selectNotifications(state),
      dependencies: selectDependencies(state),
      activityFeed: selectActivityFeed(state),
      budgetData: selectBudgetData(state),
      meetings: selectMeetings(state),
      changeRequests: selectChangeRequests(state),
      assumptions: selectAssumptions(state),
      issues: selectIssues(state),
      documents: selectDocuments(state),
      contracts: selectContracts(state),
      knowledgeBase: selectKnowledgeBase(state),
      vendors: selectWorkspaceRecords(state, 'vendors'),
      programs: selectWorkspaceRecords(state, 'programs'),
      auditLog: selectAuditLog(state),
    };
    scopedStateCache.set(state, scopedState);
  }
  
  return { state: scopedState, rawState: state, dispatch };
}
