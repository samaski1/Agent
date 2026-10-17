import { ChevronLeft, ChevronRight } from 'lucide-react';
import { monthDays, shiftMonth, taskDeadline } from './focusTaskDates';

export default function FocusDeadlineCalendar({ tasks, month, onMonthChange, selectedDate, onDateChange, today }) {
  const counts = tasks.reduce((result, task) => {
    const due = taskDeadline(task);
    if (due) result[due] = (result[due] || 0) + 1;
    return result;
  }, {});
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
        {monthDays(month).map((date, index) => date ? (
          <button
            type="button"
            key={date}
            aria-label={`${date}: ${counts[date] || 0} deadlines`}
            aria-pressed={selectedDate === date}
            className={`focus-calendar-day${date === today ? ' is-today' : ''}${selectedDate === date ? ' is-selected' : ''}`}
            onClick={() => onDateChange(selectedDate === date ? null : date)}
          >
            <span>{Number(date.slice(-2))}</span>
            {counts[date] > 0 && <small>{counts[date]} {counts[date] === 1 ? 'task' : 'tasks'}</small>}
          </button>
        ) : <span key={`empty-${index}`} className="focus-calendar-empty" />)}
      </div>
      <p className="focus-calendar-hint">Select a date to see its deadlines. The project and deadline filters apply to this calendar.</p>
    </div>
  );
}
