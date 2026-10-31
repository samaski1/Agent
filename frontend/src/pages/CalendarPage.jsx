import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, ExternalLink, Plus, RefreshCw, X } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import TaskDetailModal from '../components/TaskDetailModal';
import TaskDelayReportModal from '../components/TaskDelayReportModal';
import { api } from '../services/api';
import { taskSourceOwner } from '../utils/taskSourceOwner';
import {
  calendarEventsByDate, calendarTaskEvents, filterCalendarTasks, shiftCalendarDate,
  startOfCalendarWeek, validCalendarDate, workspaceToday
} from './calendarTasks';
import './CalendarPage.css';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const HOURS = Array.from({ length: 24 }, (_, index) => index);
const linkedMonth = () => {
  if (typeof window === 'undefined') return null;
  const value = new URLSearchParams(window.location.search).get('month');
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(value || '') ? `${value}-01` : null;
};

function dateObject(date) {
  return new Date(`${date}T12:00:00Z`);
}

function displayDate(date, options = { month: 'long', year: 'numeric' }) {
  return new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' }).format(dateObject(date));
}

function meetingHour(value) {
  const time = String(value || '');
  const twentyFour = time.match(/^(\d{1,2}):(\d{2})$/);
  if (twentyFour) return Number(twentyFour[1]);
  const twelve = time.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!twelve) return -1;
  return Number(twelve[1]) % 12 + (twelve[3].toUpperCase() === 'PM' ? 12 : 0);
}

function taskLabel(event) {
  return event.planned && event.due ? 'Planned · Due' : event.due ? 'Due' : 'Planned';
}

