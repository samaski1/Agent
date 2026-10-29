import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Bell, BellRing, Check, CheckCheck, Clock3, Inbox, Send, ShieldAlert, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useToast } from '../components/Toast';
import NotificationDateFilter from '../components/NotificationDateFilter';
import SendReminderModal from '../components/SendReminderModal';
import { formatNotificationTime, matchesNotificationDate, sortNotifications } from '../utils/notificationDates';
import './Notifications.css';

const important = item => ['High', 'Critical'].includes(item.priority);
const EMPTY_NOTIFICATIONS = [];
const NOTIFICATIONS_PER_PAGE = 60;
const category = item => ({
  escalation: 'Escalation', pmo_follow_up: 'PMO follow-up', task_update: 'Task',
  risk: 'Risk', issue: 'Issue', assumption: 'Assumption', dependency: 'Dependency',
  deadline: 'Deadline', overdue: 'Overdue', reminder: 'Reminder',
  change_request: 'Approval', expense: 'Expense', workspace_request: 'Workspace',
  billing: 'Billing', leave: 'Leave', account_request: 'Account access', meeting: 'Meeting',
  report: 'Report', document: 'Document', collaboration: 'Collaboration'
}[item.type] || (item.type || 'Update').replaceAll('_', ' '));

function destination(item, role) {
  let path = typeof item.navigateTo === 'string' && item.navigateTo.startsWith('/') && !item.navigateTo.startsWith('//') ? item.navigateTo : '';
  if (!path || path === '/notifications') {
    if (item.taskId) path = `/tasks?taskId=${encodeURIComponent(item.taskId)}`;
    else if (item.type === 'escalation') path = '/escalations';
    else if (item.type === 'workspace_request') path = '/workspaces';
    else if (item.type === 'change_request') path = '/governance';
    else path = '/notifications';
  }
  if (role === 'user' && ['/resources', '/dependencies', '/risks', '/raid', '/escalations', '/budget', '/reports', '/audit-log', '/analytics', '/board-deck', '/planning', '/governance'].includes(path.split('?')[0])) {
    return item.taskId ? `/tasks?taskId=${encodeURIComponent(item.taskId)}` : '/notifications';
  }
  if (item.workspace_id && ['/budget', '/calendar'].includes(path.split('?')[0])) {
    const [pathname, query = ''] = path.split('?');
    const params = new URLSearchParams(query);
    if (!params.has('workspaceId')) params.set('workspaceId', item.workspace_id);
    path = `${pathname}?${params}`;
  }
  return path;
}

