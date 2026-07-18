import React, { createContext, useContext, useReducer, useEffect } from 'react';
import * as initialData from '../data/mockData';

const AppContext = createContext();

const STORAGE_KEY_STATE = 'pmo_state_linear_v2';
const STORAGE_KEY_USER = 'pmo_user_linear_v2';

const defaultState = {
  currentUser: null,
  projects: initialData.projects,
  tasks: initialData.tasks,
  users: initialData.users,
  risks: initialData.risks,
  escalations: initialData.escalations,
  notifications: initialData.notifications,
  dependencies: initialData.dependencies,
  activityFeed: initialData.activityFeed,
  auditLog: initialData.auditLog,
  knowledgeBase: initialData.knowledgeBase,
  budgetData: initialData.budgetData,
  vendors: initialData.vendors,
  changeRequests: initialData.changeRequests,
  dailyPlanItems: [],
  taskCompletionHistory: initialData.taskCompletionHistory || [],
  silentMonitorAlerts: [],
  meetings: initialData.meetings || [],
  activityRequests: [],
  integrations: { teamsConnected: true, outlookConnected: true },
  lastSyncTime: new Date().toISOString(),
  sidebarCollapsed: false,
  aiAdvisorOpen: false,
  activeProjectId: null,
  theme: 'dark'
};

// Load initial state from localStorage / sessionStorage or default
const getInitialState = () => {
  try {
    const storedState = localStorage.getItem(STORAGE_KEY_STATE);
    const storedUser = sessionStorage.getItem(STORAGE_KEY_USER);
    
    let stateObj;
    if (storedState) {
      try {
        stateObj = JSON.parse(storedState);
      } catch (parseErr) {
        stateObj = JSON.parse(JSON.stringify(defaultState));
      }
      // Explicitly delete currentUser if it got saved in storedState by an old version
      if (stateObj) {
        delete stateObj.currentUser;
      } else {
        stateObj = JSON.parse(JSON.stringify(defaultState));
      }
    } else {
      stateObj = JSON.parse(JSON.stringify(defaultState));
    }
    
    // Explicitly start with null current user
    stateObj.currentUser = null;
    
    if (storedUser && storedUser !== 'undefined') {
      try {
        const parsedUser = JSON.parse(storedUser);
        if (parsedUser && parsedUser.id) {
          const match = initialData.users.find(u => u.id === parsedUser.id);
          stateObj.currentUser = match || null;
        }
      } catch (parseErr) {
        console.error('[AppContext] Failed to parse storedUser:', parseErr);
      }
    }
    
    if (!stateObj.theme) {
      stateObj.theme = 'dark';
    }
    // Backfill MS Integrations fields if they do not exist
    if (!stateObj.meetings) {
      stateObj.meetings = initialData.meetings || [];
    }
    if (!stateObj.integrations) {
      stateObj.integrations = { teamsConnected: true, outlookConnected: true };
    }
    if (!stateObj.lastSyncTime) {
      stateObj.lastSyncTime = new Date().toISOString();
    }
    if (!stateObj.taskCompletionHistory) {
      stateObj.taskCompletionHistory = initialData.taskCompletionHistory || [];
    }
    if (!stateObj.activityRequests) {
      stateObj.activityRequests = [];
    }

    // Force sync when projects schema transitions to Sun Dharma, UPK, Rallip
    const hasOldSchema = stateObj.projects && stateObj.projects.some(p => !['IND-SUD', 'IND-UPK', 'IND-RLP'].includes(p.code));
    if (hasOldSchema) {
      const currentTheme = stateObj.theme;
      const currentUser = stateObj.currentUser;
      stateObj = JSON.parse(JSON.stringify(defaultState));
      stateObj.currentUser = currentUser;
      stateObj.theme = currentTheme;
      
      const { currentUser: _, sidebarCollapsed, aiAdvisorOpen, ...persistentLists } = stateObj;
      localStorage.setItem(STORAGE_KEY_STATE, JSON.stringify(persistentLists));
    }

    // Always override users from mockData so profile/email changes are never stale from cache
    stateObj.users = initialData.users;

    // Sync new tasks and dependencies from mockData so they appear immediately
    if (stateObj.tasks) {
      const existingTaskIds = new Set(stateObj.tasks.map(t => t.id));
      initialData.tasks.forEach(t => {
        if (!existingTaskIds.has(t.id)) {
          stateObj.tasks.push(t);
        }
      });
    } else {
      stateObj.tasks = initialData.tasks;
    }

    if (stateObj.dependencies) {
      const existingDepIds = new Set(stateObj.dependencies.map(d => d.id));
      initialData.dependencies.forEach(d => {
        if (!existingDepIds.has(d.id)) {
          stateObj.dependencies.push(d);
        }
      });
    } else {
      stateObj.dependencies = initialData.dependencies;
    }

    return stateObj;
  } catch (error) {
    console.error('Failed to parse localStorage state:', error);
    return JSON.parse(JSON.stringify(defaultState));
  }
};