export default function CalendarPage() {
  const { state, dispatch } = useApp();
  const location = useLocation();
  const navigate = useNavigate();
  const {
    currentUser, activeWorkspaceId, activeWorkspace, workspaces = [],
    projects = [], tasks = [], users = [], meetings = [], integrations = {}
  } = state;
  const linkedWorkspaceId = new URLSearchParams(location.search).get('workspaceId');
  const linkedWorkspace = workspaces.find(workspace => workspace.id === linkedWorkspaceId);
  const switchingWorkspace = Boolean(linkedWorkspace && linkedWorkspace.id !== activeWorkspaceId);
  const timezone = activeWorkspace?.timezone || workspaces.find(workspace => workspace.id === activeWorkspaceId)?.timezone || 'Asia/Kolkata';
  const [today, setToday] = useState(() => workspaceToday(timezone));
  const [viewDate, setViewDate] = useState(() => linkedMonth() || workspaceToday(timezone));
  const [viewMode, setViewMode] = useState('month');
  const [kind, setKind] = useState('both');
  const [scope, setScope] = useState(() => ['manager', 'pmo', 'leadership'].includes(String(currentUser?.role).toLowerCase()) ? 'team' : 'mine');
  const [projectId, setProjectId] = useState('all');
  const [assigneeId, setAssigneeId] = useState('all');
  const [taskStatus, setTaskStatus] = useState('all');
  const [selectedMeeting, setSelectedMeeting] = useState(null);
  const [selectedTaskId, setSelectedTaskId] = useState(null);
  const [reportTask, setReportTask] = useState(null);
  const [activeReports, setActiveReports] = useState([]);
  const [meetingFormOpen, setMeetingFormOpen] = useState(false);
  const [meetingError, setMeetingError] = useState('');
  const [showLeave, setShowLeave] = useState(true);
  const [leavePanelOpen, setLeavePanelOpen] = useState(() => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('leave') === '1');
  const [leaveFormOpen, setLeaveFormOpen] = useState(false);
  const [leaveEditingId, setLeaveEditingId] = useState(null);
  const [leaveData, setLeaveData] = useState(null);
  const [leaveError, setLeaveError] = useState('');
  const [leaveNeedsUpdatedServer, setLeaveNeedsUpdatedServer] = useState(false);
  const [leaveBusy, setLeaveBusy] = useState(false);
  const [selectedLeave, setSelectedLeave] = useState(null);
  const [leaveDecisionNote, setLeaveDecisionNote] = useState('');
  const [leaveForm, setLeaveForm] = useState({ startDate: today, endDate: today, dayPart: 'FULL', reviewerId: '', note: '' });
  const [form, setForm] = useState({ subject: '', date: today, startTime: '11:00', endTime: '12:00', platform: 'In-app', attendees: '', description: '' });
  const leaveMonth = viewDate.slice(0, 7);
  useEffect(() => {
    if (switchingWorkspace) dispatch({ type: 'SET_ACTIVE_WORKSPACE', payload: linkedWorkspace });
  }, [switchingWorkspace, linkedWorkspace, dispatch]);
  useEffect(() => {
    if (!linkedWorkspace || linkedWorkspace.id !== activeWorkspaceId) return;
    const next = new URLSearchParams(location.search);
    next.delete('workspaceId');
    navigate({ pathname: location.pathname, search: next.toString() ? `?${next}` : '' }, { replace: true });
  }, [linkedWorkspace, activeWorkspaceId, location.pathname, location.search, navigate]);
  const openUpdatedLeaveApp = () => {
    const target = new URL(window.location.href);
    target.port = '5107';
    target.pathname = '/calendar';
    target.searchParams.set('leave', '1');
    target.searchParams.set('month', leaveMonth);
    window.location.assign(target.toString());
  };

  const loadLeave = useCallback(async (workspaceId, month, active = () => true) => {
    if (!workspaceId || !month) { if (active()) { setLeaveData(null); setLeaveNeedsUpdatedServer(false); } return; }
    try {
      const result = await api.get(`/leave?workspaceId=${encodeURIComponent(workspaceId)}&month=${encodeURIComponent(month)}`);
      if (active()) { setLeaveData(result); setLeaveError(''); setLeaveNeedsUpdatedServer(false); }
    } catch (error) { if (active()) {
      const outdatedLocalServer = error.status === 404 && error.message === 'Not found' && typeof window !== 'undefined'
        && ['localhost', '127.0.0.1'].includes(window.location.hostname) && ['5103', '5106'].includes(window.location.port);
      setLeaveData(null);
      setLeaveNeedsUpdatedServer(outdatedLocalServer);
      setLeaveError(outdatedLocalServer ? 'This calendar is connected to an older PMO server. Leave approvals are in the updated app.' : error.message);
    } }
  }, []);
  useEffect(() => {
    let active = true;
    if (!switchingWorkspace) void loadLeave(activeWorkspaceId, leaveMonth, () => active);
    return () => { active = false; };
  }, [activeWorkspaceId, leaveMonth, loadLeave, switchingWorkspace]);
  useEffect(() => {
    const linkedId = new URLSearchParams(location.search).get('leaveRequestId');
    if (!linkedId || switchingWorkspace || !leaveData) return;
    const request = [...(leaveData.review || []), ...(leaveData.own || [])].find(item => item.id === linkedId);
    if (!request || request.workspaceId !== activeWorkspaceId) return;
    setSelectedLeave(request);
    setLeavePanelOpen(true);
    setTimeout(() => document.getElementById(`leave-review-${linkedId}`)?.scrollIntoView({ block: 'center' }), 100);
    const next = new URLSearchParams(location.search);
    next.delete('leaveRequestId');
    navigate({ pathname: location.pathname, search: next.toString() ? `?${next}` : '' }, { replace: true });
  }, [activeWorkspaceId, leaveData, location.pathname, location.search, navigate, switchingWorkspace]);

  useEffect(() => {
    const update = () => setToday(workspaceToday(timezone));
    update();
    const timer = setInterval(update, 60000);
    return () => clearInterval(timer);
  }, [timezone]);

  useEffect(() => {
    setViewDate(linkedMonth() || workspaceToday(timezone));
    setProjectId('all');
    setAssigneeId('all');
    setSelectedTaskId(null);
    setReportTask(null);
  }, [activeWorkspaceId, timezone, location.search]);
  useEffect(() => {
    if (new URLSearchParams(location.search).get('leave') === '1') setLeavePanelOpen(true);
  }, [location.search]);

  useEffect(() => {
    if (!selectedTaskId || !activeWorkspaceId || !currentUser?.id) return;
    let active = true;
    api.get(`/task-delay-reports/mine?workspaceId=${encodeURIComponent(activeWorkspaceId)}`)
      .then(reports => { if (active) setActiveReports(Array.isArray(reports) ? reports : []); })
      .catch(() => { if (active) setActiveReports([]); });
    return () => { active = false; };
  }, [selectedTaskId, activeWorkspaceId, currentUser?.id]);

  const canSeeTeam = ['manager', 'pmo', 'leadership'].includes(String(currentUser?.role).toLowerCase());
  const canCreateMeeting = ['manager', 'pmo'].includes(String(currentUser?.role).toLowerCase());
  const selectedScope = canSeeTeam && scope === 'team' ? 'team' : 'mine';
  const pendingLeaveReviews = leaveData?.review?.filter(item => item.status === 'PENDING') || [];
  const holidaysByDate = useMemo(() => new Map((leaveData?.calendar?.holidays || []).map(item => [item.date, item])), [leaveData]);
  const projectById = new Map(projects.map(project => [project.id, project]));
  const userById = new Map(users.map(user => [user.id, user]));
  const leaveAction = async (request, success) => {
    if (leaveBusy) return;
    setLeaveBusy(true); setLeaveError('');
    try {
      await request();
      await loadLeave(activeWorkspaceId, leaveMonth);
      setLeaveFormOpen(false); setLeaveEditingId(null); setSelectedLeave(null);
      if (success) setLeavePanelOpen(true);
    } catch (error) { setLeaveError(error.message); }
    finally { setLeaveBusy(false); }
  };
  const submitLeave = event => {
    event.preventDefault();
    void leaveAction(() => leaveEditingId
      ? api.patch(`/leave/${leaveEditingId}`, { workspaceId: activeWorkspaceId, ...leaveForm })
      : api.post('/leave', { workspaceId: activeWorkspaceId, ...leaveForm }), true);
  };
  const openLeaveForm = date => {
    setLeaveError('');
    setLeaveEditingId(null);
    setLeaveForm({ startDate: date, endDate: date, dayPart: 'FULL', reviewerId: leaveData?.reviewers?.[0]?.id || '', note: '' });
    setLeaveFormOpen(true);
  };
  const editLeave = item => {
    setLeaveError(''); setLeaveEditingId(item.id);
    setLeaveForm({ startDate: item.startDate, endDate: item.endDate, dayPart: item.dayPart, reviewerId: item.reviewerId, note: item.note || '' });
    setLeaveFormOpen(true);
  };
  const leaveEventsByDate = useMemo(() => {
    const grouped = new Map();
    if (!showLeave || !leaveData) return grouped;
    const mine = leaveData.own.filter(item => ['PENDING', 'CONFIRMED'].includes(item.status));
    const entries = [...mine, ...(selectedScope === 'team' ? leaveData.team : [])];
    for (const item of entries) {
      let date = item.startDate;
      for (let days = 0; date <= item.endDate && days < 64; days++, date = shiftCalendarDate(date, 1)) {
        if ([0, 6].includes(dateObject(date).getUTCDay()) || holidaysByDate.has(date)) continue;
        if (!grouped.has(date)) grouped.set(date, []);
        grouped.get(date).push(item);
      }
    }
    return grouped;
  }, [showLeave, leaveData, selectedScope, holidaysByDate]);

  const visibleTasks = useMemo(() => filterCalendarTasks(tasks, {
    userId: currentUser?.id, scope: selectedScope, projectId, assigneeId, status: taskStatus
  }), [tasks, selectedScope, currentUser?.id, projectId, assigneeId, taskStatus]);

  const taskEvents = useMemo(() => kind === 'meetings' ? [] : calendarTaskEvents(visibleTasks), [visibleTasks, kind]);
  const taskEventsByDate = useMemo(() => calendarEventsByDate(taskEvents), [taskEvents]);
  const visibleMeetings = useMemo(() => kind === 'tasks' ? [] : meetings.filter(meeting => {
    return projectId === 'all' || meeting.projectId === projectId;
  }), [meetings, kind, projectId]);
  const meetingsByDate = useMemo(() => {
    const grouped = new Map();
    for (const meeting of visibleMeetings) {
      const date = validCalendarDate(meeting.date);
      if (!date) continue;
      if (!grouped.has(date)) grouped.set(date, []);
      grouped.get(date).push(meeting);
    }
    for (const dayMeetings of grouped.values()) dayMeetings.sort((a, b) => String(a.startTime).localeCompare(String(b.startTime)));
    return grouped;
  }, [visibleMeetings]);

  const weekDates = useMemo(() => Array.from({ length: 7 }, (_, index) => shiftCalendarDate(startOfCalendarWeek(viewDate), index)), [viewDate]);
  const monthDates = useMemo(() => Array.from({ length: 42 }, (_, index) => shiftCalendarDate(startOfCalendarWeek(`${viewDate.slice(0, 7)}-01`), index)), [viewDate]);
  const calendarLabel = viewMode === 'day'
    ? displayDate(viewDate, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
    : viewMode === 'week'
      ? `${displayDate(weekDates[0], { month: 'short', day: 'numeric' })} – ${displayDate(weekDates[6], { month: 'short', day: 'numeric', year: 'numeric' })}`
      : displayDate(viewDate);

  const navigateDate = direction => {
    if (viewMode === 'day') return setViewDate(shiftCalendarDate(viewDate, direction));
    if (viewMode === 'week') return setViewDate(shiftCalendarDate(viewDate, direction * 7));
    const current = dateObject(viewDate);
    const month = new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth() + direction, 1, 12));
    setViewDate(month.toISOString().slice(0, 10));
  };

  const openTask = task => setSelectedTaskId(task.id);
  const openMeetingForm = date => {
    if (!canCreateMeeting) return;
    setMeetingError('');
    setForm(previous => ({ ...previous, date }));
    setMeetingFormOpen(true);
  };
  const saveMeeting = async event => {
    event.preventDefault();
    setMeetingError('');
    if (form.endTime <= form.startTime) return setMeetingError('End time must be after start time.');
    if (!validCalendarDate(form.date)) return setMeetingError('Choose a valid date.');
    const meeting = {
      id: `m_${Date.now()}`, subject: form.subject.trim(), date: form.date,
      startTime: form.startTime, endTime: form.endTime, platform: form.platform,
      organizer: currentUser.name,
      attendees: [currentUser.name, ...form.attendees.split(',').map(name => name.trim()).filter(Boolean)],
      description: form.description.trim(), link: '', synced: false, actionItems: []
    };
    if (!meeting.subject) return setMeetingError('Enter a meeting subject.');
    const result = await dispatch({ type: 'SCHEDULE_MEETING', payload: meeting });
    if (result?.success === false) return setMeetingError(result.error || 'Could not schedule this meeting.');
    dispatch({ type: 'ADD_AUDIT_LOG', payload: { actionType: 'SCHEDULE_MEETING', entity: `Meeting (${meeting.id})`, detail: `User scheduled a ${form.platform} meeting: "${meeting.subject}"`, ipAddress: '127.0.0.1' } });
    setMeetingFormOpen(false);
    setForm(previous => ({ ...previous, subject: '', attendees: '', description: '' }));
  };
  const importAction = (meeting, item) => dispatch({
    type: 'ADD_PLAN_ITEM', payload: {
      id: `pi_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      userId: currentUser.id, title: `[${meeting.platform} Action] ${item.title}`, priority: 'High', status: 'To Do'
    }
  });

  const renderTask = (event, compact = false) => {
    const task = event.task;
    const sourceOwner = taskSourceOwner(task);
    const owner = userById.get(task.assigneeId)?.name || task.assignee?.name || (sourceOwner ? `Source: ${sourceOwner}` : 'Unassigned');
    return <button key={event.key} type="button" className={`calendar-event calendar-task${event.due ? ' calendar-due' : ''}${task.status === 'Completed' ? ' calendar-completed' : ''}`} onClick={click => { click.stopPropagation(); openTask(task); }} title={`${task.title} · ${taskLabel(event)} · ${projectById.get(task.projectId)?.name || 'Project'} · ${owner}`}>
      <span className="calendar-event-title">{task.title}</span>
      <span className="calendar-event-meta">{taskLabel(event)}{compact ? '' : ` · ${projectById.get(task.projectId)?.name || 'Project'} · ${owner}`}</span>
      {!compact && <span className="calendar-event-status">{task.status || 'To Do'}{task.priority ? ` · ${task.priority}` : ''}</span>}
    </button>;
  };
  const renderMeeting = (meeting, compact = false) => <button key={meeting.id} type="button" className="calendar-event calendar-meeting" onClick={click => { click.stopPropagation(); setSelectedMeeting(meeting); }} title={`${meeting.subject} · ${meeting.startTime}–${meeting.endTime}`}>
    <span className="calendar-event-title">{meeting.subject}</span>
    <span className="calendar-event-meta">{meeting.startTime}{compact ? '' : `–${meeting.endTime} · ${meeting.platform}`}</span>
  </button>;
  const renderLeave = (item, compact = false) => <button key={item.id} type="button" className={`calendar-event calendar-leave${item.status === 'PENDING' ? ' calendar-leave-pending' : ''}`} onClick={click => { click.stopPropagation(); setSelectedLeave(item); setLeavePanelOpen(true); }} title={`${item.userName || 'My'} leave · ${item.status.toLowerCase()} · ${item.startDate} to ${item.endDate}`}>
    <span className="calendar-event-title">{item.userId === currentUser?.id ? 'My leave' : item.userName + ' · leave'}</span>
    {!compact && <span className="calendar-event-meta">{item.dayPart === 'FULL' ? 'All day' : item.dayPart === 'AM' ? 'Morning' : 'Afternoon'} · {item.status === 'PENDING' ? 'Expected' : 'Confirmed'}</span>}
  </button>;
  const renderHoliday = date => {
    const holiday = showLeave && holidaysByDate.get(date);
    return holiday ? <span className="calendar-holiday" title={`Workspace holiday · ${holiday.name}`}>{holiday.name}</span> : null;
  };
  const renderDateItems = (date, limit = Infinity) => {
    const dayTasks = taskEventsByDate.get(date) || [];
    const dayMeetings = meetingsByDate.get(date) || [];
    const dayLeave = leaveEventsByDate.get(date) || [];
    const items = [
      ...(showLeave && holidaysByDate.has(date) ? [{ key: 'holiday:' + date, node: renderHoliday(date) }] : []),
      ...dayLeave.map(item => ({ key: 'leave:' + item.id, node: renderLeave(item, limit !== Infinity) })),
      ...dayTasks.map(event => ({ key: event.key, node: renderTask(event, limit !== Infinity) })),
      ...dayMeetings.map(meeting => ({ key: meeting.id, node: renderMeeting(meeting, limit !== Infinity) }))
    ];
    return <>
      {items.slice(0, limit).map(item => <div key={item.key}>{item.node}</div>)}
      {items.length > limit && <button type="button" className="calendar-more" onClick={click => { click.stopPropagation(); setViewDate(date); setViewMode('day'); }}>+{items.length - limit} more</button>}
    </>;
  };

  const hasExternalCalendar = integrations.teamsConnected || integrations.outlookConnected;
  const dayTasks = taskEventsByDate.get(viewDate) || [];
  const dayMeetings = meetingsByDate.get(viewDate) || [];
  const dayLeave = leaveEventsByDate.get(viewDate) || [];
  const datedTaskIds = new Set(taskEvents.map(event => event.task.id));
  const undatedTasks = kind === 'meetings' ? 0 : visibleTasks.filter(task => !datedTaskIds.has(task.id)).length;

  if (!currentUser) return null;

  return <div className="workspace-calendar">
    <div className="calendar-heading">
      <div>
        <h1><CalendarDays size={21} /> Workspace Calendar</h1>
        <p>Assigned tasks, deadlines and meetings · {timezone}</p>
      </div>
      <div className="calendar-heading-actions">
        {hasExternalCalendar && <button className="btn btn-ghost" type="button" onClick={() => window.dispatchEvent(new CustomEvent('pmo-action-error', { detail: 'External calendar synchronization is not configured.' }))}><RefreshCw size={14} /> Sync Calendar</button>}
        <button className="btn btn-ghost" type="button" onClick={() => leaveNeedsUpdatedServer ? openUpdatedLeaveApp() : setLeavePanelOpen(open => !open)}>{leaveNeedsUpdatedServer ? 'Open leave approvals' : pendingLeaveReviews.length ? `Leave approvals (${pendingLeaveReviews.length})` : 'Leave planning'}</button>
        <button className="btn btn-ghost" type="button" onClick={() => leaveNeedsUpdatedServer ? openUpdatedLeaveApp() : openLeaveForm(viewDate)}><Plus size={14} /> Expected leave</button>
        {canCreateMeeting && <button className="btn btn-primary" type="button" onClick={() => openMeetingForm(viewDate)}><Plus size={14} /> New Meeting</button>}
      </div>
    </div>

    <div className="calendar-toolbar">
      <div className="calendar-navigation">
        <button type="button" className="btn btn-ghost btn-icon" onClick={() => navigateDate(-1)} aria-label="Previous period"><ChevronLeft size={16} /></button>
        <button type="button" className="btn btn-ghost" onClick={() => setViewDate(today)}>Today · {displayDate(today, { month: 'short', day: 'numeric' })}</button>
        <button type="button" className="btn btn-ghost btn-icon" onClick={() => navigateDate(1)} aria-label="Next period"><ChevronRight size={16} /></button>
        <strong>{calendarLabel}</strong>
      </div>
      <div className="calendar-view-switch" role="group" aria-label="Calendar view">
        {['month', 'week', 'day'].map(mode => <button key={mode} type="button" className={viewMode === mode ? 'active' : ''} onClick={() => setViewMode(mode)}>{mode[0].toUpperCase() + mode.slice(1)}</button>)}
      </div>
    </div>

    <div className="calendar-filters" aria-label="Calendar filters">
      <label>Show<select value={kind} onChange={event => setKind(event.target.value)}><option value="both">Tasks and meetings</option><option value="tasks">Tasks only</option><option value="meetings">Meetings only</option></select></label>
      {canSeeTeam && <label>Scope<select value={scope} onChange={event => { setScope(event.target.value); setAssigneeId('all'); }}><option value="mine">My tasks</option><option value="team">Team tasks</option></select></label>}
      <label>Project<select value={projectId} onChange={event => setProjectId(event.target.value)}><option value="all">All projects</option>{projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label>
      {canSeeTeam && selectedScope === 'team' && <label>Assignee<select value={assigneeId} onChange={event => setAssigneeId(event.target.value)}><option value="all">All assignees</option>{users.map(user => <option key={user.id} value={user.id}>{user.name}</option>)}</select></label>}
      <label>Status<select value={taskStatus} onChange={event => setTaskStatus(event.target.value)}><option value="all">All statuses</option><option value="active">Active</option><option value="blocked">Blocked / paused</option><option value="completed">Completed</option></select></label>
      <label className="calendar-leave-switch"><input type="checkbox" checked={showLeave} onChange={event => setShowLeave(event.target.checked)} /><span>Show leave</span></label>
    </div>

    {leaveNeedsUpdatedServer && <div className="calendar-leave-review-banner" role="alert"><span><strong>Leave approvals need the updated app</strong><small>{leaveError}</small></span><button type="button" onClick={openUpdatedLeaveApp}>Open updated app</button></div>}
    {pendingLeaveReviews.length > 0 && !leavePanelOpen && <div className="calendar-leave-review-banner" role="status"><span><strong>{pendingLeaveReviews.length} leave request{pendingLeaveReviews.length === 1 ? '' : 's'} need your review</strong><small>Review expected leave before it changes team capacity.</small></span><button type="button" onClick={() => setLeavePanelOpen(true)}>Review requests</button></div>}
    {leaveData && leaveMonth === today.slice(0, 7) && Number(today.slice(8)) <= 5 && !leaveData.response && <div className="calendar-leave-reminder"><span>Plan your availability for {displayDate(`${leaveMonth}-01`)}.</span><button type="button" onClick={() => openLeaveForm(today)}>Add expected leave</button><button type="button" disabled={leaveBusy} onClick={() => void leaveAction(() => api.post('/leave/no-leave', { workspaceId: activeWorkspaceId, month: leaveMonth }), true)}>No leave expected</button></div>}
    {leavePanelOpen && <section className="calendar-leave-panel" aria-label="Leave planning">
      <div className="calendar-leave-panel-head"><div><strong>Leave planning · {displayDate(`${leaveMonth}-01`)}</strong><span>{leaveData?.response === 'NONE' ? 'No leave expected recorded' : leaveData?.response === 'PLANNED' ? 'Monthly plan recorded' : leaveData?.response === 'IMPORTED' ? 'Imported leave on file' : 'Monthly response not recorded'}</span></div><button className="btn btn-ghost" type="button" onClick={() => setLeavePanelOpen(false)} aria-label="Close leave planning"><X size={15} /></button></div>
      {leaveData?.calendar && <p className="calendar-workday-summary">{leaveData.calendar.workingDays} working days · {leaveData.calendar.weekendDays} Saturdays/Sundays · {leaveData.calendar.holidayDays} office holidays. Leave on weekends and holidays is not counted.</p>}
      {selectedLeave && <p className="calendar-leave-selected">{selectedLeave.userName || 'My leave'} · {selectedLeave.startDate} to {selectedLeave.endDate} · {selectedLeave.status.toLowerCase()}</p>}
      {leaveError && !leaveNeedsUpdatedServer && <p className="calendar-form-error" role="alert">{leaveError}</p>}
      <div className="calendar-leave-columns"><div><h3>My requests</h3>{leaveData?.own?.length ? leaveData.own.map(item => <div className="calendar-leave-row" key={item.id}><span><strong>{item.startDate}{item.endDate !== item.startDate ? ` – ${item.endDate}` : ''}</strong><small>{item.source === 'imported' ? 'Imported leave' : `${item.dayPart === 'FULL' ? 'Full day' : item.dayPart === 'AM' ? 'Morning' : 'Afternoon'} · ${item.status.toLowerCase()}`}</small></span>{item.status === 'PENDING' && <button type="button" disabled={leaveBusy} onClick={() => editLeave(item)}>Edit</button>}{!item.source && ['PENDING', 'CONFIRMED'].includes(item.status) && <button type="button" disabled={leaveBusy} onClick={() => void leaveAction(() => api.post(`/leave/${item.id}/cancel`, { workspaceId: activeWorkspaceId }), true)}>Cancel</button>}</div>) : <p>No leave entered for this month.</p>}</div>
        {canSeeTeam && <div><h3>Needs my review</h3>{leaveData?.review?.filter(item => item.status === 'PENDING').length ? leaveData.review.filter(item => item.status === 'PENDING').map(item => <div className="calendar-leave-review" id={"leave-review-" + item.id} key={item.id}><strong>{item.userName}</strong><small>{item.startDate} – {item.endDate} · {item.dayPart === 'FULL' ? 'Full day' : 'Half day'}</small>{item.note && <p>{item.note}</p>}<input aria-label={`Decision note for ${item.userName}`} placeholder="Reason if declining" value={selectedLeave?.id === item.id ? leaveDecisionNote : ''} onFocus={() => { if (selectedLeave?.id !== item.id) { setSelectedLeave(item); setLeaveDecisionNote(''); } }} onChange={event => setLeaveDecisionNote(event.target.value)} /><div><button type="button" disabled={leaveBusy} onClick={() => void leaveAction(() => api.post(`/leave/${item.id}/decision`, { workspaceId: activeWorkspaceId, decision: 'decline', note: selectedLeave?.id === item.id ? leaveDecisionNote : '' }), true)}>Decline</button><button type="button" disabled={leaveBusy} onClick={() => void leaveAction(() => api.post(`/leave/${item.id}/decision`, { workspaceId: activeWorkspaceId, decision: 'confirm', note: selectedLeave?.id === item.id ? leaveDecisionNote : '' }), true)}>Confirm for planning</button></div></div>) : <p>No requests waiting for you.</p>}</div>}
      </div>
      {leaveData?.history?.length > 0 && <details className="calendar-leave-history"><summary>Request activity · {leaveData.history.length}</summary><div>{leaveData.history.map(item => <p key={item.id}><strong>{item.action.toLowerCase()}</strong><span>{new Date(item.createdAt).toLocaleString()}</span></p>)}</div></details>}
      <div className="calendar-leave-panel-foot"><button type="button" onClick={() => openLeaveForm(viewDate)}>Add leave</button>{leaveData?.response !== 'NONE' && !leaveData?.own?.some(item => ['PENDING', 'CONFIRMED'].includes(item.status)) && <button type="button" disabled={leaveBusy} onClick={() => void leaveAction(() => api.post('/leave/no-leave', { workspaceId: activeWorkspaceId, month: leaveMonth }), true)}>No leave expected</button>}</div>
    </section>}
    {!leavePanelOpen && leaveError && !leaveNeedsUpdatedServer && <p className="calendar-form-error" role="alert">{leaveError}</p>}

    <div className="calendar-legend"><span><i className="calendar-legend-task" /> Planned task</span><span><i className="calendar-legend-due" /> Task deadline</span><span><i className="calendar-legend-meeting" /> Meeting</span>{showLeave && <><span><i className="calendar-legend-leave" /> Leave</span><span><i className="calendar-legend-holiday" /> Office holiday</span></>}{undatedTasks > 0 && <span className="calendar-undated">{undatedTasks} task{undatedTasks === 1 ? '' : 's'} without a calendar date</span>}</div>

    {viewMode === 'month' && <div className="calendar-month-wrap"><div className="calendar-month">
      {WEEKDAYS.map(day => <div key={day} className="calendar-weekday">{day}</div>)}
      {monthDates.map(date => <div key={date} className={`calendar-month-day${date.slice(0, 7) !== viewDate.slice(0, 7) ? ' muted' : ''}${date === today ? ' today' : ''}`} onClick={() => { setViewDate(date); setViewMode('day'); }}>
        <button type="button" className="calendar-date-button" onClick={event => { event.stopPropagation(); setViewDate(date); setViewMode('day'); }} aria-label={`View ${date}`}>{Number(date.slice(8))}</button>
        <div className="calendar-day-items">{renderDateItems(date, 3)}</div>
      </div>)}
    </div></div>}

    {viewMode === 'week' && <div className="calendar-week-wrap"><div className="calendar-week">
      <div className="calendar-time-heading">Time</div>
      {weekDates.map(date => <button key={date} type="button" className={`calendar-week-date${date === today ? ' today' : ''}`} onClick={() => { setViewDate(date); setViewMode('day'); }}>{displayDate(date, { weekday: 'short', day: 'numeric' })}</button>)}
      <div className="calendar-all-day-label">All day</div>
      {weekDates.map(date => <div key={date} className="calendar-all-day-cell">{renderHoliday(date)}{(leaveEventsByDate.get(date) || []).map(item => renderLeave(item, true))}{(taskEventsByDate.get(date) || []).map(event => renderTask(event, true))}</div>)}
      {HOURS.map(hour => <div key={hour} className="calendar-hour-row">
        <div className="calendar-hour-label">{String(hour).padStart(2, '0')}:00</div>
        {weekDates.map(date => <div key={date} className="calendar-hour-cell" onClick={() => openMeetingForm(date)}>{(meetingsByDate.get(date) || []).filter(meeting => meetingHour(meeting.startTime) === hour).map(meeting => renderMeeting(meeting, true))}</div>)}
      </div>)}
    </div></div>}

    {viewMode === 'day' && <div className="calendar-day-layout">
      <div className="calendar-day-timeline">
        <div className="calendar-day-subhead">Schedule for {displayDate(viewDate, { weekday: 'long', month: 'long', day: 'numeric' })}</div>
        <div className="calendar-day-all-day"><span>All-day items</span><div>{renderHoliday(viewDate)}{dayLeave.map(item => renderLeave(item))}{dayTasks.map(event => renderTask(event))}{dayLeave.length + dayTasks.length === 0 && !holidaysByDate.has(viewDate) && <p>No all-day items for this date.</p>}</div></div>
        {HOURS.map(hour => <div key={hour} className="calendar-day-hour" onClick={() => openMeetingForm(viewDate)}><span>{String(hour).padStart(2, '0')}:00</span><div>{dayMeetings.filter(meeting => meetingHour(meeting.startTime) === hour).map(meeting => renderMeeting(meeting))}</div></div>)}
      </div>
      <aside className="calendar-day-agenda"><h2>Day overview</h2><p>{dayTasks.length} task item{dayTasks.length === 1 ? '' : 's'} · {dayMeetings.length} meeting{dayMeetings.length === 1 ? '' : 's'}{dayLeave.length ? ` · ${dayLeave.length} leave` : ''}</p>
        {dayLeave.map(item => <div key={item.id}>{renderLeave(item)}</div>)}
        {dayTasks.map(event => <div key={event.key}>{renderTask(event)}</div>)}
        {dayMeetings.map(meeting => <div key={meeting.id}>{renderMeeting(meeting)}</div>)}
        {dayTasks.length + dayMeetings.length + dayLeave.length === 0 && <div className="calendar-empty">Nothing scheduled on this date.</div>}
      </aside>
    </div>}

    {selectedMeeting && <div className="modal-overlay" onClick={() => setSelectedMeeting(null)}><div className="modal calendar-modal" onClick={event => event.stopPropagation()} role="dialog" aria-modal="true" aria-label="Meeting details">
      <div className="modal-header"><span className="modal-title">Meeting details</span><button type="button" className="btn btn-ghost btn-icon" onClick={() => setSelectedMeeting(null)} aria-label="Close"><X size={16} /></button></div>
      <div className="modal-body calendar-modal-body"><h2>{selectedMeeting.subject}</h2><p>{selectedMeeting.date} · {selectedMeeting.startTime}–{selectedMeeting.endTime} · {selectedMeeting.platform}</p><p>Organizer: {selectedMeeting.organizer}</p>{selectedMeeting.attendees?.length > 0 && <p>Attendees: {selectedMeeting.attendees.join(', ')}</p>}{selectedMeeting.description && <p>{selectedMeeting.description}</p>}
        {selectedMeeting.link && <a className="btn btn-primary" href={selectedMeeting.link} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Join meeting</a>}
        {selectedMeeting.actionItems?.length > 0 && <div><h3>Action items</h3>{selectedMeeting.actionItems.map(item => <div key={item.id} className="calendar-action-item"><span>{item.title}</span><button className="btn btn-ghost" type="button" onClick={() => importAction(selectedMeeting, item)}>Add to checklist</button></div>)}</div>}
      </div><div className="modal-footer"><button className="btn btn-ghost" type="button" onClick={() => setSelectedMeeting(null)}>Close</button></div>
    </div></div>}

    {leaveFormOpen && <div className="modal-overlay" onClick={() => setLeaveFormOpen(false)}><div className="modal calendar-modal" onClick={event => event.stopPropagation()} role="dialog" aria-modal="true" aria-label="Expected leave">
      <div className="modal-header"><span className="modal-title">{leaveEditingId ? 'Edit expected leave' : 'Add expected leave'}</span><button type="button" className="btn btn-ghost btn-icon" onClick={() => setLeaveFormOpen(false)} aria-label="Close"><X size={16} /></button></div>
      <form onSubmit={submitLeave}><div className="modal-body calendar-form">
        <p className="calendar-leave-form-intro">Share the dates you expect to be unavailable. Your reviewer will confirm them for delivery planning.</p>
        <div className="calendar-form-row calendar-leave-date-row"><label>From<input className="form-input" type="date" required value={leaveForm.startDate} onChange={event => setLeaveForm(current => ({ ...current, startDate: event.target.value, endDate: current.dayPart === 'FULL' && current.endDate >= event.target.value ? current.endDate : event.target.value }))} /></label><label>To<input className="form-input" type="date" min={leaveForm.startDate} required disabled={leaveForm.dayPart !== 'FULL'} value={leaveForm.endDate} onChange={event => setLeaveForm(current => ({ ...current, endDate: event.target.value }))} /></label></div>
        <label>Duration<select className="form-select" value={leaveForm.dayPart} onChange={event => setLeaveForm(current => ({ ...current, dayPart: event.target.value, endDate: event.target.value === 'FULL' ? current.endDate : current.startDate }))}><option value="FULL">Full day</option><option value="AM">Morning half day</option><option value="PM">Afternoon half day</option></select></label>
        <label>Planning reviewer<select className="form-select" required value={leaveForm.reviewerId} onChange={event => setLeaveForm(current => ({ ...current, reviewerId: event.target.value }))}><option value="">Choose a reviewer</option>{(leaveData?.reviewers || []).map(item => <option key={item.id} value={item.id}>{item.name} · {item.role}</option>)}</select></label>
        {!leaveData?.reviewers?.length && <p className="calendar-form-error">No eligible reviewer is in this workspace. Ask a workspace administrator to add a Manager or Leadership member.</p>}
        <label>Note <small>Optional</small><textarea className="form-textarea" maxLength="500" value={leaveForm.note} onChange={event => setLeaveForm(current => ({ ...current, note: event.target.value }))} placeholder="Only include details needed for planning" /></label>
        {leaveError && <p className="calendar-form-error" role="alert">{leaveError}</p>}
      </div><div className="modal-footer"><button className="btn btn-ghost" type="button" onClick={() => setLeaveFormOpen(false)}>Cancel</button><button className="btn btn-primary" type="submit" disabled={leaveBusy || !leaveData?.reviewers?.length}>{leaveBusy ? 'Saving…' : leaveEditingId ? 'Save request' : 'Send to reviewer'}</button></div></form>
    </div></div>}

    {meetingFormOpen && <div className="modal-overlay" onClick={() => setMeetingFormOpen(false)}><div className="modal calendar-modal" onClick={event => event.stopPropagation()} role="dialog" aria-modal="true" aria-label="New meeting">
      <div className="modal-header"><span className="modal-title">New meeting</span><button type="button" className="btn btn-ghost btn-icon" onClick={() => setMeetingFormOpen(false)} aria-label="Close"><X size={16} /></button></div>
      <form onSubmit={saveMeeting}><div className="modal-body calendar-form">
        <label>Subject<input className="form-input" required value={form.subject} onChange={event => setForm({ ...form, subject: event.target.value })} /></label>
        <div className="calendar-form-row"><label>Date<input className="form-input" type="date" required value={form.date} onChange={event => setForm({ ...form, date: event.target.value })} /></label><label>Start<input className="form-input" type="time" required value={form.startTime} onChange={event => setForm({ ...form, startTime: event.target.value })} /></label><label>End<input className="form-input" type="time" required value={form.endTime} onChange={event => setForm({ ...form, endTime: event.target.value })} /></label></div>
        <label>Platform<select className="form-select" value={form.platform} onChange={event => setForm({ ...form, platform: event.target.value })}><option value="In-app">In-app meeting record</option><option value="Teams">Planned Microsoft Teams meeting</option><option value="Outlook">Outlook Calendar Event</option></select></label>
        <label>Attendees<input className="form-input" placeholder="Names separated by commas" value={form.attendees} onChange={event => setForm({ ...form, attendees: event.target.value })} /></label>
        <label>Agenda<textarea className="form-textarea" value={form.description} onChange={event => setForm({ ...form, description: event.target.value })} /></label>
        {meetingError && <p className="calendar-form-error" role="alert">{meetingError}</p>}
      </div><div className="modal-footer"><button className="btn btn-ghost" type="button" onClick={() => setMeetingFormOpen(false)}>Cancel</button><button className="btn btn-primary" type="submit">Schedule meeting</button></div></form>
    </div></div>}
    <TaskDetailModal
      key={`${selectedTaskId || 'empty'}:${reportTask ? 'report' : 'detail'}`}
      isOpen={Boolean(selectedTaskId) && !reportTask}
      readOnly={String(currentUser.role || '').toLowerCase() === 'leadership'}
      taskId={selectedTaskId}
      activeDelayReport={activeReports.find(report => report.taskId === selectedTaskId)}
      onDelayReport={setReportTask}
      onClose={() => setSelectedTaskId(null)}
    />
    <TaskDelayReportModal
      key={reportTask?.id || 'empty'}
      task={reportTask}
      project={projects.find(project => project.id === reportTask?.projectId)}
      timezone={timezone}
      onSaved={report => setActiveReports(previous => [report, ...previous.filter(item => item.id !== report.id && item.taskId !== report.taskId)])}
      onClose={() => setReportTask(null)}
    />
  </div>;
}