export default function Notifications() {
  const { state, rawState, dispatch } = useApp();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTab] = useState('all');
  const [dateFilter, setDateFilter] = useState('all');
  const [range, setRange] = useState({ from: '', to: '' });
  const [display, setDisplay] = useState({ key: '', limit: NOTIFICATIONS_PER_PAGE });
  const [showReminderModal, setShowReminderModal] = useState(false);
  const allNotifications = state.notifications || EMPTY_NOTIFICATIONS;
  const user = state.currentUser;
  const notifications = useMemo(() => allNotifications.filter(item => !item.recipientId || item.recipientId === user?.id), [allNotifications, user?.id]);
  const timezone = rawState.workspaces?.find(item => item.id === rawState.activeWorkspaceId)?.timezone || 'Asia/Kolkata';
  const unread = notifications.filter(item => !item.read).length;
  const priorityCount = notifications.filter(important).length;
  const actionCount = notifications.filter(item => item.actionRequired && !item.resolvedAt).length;
  const decisionCount = notifications.filter(item => item.category === 'decision').length;
  const sorted = useMemo(() => sortNotifications(tab === 'sent' ? allNotifications : notifications), [allNotifications, notifications, tab]);
  const visible = useMemo(() => sorted.filter(item => {
    if (tab === 'unread' && item.read) return false;
    if (tab === 'important' && !important(item)) return false;
    if (tab === 'actions' && (!item.actionRequired || item.resolvedAt)) return false;
    if (tab === 'decisions' && item.category !== 'decision') return false;
    if (tab === 'sent' && !(item.type === 'reminder' && item.senderId === user?.id)) return false;
    return matchesNotificationDate(item, dateFilter, range, timezone);
  }), [sorted, tab, user?.id, dateFilter, range, timezone]);
  const filterKey = `${tab}|${dateFilter}|${range.from}|${range.to}`;
  const limit = display.key === filterKey ? display.limit : NOTIFICATIONS_PER_PAGE;
  const displayed = visible.slice(0, limit);
  const selected = allNotifications.find(item => item.id === searchParams.get('notificationId'));
  const projects = rawState.projects || [];

  const openItem = item => {
    if (!item.read) void dispatch({ type: 'MARK_NOTIFICATION_READ', payload: item.id });
    setSearchParams({ notificationId: item.id });
  };
  const closeItem = () => setSearchParams({}, { replace: true });
  const markAllRead = async () => {
    const result = await dispatch({ type: 'MARK_ALL_NOTIFICATIONS_READ' });
    showToast(result?.success === false ? result.error : 'All notifications marked as read', result?.success === false ? 'error' : 'success');
  };
  const dismiss = async item => {
    if (selected?.id === item.id) closeItem();
    const result = await dispatch({ type: 'DELETE_NOTIFICATION', payload: item.id });
    if (result?.success === false) showToast(result.error, 'error');
  };

  return (
    <main className="notification-center">
      <header className="notification-center-header">
        <div>
          <div className="notification-eyebrow"><span className="notification-live-dot" /> YOUR WORKSPACE</div>
          <h1>Notifications</h1>
          <p>Your approvals, decisions, tasks and updates in one place.</p>
        </div>
        <div className="notification-header-actions">
          {user?.role === 'manager' && <button type="button" className="notification-action-button" onClick={() => setShowReminderModal(true)}><Send size={15} /> Send reminder</button>}
          {unread > 0 && <button type="button" className="notification-action-button" onClick={() => void markAllRead()}><CheckCheck size={16} /> Mark all read</button>}
        </div>
      </header>

      <div className="notification-overview" aria-label="Notification summary">
        <div className="notification-overview-item"><span className="notification-overview-icon"><Bell size={17} /></span><div><strong>{notifications.length}</strong><span>Total</span></div></div>
        <div className="notification-overview-item"><span className="notification-overview-icon is-green"><BellRing size={17} /></span><div><strong>{unread}</strong><span>Unread</span></div></div>
        <div className="notification-overview-item"><span className="notification-overview-icon is-amber"><ShieldAlert size={17} /></span><div><strong>{actionCount}</strong><span>Needs your action</span></div></div>
      </div>

      <section className="notification-inbox" aria-label="Notification inbox">
        <div className="notification-inbox-toolbar">
          <div className="notification-tabs" role="tablist" aria-label="Notification status">
            {[
              ['all', 'All', notifications.length],
              ['actions', 'Needs my action', actionCount],
              ['decisions', 'Decisions', decisionCount],
              ['unread', 'Unread', unread],
              ['important', 'Priority', priorityCount],
              ...(user?.role === 'manager' ? [['sent', 'Sent reminders', null]] : [])
            ].map(([key, label, count]) => <button key={key} type="button" role="tab" aria-selected={tab === key} className={tab === key ? 'is-active' : ''} onClick={() => setTab(key)}>{label}{count != null && <span>{count}</span>}</button>)}
          </div>
          <NotificationDateFilter value={dateFilter} onChange={setDateFilter} range={range} onRangeChange={setRange} timezone={timezone} />
        </div>
        <div className="notification-inbox-subhead"><span>{visible.length} {visible.length === 1 ? 'notification' : 'notifications'}</span><span>Shown in {timezone}</span></div>

        {visible.length ? <div className="notification-inbox-list">
          {displayed.map(item => {
            const project = projects.find(project => project.id === item.projectId);
            return <article key={item.id} className={`notification-row${item.read ? '' : ' is-unread'}`}>
              <span className="notification-row-marker" aria-hidden="true" />
              <button type="button" className="notification-row-content" onClick={() => openItem(item)}>
                <span className="notification-row-top"><span className="notification-row-category">{category(item)}</span>{item.actionRequired && !item.resolvedAt && <span className="notification-priority">Action needed</span>}{important(item) && <span className={`notification-priority${item.priority === 'Critical' ? ' is-critical' : ''}`}>{item.priority}</span>}<time><Clock3 size={13} /> {formatNotificationTime(item, timezone, true)}</time></span>
                <strong>{item.title}</strong>
                <span className="notification-row-message">{item.message || 'Open to see details.'}</span>
                {project && <span className="notification-row-project">{project.name}</span>}
              </button>
              <div className="notification-row-actions">
                {!item.read && <button type="button" title="Mark as read" aria-label={`Mark ${item.title} as read`} onClick={() => void dispatch({ type: 'MARK_NOTIFICATION_READ', payload: item.id })}><Check size={16} /></button>}
                <button type="button" title="Dismiss" aria-label={`Dismiss ${item.title}`} onClick={() => void dismiss(item)}><X size={16} /></button>
              </div>
            </article>;
          })}
        </div> : <div className="notification-center-empty"><span><Inbox size={24} /></span><h3>Nothing to show here</h3><p>{dateFilter === 'custom' && !range.from && !range.to ? 'Choose a start or end date to filter notifications.' : 'Try a different date or status filter.'}</p><button type="button" onClick={() => { setTab('all'); setDateFilter('all'); setRange({ from: '', to: '' }); }}>Clear filters</button></div>}
        {visible.length > limit && <div className="notification-load-more"><span>Showing {displayed.length} of {visible.length}</span><button type="button" onClick={() => setDisplay({ key: filterKey, limit: limit + NOTIFICATIONS_PER_PAGE })}>Show {Math.min(NOTIFICATIONS_PER_PAGE, visible.length - limit)} more</button></div>}
      </section>

      {selected && <div className="notification-detail-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) closeItem(); }}>
        <section className="notification-detail" role="dialog" aria-modal="true" aria-label={selected.title}>
          <header><div><span className="notification-eyebrow">NOTIFICATION DETAIL</span><h2>{selected.title}</h2></div><button type="button" aria-label="Close notification" onClick={closeItem}><X size={18} /></button></header>
          <div className="notification-detail-body">
            <div className="notification-detail-meta"><span>{category(selected)}</span>{selected.actionRequired && <span>{selected.resolvedAt ? 'Action completed' : 'Action needed'}</span>}{important(selected) && <span className={`notification-priority${selected.priority === 'Critical' ? ' is-critical' : ''}`}>{selected.priority}</span>}<time>{formatNotificationTime(selected, timezone, true)}</time></div>
            <p>{selected.message || 'No additional details were recorded.'}</p>
            {projects.find(project => project.id === selected.projectId) && <small>Project · {projects.find(project => project.id === selected.projectId)?.name}</small>}
          </div>
          <footer><button type="button" className="notification-action-button" onClick={closeItem}>Close</button>{destination(selected, user?.role) !== '/notifications' && <button type="button" className="notification-primary-button" onClick={() => { const path = destination(selected, user?.role); closeItem(); navigate(path); }}>Open related item <ArrowRight size={16} /></button>}</footer>
        </section>
      </div>}
      {showReminderModal && <SendReminderModal onClose={() => setShowReminderModal(false)} />}
    </main>
  );
}