function appReducer(state, action) {
  let newState = { ...state };
  const timestamp = new Date().toISOString();

  switch (action.type) {
    case 'SET_USER':
      newState.currentUser = action.payload;
      sessionStorage.setItem(STORAGE_KEY_USER, JSON.stringify(action.payload));
      break;

    case 'LOGOUT':
      newState.currentUser = null;
      sessionStorage.removeItem(STORAGE_KEY_USER);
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

    // Projects
    case 'ADD_PROJECT':
      newState.projects = [action.payload, ...state.projects];
      // Sync budgetData as well
      newState.budgetData = {
        ...state.budgetData,
        [action.payload.id]: {
          total: action.payload.budget,
          spent: 0,
          monthlyBurn: Math.round(action.payload.budget / 6),
          monthsRemaining: 6,
          categories: { design: 0, development: action.payload.budget, qa: 0, infrastructure: 0, management: 0 }
        }
      };
      break;

    case 'UPDATE_PROJECT':
      newState.projects = state.projects.map(p => p.id === action.payload.id ? { ...p, ...action.payload } : p);
      if (newState.budgetData && newState.budgetData[action.payload.id]) {
        newState.budgetData = {
          ...newState.budgetData,
          [action.payload.id]: {
            ...newState.budgetData[action.payload.id],
            total: action.payload.budget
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
      if (action.payload.updates.total !== undefined) {
        newState.projects = state.projects.map(p => 
          p.id === action.payload.projectId ? { ...p, budget: action.payload.updates.total } : p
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

    // Escalations
    case 'ADD_ESCALATION':
      newState.escalations = [action.payload, ...state.escalations];
      break;

    case 'UPDATE_ESCALATION':
      newState.escalations = state.escalations.map(esc => esc.id === action.payload.id ? { ...esc, ...action.payload } : esc);
      break;

    case 'RESOLVE_ESCALATION':
      // The payload may be an ID string directly, or an object. Let's support both
      const escId = typeof action.payload === 'string' ? action.payload : action.payload.id;
      newState.escalations = state.escalations.map(esc => esc.id === escId ? { ...esc, status: 'Resolved' } : esc);
      break;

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
      newState.integrations = {
        ...state.integrations,
        [`${action.payload}Connected`]: true
      };
      if (action.payload === 'teams' || action.payload === 'outlook') {
        const pType = action.payload === 'teams' ? 'Teams' : 'Outlook';
        const defaultMeetings = (initialData.meetings || []).filter(m => m.platform === pType);
        const currentMeetingIds = new Set((state.meetings || []).map(m => m.id));
        const toAdd = defaultMeetings.filter(m => !currentMeetingIds.has(m.id));
        newState.meetings = [...(state.meetings || []), ...toAdd];
      }
      break;

    case 'DISCONNECT_INTEGRATION':
      newState.integrations = {
        ...state.integrations,
        [`${action.payload}Connected`]: false
      };
      const pTypeToDisconnect = action.payload === 'teams' ? 'Teams' : 'Outlook';
      newState.meetings = (state.meetings || []).filter(m => m.platform !== pTypeToDisconnect);
      break;

    case 'SYNC_EXTERNAL_CALENDAR':
      newState.lastSyncTime = new Date().toISOString();
      const allDefaults = initialData.meetings || [];
      const currentIds = new Set((state.meetings || []).map(m => m.id));
      const missing = allDefaults.filter(m => !currentIds.has(m.id));
      if (missing.length > 0) {
        newState.meetings = [...(state.meetings || []), ...missing];
      }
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

    default:
      return state;
  }

  // Save updated state lists to localStorage
  const { currentUser, sidebarCollapsed, aiAdvisorOpen, ...persistentLists } = newState;
  localStorage.setItem(STORAGE_KEY_STATE, JSON.stringify(persistentLists));

  return newState;
}

export function AppProvider({ children }) {
  const [state, dispatch] = useReducer(appReducer, null, getInitialState);

  // Sync state modifications to STORAGE_KEY_STATE
  useEffect(() => {
    const { currentUser, sidebarCollapsed, aiAdvisorOpen, ...persistentLists } = state;
    localStorage.setItem(STORAGE_KEY_STATE, JSON.stringify(persistentLists));
    
    // Synchronize document theme class
    if (state.theme === 'light') {
      document.body.classList.add('light-theme');
    } else {
      document.body.classList.remove('light-theme');
    }
  }, [state]);

  // Synchronize currentUser change directly to STORAGE_KEY_USER
  useEffect(() => {
    if (state.currentUser) {
      sessionStorage.setItem(STORAGE_KEY_USER, JSON.stringify(state.currentUser));
    } else {
      sessionStorage.removeItem(STORAGE_KEY_USER);
    }
  }, [state.currentUser]);

  return (
    <AppContext.Provider value={{ state, dispatch }}>
      {children}
    </AppContext.Provider>
  );
}

export function selectProjects(state) {
  if (!state) return [];
  const { currentUser, projects } = state;
  if (!currentUser) return projects;
  
  if (currentUser.role === 'Team Member') {
    return projects.filter(p => p.teamIds?.includes(currentUser.id));
  }
  if (currentUser.role === 'Manager') {
    return projects.filter(p => p.managerId === currentUser.id);
  }
  return projects;
}

export function selectTasks(state) {
  if (!state) return [];
  const { currentUser, tasks } = state;
  if (!currentUser) return tasks;
  
  if (currentUser.role === 'Team Member') {
    return tasks.filter(t => t.assigneeId === currentUser.id);
  }
  if (currentUser.role === 'Manager') {
    const managedProjectIds = state.projects.filter(p => p.managerId === currentUser.id).map(p => p.id);
    return tasks.filter(t => managedProjectIds.includes(t.projectId));
  }
  return tasks;
}

export function selectRisks(state) {
  if (!state) return [];
  const { currentUser, risks } = state;
  if (!currentUser) return risks;
  
  if (currentUser.role === 'Team Member') {
    const assignedProjectIds = state.projects.filter(p => p.teamIds?.includes(currentUser.id)).map(p => p.id);
    return risks.filter(r => assignedProjectIds.includes(r.projectId));
  }
  if (currentUser.role === 'Manager') {
    const managedProjectIds = state.projects.filter(p => p.managerId === currentUser.id).map(p => p.id);
    return risks.filter(r => managedProjectIds.includes(r.projectId));
  }
  return risks;
}

export function selectEscalations(state) {
  if (!state) return [];
  const { currentUser, escalations } = state;
  if (!currentUser) return escalations;
  
  if (currentUser.role === 'Team Member') {
    const assignedProjectIds = state.projects.filter(p => p.teamIds?.includes(currentUser.id)).map(p => p.id);
    return escalations.filter(e => assignedProjectIds.includes(e.projectId));
  }
  if (currentUser.role === 'Manager') {
    const managedProjectIds = state.projects.filter(p => p.managerId === currentUser.id).map(p => p.id);
    return escalations.filter(e => managedProjectIds.includes(e.projectId));
  }
  return escalations;
}

export function selectUsers(state) {
  if (!state) return [];
  const { currentUser, users } = state;
  if (!currentUser) return users;
  
  if (currentUser.role === 'Team Member') {
    const assignedProjectIds = state.projects.filter(p => p.teamIds?.includes(currentUser.id)).map(p => p.id);
    const coWorkerIds = new Set();
    state.projects.forEach(p => {
      if (assignedProjectIds.includes(p.id)) {
        p.teamIds?.forEach(id => coWorkerIds.add(id));
        if (p.managerId) coWorkerIds.add(p.managerId);
        if (p.pmoId) coWorkerIds.add(p.pmoId);
      }
    });
    coWorkerIds.add(currentUser.id);
    return users
      .filter(u => coWorkerIds.has(u.id))
      .map(u => u.id === currentUser.id ? u : { ...u, workload: null });
  }
  if (currentUser.role === 'Manager') {
    const managedProjectIds = state.projects.filter(p => p.managerId === currentUser.id).map(p => p.id);
    const teamUserIds = new Set();
    state.projects.forEach(p => {
      if (managedProjectIds.includes(p.id)) {
        p.teamIds?.forEach(id => teamUserIds.add(id));
      }
    });
    teamUserIds.add(currentUser.id);
    return users.filter(u => teamUserIds.has(u.id) || u.role === 'PMO' || u.role === 'Manager');
  }
  return users;
}

export function selectDailyPlanItems(state) {
  if (!state) return [];
  const { currentUser, dailyPlanItems } = state;
  if (!currentUser) return dailyPlanItems || [];
  return (dailyPlanItems || []).filter(item => item.userId === currentUser.id);
}

export function selectNotifications(state) {
  if (!state) return [];
  const { currentUser, notifications } = state;
  if (!currentUser) return notifications;

  if (currentUser.role === 'Team Member') {
    // Team members see: general notifications (no recipientId) + reminders sent to them
    return notifications.filter(n =>
      !n.recipientId || n.recipientId === currentUser.id
    );
  }

  if (currentUser.role === 'Manager') {
    // Managers see all notifications + reminders they sent
    return notifications;
  }

  // PMO, Leadership: see all
  return notifications;
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  const { state, dispatch } = context;
  if (!state) return context;
  
  const scopedState = {
    ...state,
    projects: selectProjects(state),
    tasks: selectTasks(state),
    risks: selectRisks(state),
    escalations: selectEscalations(state),
    users: selectUsers(state),
    dailyPlanItems: selectDailyPlanItems(state),
    notifications: selectNotifications(state),
  };
  
  return { state: scopedState, rawState: state, dispatch };
}
