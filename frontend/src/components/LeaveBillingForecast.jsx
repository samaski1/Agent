import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../services/api';
import './LeaveBillingForecast.css';

const money = paise => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(paise || 0) / 100);
const hours = value => `${Number(value || 0).toFixed(1).replace(/\.0$/, '')} h`;
const shiftMonth = (month, step) => {
  const [year, value] = month.split('-').map(Number);
  return new Date(Date.UTC(year, value - 1 + step, 1)).toISOString().slice(0, 7);
};

export default function LeaveBillingForecast({ workspaceId, projectId, currentUser, month, onMonthChange, onFinancialChange }) {
  const [forecast, setForecast] = useState(null);
  const [leave, setLeave] = useState(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notes, setNotes] = useState({});
  const [holiday, setHoliday] = useState({ date: '', name: '' });
  const load = useCallback(async (active = () => true) => {
    if (!workspaceId || !month) return;
    setLoading(true);
    try {
      const query = `workspaceId=${encodeURIComponent(workspaceId)}&month=${encodeURIComponent(month)}`;
      const [forecastRows, leaveRows] = await Promise.all([api.get(`/leave/forecast?${query}`), api.get(`/leave?${query}`)]);
      if (active()) { setForecast(forecastRows); setLeave(leaveRows); setError(''); }
    } catch (issue) { if (active()) setError(issue.message); }
    finally { if (active()) setLoading(false); }
  }, [workspaceId, month]);
  useEffect(() => { let active = true; void load(() => active); return () => { active = false; }; }, [load]);
  const project = useMemo(() => forecast?.projects.find(item => item.project.id === projectId), [forecast, projectId]);
  const totals = useMemo(() => (project?.people || []).reduce((sum, person) => ({
    leave: sum.leave + person.leaveHours, capacity: sum.capacity + person.availableHours,
    planned: sum.planned + person.forecastHours, actual: sum.actual + person.approvedActualHours,
    actualBilling: sum.actualBilling + Number(person.approvedActualPaise || 0),
    forecast: sum.forecast + Number(person.forecastPaise || 0), cost: sum.cost + Number(person.forecastCostPaise || 0)
  }), { leave: 0, capacity: 0, planned: 0, actual: 0, actualBilling: 0, forecast: 0, cost: 0 }), [project]);
  const decide = async (request, decision) => {
    if (busy) return;
    setBusy(true); setError('');
    try {
      await api.post(`/leave/${request.id}/decision`, { workspaceId, decision, note: notes[request.id] || '' });
      await load();
      onFinancialChange?.();
      setNotes(current => ({ ...current, [request.id]: '' }));
    } catch (issue) { setError(issue.message); }
    finally { setBusy(false); }
  };
  const saveHoliday = async event => {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError('');
    try {
      await api.post('/leave/holidays', { workspaceId, ...holiday });
      setHoliday({ date: '', name: '' });
      await load();
      onFinancialChange?.();
    } catch (issue) { setError(issue.message); }
    finally { setBusy(false); }
  };
  const removeHoliday = async id => {
    if (busy) return;
    setBusy(true); setError('');
    try { await api.delete(`/leave/holidays/${id}?workspaceId=${encodeURIComponent(workspaceId)}`); await load(); onFinancialChange?.(); }
    catch (issue) { setError(issue.message); }
    finally { setBusy(false); }
  };
  const pending = leave?.review?.filter(item => item.status === 'PENDING') || [];
  const calendar = forecast?.calendar || leave?.calendar;
  const monthLabel = new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01T12:00:00Z`));
  const monthEnd = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).toISOString().slice(0, 10);

  return <div className="leave-billing-forecast">
    <div className="leave-billing-head"><div><h3>Monthly capacity & billing</h3><p>Approved time drives actual billing. Confirmed leave and office holidays reduce available workdays.</p></div><div className="leave-billing-month"><button type="button" onClick={() => onMonthChange(shiftMonth(month, -1))} aria-label="Previous month">‹</button><strong>{monthLabel}</strong><button type="button" onClick={() => onMonthChange(shiftMonth(month, 1))} aria-label="Next month">›</button></div></div>
    {error && <p className="leave-billing-error" role="alert">{error}</p>}
    {calendar && <div className="leave-billing-calendar" aria-label="Monthly working days"><div><span>Calendar days</span><strong>{calendar.calendarDays}</strong></div><div><span>Sat & Sun</span><strong>− {calendar.weekendDays}</strong></div><div><span>Office holidays</span><strong>− {calendar.holidayDays}</strong></div><div className="leave-billing-working"><span>Working days</span><strong>{calendar.workingDays}</strong></div></div>}
    {loading && <p className="leave-billing-empty" role="status">Loading monthly availability…</p>}
    {!loading && !project && !error && <p className="leave-billing-empty">Approve a rate card and assign team members to see this project’s forecast.</p>}
    {!loading && project && <>
      <div className="leave-billing-codes"><span>WBS <strong>{project.wbsCode || 'Not set on approved rate card'}</strong></span><span>Cost centre <strong>{project.costCenterCode || 'Not set'}</strong></span></div>
      <div className="leave-billing-metrics"><div><span>Confirmed leave</span><strong>{hours(totals.leave)}</strong><small>Team hours this month</small></div><div><span>Available hours</span><strong>{hours(totals.capacity)}</strong><small>After holidays and leave</small></div><div><span>Approved actual</span><strong>{hours(totals.actual)}</strong><small>{money(totals.actualBilling)} from approved time</small></div><div><span>{project.contractType === 'TIME_MATERIALS' ? 'Potential future billing' : 'Fixed-fee delivery'}</span><strong>{project.contractType === 'TIME_MATERIALS' ? money(totals.forecast) : 'By milestone'}</strong><small>{hours(totals.planned)} planned · {money(totals.cost)} estimated internal cost</small></div></div>
      <div className="leave-billing-table-wrap"><table><thead><tr><th>Person</th><th>Grade</th><th>Office holidays</th><th>Leave</th><th>Available</th><th>Planned</th><th>Approved actual</th>{project.contractType === 'TIME_MATERIALS' && <th>Potential billing</th>}<th>Estimated cost</th></tr></thead><tbody>{project.people.map(person => <tr key={person.userId}><td><strong>{person.name}</strong></td><td>{person.levelName}</td><td>{hours(person.holidayHours)}</td><td>{hours(person.leaveHours)}</td><td>{hours(person.availableHours)}</td><td>{hours(person.forecastHours)}</td><td>{hours(person.approvedActualHours)}</td>{project.contractType === 'TIME_MATERIALS' && <td>{money(person.forecastPaise)}</td>}<td>{money(person.forecastCostPaise)}</td></tr>)}</tbody></table></div>
      <p className="leave-billing-note">Potential billing uses dated remaining task effort capped by daily capacity. It is an estimate, not an invoice or approved revenue.</p>
    </>}
    <section className="leave-billing-holidays"><div><h4>Workspace office holidays</h4><p>Enter only confirmed holidays for this workspace. Office calendars vary by location. Weekends are excluded automatically.</p></div><form onSubmit={saveHoliday}><input type="date" aria-label="Holiday date" required min={`${month}-01`} max={monthEnd} value={holiday.date} onChange={event => setHoliday(value => ({ ...value, date: event.target.value }))} /><input aria-label="Holiday name" required maxLength="100" placeholder="Holiday name" value={holiday.name} onChange={event => setHoliday(value => ({ ...value, name: event.target.value }))} /><button type="submit" disabled={busy}>Add holiday</button></form><div className="leave-billing-holiday-list">{calendar?.holidays?.length ? calendar.holidays.map(item => <div key={item.id}><span><strong>{item.date}</strong> · {item.name}</span><button type="button" disabled={busy} onClick={() => void removeHoliday(item.id)}>Remove</button></div>) : <p>No office holidays entered for this month.</p>}</div></section>
    {['manager', 'leadership'].includes(String(currentUser?.role || '').toLowerCase()) && <div className="leave-billing-review"><h4>Expected leave awaiting my review <span>{pending.length}</span></h4>{pending.length ? pending.map(request => <div className="leave-billing-review-row" key={request.id}><div><strong>{request.userName}</strong><small>{request.startDate} – {request.endDate} · {request.dayPart === 'FULL' ? 'Full day' : 'Half day'}</small></div><input aria-label={`Reason for ${request.userName}`} placeholder="Reason if declining" value={notes[request.id] || ''} onChange={event => setNotes(current => ({ ...current, [request.id]: event.target.value }))} /><button type="button" disabled={busy} onClick={() => void decide(request, 'decline')}>Decline</button><button type="button" disabled={busy} onClick={() => void decide(request, 'confirm')}>Confirm</button></div>) : <p>No leave requests awaiting your decision this month.</p>}</div>}
  </div>;
}
