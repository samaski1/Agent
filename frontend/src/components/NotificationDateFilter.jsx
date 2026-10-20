import { CalendarDays } from 'lucide-react';
import { DATE_FILTERS } from '../utils/notificationDates';

export default function NotificationDateFilter({ value, onChange, range, onRangeChange, compact = false }) {
  return (
    <div className={`notification-date-filter${compact ? ' notification-date-filter-compact' : ''}`}>
      <label className="notification-date-select">
        <CalendarDays size={15} aria-hidden="true" />
        <select aria-label="Filter notifications by date" value={value} onChange={event => onChange(event.target.value)}>
          {DATE_FILTERS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      {value === 'custom' && (
        <div className="notification-date-range">
          <label>From <input aria-label="Notifications from date" type="date" max={range.to || undefined} value={range.from} onChange={event => onRangeChange({ ...range, from: event.target.value })} /></label>
          <label>To <input aria-label="Notifications to date" type="date" min={range.from || undefined} value={range.to} onChange={event => onRangeChange({ ...range, to: event.target.value })} /></label>
        </div>
      )}
    </div>
  );
}
