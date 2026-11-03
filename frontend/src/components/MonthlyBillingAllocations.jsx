import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CalendarDays, Check, CheckCircle2, ChevronRight, Pencil, RefreshCw, Trash2, X } from 'lucide-react';
import { api } from '../services/api';
import { clientRatePaise, toPaise } from '../utils/billingRates';
import './MonthlyBillingAllocations.css';

const money = paise => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(paise || 0) / 100);
const hours = amount => `${Number(amount || 0).toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')} h`;
const days = (amount, daily) => daily ? (Number(amount || 0) / daily).toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1') : '0';
const sum = (items, key) => items.reduce((value, item) => value + Number(item[key] || 0), 0);
const percent = (value, base) => base > 0 ? `${Math.round(Number(value || 0) / base * 100)}%` : '—';

export default function MonthlyBillingAllocations({ projectId, month, currentUser, termsId, levels = [], ratesDirty = false, focusUserId, onOpenRates, onFinancialChange }) {
  const canManage = ['manager', 'leadership'].includes(String(currentUser?.role || '').toLowerCase());
  const [data, setData] = useState(null);
  const [selectedUserId, setSelectedUserId] = useState(null);
  const [draftHours, setDraftHours] = useState({});
  const [targetDays, setTargetDays] = useState('');
  const [note, setNote] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const load = useCallback(async (active = () => true, quiet = false) => {
    if (!projectId || !month) return;
    if (!quiet) setLoading(true);
    try {
      const result = await api.get(`/billing/projects/${encodeURIComponent(projectId)}/allocations?month=${encodeURIComponent(month)}`);
      if (active()) { setData(result); setError(''); }
    } catch (issue) { if (active()) setError(issue.message); }
    finally { if (active() && !quiet) setLoading(false); }
  }, [projectId, month]);
  useEffect(() => {
    let active = true;
    setData(null); setSelectedUserId(null);
    void load(() => active);
    const timer = setInterval(() => { if (document.visibilityState === 'visible') void load(() => active, true); }, 15000);
    return () => { active = false; clearInterval(timer); };
  }, [load, termsId]);
  useEffect(() => { setSelectedUserId(null); }, [focusUserId]);
  const row = data?.people.find(person => person.userId === selectedUserId);
  const selectedRowLevel = levels.find(level => level.userIds.includes(selectedUserId));
  const focusedPerson = data?.people.find(person => person.userId === focusUserId);
  const sameNameAccounts = data?.people.filter(person => person.name === focusedPerson?.name) || [];
  const duplicateHasLeave = sameNameAccounts.some(person => person.userId !== focusUserId && person.confirmedLeaveHours > 0);
  const focusedLevel = levels.find(level => level.userIds.includes(focusUserId));
  const focusedHours = focusedPerson?.allocation ? focusedPerson.effectiveHours : focusedPerson?.freeHours || 0;
  const draftRate = focusedLevel ? clientRatePaise(focusedLevel) : 0;
  const draftCost = focusedLevel ? toPaise(focusedLevel.internalCost) : 0;
  const focusRate = focusedPerson?.allocation?.status === 'CONFIRMED' ? focusedPerson.netRatePaise : draftRate;
  const focusCost = focusedPerson?.allocation?.status === 'CONFIRMED' ? focusedPerson.costRatePaise : draftCost;
  const forecastReady = focusedPerson?.allocation?.status === 'CONFIRMED' || (Number(focusedLevel?.listRate) > 0 && focusedLevel?.internalCost !== '' && focusedLevel?.internalCost != null);
  const monthLabel = /^\d{4}-(0[1-9]|1[0-2])$/.test(month || '')
    ? new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01T00:00:00Z`)) : month;
  const bookingStatus = focusedPerson?.displayStatus === 'NEEDS_REBALANCE' ? 'Needs review' : focusedPerson?.displayStatus?.toLowerCase().replaceAll('_', ' ');
  const otherUnavailableHours = focusedPerson?.days.reduce((value, day) => value + (day.weekend || day.holiday ? 0 : Math.max(0, day.confirmedFraction - day.leaveFraction) * focusedPerson.dailyCapacityHours), 0) || 0;
  const open = person => {
    setSelectedUserId(person.userId);
    const suggested = Object.fromEntries(person.days.filter(day => day.freeHours > 0).map(day => [day.date, Math.floor(day.freeHours * 4) / 4]));
    const initialHours = person.allocation?.dailyHours || suggested;
    setDraftHours({ ...initialHours });
    setTargetDays(days(sum(Object.values(initialHours).map(value => ({ value })), 'value'), person.dailyCapacityHours));
    setNote(person.allocation?.note || '');
    setError(''); setNotice('');
  };
  const fill = requestedDays => {
    if (!row) return;
    let remaining = Math.max(0, Math.round(Number(requestedDays || 0) * row.dailyCapacityHours * 4) / 4);
    const result = {};
    for (const day of row.days) {
      if (remaining <= 0) break;
      const available = Math.floor(day.freeHours * 4) / 4;
      const booked = Math.min(available, remaining);
      if (booked > 0) { result[day.date] = booked; remaining -= booked; }
    }
    setDraftHours(result);
    if (remaining > 0) setError(`Only ${hours(Number(requestedDays || 0) * row.dailyCapacityHours - remaining)} is free this month. Adjust the target or release other bookings.`);
    else setError('');
  };
  const act = async (operation, message) => {
    if (busy) return false;
    setBusy(true); setError(''); setNotice('');
    try {
      await operation();
      await load();
      onFinancialChange?.();
      setNotice(message);
      return true;
    } catch (issue) { setError(issue.message); return false; }
    finally { setBusy(false); }
  };
  const allocationPath = person => `/billing/projects/${encodeURIComponent(projectId)}/allocations/${encodeURIComponent(person.userId)}`;
  const base = row ? allocationPath(row) : '';
  const save = () => act(() => api.put(base, { month, dailyHours: draftHours, note }), 'Monthly allocation saved as a draft.');
  const confirm = () => act(() => api.post(base + '/confirm', { month }), 'Monthly allocation confirmed.');
  const editBooking = async person => {
    if (!window.confirm(`Edit ${person.name}'s ${month} booking? Its booked cost will be removed until you confirm the revised days.`)) return;
    open(person);
    await act(() => api.post(allocationPath(person) + '/reopen', { month }), 'Booking reopened. Edit the dates, then save and confirm it again.');
  };
  const removeBooking = async person => {
    if (!window.confirm(`Remove ${person.name}'s ${month} booking? This releases the project days and removes unapproved booked cost. Approved time stays recorded.`)) return;
    if (await act(() => api.delete(allocationPath(person), { month }), 'Booking removed. Project days and cost have been updated.')) setSelectedUserId(null);
  };
  const clear = () => act(() => api.put(base, { month, dailyHours: {}, note: '' }), 'Draft allocation cleared.');
  const editedHours = sum(Object.values(draftHours).map(value => ({ value })), 'value');
  const selectedRate = row?.netRatePaise || 0;
  const selectedCost = row?.costRatePaise || 0;
  const editable = canManage && !data?.closed && row?.active && row?.allocation?.status !== 'CONFIRMED';

  return <section className="monthly-allocation" aria-label="Monthly billing allocations">
    <div className="monthly-allocation-head"><div><span className="monthly-allocation-eyebrow"><CalendarDays size={13} /> MONTHLY BILLABILITY</span><h3>Working days and costing</h3><p>For the selected person, weekends and workspace holidays are excluded. Approved leave and other project bookings reduce available time.</p></div><button type="button" className="monthly-allocation-refresh" disabled={loading} onClick={() => load()}><RefreshCw size={14} /> Refresh</button></div>
    {error && <p className="monthly-allocation-error" role="alert">{error}</p>}
    {notice && <p className="monthly-allocation-notice" role="status">{notice}</p>}
    {loading && !data && <p className="monthly-allocation-empty" role="status">Loading team capacity and leave…</p>}
    {data && <>
      {!data.terms?.wbsCode && <div className="monthly-allocation-warning"><AlertCircle size={16} /><span>An approved rate card with a WBS code is needed before assigning billing.</span><button type="button" onClick={onOpenRates}>Open rates</button></div>}
      {data.closed && <div className="monthly-allocation-warning"><AlertCircle size={16} /><span>{month} has an approved billing document. Its allocation plan is closed.</span></div>}
      {focusedPerson ? <div className="monthly-allocation-single">
        <div className="monthly-allocation-single-head">
          <div className="monthly-allocation-identity">
            <div className="monthly-allocation-avatar" aria-hidden="true">{(focusedPerson.name || '?').trim().split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('')}</div>
            <div className="monthly-allocation-person"><strong>{focusedPerson.name}</strong><div className="monthly-allocation-person-meta"><span>{focusedLevel?.name || focusedPerson.levelName || 'Choose a designation'}</span>{sameNameAccounts.length > 1 && <span className="monthly-allocation-account">Account {focusedPerson.userId}</span>}<span className="monthly-allocation-wbs"><span>WBS</span><code>{data.terms?.wbsCode || 'Not saved'}</code></span></div></div>
          </div>
          <div className="monthly-allocation-booking-meta"><span className="monthly-allocation-month"><CalendarDays size={13} aria-hidden="true" />{monthLabel}</span><span className={`monthly-allocation-status status-${focusedPerson.displayStatus.toLowerCase()}`}>{focusedPerson.displayStatus === 'CONFIRMED' && <CheckCircle2 size={13} aria-hidden="true" />}{bookingStatus}</span></div>
        </div>
        <div className="monthly-allocation-plan-summary">
          <div className="monthly-allocation-capacity">
            <div className="monthly-allocation-section-head"><div><span>MONTHLY CAPACITY</span><h4>Available this month</h4></div><p>1 billing day = {data.billingHoursPerDay || focusedPerson.dailyCapacityHours} hours · Leave and other bookings deducted</p></div>
            <div className="monthly-allocation-equation">
              <div><span>Working days</span><strong>{focusedPerson.workingDays}<small>days</small></strong><small>Weekends & holidays excluded</small></div>
              <div className="monthly-allocation-deduction"><span>Approved leave</span><strong>{days(focusedPerson.confirmedLeaveHours, focusedPerson.dailyCapacityHours)}<small>days</small></strong><small>Full & half days</small></div>
              <div className="monthly-allocation-deduction"><span>Other projects</span><strong>{days(focusedPerson.otherBookedHours, focusedPerson.dailyCapacityHours)}<small>days</small></strong><small>Already booked</small></div>
              <div className="monthly-allocation-result"><span>Free to book</span><strong>{days(focusedPerson.freeHours, focusedPerson.dailyCapacityHours)}<small>days</small></strong><small>Available for this project</small></div>
            </div>
          </div>
          <div className="monthly-allocation-forecast">
            <div className="monthly-allocation-section-head"><div><span>PROJECT ALLOCATION</span><h4>This project</h4></div><p>{focusedPerson.allocation?.status === 'CONFIRMED' ? 'Confirmed booking' : 'Monthly forecast'}</p></div>
            <div className="monthly-allocation-forecast-values">
              <div className="monthly-allocation-project-days"><span>Project days</span><strong>{days(focusedHours, focusedPerson.dailyCapacityHours)}<small>days</small></strong><small>{focusedPerson.allocation ? `${hours(focusedPerson.plannedHours)} saved` : 'Suggested booking'}</small></div>
              <div><span>{focusedPerson.allocation?.status === 'CONFIRMED' ? 'Booked internal cost' : 'Internal cost forecast'}</span><strong>{forecastReady ? money(focusedHours * focusCost) : 'Set rates'}</strong><small>{hours(focusedHours)} × internal cost / h</small></div>
              <div><span>{data.terms?.contractType === 'FIXED_FEE' ? 'Client billing' : 'Client billing forecast'}</span><strong>{data.terms?.contractType === 'FIXED_FEE' ? 'By milestone' : forecastReady ? money(focusedHours * focusRate) : 'Set rates'}</strong><small>{data.terms?.contractType === 'FIXED_FEE' ? 'Tracked separately' : `${hours(focusedHours)} × ${focusedPerson.allocation?.status === 'CONFIRMED' ? 'saved client rate' : 'client rate'} / h`}</small></div>
            </div>
          </div>
        </div>
        {focusedPerson.confirmedLeaveHours === 0 && duplicateHasLeave && <p className="monthly-allocation-inline-note urgent">Another account named {focusedPerson.name} has approved leave this month. Check the account ID in the person selector before assigning project days.</p>}
        {focusedPerson.pendingLeaveHours > 0 && <p className="monthly-allocation-inline-note">{days(focusedPerson.pendingLeaveHours, focusedPerson.dailyCapacityHours)} day(s) of planned leave await approval. They appear here but are deducted only after approval.</p>}
        {otherUnavailableHours > 0 && <p className="monthly-allocation-inline-note">An additional {days(otherUnavailableHours, focusedPerson.dailyCapacityHours)} day(s) marked unavailable in the member profile are also excluded from free days.</p>}
        {focusedPerson.dailyCapacityHours <= 0 && <p className="monthly-allocation-inline-note urgent">Set this person's weekly capacity before assigning project days.</p>}
        {focusedPerson.displayStatus === 'NEEDS_REBALANCE' && <p className="monthly-allocation-inline-note urgent">Leave or another booking changed. Effective project days and forecast have been reduced; review the saved plan.</p>}
        {focusedPerson.rateCardChanged && <p className="monthly-allocation-inline-note">This booking keeps its saved rate until you reopen and save it with the new rate card.</p>}
        <div className="monthly-allocation-single-foot"><span><AlertCircle size={14} aria-hidden="true" />{focusedPerson.allocation?.status === 'CONFIRMED' ? 'Confirmed booking cost is in project expenditure. Approved time replaces booked hours.' : 'Confirm this plan to include its cost in project expenditure.'}</span><div className="monthly-allocation-actions">{canManage && !data.closed && focusedPerson.allocation?.status === 'CONFIRMED' && <><button type="button" className="monthly-allocation-secondary" disabled={busy} onClick={() => editBooking(focusedPerson)}><Pencil size={14} /> Edit booking</button><button type="button" className="monthly-allocation-danger" disabled={busy} onClick={() => removeBooking(focusedPerson)}><Trash2 size={14} /> Remove booking</button></>}<button type="button" className="monthly-allocation-open" onClick={() => open(focusedPerson)}>{focusedPerson.allocation ? 'View booked dates' : 'Assign project days'} <ChevronRight size={15} /></button></div></div>
      </div> : <p className="monthly-allocation-empty">Select an active team member above to see their monthly leave and costing.</p>}
    </>}
    {row && <div className="monthly-allocation-overlay" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setSelectedUserId(null); }}><div className="monthly-allocation-drawer" role="dialog" aria-modal="true" aria-label={`Allocation for ${row.name}`}><div className="monthly-allocation-drawer-head"><div><span>{month} · {data.project.code}</span><h3>{row.name}</h3><p>{selectedRowLevel?.name || row.levelName || 'Choose a designation'} · WBS {data.terms?.wbsCode || 'missing'}</p></div><button type="button" aria-label="Close allocation" onClick={() => setSelectedUserId(null)}><X size={18} /></button></div>
      <div className="monthly-allocation-drawer-body"><div className="monthly-allocation-person-metrics"><span><strong>{row.workingDays}</strong> workdays</span><span><strong>{days(row.confirmedLeaveHours, row.dailyCapacityHours)}</strong> leave days</span><span><strong>{days(row.freeHours, row.dailyCapacityHours)}</strong> free days</span></div>
        <p className="monthly-allocation-share">Proposed for this project: <strong>{days(editedHours, row.dailyCapacityHours)} of {days(row.freeHours, row.dailyCapacityHours)} free days</strong> · {percent(editedHours, row.freeHours)} of free capacity{row.allocation && <> · Current effective booking: {days(row.effectiveHours, row.dailyCapacityHours)} d</>}</p>
        {row.dailyCapacityHours <= 0 && <p className="monthly-allocation-warning"><AlertCircle size={14} /> Set this member’s weekly capacity before booking time.</p>}
        {row.pendingLeaveHours > 0 && <p className="monthly-allocation-warning"><AlertCircle size={14} /> {days(row.pendingLeaveHours, row.dailyCapacityHours)} day(s) of leave are pending. They are shown for planning and are not deducted until confirmed.</p>}
        {row.displayStatus === 'NEEDS_REBALANCE' && <p className="monthly-allocation-warning"><AlertCircle size={14} /> This plan overlaps changed leave or another booking on {row.conflicts.join(', ')}. Reopen and rebalance it.</p>}
        {row.rateCardChanged && <p className="monthly-allocation-warning"><AlertCircle size={14} /> The rate card changed since this plan was saved. Reopen and save it to use current rates.</p>}
        {!row.active || !row.levelName || !data.terms?.wbsCode || ratesDirty ? <div className="monthly-allocation-warning"><AlertCircle size={14} /><span>{!row.active ? 'This member is inactive in the workspace.' : ratesDirty ? 'Save rates and designations before booking this month.' : !row.levelName ? 'Assign a designation first.' : 'Add an approved WBS code first.'}</span><button type="button" onClick={() => { setSelectedUserId(null); onOpenRates(); }}>Open rates</button></div> : null}
        <div className="monthly-allocation-target"><label>Target project days<input type="number" min="0" step="0.25" value={targetDays} disabled={!editable} onChange={event => setTargetDays(event.target.value)} /></label><button type="button" disabled={!editable} onClick={() => fill(targetDays)}>Fill target</button><button type="button" disabled={!editable} onClick={() => { const free = row.days.reduce((value, day) => value + day.freeHours, 0); setTargetDays(row.dailyCapacityHours ? String(Math.round(free / row.dailyCapacityHours * 100) / 100) : '0'); setDraftHours(Object.fromEntries(row.days.filter(day => day.freeHours > 0).map(day => [day.date, Math.floor(day.freeHours * 4) / 4]))); setError(''); }}>Use all free time</button></div>
        <div className="monthly-allocation-days"><div className="monthly-allocation-days-head"><strong>Date-level bookings</strong><span>{hours(editedHours)} selected</span></div>{row.days.filter(day => !day.weekend).map(day => <label key={day.date} className={day.holiday || !day.freeHours ? 'unavailable' : ''}><span><strong>{day.date}</strong><small>{day.holiday ? day.holiday : day.confirmedFraction ? 'Confirmed leave' : day.pendingFraction ? 'Pending leave' : day.otherBookedHours ? `${hours(day.otherBookedHours)} on other projects` : 'Available'}</small></span><span>{hours(day.freeHours)} free</span><input type="number" min="0" max={day.freeHours} step="0.25" aria-label={`Project hours for ${day.date}`} value={draftHours[day.date] || ''} disabled={!editable || day.freeHours === 0} onChange={event => setDraftHours(current => ({ ...current, [day.date]: event.target.value }))} /></label>)}</div>
        <label className="monthly-allocation-note">Planning note<textarea maxLength="500" rows="2" value={note} disabled={!editable} onChange={event => setNote(event.target.value)} placeholder="Optional delivery context" /></label>
        <div className="monthly-allocation-preview"><div><span>Planned</span><strong>{hours(editedHours)}</strong></div><div><span>{data.terms?.contractType === 'FIXED_FEE' ? 'Milestone billing' : 'Potential billing'}</span><strong>{data.terms?.contractType === 'FIXED_FEE' ? 'By milestone' : money(editedHours * selectedRate)}</strong></div><div><span>Estimated cost</span><strong>{money(editedHours * selectedCost)}</strong></div></div>
        <p className="monthly-allocation-footnote">Confirming this plan adds its cost to project expenditure. Approved time replaces matching booked hours; invoices remain separate.</p>
      </div><div className="monthly-allocation-drawer-foot">{canManage && !data.closed && row.allocation?.status === 'CONFIRMED' && <><button type="button" disabled={busy} onClick={() => editBooking(row)}><Pencil size={14} /> Edit booking</button><button type="button" className="danger" disabled={busy} onClick={() => removeBooking(row)}><Trash2 size={14} /> Remove booking</button></>}{editable && <>{row.allocation && <button type="button" disabled={busy} onClick={clear}>Clear draft</button>}<button type="button" disabled={busy || ratesDirty || !row.levelName || !data.terms?.wbsCode} onClick={save}>Save draft</button>{row.allocation?.status === 'DRAFT' && <button type="button" className="primary" disabled={busy || ratesDirty || row.displayStatus === 'NEEDS_REBALANCE' || row.rateCardChanged} onClick={confirm}><Check size={14} /> Confirm plan</button>}</>}</div></div></div>}
  </section>;
}
