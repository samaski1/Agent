import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, Bell, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { notificationInstant } from '../utils/notificationDates';
import '../pages/Notifications.css';

const MAX_AGE_MS = 120000;
const EMPTY_NOTIFICATIONS = [];
const EMPTY_PREFERENCES = {};

export default function NotificationLiveAlerts() {
  const { state, dispatch } = useApp();
  const navigate = useNavigate();
  const [alerts, setAlerts] = useState([]);
  const known = useRef({ userId: null, ids: new Set() });
  const timers = useRef(new Map());
  const userId = state.currentUser?.id;
  const notifications = state.notifications || EMPTY_NOTIFICATIONS;
  const preferences = state.currentUser?.notificationPreferences || EMPTY_PREFERENCES;

  useEffect(() => {
    if (!userId) return;
    const nextIds = new Set(notifications.map(item => item.id));
    if (known.current.userId !== userId) {
      known.current = { userId, ids: nextIds };
      setAlerts([]);
      return;
    }
    const incoming = notifications.filter(item => {
      if (known.current.ids.has(item.id) || item.read || item.senderId === userId) return false;
      const preference = ({ escalation: 'escalations', risk: 'escalations', issue: 'escalations', assumption: 'escalations', dependency: 'escalations', daily_plan: 'dailyPlan', deadline: 'overdue', overdue: 'overdue', change_request: 'ccb' })[item.type];
      if (preference && preferences[preference] === false) return false;
      const created = notificationInstant(item)?.getTime();
      return created != null && Date.now() - created >= 0 && Date.now() - created <= MAX_AGE_MS;
    });
    known.current.ids = nextIds;
    if (document.visibilityState !== 'visible' || !incoming.length) return;
    const cards = incoming.slice(0, 3);
    if (incoming.length > 3) cards.push({ id: `summary-${Date.now()}`, title: `${incoming.length - 3} more notifications`, message: 'Open Notification Center to review all new items.', summary: true });
    setAlerts(previous => [...cards, ...previous].slice(0, 4));
    for (const item of cards) {
      const timer = setTimeout(() => {
        setAlerts(previous => previous.filter(card => card.id !== item.id));
        timers.current.delete(item.id);
      }, 7000);
      timers.current.set(item.id, timer);
    }
  }, [notifications, userId, preferences]);

  useEffect(() => () => { for (const timer of timers.current.values()) clearTimeout(timer); }, []);

  const dismiss = id => {
    clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    setAlerts(previous => previous.filter(item => item.id !== id));
  };
  const open = item => {
    dismiss(item.id);
    if (!item.summary && !item.read) void dispatch({ type: 'MARK_NOTIFICATION_READ', payload: item.id });
    navigate(item.summary ? '/notifications' : `/notifications?notificationId=${encodeURIComponent(item.id)}`);
  };

  return (
    <div className="notification-live-stack" aria-live="polite" aria-relevant="additions">
      {alerts.map(item => (
        <div key={item.id} className={`notification-live-card${item.priority === 'Critical' ? ' is-critical' : ''}`}>
          <span className="notification-live-icon"><Bell size={17} /></span>
          <button type="button" className="notification-live-copy" onClick={() => open(item)}><span>NEW NOTIFICATION</span><strong>{item.title}</strong><small>{item.message}</small><em>Open details <ArrowUpRight size={12} /></em></button>
          <button type="button" className="notification-live-close" aria-label="Dismiss popup" onClick={() => dismiss(item.id)}><X size={15} /></button>
        </div>
      ))}
    </div>
  );
}
