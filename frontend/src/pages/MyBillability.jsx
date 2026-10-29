import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, CalendarDays, ChevronDown, RefreshCw } from 'lucide-react';
import { api } from '../services/api';

const days = (hours, dailyHours) => dailyHours > 0
  ? `${Number((Number(hours || 0) / dailyHours).toFixed(2))} d`
  : `${Number(hours || 0)} h`;
const dateLabel = date => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

function BookedDates({ project, open }) {
  return <details className="my-billability-dates" open={open}>
    <summary><span className="my-billability-dates-title"><CalendarDays size={16} /> Booked days <span className="my-billability-count">{project.days.length}</span></span><span className="my-billability-dates-action">{project.plannedHours} h planned <ChevronDown size={16} /></span></summary>
    <div className="my-billability-dates-body">
      <div className="my-billability-dates-context"><span>Project WBS</span><code>{project.wbsCode || 'Not set'}</code></div>
      <div className="my-billability-date-grid">{project.days.map(day => {
        const changed = day.effectiveHours < day.plannedHours;
        const note = [day.holiday, day.approvedLeaveHours ? `${day.approvedLeaveHours} h approved leave` : '', day.otherBookedHours ? `${day.otherBookedHours} h on another project` : '', day.pendingLeaveHours ? `${day.pendingLeaveHours} h pending leave` : ''].filter(Boolean).join(' · ');
        return <div className={`my-billability-date-tile${changed ? ' is-reduced' : ''}`} key={day.date}>
          <span>{dateLabel(day.date)}</span><strong>{day.plannedHours} h</strong>
          {changed ? <small>{day.effectiveHours} h effective{note ? ` · ${note}` : ''}</small> : note ? <small>{note}</small> : <small>Confirmed</small>}
        </div>;
      })}</div>
    </div>
  </details>;
}

export default function MyBillability({ workspaceId, today }) {
  const [params, setParams] = useSearchParams();
  const requestedMonth = params.get('month');
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(requestedMonth || '') ? requestedMonth : today.slice(0, 7);
  const focusedProject = params.get('projectId');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const requestId = useRef(0);
  const load = useCallback(async () => {
    const currentRequest = ++requestId.current;
    if (!workspaceId || !month) { setResult(null); setLoading(false); return; }
    setLoading(true);
    setError('');
    try {
      const query = new URLSearchParams({ workspaceId, month });
      const response = await api.get(`/billing/my-allocations?${query.toString()}`);
      if (currentRequest === requestId.current) setResult(response);
    } catch (cause) { if (currentRequest === requestId.current) { setResult(null); setError(cause.message); } }
    finally { if (currentRequest === requestId.current) setLoading(false); }
  }, [workspaceId, month]);
  useEffect(() => { const tracker = requestId; void load(); return () => { tracker.current++; }; }, [load]);
  useEffect(() => {
    let timer;
    const onRevision = event => {
      const resources = event.detail?.resources;
      if (resources && !resources.some(resource => ['*', 'billing', 'leave', 'holidays', 'workspaces'].includes(resource))) return;
      clearTimeout(timer);
      timer = setTimeout(() => void load(), 250);
    };
    window.addEventListener('pmo-data-revision', onRevision);
    return () => { clearTimeout(timer); window.removeEventListener('pmo-data-revision', onRevision); };
  }, [load]);

  return <section className="my-billability" aria-labelledby="my-billability-title">
    <div className="my-billability-head">
      <div><p className="expense-eyebrow"><CalendarDays size={14} /> MY PROJECT PLAN</p><h2 id="my-billability-title">Assigned billability</h2><p>Confirmed project days for your selected month. These are planned days, not approved timesheet hours.{result?.billingHoursPerDay && <> A billing day is {result.billingHoursPerDay} hours.</>}</p></div>
      <div className="my-billability-controls"><label>Month<input type="month" value={month} onChange={event => setParams(previous => { const next = new URLSearchParams(previous); next.set('month', event.target.value); next.delete('projectId'); return next; })} /></label><button className="btn" onClick={() => void load()} aria-label="Refresh billability" title="Refresh billability"><RefreshCw size={16} /></button></div>
    </div>
    {error && <div className="expense-alert expense-error" role="alert">{error} <button className="btn" onClick={() => void load()}>Retry</button></div>}
    {loading && <p className="my-billability-muted" role="status">Loading confirmed assignments…</p>}
    {!loading && !error && !result?.projects?.length && <div className="my-billability-empty">No confirmed project days for this month. A revised plan appears here after your manager confirms it.</div>}
    {!loading && !error && !!result?.projects?.length && <div className="my-billability-list">{result.projects.map(project => <article key={project.projectId} className={`my-billability-card${focusedProject === project.projectId ? ' is-focused' : ''}`}>
      <div className="my-billability-card-head"><div><small>{project.projectCode} · {project.designationCode} · {project.designationName}</small><h3>{project.projectName}</h3><span className="my-billability-wbs"><span>Project WBS</span><code>{project.wbsCode || 'Not set'}</code></span></div><span className={`my-billability-badge${project.status === 'NEEDS_REVIEW' ? ' needs-review' : ''}`}>{project.status === 'NEEDS_REVIEW' ? 'Needs review' : 'Confirmed'}</span></div>
      <div className="my-billability-metrics">
        <div><span>Working days</span><strong>{project.workingDays} d</strong></div>
        <div><span>Approved leave</span><strong>{days(project.approvedLeaveHours, project.dailyCapacityHours)}</strong></div>
        <div><span>Holidays</span><strong>{project.holidayDays} d</strong></div>
        <div><span>Other bookings</span><strong>{days(project.otherBookedHours, project.dailyCapacityHours)}</strong></div>
        <div className="my-billability-metric-key"><span>Confirmed project days</span><strong>{days(project.plannedHours, project.dailyCapacityHours)}</strong></div>
        <div className="my-billability-metric-key"><span>Effective days now</span><strong>{days(project.effectiveHours, project.dailyCapacityHours)}</strong></div>
      </div>
      {project.pendingLeaveHours > 0 && <p className="my-billability-note"><AlertTriangle size={15} /> {days(project.pendingLeaveHours, project.dailyCapacityHours)} of pending leave is shown for review and has not been deducted.</p>}
      {project.status === 'NEEDS_REVIEW' && <p className="my-billability-note is-alert"><AlertTriangle size={15} /> Your confirmed booking was {days(project.plannedHours, project.dailyCapacityHours)}. Current leave, holidays or other bookings reduce it to {days(project.effectiveHours, project.dailyCapacityHours)}. Your manager needs to review the plan.</p>}
      <BookedDates project={project} open={focusedProject === project.projectId} />
    </article>)}</div>}
  </section>;
}
