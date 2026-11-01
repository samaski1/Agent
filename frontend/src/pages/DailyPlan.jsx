import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import { useLocation, useNavigate } from 'react-router-dom';
import { generateDailyPlan } from '../data/mockData';
import {
  Zap, Target, TrendingUp, AlertTriangle, Info, XCircle,
  HandMetal, CheckCircle2, PauseCircle, Sparkles, Trash2, Plus,
  Edit2, Check, X, Calendar, ClipboardList, Video, Link2,
  Clock, RefreshCw, MessageSquare, Play,
  ChevronDown, ChevronRight
} from 'lucide-react';
import MicrosoftLoginModal from '../components/MicrosoftLoginModal';
import { useToast } from '../components/Toast';
import { SpotlightCard } from '../components/ui/spotlight';
import FocusDeadlineCalendar from '../components/daily/FocusDeadlineCalendar';
import TaskStatusReasonDialog from '../components/TaskStatusReasonDialog';
import useAssignmentCandidates from '../hooks/useAssignmentCandidates';
import { assignmentLabel } from '../utils/assignmentIdentity';
import { filterFocusTasks, isOverdueFocusTask, taskDeadline } from '../components/daily/focusTaskDates';

const PRIORITY_CONFIG = {
  Critical: { color: 'var(--text-primary)', bg: 'var(--bg-subtle)', border: 'var(--border-focus)', label: 'CRITICAL' },
  High:     { color: 'var(--text-secondary)', bg: 'var(--bg-elevated)', border: 'var(--border)', label: 'HIGH' },
  Medium:   { color: 'var(--text-secondary)', bg: 'var(--bg-surface)', border: 'var(--border)', label: 'MEDIUM' },
  Low:      { color: 'var(--text-muted)', bg: 'var(--bg-surface)', border: 'var(--border)', label: 'LOW' },
};

const dateKeyInZone = (value, timezone) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(date).filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
};
const nextDateKey = value => {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
};

function PriorityPill({ priority }) {
  const cfg = PRIORITY_CONFIG[priority] || PRIORITY_CONFIG.Low;
  return (
    <span style={{
      fontSize: '11px', fontWeight: 700, fontFamily: 'var(--font-mono)',
      padding: '3px 9px', borderRadius: '5px',
      color: cfg.color, backgroundColor: cfg.bg,
      border: `1px solid ${cfg.border}`,
      letterSpacing: '0.04em', flexShrink: 0,
      whiteSpace: 'nowrap',
    }}>
      {cfg.label}
    </span>
  );
}

function SectionHeader({ icon: Icon, title, iconColor, count, isCollapsible, isCollapsed, onToggle }) {
  const toggleContent = () => {
    if (isCollapsible && onToggle) {
      onToggle();
    }
  };

  return (
    <div 
      style={{ 
        display: 'flex', 
        alignItems: 'center', 
        justifyContent: 'space-between', 
        marginBottom: isCollapsed ? '0px' : '16px',
        cursor: isCollapsible ? 'pointer' : 'default',
        userSelect: 'none'
      }}
      onClick={toggleContent}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
        <div style={{
          width: '34px', height: '34px', borderRadius: '8px',
          backgroundColor: `${iconColor}18`, border: `1px solid ${iconColor}35`,
          display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
        }}>
          <Icon size={17} style={{ color: iconColor }} />
        </div>
        <span style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-primary)', letterSpacing: '-0.01em' }}>
          {title}
        </span>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        {count !== undefined && (
          <span style={{
            fontSize: '12px', fontWeight: 700, fontFamily: 'var(--font-mono)',
            padding: '3px 10px', borderRadius: '10px',
            backgroundColor: 'var(--bg-page)',
            border: '1px solid var(--border)',
            color: 'var(--text-secondary)',
          }}>
            {count}
          </span>
        )}
        {isCollapsible && (
          <button 
            type="button"
            style={{ 
              background: 'none', border: 'none', color: 'var(--text-muted)', 
              display: 'flex', alignItems: 'center', justifyContent: 'center', 
              cursor: 'pointer', padding: '4px', borderRadius: '4px' 
            }}
          >
            {isCollapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
          </button>
        )}
      </div>
    </div>
  );
}

