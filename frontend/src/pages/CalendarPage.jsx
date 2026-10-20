import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, ExternalLink, Plus, RefreshCw, X } from 'lucide-react';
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
  const {
    currentUser, activeWorkspaceId, activeWorkspace, workspaces = [],
    projects = [], tasks = [], users = [], meetings = [], integrations = {}
  } = state;
  const timezone = activeWorkspace?.timezone || workspaces.find(workspace => workspace.id === activeWorkspaceId)?.timezone || 'Asia/Kolkata';
  const [today, setToday] = useState(() => workspaceToday(timezone));
  const [viewDate, setViewDate] = useState(() => workspaceToday(timezone));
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
  const [form, setForm] = useState({ subject: '', date: today, startTime: '11:00', endTime: '12:00', platform: 'In-app', attendees: '', description: '' });

  useEffect(() => {
    const update = () => setToday(workspaceToday(timezone));
    update();
    const timer = setInterval(update, 60000);
    return () => clearInterval(timer);
  }, [timezone]);

  useEffect(() => {
    setViewDate(workspaceToday(timezone));
    setProjectId('all');
    setAssigneeId('all');
    setSelectedTaskId(null);
    setReportTask(null);
  }, [activeWorkspaceId, timezone]);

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
  const projectById = new Map(projects.map(project => [project.id, project]));
  const userById = new Map(users.map(user => [user.id, user]));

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
  const renderDateItems = (date, limit = Infinity) => {
    const dayTasks = taskEventsByDate.get(date) || [];
    const dayMeetings = meetingsByDate.get(date) || [];
    const items = [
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
    </div>

    <div className="calendar-legend"><span><i className="calendar-legend-task" /> Planned task</span><span><i className="calendar-legend-due" /> Task deadline</span><span><i className="calendar-legend-meeting" /> Meeting</span>{undatedTasks > 0 && <span className="calendar-undated">{undatedTasks} task{undatedTasks === 1 ? '' : 's'} without a calendar date</span>}</div>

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
      {weekDates.map(date => <div key={date} className="calendar-all-day-cell">{(taskEventsByDate.get(date) || []).map(event => renderTask(event, true))}</div>)}
      {HOURS.map(hour => <div key={hour} className="calendar-hour-row">
        <div className="calendar-hour-label">{String(hour).padStart(2, '0')}:00</div>
        {weekDates.map(date => <div key={date} className="calendar-hour-cell" onClick={() => openMeetingForm(date)}>{(meetingsByDate.get(date) || []).filter(meeting => meetingHour(meeting.startTime) === hour).map(meeting => renderMeeting(meeting, true))}</div>)}
      </div>)}
    </div></div>}

    {viewMode === 'day' && <div className="calendar-day-layout">
      <div className="calendar-day-timeline">
        <div className="calendar-day-subhead">Schedule for {displayDate(viewDate, { weekday: 'long', month: 'long', day: 'numeric' })}</div>
        <div className="calendar-day-all-day"><span>Planned / due</span><div>{dayTasks.length ? dayTasks.map(event => renderTask(event)) : <p>No dated tasks for this day.</p>}</div></div>
        {HOURS.map(hour => <div key={hour} className="calendar-day-hour" onClick={() => openMeetingForm(viewDate)}><span>{String(hour).padStart(2, '0')}:00</span><div>{dayMeetings.filter(meeting => meetingHour(meeting.startTime) === hour).map(meeting => renderMeeting(meeting))}</div></div>)}
      </div>
      <aside className="calendar-day-agenda"><h2>Day overview</h2><p>{dayTasks.length} task item{dayTasks.length === 1 ? '' : 's'} · {dayMeetings.length} meeting{dayMeetings.length === 1 ? '' : 's'}</p>
        {dayTasks.map(event => <div key={event.key}>{renderTask(event)}</div>)}
        {dayMeetings.map(meeting => <div key={meeting.id}>{renderMeeting(meeting)}</div>)}
        {dayTasks.length + dayMeetings.length === 0 && <div className="calendar-empty">Nothing scheduled on this date.</div>}
      </aside>
    </div>}

    {selectedMeeting && <div className="modal-overlay" onClick={() => setSelectedMeeting(null)}><div className="modal calendar-modal" onClick={event => event.stopPropagation()} role="dialog" aria-modal="true" aria-label="Meeting details">
      <div className="modal-header"><span className="modal-title">Meeting details</span><button type="button" className="btn btn-ghost btn-icon" onClick={() => setSelectedMeeting(null)} aria-label="Close"><X size={16} /></button></div>
      <div className="modal-body calendar-modal-body"><h2>{selectedMeeting.subject}</h2><p>{selectedMeeting.date} · {selectedMeeting.startTime}–{selectedMeeting.endTime} · {selectedMeeting.platform}</p><p>Organizer: {selectedMeeting.organizer}</p>{selectedMeeting.attendees?.length > 0 && <p>Attendees: {selectedMeeting.attendees.join(', ')}</p>}{selectedMeeting.description && <p>{selectedMeeting.description}</p>}
        {selectedMeeting.link && <a className="btn btn-primary" href={selectedMeeting.link} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Join meeting</a>}
        {selectedMeeting.actionItems?.length > 0 && <div><h3>Action items</h3>{selectedMeeting.actionItems.map(item => <div key={item.id} className="calendar-action-item"><span>{item.title}</span><button className="btn btn-ghost" type="button" onClick={() => importAction(selectedMeeting, item)}>Add to checklist</button></div>)}</div>}
      </div><div className="modal-footer"><button className="btn btn-ghost" type="button" onClick={() => setSelectedMeeting(null)}>Close</button></div>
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
