import { ChevronLeft, ChevronRight } from 'lucide-react';
import { monthDays, shiftMonth, summarizeFocusTasksByDate } from './focusTaskDates';

export default function FocusDeadlineCalendar({ tasks, month, onMonthChange, selectedDate, onDateChange, today }) {
  const counts = summarizeFocusTasksByDate(tasks, today);
  const countLabel = (count, label) => count ? `${count} ${label} ${count === 1 ? 'task' : 'tasks'}` : null;
  const monthLabel = new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-IN', {
    month: 'long', year: 'numeric', timeZone: 'UTC'
  });

  return (
    <div className="focus-deadline-calendar" aria-label="Task deadline calendar">
      <div className="focus-calendar-heading">
        <strong>{monthLabel}</strong>
        <div className="focus-calendar-nav">
          <button type="button" onClick={() => onMonthChange(shiftMonth(month, -1))} aria-label="Previous month"><ChevronLeft size={16} /></button>
          <button type="button" onClick={() => { onMonthChange(today.slice(0, 7)); onDateChange(null); }}>Today</button>
          <button type="button" onClick={() => onMonthChange(shiftMonth(month, 1))} aria-label="Next month"><ChevronRight size={16} /></button>
        </div>
      </div>
      <div className="focus-calendar-grid">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => <span key={day} className="focus-calendar-weekday">{day}</span>)}
        {monthDays(month).map((date, index) => {
          if (!date) return <span key={`empty-${index}`} className="focus-calendar-empty" />;
          const day = counts[date];
          const summary = day
            ? [countLabel(day.overdue, 'overdue'), countLabel(day.completed, 'completed'), countLabel(day.other, 'other')].filter(Boolean).join(', ')
            : 'no tasks';
          return (
            <button
              type="button"
              key={date}
              aria-label={`${date}: ${summary}`}
              aria-pressed={selectedDate === date}
              className={`focus-calendar-day${day?.overdue ? ' has-overdue' : ''}${day?.completed && !day?.overdue ? ' has-completed' : ''}${date === today ? ' is-today' : ''}${selectedDate === date ? ' is-selected' : ''}`}
              onClick={() => onDateChange(selectedDate === date ? null : date)}
            >
              <span className="focus-calendar-date">{Number(date.slice(-2))}</span>
              {day && <span className="focus-calendar-markers">
                {day.overdue > 0 && <small className="focus-calendar-marker is-overdue">{day.overdue} overdue</small>}
                {day.completed > 0 && <small className="focus-calendar-marker is-completed">{day.completed} completed</small>}
                {day.other > 0 && <small className="focus-calendar-marker is-other">{day.other} due</small>}
              </span>}
            </button>
          );
        })}
      </div>
      <div className="focus-calendar-legend" aria-label="Task status colours">
        <span><i className="focus-calendar-legend-dot is-overdue" />Overdue</span>
        <span><i className="focus-calendar-legend-dot is-completed" />Completed</span>
        <span><i className="focus-calendar-legend-dot is-other" />Other due tasks</span>
      </div>
      <p className="focus-calendar-hint">Select a date to see its deadlines. The project and deadline filters apply to this calendar.</p>
    </div>
  );
}