export default function DailyPlan() {
  const { state, rawState = state, dispatch } = useApp();
  const { showToast } = useToast();
  const {
  currentUser,
  projects,
  meetings = [],
  integrations = {
    teamsConnected: false,
    outlookConnected: false
  },
  lastSyncTime
} = state;
  const workload = typeof currentUser?.workload === 'number' && Number.isFinite(currentUser.workload)
    ? currentUser.workload
    : null;
  const canViewAssignmentIds = ['pmo', 'manager'].includes(currentUser?.role);

  const [requestedUserId, setSelectedUserId] = useState(currentUser?.id);
  const [taskControls, setTaskControls] = useState({});
  const [focusPeriod, setFocusPeriod] = useState('all');
  const [focusProject, setFocusProject] = useState('all');
  const [focusView, setFocusView] = useState('list');
  const [focusMonth, setFocusMonth] = useState(null);
  const [focusDate, setFocusDate] = useState(null);
  const [sectionsCollapsed, setSectionsCollapsed] = useState({
    pendingRequests: false,
    myRequests: false,
    focusTasks: true,
    customChecklist: false,
    calendar: false,
    escalations: false
  });

  const [newItemTitle, setNewItemTitle] = useState('');
  const [newItemPriority, setNewItemPriority] = useState('Medium');
  const [editingItemId, setEditingItemId] = useState(null);
  const [editingTitleText, setEditingTitleText] = useState('');
  const [unassignedItems, setUnassignedItems] = useState([]);
  const [showUnassignedItems, setShowUnassignedItems] = useState(false);
  const [assigningLegacyId, setAssigningLegacyId] = useState(null);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [authPlatform, setAuthPlatform] = useState('both');
  const [expandedMeetingId, setExpandedMeetingId] = useState(null);

  // States for Adding Focus Task
  const [newFocusTitle, setNewFocusTitle] = useState('');
  const [newFocusProject, setNewFocusProject] = useState('');
  const assignmentWorkspaceId = state.activeWorkspaceId || projects?.find(project => project.id === newFocusProject)?.workspace_id;
  const { candidates: assignmentCandidates, byId: assignmentById, loaded: identitiesLoaded } = useAssignmentCandidates(assignmentWorkspaceId, canViewAssignmentIds);
  const [newFocusPriority, setNewFocusPriority] = useState('Medium');
  const [newFocusDeadline, setNewFocusDeadline] = useState('');
  const [newFocusEstimate, setNewFocusEstimate] = useState('');
  const [isAddingFocusTask, setIsAddingFocusTask] = useState(false);

  // States for Manager Review Actions
  const [processingId, setProcessingId] = useState(null);
  const [rejectingId, setRejectingId] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [commentingId, setCommentingId] = useState(null);
  const [commentText, setCommentText] = useState('');
  const [selectedTask, setSelectedTask] = useState(null);
  const [pauseTask, setPauseTask] = useState(null);

  React.useEffect(() => {
    setFocusProject('all');
    setFocusPeriod('all');
    setFocusView('list');
    setFocusMonth(null);
    setFocusDate(null);
  }, [state.activeWorkspaceId, currentUser?.id, requestedUserId]);

  React.useEffect(() => {
    setSelectedUserId(currentUser?.id);
  }, [currentUser?.id]);

  React.useEffect(() => {
    let active = true;
    if (!currentUser?.id || !state.activeWorkspaceId) return undefined;
    api.get('/daily-plan/unassigned').then(items => {
      if (active) setUnassignedItems(Array.isArray(items) ? items : []);
    }).catch(() => { if (active) setUnassignedItems([]); });
    return () => { active = false; };
  }, [currentUser?.id, state.activeWorkspaceId]);

  const assignLegacyItem = async item => {
    setAssigningLegacyId(item.id);
    try {
      await api.post(`/daily-plan/${encodeURIComponent(item.id)}/assign-workspace`, { workspaceId: state.activeWorkspaceId });
      setUnassignedItems(previous => previous.filter(entry => entry.id !== item.id));
      const refreshed = await api.get(`/daily-plan?workspaceId=${encodeURIComponent(state.activeWorkspaceId)}`);
      dispatch({ type: 'INITIALIZE_DATA', payload: { dailyPlanItems: refreshed } });
      showToast('Checklist item moved to this workspace.', 'success');
    } catch (error) {
      showToast(error.message || 'Unable to move the checklist item.', 'error');
    } finally {
      setAssigningLegacyId(null);
    }
  };

  const location = useLocation();
  const navigate = useNavigate();

  React.useEffect(() => {
    const params = new URLSearchParams(location.search);
    const queryTaskId = params.get('taskId');
    const allTasks = rawState.tasks || [];
    if (queryTaskId) {
      const targetTask = allTasks.find(t => t.id === queryTaskId);
      if (targetTask) {
        setSelectedTask(targetTask);
      }
    } else {
      setSelectedTask(null);
    }
  }, [location.search, rawState.tasks]);

  const handleCloseModal = () => {
    navigate(location.pathname, { replace: true });
  };

  if (!currentUser) return null;

  const workspaceUsers = state.users || [];
  const allUsers = workspaceUsers.some(user => user.id === currentUser.id) ? workspaceUsers : [currentUser, ...workspaceUsers];
  const assignmentChoices = canViewAssignmentIds && identitiesLoaded ? assignmentCandidates.map(candidate => allUsers.find(user => user.id === candidate.id) || candidate) : allUsers;
  const selectedUserId = assignmentChoices.some(user => user.id === requestedUserId) ? requestedUserId : assignmentChoices[0]?.id || currentUser.id;
  const selectedUser = allUsers.find(u => u.id === selectedUserId) || currentUser;

  const plan = generateDailyPlan(selectedUserId, state.tasks || [], state.projects || [], state.escalations || [], allUsers);
  const isConnected = integrations.teamsConnected || integrations.outlookConnected;
  
  const myTasks = (state.tasks || []).filter(t => t.assigneeId === selectedUserId);
  const dailyPlanItems = (state.dailyPlanItems || []).filter(item => item.userId === selectedUserId);

  const pendingTasks = myTasks.filter(t => t.status !== 'Completed' && t.approvalStatus !== 'Rejected');
  const pendingCustom = dailyPlanItems.filter(i => i.status !== 'Completed');
  const workspaceTimezone = (state.workspaces || []).find(workspace => workspace.id === state.activeWorkspaceId)?.timezone || 'Asia/Kolkata';
  const workspaceToday = dateKeyInZone(new Date(), workspaceTimezone);
  const focusTodayLabel = new Date(`${workspaceToday}T00:00:00Z`).toLocaleDateString('en-IN', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'
  });
  const focusProjects = projects.filter(project => myTasks.some(task => task.projectId === project.id));
  const activeFocusProject = focusProject === 'all' || focusProjects.some(project => project.id === focusProject) ? focusProject : 'all';
  const filteredFocusTasks = filterFocusTasks(myTasks, activeFocusProject, focusPeriod, workspaceToday);
  const visibleFocusTasks = focusView === 'calendar' && focusDate
    ? filteredFocusTasks.filter(task => taskDeadline(task) === focusDate)
    : focusView === 'calendar' ? [] : filteredFocusTasks;
  const currentFocusMonth = focusMonth || workspaceToday.slice(0, 7);
  const monthForFocusTasks = tasks => {
    const currentMonth = workspaceToday.slice(0, 7);
    const datedTasks = tasks.map(taskDeadline).filter(Boolean).sort();
    return datedTasks.some(date => date.startsWith(currentMonth)) ? currentMonth : datedTasks.at(-1)?.slice(0, 7) || currentMonth;
  };
  const updateFocusFilter = (period, projectId) => {
    setFocusPeriod(period);
    setFocusProject(projectId);
    setFocusDate(null);
    setFocusMonth(monthForFocusTasks(filterFocusTasks(myTasks, projectId, period, workspaceToday)));
  };
  const showFocusCalendar = () => {
    if (focusView === 'calendar') return;
    setFocusMonth(monthForFocusTasks(filteredFocusTasks));
    setFocusDate(null);
    setFocusView('calendar');
  };
  const isToday = value => value && dateKeyInZone(value, workspaceTimezone) === workspaceToday;
  const completedToday = myTasks.filter(t => t.status === 'Completed' && isToday(t.completedAt)).length + dailyPlanItems.filter(i => i.status === 'Completed' && isToday(i.completedAt)).length;
  const totalItems = myTasks.length + dailyPlanItems.length;
  const completionPct = totalItems > 0 ? Math.round((completedToday / totalItems) * 100) : 0;

  const todayStr = new Date().toLocaleDateString('en-IN', {
    weekday: 'long', day: '2-digit', month: 'long', year: 'numeric', timeZone: workspaceTimezone
  });

  const handleAddCustomItem = async (e) => {
    e.preventDefault();
    if (!newItemTitle.trim()) return;
    const saved = await dispatch({ type: 'ADD_PLAN_ITEM', payload: { id: `pi_${Date.now()}`, userId: selectedUserId, title: newItemTitle.trim(), priority: newItemPriority, status: 'To Do' } });
    if (!saved?.success) return;
    setNewItemTitle('');
  };

  const handleToggleCustomItem = (item) => {
    const nextCompleted = !(item.completed || item.status === 'Completed');
    dispatch({ type: 'UPDATE_PLAN_ITEM', payload: { id: item.id, completed: nextCompleted, status: nextCompleted ? 'Completed' : 'Pending' } });
  };

  const handleStartEdit = (item) => { setEditingItemId(item.id); setEditingTitleText(item.title); };
  const handleSaveEdit = async (id) => {
    if (!editingTitleText.trim()) return;
    const saved = await dispatch({ type: 'UPDATE_PLAN_ITEM', payload: { id, title: editingTitleText.trim() } });
    if (!saved?.success) return;
    setEditingItemId(null); setEditingTitleText('');
  };
  const handleDeleteCustomItem = (id) => dispatch({ type: 'DELETE_PLAN_ITEM', payload: id });

  const handleStartTask = (taskId) => {
    dispatch({
      type: 'START_TASK',
      payload: { taskId, assigneeName: currentUser.name }
    });
  };

  const handlePauseTask = (taskId) => {
    setPauseTask(state.tasks.find(task => task.id === taskId) || null);
  };

  const handleResumeTask = (taskId) => {
    dispatch({
      type: 'RESUME_TASK',
      payload: { taskId, assigneeName: currentUser.name }
    });
  };

  const handleUpdateProgress = (taskId, progress, note) => {
    dispatch({
      type: 'UPDATE_TASK_PROGRESS_WITH_NOTE',
      payload: { taskId, progress, note, assigneeName: currentUser.name }
    });
    // Clear note text and hide slider after update
    setTaskControls(prev => ({
      ...prev,
      [taskId]: { ...prev[taskId], note: '', showSlider: false }
    }));
  };

  const handleCompleteTask = (taskId) => {
    dispatch({
      type: 'COMPLETE_TASK',
      payload: { taskId, assigneeName: currentUser.name }
    });
  };

  const handleToggleTask = (task) => {
    dispatch({ type: 'UPDATE_TASK_STATUS', payload: { id: task.id, status: task.status === 'Completed' ? 'In Progress' : 'Completed' } });
  };

  const handleSyncClick = () => {
    showToast('Microsoft calendar sync is not configured for this workspace.', 'info');
  };

  const handleConnectClick = (platform) => { setAuthPlatform(platform); setIsAuthOpen(true); };

  const handleImportActionItem = (meeting, actionItem) => {
    dispatch({ type: 'ADD_PLAN_ITEM', payload: { id: `pi_${Date.now()}`, userId: selectedUserId, title: `[${meeting.platform}] ${actionItem.title}`, priority: 'High', status: 'To Do' } });
  };

  const handleAddFocusTask = async (e) => {
    e.preventDefault();
    if (!newFocusTitle.trim() || !newFocusProject) return;

    const isManagerOrPMO = ['manager', 'pmo'].includes(currentUser.role);
    const newTaskId = `t_focus_${Date.now()}`;
    
    const newTask = {
      id: newTaskId,
      projectId: newFocusProject,
      title: newFocusTitle.trim(),
      description: `Added by ${currentUser.name} via Daily Plan`,
      status: 'To Do',
      priority: newFocusPriority,
      assigneeId: selectedUserId,
      deadline: newFocusDeadline,
      progress: 0,
      estimatedHours: parseInt(newFocusEstimate) || 0,
      loggedHours: 0,
      approvalStatus: isManagerOrPMO ? 'Approved' : 'Pending'
    };

    let saved;
    if (!isManagerOrPMO) {
      const proj = projects.find(p => p.id === newFocusProject);
      saved = await dispatch({
        type: 'ADD_ACTIVITY_REQUEST',
        payload: {
          id: `ar_${Date.now()}`,
          title: newFocusTitle.trim(),
          description: `Focus task requested via Daily Plan under project "${proj?.name || newFocusProject}"`,
          category: 'Small Enhancement',
          relatedTaskId: null,
          relatedTaskTitle: null,
          projectId: newFocusProject,
          estimatedHours: parseInt(newFocusEstimate) || 0,
          requestedBy: currentUser.id,
          requestedByName: currentUser.name,
          requestedAt: new Date().toISOString(),
          status: 'Pending',
          reviewedBy: null,
          reviewedByName: null,
          reviewedAt: null,
          rejectReason: null,
          convertedTaskId: null
        }
      });
      if (!saved?.success) return;
      showToast('Focus task submitted to manager for approval.', 'info');
    } else {
      saved = await dispatch({ type: 'ADD_TASK', payload: newTask });
      if (!saved?.success) return;
      showToast('Focus task added to plan.', 'success');
    }

    setNewFocusTitle('');
    setNewFocusPriority('Medium');
    setNewFocusEstimate('');
    setIsAddingFocusTask(false);
  };

  const handleApproveRequest = (request) => {
    setProcessingId(request.id);
    setTimeout(() => {
      let finalTaskId = request.convertedTaskId;
      if (request.convertedTaskId) {
        const existingTask = (rawState.tasks || []).find(t => t.id === request.convertedTaskId);
        const commentAppend = request.comment ? `\n\nManager Review Comment: ${request.comment}` : '';
        dispatch({
          type: 'UPDATE_TASK',
          payload: { 
            id: request.convertedTaskId, 
            approvalStatus: 'Approved',
            description: existingTask ? `${existingTask.description}${commentAppend}` : undefined
          }
        });
      } else {
        finalTaskId = `t_ar_${Date.now()}`;
        const newTask = {
          id: finalTaskId,
          projectId: request.projectId || (projects[0]?.id || 'p1'),
          title: `[Activity] ${request.title}`,
          description: `${request.description || `Auto-generated from activity request by ${request.requestedByName}`}${request.comment ? `\n\nManager Review Comment: ${request.comment}` : ''}`,
          status: 'To Do',
          priority: 'Medium',
          assigneeId: request.requestedBy,
          deadline: new Date(Date.now() + 7 * 86400000).toISOString().substring(0, 10),
          progress: 0,
          tags: [request.category, 'Activity Request'],
          dependsOn: request.relatedTaskId ? [request.relatedTaskId] : [],
          estimatedHours: request.estimatedHours || 2,
          loggedHours: 0,
          approvalStatus: 'Approved'
        };
        dispatch({ type: 'ADD_TASK', payload: newTask });
      }

      dispatch({
        type: 'UPDATE_ACTIVITY_REQUEST',
        payload: {
          id: request.id,
          status: 'Approved',
          reviewedBy: currentUser.id,
          reviewedByName: currentUser.name,
          reviewedAt: new Date().toISOString(),
          convertedTaskId: finalTaskId
        }
      });

      dispatch({
        type: 'ADD_NOTIFICATION',
        payload: {
          id: `n_${Date.now()}_approved`,
          type: 'task_update',
          title: 'Activity Request Approved ✅',
          message: `Your activity request "${request.title}" was approved by ${currentUser.name}. It's now a task in your queue.`,
          timestamp: new Date().toISOString(),
          read: false,
          recipientId: request.requestedBy,
          projectId: request.projectId,
          navigateTo: '/daily-plan'
        }
      });

      if (!request.convertedTaskId) {
        dispatch({
          type: 'ADD_PLAN_ITEM',
          payload: {
            id: `pi_${Date.now()}`,
            userId: request.requestedBy,
            title: `[Activity] ${request.title}`,
            priority: 'Medium',
            status: 'To Do'
          }
        });
      }

      dispatch({
        type: 'ADD_AUDIT_LOG',
        payload: {
          actionType: 'ACTIVITY_REQUEST_APPROVED',
          entity: `Activity Request (${request.id})`,
          detail: `${currentUser.name} approved activity request "${request.title}" → Task ${finalTaskId}`,
          ipAddress: '127.0.0.1'
        }
      });

      showToast('Activity request approved successfully.', 'success');
      setProcessingId(null);
    }, 600);
  };

  const handleIdleRequest = (request) => {
    setProcessingId(request.id);
    setTimeout(() => {
      if (request.convertedTaskId) {
        dispatch({
          type: 'UPDATE_TASK',
          payload: { id: request.convertedTaskId, approvalStatus: 'Hold' }
        });
      }

      dispatch({
        type: 'UPDATE_ACTIVITY_REQUEST',
        payload: {
          id: request.id,
          status: 'Idle',
          reviewedBy: currentUser.id,
          reviewedByName: currentUser.name,
          reviewedAt: new Date().toISOString()
        }
      });

      dispatch({
        type: 'ADD_NOTIFICATION',
        payload: {
          id: `n_${Date.now()}_idle`,
          type: 'ai_insight',
          title: 'Activity Request Held ⏸️',
          message: `Your activity request "${request.title}" has been placed on hold by ${currentUser.name}. It will be reviewed later.`,
          timestamp: new Date().toISOString(),
          read: false,
          recipientId: request.requestedBy,
          projectId: request.projectId,
          navigateTo: '/daily-plan'
        }
      });

      dispatch({
        type: 'ADD_AUDIT_LOG',
        payload: {
          actionType: 'ACTIVITY_REQUEST_IDLE',
          entity: `Activity Request (${request.id})`,
          detail: `${currentUser.name} marked activity request "${request.title}" as Idle (held for later)`,
          ipAddress: '127.0.0.1'
        }
      });

      showToast('Activity request placed on hold (Idle).', 'info');
      setProcessingId(null);
    }, 400);
  };

  const handleRejectRequest = (request) => {
    if (!rejectReason.trim()) return;
    setProcessingId(request.id);
    setTimeout(() => {
      if (request.convertedTaskId) {
        dispatch({
          type: 'UPDATE_TASK',
          payload: { id: request.convertedTaskId, approvalStatus: 'Rejected' }
        });
      }

      dispatch({
        type: 'UPDATE_ACTIVITY_REQUEST',
        payload: {
          id: request.id,
          status: 'Rejected',
          reviewedBy: currentUser.id,
          reviewedByName: currentUser.name,
          reviewedAt: new Date().toISOString(),
          rejectReason: rejectReason.trim()
        }
      });

      dispatch({
        type: 'ADD_NOTIFICATION',
        payload: {
          id: `n_${Date.now()}_reject`,
          type: 'escalation',
          title: 'Activity Request Declined ❌',
          message: `Your activity request "${request.title}" was declined by ${currentUser.name}. Reason: ${rejectReason.trim()}`,
          timestamp: new Date().toISOString(),
          read: false,
          recipientId: request.requestedBy,
          projectId: request.projectId,
          navigateTo: '/daily-plan'
        }
      });

      dispatch({
        type: 'ADD_AUDIT_LOG',
        payload: {
          actionType: 'ACTIVITY_REQUEST_REJECTED',
          entity: `Activity Request (${request.id})`,
          detail: `${currentUser.name} declined activity request "${request.title}". Reason: ${rejectReason.trim()}`,
          ipAddress: '127.0.0.1'
        }
      });

      showToast('Activity request rejected.', 'error');
      setRejectingId(null);
      setRejectReason('');
      setProcessingId(null);
    }, 500);
  };

  const handleSaveComment = (request) => {
    dispatch({
      type: 'UPDATE_ACTIVITY_REQUEST',
      payload: {
        id: request.id,
        comment: commentText.trim()
      }
    });
    dispatch({
      type: 'ADD_AUDIT_LOG',
      payload: {
        actionType: 'ACTIVITY_REQUEST_COMMENTED',
        entity: `Activity Request (${request.id})`,
        detail: `${currentUser.name} added comment to activity request "${request.title}": "${commentText.trim()}"`,
        ipAddress: '127.0.0.1'
      }
    });
    showToast('Comment saved successfully.', 'success');
    setCommentingId(null);
    setCommentText('');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>

      {/* ── Page Header ── */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '20px', flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <h1 style={{ fontSize: '22px', fontWeight: 700, letterSpacing: '-0.03em', color: 'var(--text-primary)', margin: 0 }}>
              Smart Daily Plan
            </h1>
            {/* User Selector Dropdown for Managers/PMO */}
            {['manager', 'pmo'].includes(currentUser.role) && (
              <div style={{
                display: 'flex', alignItems: 'center', gap: '8px',
                backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border)',
                borderRadius: '8px', padding: '4px 10px'
              }}>
                <span style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 600 }}>Viewing:</span>
                <select
                  value={selectedUserId}
                  onChange={(e) => setSelectedUserId(e.target.value)}
                  style={{
                    backgroundColor: 'transparent', color: 'var(--text-primary)',
                    border: 'none', fontSize: '12px', fontWeight: 700,
                    outline: 'none', cursor: 'pointer', fontFamily: 'inherit'
                  }}
                >
                  {assignmentChoices.map(u => (
                    <option key={u.id} value={u.id} style={{ backgroundColor: 'var(--bg-surface)' }}>
                      {canViewAssignmentIds ? assignmentLabel(u, assignmentById.get(u.id) || (u.id === currentUser.id ? currentUser : null)) : u.name} ({u.role})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
          <p style={{ fontSize: '13px', color: 'var(--text-secondary)', margin: 0 }}>
            Focus plan for <strong style={{ color: 'var(--text-primary)' }}>{selectedUser.name}</strong> ({selectedUser.role}).
          </p>
          <p style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', textTransform: 'uppercase', letterSpacing: '0.06em', margin: 0 }}>
            {todayStr}
          </p>
        </div>

        {/* Completion Ring */}
        <div className="daily-completion-summary" style={{
          flexShrink: 0, display: 'flex', alignItems: 'center', gap: '16px',
          padding: '16px 22px', borderRadius: '16px',
          backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border)',
          backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)'
        }}>
          <div style={{ position: 'relative', width: '64px', height: '64px' }}>
            <svg width="64" height="64" viewBox="0 0 64 64">
              <circle cx="32" cy="32" r="26" fill="none" stroke="var(--bg-subtle)" strokeWidth="6" />
              <circle cx="32" cy="32" r="26" fill="none"
                stroke="var(--brand-primary)"
                strokeWidth="6"
                strokeDasharray={`${2 * Math.PI * 26}`}
                strokeDashoffset={`${2 * Math.PI * 26 * (1 - completionPct / 100)}`}
                strokeLinecap="round"
                transform="rotate(-90 32 32)"
                style={{ transition: 'stroke-dashoffset 0.6s ease', filter: 'drop-shadow(0 0 6px rgba(134, 188, 37, 0.4))' }}
              />
            </svg>
            <span style={{
              position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: '13px', fontWeight: 800, fontFamily: 'var(--font-mono)',
              color: 'var(--brand-primary)'
            }}>
              {completionPct}%
            </span>
          </div>
          <div>
            <div style={{ fontSize: '16px', fontWeight: 800, color: 'var(--text-primary)', fontFamily: 'var(--font-mono)' }}>{completedToday} / {totalItems}</div>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px' }}>Tasks done today</div>
            <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '2px' }}>
              {pendingTasks.length + pendingCustom.length} remaining
            </div>
          </div>
        </div>
      </div>

      {/* ── Stat Cards ── */}
      {selectedUserId === currentUser.id && unassignedItems.length > 0 && (
        <section style={{ padding: '16px 18px', border: '1px solid var(--border)', borderRadius: 12, background: 'var(--bg-surface)' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <strong style={{ color: 'var(--text-primary)' }}>{unassignedItems.length} older personal checklist item{unassignedItems.length === 1 ? '' : 's'} need a workspace</strong>
              <p style={{ margin: '4px 0 0', color: 'var(--text-secondary)', fontSize: 13 }}>Review each item and move it into the workspace where it belongs.</p>
            </div>
            <button type="button" className="btn" onClick={() => setShowUnassignedItems(value => !value)}>{showUnassignedItems ? 'Hide items' : 'Review items'}</button>
          </div>
          {showUnassignedItems && <div style={{ display: 'grid', gap: 8, marginTop: 14 }}>
            {unassignedItems.map(item => <div key={item.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '10px 12px', border: '1px solid var(--border)', borderRadius: 8, flexWrap: 'wrap' }}>
              <span style={{ color: 'var(--text-primary)' }}>{item.title}</span>
              <button type="button" className="btn" disabled={assigningLegacyId === item.id} onClick={() => void assignLegacyItem(item)}>{assigningLegacyId === item.id ? 'Moving…' : 'Move to this workspace'}</button>
            </div>)}
          </div>}
        </section>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '14px' }}>
        {[
          { label: 'Project Tasks', value: myTasks.length, sub: `${pendingTasks.length} pending`, icon: Target, color: 'var(--brand-primary)', fillPct: myTasks.length > 0 ? Math.round(((myTasks.length - pendingTasks.length) / myTasks.length) * 100) : 0 },
          { label: 'Custom Actions', value: dailyPlanItems.length, sub: `${pendingCustom.length} pending`, icon: ClipboardList, color: 'var(--accent)', fillPct: dailyPlanItems.length > 0 ? Math.round(((dailyPlanItems.length - pendingCustom.length) / dailyPlanItems.length) * 100) : 0 },
          { label: 'Escalations', value: plan.escalations.length, sub: plan.escalations.length > 0 ? 'needs attention' : 'all clear', icon: Zap, color: plan.escalations.length > 0 ? 'var(--danger)' : 'var(--success)', fillPct: plan.escalations.length > 0 ? 100 : 0 },
          { label: 'Workload', value: workload === null ? '—' : `${workload}%`, sub: workload === null ? 'unavailable' : workload > 80 ? 'overloaded' : 'healthy', icon: TrendingUp, color: workload === null ? 'var(--text-muted)' : workload > 80 ? 'var(--danger)' : 'var(--brand-primary)', fillPct: workload === null ? 0 : Math.min(100, Math.max(0, workload)) },
        ].map((stat, i) => (
          <SpotlightCard key={i} className="metric-card">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span className="metric-label">{stat.label}</span>
              <stat.icon size={16} style={{ color: stat.color }} />
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px', marginTop: '2px' }}>
              <span className="metric-value" style={{ color: stat.color }}>{stat.value}</span>
              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>{stat.sub}</span>
            </div>
            <div className="metric-progress-track">
              <div className="metric-progress-fill" style={{ width: `${stat.fillPct}%`, background: stat.color }} />
            </div>
          </SpotlightCard>
        ))}
      </div>

      {/* ── Main Layout ── */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 380px', gap: '20px', alignItems: 'start' }}>

        {/* ═══ LEFT COLUMN ═══ */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>

          {/* Section: Pending Team Requests (Visible to Managers/PMO) */}
          {['manager', 'pmo'].includes(currentUser.role) && (
            <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '12px', padding: '22px' }}>
              <SectionHeader 
                icon={HandMetal} 
                title="Pending Team Activity Requests" 
                iconColor="var(--accent)" 
                count={(state.activityRequests || []).filter(r => ['Pending', 'Idle'].includes(r.status)).length}
                isCollapsible={true}
                isCollapsed={sectionsCollapsed.pendingRequests}
                onToggle={() => setSectionsCollapsed(prev => ({ ...prev, pendingRequests: !prev.pendingRequests }))}
              />
              
              {!sectionsCollapsed.pendingRequests && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {(state.activityRequests || []).filter(r => ['Pending', 'Idle'].includes(r.status)).length === 0 ? (
                    <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px', borderRadius: '8px', border: '1px dashed var(--border)' }}>
                      No pending or held task or activity requests from the team.
                    </div>
                  ) : (
                    (state.activityRequests || []).filter(r => ['Pending', 'Idle'].includes(r.status)).map(req => {
                      const reqProj = projects.find(p => p.id === req.projectId);
                      return (
                        <div key={req.id} style={{
                          padding: '14px 16px', borderRadius: '10px',
                          backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)',
                          borderLeft: req.status === 'Idle' ? '4px solid #71717a' : '4px solid var(--brand-primary)',
                          display: 'flex', flexDirection: 'column', gap: '10px'
                        }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
                            <div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                <span style={{
                                  fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '4px',
                                  backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)',
                                  border: '1px solid var(--border)', textTransform: 'uppercase'
                                }}>
                                  {req.category}
                                </span>
                                {req.status === 'Idle' && (
                                  <span style={{
                                    fontSize: '10px', fontWeight: 800, padding: '2px 6px', borderRadius: '4px',
                                    backgroundColor: '#18181b', color: '#a1a1aa',
                                    border: '1px solid #3f3f46', textTransform: 'uppercase'
                                  }}>
                                    On Hold
                                  </span>
                                )}
                                {req.estimatedHours > 0 && (
                                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600 }}>
                                    Est: {req.estimatedHours}h
                                  </span>
                                )}
                              </div>
                              <h3 style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)', marginTop: '6px' }}>{req.title}</h3>
                              <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px', lineHeight: 1.4 }}>{req.description}</p>
                              {req.comment && (
                                <div style={{
                                  marginTop: '8px', padding: '8px 12px', borderRadius: '6px',
                                  backgroundColor: 'rgba(255, 255, 255, 0.03)', borderLeft: '3px solid var(--accent)',
                                  fontSize: '12px', color: 'var(--text-secondary)'
                                }}>
                                  <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>Manager Comment: </span>
                                  {req.comment}
                                </div>
                              )}
                            </div>
                            
                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '4px', flexShrink: 0 }}>
                              <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600 }}>Requested by:</span>
                              <span style={{ fontSize: '12px', color: 'var(--text-primary)', fontWeight: 700 }}>{req.requestedByName}</span>
                            </div>
                          </div>

                          {reqProj && (
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                              Project: {reqProj.code} — {reqProj.name}
                            </div>
                          )}

                          {/* Action buttons */}
                          {commentingId === req.id ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '6px', borderTop: '1px solid var(--border)', paddingTop: '8px' }}>
                              <span style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 600 }}>Add review comment:</span>
                              <div style={{ display: 'flex', gap: '8px' }}>
                                <input
                                  type="text"
                                  placeholder="Add review notes or comments..."
                                  value={commentText}
                                  onChange={e => setCommentText(e.target.value)}
                                  style={{
                                    flex: 1, padding: '6px 10px', borderRadius: '6px', fontSize: '12px',
                                    border: '1px solid var(--border)', backgroundColor: 'var(--bg-surface)',
                                    color: 'var(--text-primary)', outline: 'none'
                                  }}
                                />
                                <button
                                  type="button"
                                  onClick={() => handleSaveComment(req)}
                                  style={{
                                    padding: '6px 12px', borderRadius: '6px', border: 'none',
                                    backgroundColor: 'var(--accent)', color: 'white', fontSize: '11px', fontWeight: 600,
                                    cursor: 'pointer'
                                  }}
                                >
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => { setCommentingId(null); setCommentText(''); }}
                                  style={{
                                    padding: '6px 12px', borderRadius: '6px', border: '1px solid var(--border)',
                                    backgroundColor: 'transparent', color: 'var(--text-secondary)', fontSize: '11px', fontWeight: 600,
                                    cursor: 'pointer'
                                  }}
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : rejectingId === req.id ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '6px', borderTop: '1px solid var(--border)', paddingTop: '8px' }}>
                              <span style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 600 }}>Provide decline reason:</span>
                              <div style={{ display: 'flex', gap: '8px' }}>
                                <input
                                  type="text"
                                  placeholder="e.g. Scope change not approved yet"
                                  value={rejectReason}
                                  onChange={e => setRejectReason(e.target.value)}
                                  style={{
                                    flex: 1, padding: '6px 10px', borderRadius: '6px', fontSize: '12px',
                                    border: '1px solid var(--border)', backgroundColor: 'var(--bg-surface)',
                                    color: 'var(--text-primary)', outline: 'none'
                                  }}
                                />
                                <button
                                  type="button"
                                  onClick={() => handleRejectRequest(req)}
                                  disabled={!rejectReason.trim() || processingId !== null}
                                  style={{
                                    padding: '6px 12px', borderRadius: '6px', border: '1px solid var(--border)',
                                    backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)', fontSize: '11px', fontWeight: 600,
                                    cursor: 'pointer'
                                  }}
                                >
                                  Decline
                                </button>
                                <button
                                  type="button"
                                  onClick={() => { setRejectingId(null); setRejectReason(''); }}
                                  style={{
                                    padding: '6px 12px', borderRadius: '6px', border: '1px solid var(--border)',
                                    backgroundColor: 'transparent', color: 'var(--text-secondary)', fontSize: '11px', fontWeight: 600,
                                    cursor: 'pointer'
                                  }}
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div style={{ display: 'flex', gap: '8px', justifyContent: 'flex-end', borderTop: '1px solid var(--border)', paddingTop: '8px', marginTop: '4px' }}>
                              <button
                                type="button"
                                onClick={() => handleApproveRequest(req)}
                                disabled={processingId !== null}
                                style={{
                                  padding: '5px 12px', borderRadius: '6px', border: '1px solid var(--border)',
                                  backgroundColor: 'var(--text-primary)', color: 'var(--bg-page)',
                                  fontSize: '11px', fontWeight: 600, cursor: 'pointer',
                                  display: 'flex', alignItems: 'center', gap: '4px'
                                }}
                              >
                                <CheckCircle2 size={12} /> Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => handleIdleRequest(req)}
                                disabled={processingId !== null || req.status === 'Idle'}
                                style={{
                                  padding: '5px 12px', borderRadius: '6px', border: '1px solid var(--border)',
                                  backgroundColor: 'var(--bg-elevated)',
                                  color: 'var(--text-secondary)',
                                  fontSize: '11px', fontWeight: 600, cursor: req.status === 'Idle' ? 'default' : 'pointer',
                                  display: 'flex', alignItems: 'center', gap: '4px'
                                }}
                              >
                                <PauseCircle size={12} /> {req.status === 'Idle' ? 'Held' : 'Hold'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setCommentingId(req.id);
                                  setCommentText(req.comment || '');
                                }}
                                disabled={processingId !== null}
                                style={{
                                  padding: '5px 12px', borderRadius: '6px', border: '1px solid var(--border)',
                                  backgroundColor: 'transparent', color: 'var(--text-secondary)',
                                  fontSize: '11px', fontWeight: 600, cursor: 'pointer',
                                  display: 'flex', alignItems: 'center', gap: '4px'
                                }}
                              >
                                <MessageSquare size={12} /> Comment
                              </button>
                              <button
                                type="button"
                                onClick={() => setRejectingId(req.id)}
                                disabled={processingId !== null}
                                style={{
                                  padding: '5px 12px', borderRadius: '6px', border: '1px solid var(--border)',
                                  backgroundColor: 'transparent', color: 'var(--text-secondary)',
                                  fontSize: '11px', fontWeight: 600, cursor: 'pointer',
                                  display: 'flex', alignItems: 'center', gap: '4px'
                                }}
                              >
                                <XCircle size={12} /> Decline
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          )}

          {/* Section: My Requested Activities (Visible to Team Members) */}
          {currentUser.role === 'user' && (
            <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '12px', padding: '22px' }}>
              <SectionHeader 
                icon={HandMetal} 
                title="My Requested Activities" 
                iconColor="var(--accent)" 
                count={(state.activityRequests || []).filter(r => r.requestedBy === currentUser.id).length}
                isCollapsible={true}
                isCollapsed={sectionsCollapsed.myRequests}
                onToggle={() => setSectionsCollapsed(prev => ({ ...prev, myRequests: !prev.myRequests }))}
              />
              
              {!sectionsCollapsed.myRequests && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {(state.activityRequests || []).filter(r => r.requestedBy === currentUser.id).length === 0 ? (
                  <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px', borderRadius: '8px', border: '1px dashed var(--border)' }}>
                    No submitted activity or focus task requests yet.
                  </div>
                ) : (
                  (state.activityRequests || []).filter(r => r.requestedBy === currentUser.id).map(req => {
                    const reqProj = projects.find(p => p.id === req.projectId);
                    return (
                      <div key={req.id} style={{
                        padding: '14px 16px', borderRadius: '10px',
                        backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)',
                        borderLeft: req.status === 'Approved' ? '4px solid var(--brand-primary)' : req.status === 'Rejected' ? '4px solid var(--danger)' : req.status === 'Idle' ? '4px solid #a1a1aa' : '4px solid #52525b',
                        display: 'flex', flexDirection: 'column', gap: '10px'
                      }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                              <span style={{
                                fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '4px',
                                backgroundColor: 'var(--bg-card)', color: 'var(--text-primary)',
                                border: '1px solid var(--border)', textTransform: 'uppercase'
                              }}>
                                {req.category}
                              </span>
                              <span style={{
                                fontSize: '10px', fontWeight: 800, padding: '2px 6px', borderRadius: '4px',
                                backgroundColor: req.status === 'Approved' ? 'var(--bg-elevated)' : req.status === 'Rejected' ? 'var(--bg-surface)' : req.status === 'Idle' ? 'var(--bg-elevated)' : 'var(--bg-surface)',
                                color: 'var(--text-primary)',
                                border: '1px solid var(--border)',
                                textTransform: 'uppercase'
                              }}>
                                {req.status === 'Idle' ? 'On Hold' : req.status}
                              </span>
                              {req.estimatedHours > 0 && (
                                <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontWeight: 600 }}>
                                  Est: {req.estimatedHours}h
                                </span>
                              )}
                            </div>
                            <h3 style={{ fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)', marginTop: '6px' }}>{req.title}</h3>
                            <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '2px', lineHeight: 1.4 }}>{req.description}</p>
                            
                            {req.comment && (
                              <div style={{
                                marginTop: '8px', padding: '8px 12px', borderRadius: '6px',
                                backgroundColor: 'rgba(255, 255, 255, 0.03)', borderLeft: '3px solid #71717a',
                                fontSize: '12px', color: 'var(--text-secondary)'
                              }}>
                                <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>Manager Comment: </span>
                                {req.comment}
                              </div>
                            )}
                            {req.rejectReason && (
                              <div style={{
                                marginTop: '8px', padding: '8px 12px', borderRadius: '6px',
                                backgroundColor: 'rgba(255, 255, 255, 0.03)', borderLeft: '3px solid #71717a',
                                fontSize: '12px', color: 'var(--text-secondary)'
                              }}>
                                <span style={{ fontWeight: 700, color: 'var(--text-primary)' }}>Decline Reason: </span>
                                {req.rejectReason}
                              </div>
                            )}
                          </div>
                        </div>

                        {reqProj && (
                          <div style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                            Project: {reqProj.code} — {reqProj.name}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
                </div>
              )}
            </div>
          )}

          {/* Section 1 — Assigned Project Tasks */}
          <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '12px', padding: '22px' }}>
            <SectionHeader 
              icon={Sparkles} 
              title="Assigned Focus Tasks" 
              iconColor="var(--brand-primary)" 
              count={myTasks.length} 
              isCollapsible={true}
              isCollapsed={sectionsCollapsed.focusTasks}
              onToggle={() => setSectionsCollapsed(prev => ({ ...prev, focusTasks: !prev.focusTasks }))}
            />

            {!sectionsCollapsed.focusTasks && (
              <>
                <div className="focus-task-toolbar">
                  <div className="focus-task-periods" role="group" aria-label="Filter tasks by deadline">
                    {[
                      ['all', 'All'],
                      ['today', `Today (${focusTodayLabel})`],
                      ['tomorrow', 'Tomorrow'],
                      ['pending', 'Pending'],
                      ['overdue', 'Overdue'],
                      ['upcoming', 'Upcoming'],
                    ].map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        className={focusPeriod === value ? 'is-active' : ''}
                        aria-pressed={focusPeriod === value}
                        onClick={() => updateFocusFilter(value, activeFocusProject)}
                      >{label}</button>
                    ))}
                  </div>
                  <div className="focus-task-options">
                    <select
                      aria-label="Filter focus tasks by project"
                      value={activeFocusProject}
                      onChange={event => updateFocusFilter(focusPeriod, event.target.value)}
                    >
                      <option value="all">All projects</option>
                      {focusProjects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}
                    </select>
                    <div className="focus-view-switch" role="group" aria-label="Focus task view">
                      <button type="button" className={focusView === 'list' ? 'is-active' : ''} aria-pressed={focusView === 'list'} onClick={() => { setFocusView('list'); setFocusDate(null); }}>List</button>
                      <button type="button" className={focusView === 'calendar' ? 'is-active' : ''} aria-pressed={focusView === 'calendar'} onClick={showFocusCalendar}>Calendar</button>
                    </div>
                  </div>
                </div>
                {focusView === 'calendar' && (
                  <FocusDeadlineCalendar
                    tasks={filteredFocusTasks}
                    month={currentFocusMonth}
                    onMonthChange={month => { setFocusMonth(month); setFocusDate(null); }}
                    selectedDate={focusDate}
                    onDateChange={setFocusDate}
                    today={workspaceToday}
                  />
                )}
                <div className="focus-task-results-label">
                  <span>{focusView === 'calendar' && !focusDate ? 'Select a deadline to see its tasks' : `${focusDate ? `Due ${focusDate}` : 'Tasks'} (${visibleFocusTasks.length})`}</span>
                  {focusDate && <button type="button" onClick={() => setFocusDate(null)}>Clear date</button>}
                </div>
                {(focusView === 'list' || focusDate) && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '14px' }}>
              {visibleFocusTasks.length === 0 ? (
                <div style={{ padding: '28px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px', borderRadius: '8px', border: '1px dashed var(--border)' }}>
                  {myTasks.length === 0 ? 'No project tasks assigned.' : focusDate ? 'No deadlines on this date.' : 'No tasks match these filters.'}
                </div>
              ) : (
                visibleFocusTasks.map(t => {
                  const proj = projects.find(p => p.id === t.projectId);
                  const isDone = t.status === 'Completed';
                  const isOverdue = isOverdueFocusTask(t, workspaceToday);
                  const isBlocked = t.status === 'Blocked';
                  const isPendingApproval = t.approvalStatus === 'Pending';
                  const isApprovalOnHold = t.approvalStatus === 'Hold';
                  const isOnHold = isApprovalOnHold || t.status === 'On Hold';
                  const isRejected = t.approvalStatus === 'Rejected';
                  
                  // Disable checking off unless approved
                  const checkboxDisabled = isPendingApproval || isOnHold || isRejected;

                  // Border and background styles
                  let cardBg = isDone ? 'var(--bg-page)' : 'var(--bg-elevated)';
                  let cardBorder = isBlocked || isOverdue ? 'var(--danger-border)' : 'var(--border)';
                  let cardBorderLeftColor = isDone ? 'var(--success)' : isBlocked || isOverdue ? 'var(--danger)' : 'var(--brand-primary)';

                  if (isPendingApproval) {
                    cardBg = 'rgba(255, 255, 255, 0.03)';
                    cardBorder = 'var(--border)';
                    cardBorderLeftColor = '#a1a1aa';
                  } else if (isOnHold) {
                    cardBg = 'rgba(255, 255, 255, 0.03)';
                    cardBorder = 'var(--border)';
                    cardBorderLeftColor = '#71717a';
                  } else if (isRejected) {
                    cardBg = 'rgba(255, 255, 255, 0.02)';
                    cardBorder = 'var(--border)';
                    cardBorderLeftColor = '#52525b';
                  }

                  return (
                    <div key={t.id} style={{
                      display: 'flex', flexDirection: 'column', gap: '10px',
                      padding: '14px 16px', borderRadius: '10px',
                      backgroundColor: cardBg,
                      border: `1px solid ${cardBorder}`,
                      borderLeft: `4px solid ${cardBorderLeftColor}`,
                      opacity: 1,
                      transition: 'all 0.2s ease',
                    }}>
                      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '14px' }}>
                        {/* Checkbox button */}
                        <button
                          onClick={() => {
                            if (checkboxDisabled) {
                              showToast('This task is locked until manager approval.', 'warning');
                              return;
                            }
                            handleToggleTask(t);
                          }}
                          disabled={checkboxDisabled}
                          title={checkboxDisabled ? 'Locked (Requires approval)' : isDone ? 'Mark incomplete' : 'Mark complete'}
                          style={{
                            width: '22px', height: '22px', borderRadius: '6px', flexShrink: 0, marginTop: '2px',
                            border: `2px solid ${isDone ? 'var(--success)' : 'var(--border)'}`,
                            backgroundColor: isDone ? 'var(--success)' : 'transparent',
                            cursor: checkboxDisabled ? 'not-allowed' : 'pointer', 
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            transition: 'all 0.15s', padding: 0,
                            opacity: checkboxDisabled ? 0.5 : 1
                          }}
                        >
                          {isDone ? (
                            <Check size={13} color="#0c1505" strokeWidth={3} />
                          ) : checkboxDisabled ? (
                            <Clock size={11} style={{ color: 'var(--text-muted)' }} />
                          ) : null}
                        </button>

                        <div style={{ flex: 1, minWidth: 0 }}>
                          {/* Title row */}
                          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '10px', marginBottom: '6px' }}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                              <span style={{
                                fontSize: '14px', fontWeight: 600, lineHeight: 1.4,
                                color: isDone ? 'var(--text-muted)' : 'var(--text-primary)',
                                textDecoration: isDone ? 'line-through' : 'none',
                              }}>
                                {t.title}
                              </span>
                              {/* Task Approval Badges */}
                              {isPendingApproval && (
                                <span style={{ fontSize: '10px', color: '#a1a1aa', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '4px' }}>
                                  <AlertTriangle size={11} /> PENDING MANAGER APPROVAL
                                </span>
                              )}
                              {isOnHold && (
                                <span style={{ fontSize: '10px', color: '#71717a', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '4px' }}>
                                  <Info size={11} /> ON HOLD
                                </span>
                              )}
                              {isRejected && (
                                <span style={{ fontSize: '10px', color: '#71717a', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '4px' }}>
                                  <XCircle size={11} /> REJECTED BY MANAGER
                                </span>
                              )}
                            </div>
                            <PriorityPill priority={t.priority} />
                          </div>

                          {/* Meta row */}
                          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap', marginBottom: '8px' }}>
                            {proj && (
                              <span style={{ fontSize: '11px', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
                                {proj.code}
                              </span>
                            )}
                            <span style={{
                              fontSize: '12px', fontWeight: 600,
                              color: isDone ? 'var(--success)' : isBlocked || isOverdue ? 'var(--danger)' : 'var(--text-secondary)',
                            }}>
                              {t.status}
                            </span>
                            {isOverdue && <span className="focus-task-overdue">Overdue</span>}
                            <span style={{ fontSize: '12px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                              <Clock size={12} style={{ flexShrink: 0 }} />
                              {taskDeadline(t) || 'No deadline'}
                            </span>
                            {t.estimatedHours > 0 && (
                              <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                                Est: {t.estimatedHours}h
                              </span>
                            )}
                          </div>

                          {/* Progress bar */}
                          {!isPendingApproval && !isRejected && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                              <div style={{ flex: 1, height: '5px', borderRadius: '3px', backgroundColor: 'var(--border)' }}>
                                <div style={{
                                  height: '100%', borderRadius: '3px',
                                  width: `${t.progress}%`,
                                  backgroundColor: isDone ? 'var(--success)' : isBlocked || isOverdue ? 'var(--danger)' : 'var(--brand-primary)',
                                  transition: 'width 0.4s ease',
                                }} />
                              </div>
                              <span style={{ fontSize: '11px', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)', flexShrink: 0, minWidth: '30px' }}>
                                {t.progress}%
                              </span>
                            </div>
                          )}

                          {/* Interactive Task Controls for Team Members & Assigned users */}
                          {!isDone && !isPendingApproval && !isOnHold && !isRejected && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '10px', paddingTop: '10px', borderTop: '1px solid var(--border)' }}>
                              <div style={{ display: 'flex', gap: '8px' }}>
                                {(t.status === 'To Do' || t.status === 'Not Started' || !t.status) && (
                                  <button 
                                    className="btn btn-primary" 
                                    style={{ padding: '4px 10px', borderRadius: '5px', fontSize: '11px', display: 'flex', alignItems: 'center', gap: '4px', cursor: 'pointer', border: 'none', backgroundColor: 'var(--accent)', color: 'white', fontWeight: 600 }}
                                    onClick={() => handleStartTask(t.id)}
                                  >
                                    <Play size={11} fill="currentColor" /> Start Task
                                  </button>
                                )}

                                {t.status === 'In Progress' && (
                                  <>
                                    <button 
                                      className="btn btn-ghost" 
                                      style={{ padding: '4px 10px', borderRadius: '5px', fontSize: '11px', border: '1px solid var(--border)', backgroundColor: 'transparent', color: 'var(--text-secondary)', cursor: 'pointer', fontWeight: 600 }}
                                      onClick={() => handlePauseTask(t.id)}
                                    >
                                      Pause
                                    </button>
                                    <button 
                                      className="btn btn-ghost" 
                                      style={{ padding: '4px 10px', borderRadius: '5px', fontSize: '11px', border: '1px solid var(--border)', backgroundColor: 'transparent', color: 'var(--text-secondary)', cursor: 'pointer', fontWeight: 600 }}
                                      onClick={() => {
                                        const currentControls = taskControls[t.id] || { progress: t.progress || 0, note: '', showSlider: false };
                                        setTaskControls(prev => ({
                                          ...prev,
                                          [t.id]: { ...currentControls, showSlider: !currentControls.showSlider }
                                        }));
                                      }}
                                    >
                                      {(taskControls[t.id]?.showSlider) ? 'Close Progress' : 'Change Progress'}
                                    </button>
                                    <button 
                                      className="btn btn-primary" 
                                      style={{ padding: '4px 10px', borderRadius: '5px', fontSize: '11px', border: 'none', backgroundColor: 'var(--brand-primary)', color: '#051b0b', cursor: 'pointer', fontWeight: 600 }}
                                      onClick={() => handleCompleteTask(t.id)}
                                    >
                                      <CheckCircle2 size={11} /> Mark Completed
                                    </button>
                                  </>
                                )}

                                {t.status === 'Paused' && (
                                  <>
                                    <button 
                                      className="btn btn-primary" 
                                      style={{ padding: '4px 10px', borderRadius: '5px', fontSize: '11px', border: 'none', backgroundColor: 'var(--brand-primary)', color: '#051b0b', cursor: 'pointer', fontWeight: 600 }}
                                      onClick={() => handleResumeTask(t.id)}
                                    >
                                      Resume
                                    </button>
                                    <button 
                                      className="btn btn-primary" 
                                      style={{ padding: '4px 10px', borderRadius: '5px', fontSize: '11px', border: '1px solid var(--border)', backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)', cursor: 'pointer', fontWeight: 600 }}
                                      onClick={() => handleCompleteTask(t.id)}
                                    >
                                      Mark Completed
                                    </button>
                                  </>
                                )}
                              </div>

                              {taskControls[t.id]?.showSlider && (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', backgroundColor: 'var(--bg-elevated)', padding: '10px', borderRadius: '6px', marginTop: '4px' }}>
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '10px', color: 'var(--text-secondary)' }}>
                                      <span>Adjust Completion Percentage:</span>
                                      <strong>{taskControls[t.id]?.progress || t.progress || 0}%</strong>
                                    </div>
                                    <input 
                                      type="range"
                                      min="0"
                                      max="100"
                                      value={taskControls[t.id]?.progress || t.progress || 0}
                                      onChange={(e) => {
                                        const val = parseInt(e.target.value);
                                        const currentControls = taskControls[t.id] || { progress: t.progress || 0, note: '', showSlider: false };
                                        setTaskControls(prev => ({
                                          ...prev,
                                          [t.id]: { ...currentControls, progress: val }
                                        }));
                                        if (val === 100) {
                                          handleCompleteTask(t.id);
                                        }
                                      }}
                                      style={{ width: '100%', cursor: 'pointer' }}
                                    />
                                  </div>

                                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                                    <input 
                                      type="text"
                                      placeholder="Add progress update/note..."
                                      value={taskControls[t.id]?.note || ''}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        const currentControls = taskControls[t.id] || { progress: t.progress || 0, note: '', showSlider: false };
                                        setTaskControls(prev => ({
                                          ...prev,
                                          [t.id]: { ...currentControls, note: val }
                                        }));
                                      }}
                                      style={{ flex: 1, padding: '4px 8px', fontSize: '11px', borderRadius: '5px', border: '1px solid var(--border)', backgroundColor: 'var(--bg-surface)', color: 'var(--text-primary)', outline: 'none' }}
                                    />
                                    <button 
                                      className="btn btn-ghost"
                                      style={{ fontSize: '10px', padding: '4px 8px', borderRadius: '5px', border: '1px solid var(--border)', backgroundColor: 'transparent', color: 'var(--text-primary)', cursor: 'pointer' }}
                                      onClick={() => handleUpdateProgress(t.id, taskControls[t.id]?.progress || t.progress || 0, taskControls[t.id]?.note || '')}
                                    >
                                      Save Update
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Manager Decision Console inside task card */}
                      {['manager', 'pmo'].includes(currentUser.role) && (isPendingApproval || isApprovalOnHold || isRejected) && (
                        <div style={{
                          display: 'flex', alignItems: 'center', gap: '8px',
                          marginTop: '4px', paddingTop: '8px', borderTop: '1px solid var(--border)',
                          justifyContent: 'flex-end'
                        }}>
                          <span style={{ fontSize: '11px', color: 'var(--text-secondary)', marginRight: 'auto', fontWeight: 600 }}>
                            Manager Actions:
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              dispatch({ type: 'UPDATE_TASK', payload: { id: t.id, approvalStatus: 'Approved' } });
                              showToast('Task approved successfully.', 'success');
                            }}
                            style={{
                              padding: '4px 10px', borderRadius: '5px', border: '1px solid var(--border)',
                              backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)',
                              fontSize: '11px', fontWeight: 600, cursor: 'pointer'
                            }}
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              dispatch({ type: 'UPDATE_TASK', payload: { id: t.id, approvalStatus: 'Hold' } });
                              showToast('Task placed on hold.', 'info');
                            }}
                            style={{
                              padding: '4px 10px', borderRadius: '5px', border: '1px solid var(--border)',
                              backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)',
                              fontSize: '11px', fontWeight: 600, cursor: 'pointer'
                            }}
                          >
                            Hold
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              dispatch({ type: 'UPDATE_TASK', payload: { id: t.id, approvalStatus: 'Rejected' } });
                              showToast('Task request rejected.', 'error');
                            }}
                            style={{
                              padding: '4px 10px', borderRadius: '5px', border: '1px solid var(--border)',
                              backgroundColor: 'var(--bg-elevated)', color: 'var(--text-secondary)',
                              fontSize: '11px', fontWeight: 600, cursor: 'pointer'
                            }}
                          >
                            Reject
                          </button>
                          {isRejected && (
                            <button
                              type="button"
                              onClick={() => {
                                dispatch({ type: 'DELETE_TASK', payload: t.id });
                                showToast('Rejected task deleted.', 'success');
                              }}
                              style={{
                                padding: '4px 10px', borderRadius: '5px', border: '1px solid var(--border)',
                                backgroundColor: 'transparent', color: 'var(--text-muted)',
                                fontSize: '11px', fontWeight: 600, cursor: 'pointer'
                              }}
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
                )}

            {/* Request/Add Focus Task Form inside Section 1 */}
            <div style={{ borderTop: '1px solid var(--border)', paddingTop: '16px', marginTop: '16px' }}>
              {isAddingFocusTask ? (
                <form onSubmit={handleAddFocusTask} style={{
                  padding: '16px', borderRadius: '10px',
                  backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)',
                  display: 'flex', flexDirection: 'column', gap: '12px'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '13px', fontWeight: 700, color: 'var(--text-primary)' }}>
                      {currentUser.role === 'user' ? 'Request Focus Task' : 'Add Focus Task'}
                    </span>
                    <button type="button" onClick={() => setIsAddingFocusTask(false)} style={{ border: 'none', background: 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center' }}>
                      <X size={16} style={{ color: 'var(--text-muted)' }} />
                    </button>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <label style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 600 }}>TASK TITLE</label>
                    <input
                      type="text"
                      placeholder="e.g. Sub-task for Sun Dharma"
                      value={newFocusTitle}
                      onChange={e => setNewFocusTitle(e.target.value)}
                      required
                      style={{
                        padding: '8px 12px', borderRadius: '6px', fontSize: '13px',
                        border: '1px solid var(--border)', backgroundColor: 'var(--bg-surface)',
                        color: 'var(--text-primary)', outline: 'none'
                      }}
                    />
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <label style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 600 }}>PROJECT</label>
                      <select
                        value={newFocusProject}
                        onChange={e => setNewFocusProject(e.target.value)}
                        required
                        style={{
                          padding: '8px 10px', borderRadius: '6px', fontSize: '13px',
                          border: '1px solid var(--border)', backgroundColor: 'var(--bg-surface)',
                          color: 'var(--text-primary)', outline: 'none'
                        }}
                      >
                        <option value="">Select Project</option>
                        {projects.map(p => (
                          <option key={p.id} value={p.id}>{p.code} - {p.name}</option>
                        ))}
                      </select>
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <label style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 600 }}>PRIORITY</label>
                      <select
                        value={newFocusPriority}
                        onChange={e => setNewFocusPriority(e.target.value)}
                        style={{
                          padding: '8px 10px', borderRadius: '6px', fontSize: '13px',
                          border: '1px solid var(--border)', backgroundColor: 'var(--bg-surface)',
                          color: 'var(--text-primary)', outline: 'none'
                        }}
                      >
                        {['Critical', 'High', 'Medium', 'Low'].map(p => (
                          <option key={p} value={p}>{p}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <label style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 600 }}>DEADLINE</label>
                      <input
                        type="date"
                        value={newFocusDeadline}
                        onChange={e => setNewFocusDeadline(e.target.value)}
                        required
                        style={{
                          padding: '8px 12px', borderRadius: '6px', fontSize: '13px',
                          border: '1px solid var(--border)', backgroundColor: 'var(--bg-surface)',
                          color: 'var(--text-primary)', outline: 'none'
                        }}
                      />
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      <label style={{ fontSize: '10px', color: 'var(--text-muted)', fontWeight: 600 }}>EST. HOURS</label>
                      <input
                        type="number"
                        placeholder="e.g. 4"
                        value={newFocusEstimate}
                        onChange={e => setNewFocusEstimate(e.target.value)}
                        style={{
                          padding: '8px 12px', borderRadius: '6px', fontSize: '13px',
                          border: '1px solid var(--border)', backgroundColor: 'var(--bg-surface)',
                          color: 'var(--text-primary)', outline: 'none'
                        }}
                      />
                    </div>
                  </div>

                  <button type="submit" style={{
                    padding: '8px 16px', borderRadius: '6px', border: 'none',
                    backgroundColor: 'var(--brand-primary)', color: '#051b0b', fontSize: '13px',
                    fontWeight: 600, cursor: 'pointer', transition: 'all 0.15s',
                    marginTop: '4px'
                  }}>
                    {currentUser.role === 'user' ? 'Submit for Approval' : 'Add Task'}
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setIsAddingFocusTask(true);
                    if (projects.length > 0) setNewFocusProject(projects[0].id);
                    setNewFocusDeadline(nextDateKey(workspaceToday));
                  }}
                  style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
                    padding: '10px 14px', borderRadius: '8px', border: '1px dashed var(--border)',
                    backgroundColor: 'var(--bg-page)', color: 'var(--text-secondary)',
                    fontSize: '13px', fontWeight: 600, cursor: 'pointer', width: '100%',
                    transition: 'all 0.25s'
                  }}
                >
                  <Plus size={15} />
                  {currentUser.role === 'user' ? 'Request focus task...' : 'Add focus task to plan...'}
                </button>
              )}
            </div>
          </>
          )}
        </div>

        {/* Section 2 — Custom Checklist */}
        <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '12px', padding: '22px' }}>
          <SectionHeader 
            icon={ClipboardList} 
            title="Custom Daily Checklist" 
            iconColor="var(--brand-primary)" 
            count={dailyPlanItems.length} 
            isCollapsible={true}
            isCollapsed={sectionsCollapsed.customChecklist}
            onToggle={() => setSectionsCollapsed(prev => ({ ...prev, customChecklist: !prev.customChecklist }))}
          />

          {!sectionsCollapsed.customChecklist && (
            <>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {dailyPlanItems.length === 0 ? (
                <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px', borderRadius: '8px', border: '1px dashed var(--border)' }}>
                  No custom items yet. Add one below.
                </div>
              ) : (
                dailyPlanItems.map(item => {
                  const isEditing = editingItemId === item.id;
                  const isDone = item.completed === true || item.status === 'Completed';
                  return (
                    <div key={item.id} style={{
                      display: 'flex', alignItems: 'center', gap: '14px',
                      padding: '12px 16px', borderRadius: '10px',
                      backgroundColor: isDone ? 'var(--bg-page)' : 'var(--bg-elevated)',
                      border: '1px solid var(--border)',
                      opacity: isDone ? 0.65 : 1,
                      transition: 'all 0.2s ease',
                    }}>
                      <button
                        onClick={() => handleToggleCustomItem(item)}
                        style={{
                          width: '22px', height: '22px', borderRadius: '6px', flexShrink: 0,
                          border: `2px solid ${isDone ? 'var(--brand-primary)' : 'var(--border)'}`,
                          backgroundColor: isDone ? 'var(--brand-primary)' : 'transparent',
                          cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                          transition: 'all 0.15s', padding: 0,
                        }}
                      >
                        {isDone && <Check size={13} color="#051b0b" strokeWidth={3} />}
                      </button>

                      {isEditing ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: 1 }}>
                          <input
                            type="text"
                            value={editingTitleText}
                            onChange={e => setEditingTitleText(e.target.value)}
                            onKeyDown={e => e.key === 'Enter' && handleSaveEdit(item.id)}
                            autoFocus
                            style={{
                              flex: 1, padding: '6px 12px', borderRadius: '6px', fontSize: '13px',
                              border: '1px solid var(--accent)', backgroundColor: 'var(--bg-surface)',
                              color: 'var(--text-primary)', outline: 'none', fontFamily: 'inherit',
                            }}
                          />
                          <button onClick={() => handleSaveEdit(item.id)} title="Save" style={{ padding: '6px', border: 'none', background: 'transparent', cursor: 'pointer' }}>
                            <Check size={16} style={{ color: 'var(--brand-primary)' }} />
                          </button>
                          <button onClick={() => setEditingItemId(null)} title="Cancel" style={{ padding: '6px', border: 'none', background: 'transparent', cursor: 'pointer' }}>
                            <X size={16} style={{ color: '#71717a' }} />
                          </button>
                        </div>
                      ) : (
                        <>
                          <span style={{
                            flex: 1, fontSize: '14px', fontWeight: 500,
                            color: isDone ? 'var(--text-muted)' : 'var(--text-primary)',
                            textDecoration: isDone ? 'line-through' : 'none', lineHeight: 1.4,
                          }}>
                            {item.title}
                          </span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexShrink: 0 }}>
                            <PriorityPill priority={item.priority} />
                            <button onClick={() => handleStartEdit(item)} title="Edit" style={{ padding: '5px', border: 'none', background: 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center' }}>
                              <Edit2 size={15} style={{ color: 'var(--text-muted)' }} />
                            </button>
                            <button onClick={() => handleDeleteCustomItem(item.id)} title="Delete" style={{ padding: '5px', border: 'none', background: 'transparent', cursor: 'pointer', display: 'flex', alignItems: 'center' }}>
                              <Trash2 size={15} style={{ color: '#71717a' }} />
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  );
                })
              )}

              {/* Add form */}
              <form onSubmit={handleAddCustomItem} style={{
                display: 'flex', gap: '10px', alignItems: 'center',
                marginTop: '6px', padding: '12px 14px',
                borderRadius: '10px', border: '1px dashed var(--border)',
                backgroundColor: 'var(--bg-page)',
              }}>
                <Plus size={16} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
                <input
                  type="text"
                  placeholder="Add a custom daily action..."
                  value={newItemTitle}
                  onChange={e => setNewItemTitle(e.target.value)}
                  style={{
                    flex: 1, padding: '6px 0', fontSize: '13px',
                    border: 'none', background: 'transparent',
                    color: 'var(--text-primary)', outline: 'none', fontFamily: 'inherit',
                  }}
                />
                <select
                  value={newItemPriority}
                  onChange={e => setNewItemPriority(e.target.value)}
                  style={{
                    padding: '6px 10px', borderRadius: '6px', fontSize: '12px',
                    border: '1px solid var(--border)', backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-primary)', outline: 'none', fontFamily: 'inherit',
                  }}
                >
                  {['Critical', 'High', 'Medium', 'Low'].map(p => <option key={p} value={p}>{p}</option>)}
                </select>
                <button type="submit" disabled={!newItemTitle.trim()} style={{
                  padding: '7px 18px', borderRadius: '7px', border: 'none',
                  backgroundColor: newItemTitle.trim() ? 'var(--brand-primary)' : 'var(--bg-surface)',
                  color: newItemTitle.trim() ? '#051b0b' : 'var(--text-muted)',
                  fontSize: '13px', fontWeight: 600, cursor: newItemTitle.trim() ? 'pointer' : 'not-allowed',
                  fontFamily: 'inherit', transition: 'all 0.15s',
                }}>
                  Add
                </button>
              </form>
            </div>
          </>
          )}
        </div>

          {/* Section 3 — Escalations */}
          {plan.escalations.length > 0 && (
            <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '12px', padding: '22px' }}>
              <SectionHeader 
                icon={Zap} 
                title="Pending Escalations" 
                iconColor="var(--brand-primary)" 
                count={plan.escalations.length} 
                isCollapsible={true}
                isCollapsed={sectionsCollapsed.escalations}
                onToggle={() => setSectionsCollapsed(prev => ({ ...prev, escalations: !prev.escalations }))}
              />
              {!sectionsCollapsed.escalations && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {plan.escalations.map(esc => (
                  <div key={esc.id} style={{
                    padding: '14px 16px', borderRadius: '10px',
                    backgroundColor: 'rgba(255, 255, 255, 0.03)',
                    border: '1px solid var(--border)',
                    borderLeft: '4px solid #71717a',
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', gap: '10px' }}>
                      <span style={{ fontSize: '14px', fontWeight: 600, color: 'var(--text-primary)' }}>{esc.title}</span>
                      <span style={{
                        fontSize: '11px', fontWeight: 700, padding: '3px 9px', borderRadius: '5px',
                        backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)',
                        border: '1px solid var(--border)', flexShrink: 0, fontFamily: 'var(--font-mono)'
                      }}>
                        {esc.priority?.toUpperCase()}
                      </span>
                    </div>
                    <span style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                      Status: <strong style={{ color: 'var(--text-primary)' }}>{esc.status}</strong>
                      {esc.raisedBy && <> · Raised by {esc.raisedBy}</>}
                      {esc.dueDate && <> · Due: {esc.dueDate}</>}
                    </span>
                  </div>
                ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* ═══ RIGHT COLUMN ═══ */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>

          {/* Personal Console */}
          <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '12px', padding: '20px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px', marginBottom: '18px' }}>
              <div style={{
                width: '48px', height: '48px', borderRadius: '12px',
                backgroundColor: 'var(--bg-elevated)', border: '1px solid var(--border)',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: '16px', fontWeight: 800, color: 'var(--text-primary)', fontFamily: 'var(--font-mono)',
                flexShrink: 0,
              }}>
                {currentUser.avatar}
              </div>
              <div>
                <div style={{ fontSize: '15px', fontWeight: 700, color: 'var(--text-primary)' }}>{currentUser.name}</div>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)', marginTop: '2px' }}>{currentUser.role} · {currentUser.department}</div>
              </div>
            </div>

            {/* Workload bar */}
            <div style={{ marginBottom: '18px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', alignItems: 'center' }}>
                <span style={{ fontSize: '12px', color: 'var(--text-secondary)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Workload Capacity</span>
                <span style={{ fontSize: '14px', fontFamily: 'var(--font-mono)', fontWeight: 800, color: 'var(--brand-primary)' }}>
                  {workload === null ? '—' : `${workload}%`}
                </span>
              </div>
              <div style={{ height: '8px', borderRadius: '4px', backgroundColor: 'var(--border)' }}>
                <div style={{
                  height: '100%', borderRadius: '4px',
                  width: `${workload === null ? 0 : Math.min(100, Math.max(0, workload))}%`,
                  backgroundColor: workload > 80 ? 'var(--danger)' : workload > 60 ? 'var(--warning)' : 'var(--brand-primary)',
                  transition: 'width 0.6s ease',
                }} />
              </div>
            </div>

            {/* Stat grid */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', borderTop: '1px solid var(--border)', paddingTop: '16px' }}>
              {[
                { label: 'Project Tasks', value: myTasks.length, color: 'var(--brand-primary)' },
                { label: 'Completed', value: completedToday, color: 'var(--brand-primary)' },
                { label: 'Pending', value: pendingTasks.length + pendingCustom.length, color: 'var(--text-secondary)' },
                { label: 'Custom Items', value: dailyPlanItems.length, color: 'var(--brand-primary)' },
              ].map((s, i) => (
                <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', fontWeight: 600 }}>{s.label}</span>
                  <span style={{ fontSize: '24px', fontWeight: 800, fontFamily: 'var(--font-mono)', color: s.color, lineHeight: 1.1 }}>{s.value}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Synced Calendar */}
          <div style={{ backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '12px', padding: '20px' }}>
            <SectionHeader 
              icon={Calendar} 
              title="Synced Calendar" 
              iconColor="var(--brand-primary)" 
              isCollapsible={true}
              isCollapsed={sectionsCollapsed.calendar}
              onToggle={() => setSectionsCollapsed(prev => ({ ...prev, calendar: !prev.calendar }))}
            />

            {!sectionsCollapsed.calendar && (
              <>
                {!isConnected ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                <p style={{ fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.6, textAlign: 'center' }}>
                  Microsoft Outlook and Teams syncing is not set up for this app yet.
                </p>
                <button className="btn btn-primary" onClick={() => handleConnectClick('both')} style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', padding: '10px', fontSize: '13px' }}>
                  <Link2 size={15} /> Microsoft Suite setup
                </button>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                    Last sync: {lastSyncTime ? new Date(lastSyncTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Never'}
                  </span>
                  <button className="btn btn-ghost" onClick={handleSyncClick} style={{ padding: '5px 12px', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <RefreshCw size={13} />
                    Sync Now
                  </button>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '380px', overflowY: 'auto' }}>
                  {meetings.length === 0 ? (
                    <div style={{ fontSize: '13px', color: 'var(--text-muted)', textAlign: 'center', padding: '20px 0' }}>
                      No synced events scheduled for today.
                    </div>
                  ) : (
                    meetings.map(m => {
                      const isExpanded = expandedMeetingId === m.id;
                      const isTeams = m.platform === 'Teams';
                      return (
                        <div key={m.id} style={{
                          borderRadius: '10px', overflow: 'hidden',
                          border: '1px solid var(--border)',
                          backgroundColor: 'var(--bg-elevated)',
                        }}>
                          <div style={{
                            padding: '12px 14px',
                            borderLeft: '4px solid #71717a',
                          }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '8px' }}>
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '4px', lineHeight: 1.35 }}>
                                  {m.subject}
                                </div>
                                <div style={{ fontSize: '11px', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '5px' }}>
                                  <Clock size={12} />
                                  {m.startTime} – {m.endTime}
                                </div>
                              </div>
                              <span style={{
                                fontSize: '10px', fontWeight: 700, flexShrink: 0,
                                padding: '3px 8px', borderRadius: '5px', fontFamily: 'var(--font-mono)',
                                backgroundColor: 'var(--bg-elevated)',
                                color: 'var(--text-primary)',
                                border: '1px solid var(--border)',
                              }}>
                                {m.platform.toUpperCase()}
                              </span>
                            </div>

                            <div style={{ display: 'flex', gap: '8px', marginTop: '10px' }}>
                              {isTeams && m.link && (
                                <a href={m.link} target="_blank" rel="noreferrer" style={{
                                  padding: '5px 12px', borderRadius: '6px', textDecoration: 'none',
                                  backgroundColor: 'var(--brand-primary)', color: '#051b0b', fontSize: '12px',
                                  fontWeight: 600, display: 'flex', alignItems: 'center', gap: '5px',
                                }}>
                                  <Video size={13} /> Join Call
                                </a>
                              )}
                              <button onClick={() => setExpandedMeetingId(isExpanded ? null : m.id)} style={{
                                padding: '5px 12px', borderRadius: '6px', border: '1px solid var(--border)',
                                backgroundColor: 'transparent', color: 'var(--text-secondary)', fontSize: '12px',
                                cursor: 'pointer', fontFamily: 'inherit', fontWeight: 500,
                              }}>
                                {isExpanded ? 'Hide Details' : 'Action Items'}
                              </button>
                            </div>
                          </div>

                          {isExpanded && (
                            <div style={{ padding: '12px 14px', borderTop: '1px solid var(--border)', backgroundColor: 'var(--bg-page)' }}>
                              {m.description && (
                                <p style={{ fontSize: '12px', color: 'var(--text-secondary)', lineHeight: 1.6, marginBottom: '10px' }}>
                                  {m.description}
                                </p>
                              )}
                              {m.actionItems && m.actionItems.length > 0 && (
                                <div>
                                  <div style={{ fontSize: '11px', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '8px' }}>
                                    Action Items
                                  </div>
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                    {m.actionItems.map(item => (
                                      <div key={item.id} style={{
                                        display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px',
                                        padding: '7px 10px', borderRadius: '7px',
                                        backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border)',
                                      }}>
                                        <span style={{ fontSize: '12px', color: 'var(--text-primary)', lineHeight: 1.4 }}>{item.title}</span>
                                        <button onClick={() => handleImportActionItem(m, item)} style={{
                                          padding: '4px 10px', borderRadius: '5px', border: 'none', flexShrink: 0,
                                          backgroundColor: 'var(--brand-primary)', color: '#051b0b', fontSize: '11px',
                                          fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px', fontFamily: 'inherit',
                                        }}>
                                          <Plus size={11} /> Add
                                        </button>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                <div style={{ borderTop: '1px solid var(--border)', paddingTop: '10px', fontSize: '11px', color: 'var(--text-muted)', textAlign: 'center' }}>
                  Manage integrations in <span style={{ color: 'var(--accent)', cursor: 'pointer', fontWeight: 600 }}>Settings</span>
                </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>

      {/* Details Modal Overlay */}
      {selectedTask && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000
        }}>
          <div style={{
            backgroundColor: 'var(--bg-surface)', border: '1px solid var(--border)', borderRadius: '8px',
            width: '450px', padding: '20px', display: 'flex', flexDirection: 'column', gap: '16px', position: 'relative'
          }}>
            <button 
              style={{ position: 'absolute', top: '12px', right: '12px', background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}
              onClick={handleCloseModal}
            >
              <X size={16} />
            </button>

            <div>
              <span style={{ fontSize: '10px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>Task Details</span>
              <h3 style={{ fontSize: '15px', fontWeight: 600, color: '#fff', marginTop: '2px' }}>{selectedTask.title}</h3>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', fontSize: '11px', borderBottom: '1px solid var(--border)', paddingBottom: '12px' }}>
              <div>
                <span style={{ color: 'var(--text-secondary)' }}>Assignee:</span>
                <div style={{ fontWeight: 500, color: '#fff', marginTop: '2px' }}>
                  {allUsers.find(u => u.id === selectedTask.assigneeId)?.name || 'Unassigned'}
                </div>
              </div>
              <div>
                <span style={{ color: 'var(--text-secondary)' }}>Status:</span>
                <div style={{ marginTop: '2px' }}>
                  <span className={`badge ${selectedTask.status === 'In Progress' ? 'badge-success' : selectedTask.status === 'Paused' ? 'badge-warning' : selectedTask.status === 'Completed' ? 'badge-info' : selectedTask.status === 'Blocked' ? 'badge-danger' : 'badge-ghost'}`}>
                    {(selectedTask.status === 'To Do' || !selectedTask.status) ? 'Not Started' : selectedTask.status}
                  </span>
                </div>
              </div>
              <div>
                <span style={{ color: 'var(--text-secondary)' }}>Start Time:</span>
                <div style={{ fontWeight: 500, color: '#fff', marginTop: '2px' }}>
                  {selectedTask.startedAt ? new Date(selectedTask.startedAt).toLocaleString() : 'Not Started'}
                </div>
              </div>
              <div>
                <span style={{ color: 'var(--text-secondary)' }}>Progress:</span>
                <div style={{ fontWeight: 500, color: '#fff', marginTop: '2px' }}>
                  {selectedTask.progress || 0}%
                </div>
              </div>
              <div>
                <span style={{ color: 'var(--text-secondary)' }}>Deadline:</span>
                <div style={{ fontWeight: 500, color: '#fff', marginTop: '2px' }}>
                  {selectedTask.due_date || selectedTask.deadline || 'No deadline'}
                </div>
              </div>
              <div>
                <span style={{ color: 'var(--text-secondary)' }}>Remaining Time:</span>
                <div style={{ fontWeight: 500, color: 'var(--accent)', marginTop: '2px' }}>
                  {(() => {
                    const dueDate = selectedTask.due_date || selectedTask.deadline;
                    if (!dueDate || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return 'No deadline';
                    const diffDays = Math.round((Date.parse(`${dueDate}T00:00:00Z`) - Date.parse(`${workspaceToday}T00:00:00Z`)) / 86400000);
                    if (diffDays < 0) return `${Math.abs(diffDays)} days overdue`;
                    if (diffDays === 0) return 'Due today';
                    return `${diffDays} days remaining`;
                  })()}
                </div>
              </div>
            </div>

            <div style={{ fontSize: '11px' }}>
              <span style={{ color: 'var(--text-secondary)', display: 'block', marginBottom: '4px' }}>Task Description:</span>
              <p style={{ margin: 0, color: 'var(--text-primary)', lineHeight: 1.4 }}>
                {selectedTask.description || 'No description provided.'}
              </p>
            </div>

            <div style={{ fontSize: '11px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <span style={{ color: 'var(--text-secondary)', fontWeight: 600 }}>Progress Logs & Notes:</span>
              <div style={{
                maxHeight: '150px', overflowY: 'auto', border: '1px solid var(--border)', borderRadius: '6px',
                padding: '10px', backgroundColor: 'var(--bg-elevated)', display: 'flex', flexDirection: 'column', gap: '8px'
              }}>
                {!selectedTask.progressNotes || selectedTask.progressNotes.length === 0 ? (
                  <span style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>No progress logs recorded yet.</span>
                ) : (
                  selectedTask.progressNotes.map((note, index) => (
                    <div key={index} style={{ borderBottom: index < selectedTask.progressNotes.length - 1 ? '1px solid rgba(255,255,255,0.05)' : 'none', paddingBottom: '6px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--text-muted)', fontSize: '9.5px', marginBottom: '2px' }}>
                        <span>Progress: <strong>{note.progress}%</strong></span>
                        <span>{new Date(note.timestamp).toLocaleString()}</span>
                      </div>
                      <span style={{ color: '#fff', lineHeight: 1.3 }}>{note.note}</span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '4px' }}>
              <button type="button" className="btn btn-ghost" onClick={handleCloseModal}>Close</button>
            </div>
          </div>
        </div>
      )}

      <MicrosoftLoginModal isOpen={isAuthOpen} onClose={() => setIsAuthOpen(false)} platform={authPlatform} />
      <TaskStatusReasonDialog
        task={pauseTask}
        status={pauseTask ? 'Paused' : null}
        onClose={() => setPauseTask(null)}
        onConfirm={({ reason }) => dispatch({ type: 'PAUSE_TASK', payload: { taskId: pauseTask.id, reason } })}
      />
    </div>
  );
}
