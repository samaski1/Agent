import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, ArrowUpRight, Check, Inbox } from 'lucide-react';
import { useApp } from '../context/AppContext';
import NotificationDateFilter from './NotificationDateFilter';
import { formatNotificationTime, matchesNotificationDate, sortNotifications } from '../utils/notificationDates';
import '../pages/Notifications.css';

const EMPTY_NOTIFICATIONS = [];

export default function NotificationBell() {
  const { state, rawState, dispatch } = useApp();
  const navigate = useNavigate();
  const anchor = useRef(null);
  const [open, setOpen] = useState(false);
  const [dateFilter, setDateFilter] = useState('all');
  const [range, setRange] = useState({ from: '', to: '' });
  const notifications = state.notifications || EMPTY_NOTIFICATIONS;
  const unread = useMemo(() => notifications.filter(item => !item.read).length, [notifications]);
  const timezone = rawState.workspaces?.find(item => item.id === rawState.activeWorkspaceId)?.timezone || 'Asia/Kolkata';
  const visible = useMemo(() => open
    ? sortNotifications(notifications).filter(item => matchesNotificationDate(item, dateFilter, range, timezone)).slice(0, 8)
    : [], [open, notifications, dateFilter, range, timezone]);

  useEffect(() => {
    if (!open) return undefined;
    const outside = event => { if (!anchor.current?.contains(event.target) && !event.target.closest?.('.notification-picker-popover')) setOpen(false); };
    const escape = event => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, [open]);

  const openNotification = item => {
    setOpen(false);
    if (!item.read) void dispatch({ type: 'MARK_NOTIFICATION_READ', payload: item.id });
    navigate(`/notifications?notificationId=${encodeURIComponent(item.id)}`);
  };

  return (
    <div className="notification-bell-anchor" ref={anchor}>
      <button className="btn btn-ghost btn-icon notification-bell-button" type="button" aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(value => !value)} title="Notifications">
        <Bell size={18} />
        {unread > 0 && <span className="notification-bell-count">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <div className="notification-bell-panel" role="dialog" aria-label="Recent notifications">
          <div className="notification-bell-heading">
            <div><span className="notification-eyebrow">WORKSPACE INBOX</span><h2>Notifications</h2></div>
            <span className="notification-unread-label">{unread} unread</span>
          </div>
          <div className="notification-bell-toolbar">
            <NotificationDateFilter compact value={dateFilter} onChange={setDateFilter} range={range} onRangeChange={setRange} timezone={timezone} />
            {unread > 0 && <button type="button" className="notification-text-button" onClick={() => void dispatch({ type: 'MARK_ALL_NOTIFICATIONS_READ' })}><Check size={13} /> Read all</button>}
          </div>
          <div className="notification-bell-list">
            {visible.length ? visible.map(item => (
              <button key={item.id} type="button" className={`notification-bell-item${item.read ? '' : ' is-unread'}`} onClick={() => openNotification(item)}>
                <span className="notification-bell-item-marker" />
                <span className="notification-bell-item-copy"><strong>{item.title}</strong><small>{item.message || 'Open notification details'}</small><time>{formatNotificationTime(item, timezone, true)}</time></span>
                <ArrowUpRight size={15} aria-hidden="true" />
              </button>
            )) : <div className="notification-bell-empty"><Inbox size={22} /><span>No notifications for this date.</span></div>}
          </div>
          <button type="button" className="notification-bell-footer" onClick={() => { setOpen(false); navigate('/notifications'); }}>View all notifications <ArrowUpRight size={15} /></button>
        </div>
      )}
    </div>
  );
}
