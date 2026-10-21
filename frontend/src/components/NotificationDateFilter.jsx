import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { DATE_FILTERS, dateKey } from '../utils/notificationDates';
import { displayFilterDate, monthGrid, setRangeBound, shiftDayKey, shiftMonthKey } from '../utils/notificationCalendar';

const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

function placePopover(rect, height) {
  const width = Math.min(312, window.innerWidth - 20);
  const fitHeight = Math.min(height, window.innerHeight - 20);
  const below = rect.bottom + 8;
  return {
    left: Math.min(Math.max(10, rect.right - width), window.innerWidth - width - 10),
    top: below + fitHeight > window.innerHeight && rect.top > fitHeight + 8 ? rect.top - fitHeight - 8 : Math.min(below, window.innerHeight - fitHeight - 10)
  };
}

export default function NotificationDateFilter({ value, onChange, range, onRangeChange, compact = false, timezone = 'Asia/Kolkata' }) {
  const rootRef = useRef(null);
  const panelRef = useRef(null);
  const filterRef = useRef(null);
  const fromRef = useRef(null);
  const toRef = useRef(null);
  const [openPanel, setOpenPanel] = useState(null);
  const [month, setMonth] = useState('');
  const [focusDate, setFocusDate] = useState(null);
  const [position, setPosition] = useState({ left: 0, top: 0 });
  const today = dateKey(new Date(), timezone) || new Date().toISOString().slice(0, 10);
  const label = DATE_FILTERS.find(([key]) => key === value)?.[1] || 'All dates';

  const open = (panel, anchor) => {
    if (openPanel === panel) return setOpenPanel(null);
    const selected = range[panel] || today;
    setMonth(selected.slice(0, 7));
    setFocusDate(panel === 'filters' ? null : selected);
    setPosition(placePopover(anchor.getBoundingClientRect(), panel === 'filters' ? 250 : 390));
    setOpenPanel(panel);
  };

  useEffect(() => {
    if (!openPanel) return undefined;
    const anchor = () => ({ filters: filterRef, from: fromRef, to: toRef })[openPanel]?.current;
    const reposition = () => {
      const rect = anchor()?.getBoundingClientRect();
      if (rect) setPosition(placePopover(rect, panelRef.current?.offsetHeight || 390));
    };
    const outside = event => {
      if (!rootRef.current?.contains(event.target) && !panelRef.current?.contains(event.target)) setOpenPanel(null);
    };
    const escape = event => {
      if (event.key === 'Escape') { event.stopPropagation(); setOpenPanel(null); anchor()?.focus(); }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape, true);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape, true);
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
    };
  }, [openPanel]);

  useEffect(() => {
    if (!openPanel) return;
    if (openPanel === 'filters') panelRef.current?.querySelector('[aria-pressed="true"]')?.focus();
    else if (focusDate) panelRef.current?.querySelector(`[data-date="${focusDate}"]`)?.focus();
  }, [focusDate, month, openPanel]);

  const chooseDate = selected => {
    onRangeChange(setRangeBound(range, openPanel, selected));
    setOpenPanel(null);
    (openPanel === 'from' ? fromRef : toRef).current?.focus();
  };
  const handleDayKey = (event, selected) => {
    const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    if (!offset) return;
    event.preventDefault();
    const next = shiftDayKey(selected, offset);
    setMonth(next.slice(0, 7));
    setFocusDate(next);
  };

  const panel = openPanel === 'filters' ? (
    <div className="notification-picker-menu" role="dialog" aria-label="Filter notifications by date">
      <div className="notification-picker-eyebrow">DATE FILTER</div>
      {DATE_FILTERS.map(([key, option]) => <button key={key} type="button" aria-pressed={value === key}
        className={value === key ? 'is-selected' : ''} onClick={() => { onChange(key); setOpenPanel(null); filterRef.current?.focus(); }}>
        <span>{option}</span>{value === key && <Check size={15} aria-hidden="true" />}
      </button>)}
    </div>
  ) : openPanel ? (
    <div className="notification-picker-calendar" role="dialog" aria-label={`Choose ${openPanel} date`}>
      <div className="notification-picker-heading"><div><span className="notification-picker-eyebrow">CUSTOM RANGE</span><strong>{openPanel === 'from' ? 'Start date' : 'End date'}</strong></div><button type="button" aria-label="Close calendar" onClick={() => { setOpenPanel(null); (openPanel === 'from' ? fromRef : toRef).current?.focus(); }}><X size={16} /></button></div>
      <div className="notification-picker-month"><strong>{new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01T12:00:00Z`))}</strong><div><button type="button" aria-label="Previous month" onClick={() => setMonth(shiftMonthKey(month, -1))}><ChevronLeft size={17} /></button><button type="button" aria-label="Next month" onClick={() => setMonth(shiftMonthKey(month, 1))}><ChevronRight size={17} /></button></div></div>
      <div className="notification-picker-grid" role="group" aria-label={month}>
        {WEEKDAYS.map(day => <span className="notification-picker-weekday" key={day}>{day}</span>)}
        {monthGrid(month).map((day, index) => day ? <button key={day} type="button" data-date={day}
          className={`${day === range[openPanel] ? 'is-selected ' : ''}${day === today ? 'is-today' : ''}`}
          aria-label={displayFilterDate(day)} aria-pressed={day === range[openPanel]}
          onKeyDown={event => handleDayKey(event, day)} onClick={() => chooseDate(day)}>{Number(day.slice(8))}</button>
          : <span key={`blank-${index}`} aria-hidden="true" />)}
      </div>
      <div className="notification-picker-footer"><button type="button" onClick={() => chooseDate('')}>Clear {openPanel === 'from' ? 'start' : 'end'}</button><button type="button" className="is-today-action" onClick={() => chooseDate(today)}>Today</button></div>
    </div>
  ) : null;

  return <div ref={rootRef} className={`notification-date-filter${compact ? ' notification-date-filter-compact' : ''}`}>
    <button ref={filterRef} type="button" className="notification-date-select" aria-label={`Filter notifications by date: ${label}`} aria-expanded={openPanel === 'filters'} aria-haspopup="dialog" onClick={event => open('filters', event.currentTarget)}><CalendarDays size={15} aria-hidden="true" /><span>{label}</span><ChevronDown size={14} aria-hidden="true" /></button>
    {value === 'custom' && <div className="notification-date-range">
      {['from', 'to'].map(bound => <div className="notification-date-bound" key={bound}><span>{bound === 'from' ? 'From' : 'To'}</span><button ref={bound === 'from' ? fromRef : toRef} type="button" aria-label={`Notifications ${bound} date: ${displayFilterDate(range[bound])}`} aria-expanded={openPanel === bound} aria-haspopup="dialog" onClick={event => open(bound, event.currentTarget)}><span className={range[bound] ? '' : 'is-placeholder'}>{displayFilterDate(range[bound])}</span><CalendarDays size={15} aria-hidden="true" /></button></div>)}
    </div>}
    {openPanel && createPortal(<div ref={panelRef} className="notification-picker-popover" style={{ left: position.left, top: position.top }}>{panel}</div>, document.body)}
  </div>;
}
