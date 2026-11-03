import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { api } from '../services/api';
import { Banknote, Check, ChevronDown, Clock3, FileCheck2, LayoutDashboard, Plus, RefreshCw, ReceiptText, ShieldCheck, UsersRound, Wallet } from 'lucide-react';
import { toPaise as paise, clientRatePaise, updateRateLevel } from '../utils/billingRates';
import LeaveBillingForecast from './LeaveBillingForecast';
import MonthlyBillingAllocations from './MonthlyBillingAllocations';
import './BillingWorkspace.css';

const money = value => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(value || 0) / 100);
const summaryMoney = value => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(Number(value || 0) / 100);
const rupees = value => (Number(value || 0) / 100).toFixed(2);
const consultingDesignations = ['Analyst', 'Consultant', 'Senior Consultant', 'Manager', 'Senior Manager', 'Associate Director', 'Director'];
const newLevel = (code, name = `Level ${code}`) => ({ code, name, listRate: '', discountPct: '0', internalCost: '', userIds: [] });
const emptyForm = () => ({ contractType: 'TIME_MATERIALS', contractValue: '', wbsCode: '', costCenterCode: '', levels: consultingDesignations.map((name, index) => newLevel('ABCDEFGHIJKLMNOPQRSTUVWXYZ'[index], name)) });
const editableForm = terms => terms ? ({ contractType: terms.contractType, contractValue: rupees(terms.contractValuePaise), wbsCode: terms.wbsCode || '', costCenterCode: terms.costCenterCode || '',
  levels: [...terms.levels.map(level => ({ code: level.code, name: level.name, userIds: level.userIds, listRate: rupees(level.listRatePaise), discountPct: String(level.discountBps / 100), internalCost: level.costRatePaise == null ? '' : rupees(level.costRatePaise) })),
    ...consultingDesignations.map((name, index) => newLevel('ABCDEFGHIJKLMNOPQRSTUVWXYZ'[index], name)).filter(level => !terms.levels.some(saved => saved.code === level.code))] }) : emptyForm();
const resolveTab = requested => ['overview', 'team', 'expenditure', 'billing'].includes(requested) ? requested : ({ rates: 'team', plan: 'team', allocations: 'team', leave: 'team', time: 'expenditure', documents: 'billing' }[requested] || 'overview');

export default function BillingWorkspace({ projects, currentUser, onFinancialChange }) {
  const location = useLocation();
  const [, setSearchParams] = useSearchParams();
  const setUrl = patch => setSearchParams(current => { const next = new URLSearchParams(current); Object.entries(patch).forEach(([key, value]) => value ? next.set(key, value) : next.delete(key)); return next; });
  const manager = String(currentUser?.role || '').toLowerCase() === 'manager';
  const canEditRates = ['manager', 'leadership'].includes(String(currentUser?.role || '').toLowerCase());
  const allowed = useMemo(() => manager ? projects.filter(project => project.managerId === currentUser.id) : projects, [projects, manager, currentUser?.id]);
  const [projectId, setProjectId] = useState(() => {
    const requested = new URLSearchParams(location.search).get('projectId');
    return requested || allowed[0]?.id || '';
  });
  const [data, setData] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const loadedFormRef = useRef({ projectId: null, snapshot: null });
  const loadedScopeRef = useRef('');
  const [teamUserId, setTeamUserId] = useState('');
  const [tab, setTab] = useState(() => {
    const requested = new URLSearchParams(location.search).get('billingTab');
    return resolveTab(requested);
  });
  const [billingMonth, setBillingMonth] = useState(() => {
    const requested = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('month') : null;
    return /^\d{4}-(0[1-9]|1[0-2])$/.test(requested || '') ? requested : new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' }).slice(0, 7);
  });
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [milestoneId, setMilestoneId] = useState('');
  const [milestoneAmount, setMilestoneAmount] = useState('');
  const [noteById, setNoteById] = useState({});
  const [grossById, setGrossById] = useState({});
  const [paymentById, setPaymentById] = useState({});
  const [paymentDateById, setPaymentDateById] = useState({});
  const [ledgerSearch, setLedgerSearch] = useState('');
  const [extra, setExtra] = useState({ spendDate: new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' }), category: '', description: '', amount: '', reference: '', evidence: '' });

  useEffect(() => {
    if (!allowed.some(project => project.id === projectId)) setProjectId(allowed[0]?.id || '');
  }, [allowed, projectId]);
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const requestedProject = params.get('projectId');
    const requestedTab = params.get('billingTab');
    const requestedMonth = params.get('month');
    if (requestedProject && allowed.some(project => project.id === requestedProject)) setProjectId(requestedProject);
    if (requestedTab) setTab(resolveTab(requestedTab));
    if (/^\d{4}-(0[1-9]|1[0-2])$/.test(requestedMonth || '')) setBillingMonth(requestedMonth);
  }, [location.search, allowed]);
  const load = useCallback(async (id, active, replaceForm = false) => {
    if (!id) { setData(null); return; }
    const scope = `${id}:${billingMonth}`;
    setLoading(loadedScopeRef.current !== scope); setError('');
    try {
      const result = await api.get(`/billing/projects/${encodeURIComponent(id)}?month=${encodeURIComponent(billingMonth)}`);
      if (active()) {
        loadedScopeRef.current = scope;
        setData(result);
        const nextForm = editableForm(result.pendingTerms || result.terms);
        const previous = loadedFormRef.current;
        loadedFormRef.current = { projectId: id, snapshot: nextForm };
        setForm(current => previous.projectId === id && previous.snapshot && !replaceForm && JSON.stringify(current) !== JSON.stringify(previous.snapshot)
          ? current : nextForm);
      }
    } catch (err) { if (active()) setError(err.status === 404 ? 'Billing needs the updated backend. Restart the PMO server on its configured port, then refresh this page.' : err.message); }
    finally { if (active()) setLoading(false); }
  }, [billingMonth]);
  useEffect(() => { let active = true; load(projectId, () => active); return () => { active = false; }; }, [projectId, load]);
  const act = async (request, message, replaceForm = false) => {
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try {
      await request();
      await load(projectId, () => true, replaceForm);
      onFinancialChange?.();
      setNotice(message);
      return true;
    } catch (err) { setError(err.message); return false; }
    finally { setBusy(false); }
  };
  const endpoint = `/billing/projects/${encodeURIComponent(projectId)}`;
  const updateLevel = (index, key, value) => setForm(current => ({ ...current, levels: current.levels.map((level, at) => at === index ? updateRateLevel(level, key, value) : level) }));
  const assign = (userId, code) => setForm(current => ({ ...current, levels: current.levels.map(level => ({ ...level, userIds: code === level.code ? [...level.userIds.filter(id => id !== userId), userId] : level.userIds.filter(id => id !== userId) })) }));
  const memberLabel = member => !member ? 'Unknown member' : data.members.some(other => other.id !== member.id && other.name === member.name)
    ? `${member.name} · ${String(member.id).slice(0, 8)}` : member.name;
  const submitTerms = () => {
    const levels = form.levels.filter(level => level.userIds.length).map(level => ({ code: String(level.code).trim().toUpperCase(), name: String(level.name).trim(), userIds: level.userIds,
      listRatePaise: paise(level.listRate), costRatePaise: paise(level.internalCost), discountBps: Math.round(Number(level.discountPct) * 100) }));
    act(() => api.post(`${endpoint}/terms`, { contractType: form.contractType, contractValuePaise: paise(form.contractValue), wbsCode: form.wbsCode, costCenterCode: form.costCenterCode, levels }), 'Rate card saved and ready to use.', true);
  };
  const approveHours = id => act(() => api.post(`${endpoint}/time/${id}/approve`, {}), 'Hours approved at the current rate.');
  const reopenHours = id => act(() => api.post(`${endpoint}/time/${id}/reopen`, {}), 'Hours reopened for correction.');
  const draftBill = () => act(() => api.post(`${endpoint}/documents`, data.terms.contractType === 'FIXED_FEE'
    ? { month: billingMonth, milestoneId, amountPaise: paise(milestoneAmount) } : { month: billingMonth }), `Billing draft for ${billingMonth} created.`);
  const finalize = async doc => { if (await act(() => api.post(`${endpoint}/documents/${doc.id}/finalize`, { invoiceReference: noteById[doc.id] || '', externalInvoiceTotalPaise: paise(grossById[doc.id]) }), 'External invoice recorded.')) { setNoteById(current => ({ ...current, [doc.id]: '' })); setGrossById(current => ({ ...current, [doc.id]: '' })); } };
  const addPayment = async doc => { if (await act(() => api.post(`${endpoint}/documents/${doc.id}/payments`, { reference: noteById[doc.id] || '', amountPaise: paise(paymentById[doc.id]), paidDate: paymentDateById[doc.id] || new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' }) }), 'Payment recorded.')) { setNoteById(current => ({ ...current, [doc.id]: '' })); setPaymentById(current => ({ ...current, [doc.id]: '' })); } };
  const addExtra = async () => { if (await act(() => api.post(`${endpoint}/expenditure`, { ...extra, amountPaise: paise(extra.amount) }), 'Expenditure posted to the ledger.')) setExtra(current => ({ ...current, category: '', description: '', amount: '', reference: '', evidence: '' })); };
  const reverseExtra = row => { const reason = window.prompt('Reason for reversing this expenditure'); if (reason) act(() => api.post(`${endpoint}/expenditure/${row.id}/reverse`, { reason }), 'Expenditure reversed.'); };
  const reversePayment = payment => { const reason = window.prompt('Reason for reversing this payment'); if (reason) act(() => api.post(`${endpoint}/payments/${payment.id}/reverse`, { reason }), 'Payment reversed.'); };
  const ledgerRows = (data?.ledger || []).filter(row => `${row.description} ${row.category || ''} ${row.reference || ''} ${row.source}`.toLowerCase().includes(ledgerSearch.toLowerCase()));
  const monthTrend = Object.entries((data?.ledger || []).filter(row => !row.reversed && row.date?.slice(0, 7) <= billingMonth).reduce((totals, row) => { const key = row.date?.slice(0, 7); if (key) totals[key] = (totals[key] || 0) + Number(row.amountPaise || 0); return totals; }, {})).sort(([a], [b]) => a.localeCompare(b)).slice(-6);
  const trendMax = Math.max(1, ...monthTrend.map(([, amount]) => amount));
  const monthLabel = /^\d{4}-(0[1-9]|1[0-2])$/.test(billingMonth)
    ? new Intl.DateTimeFormat('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${billingMonth}-01T00:00:00Z`))
    : billingMonth;
  const costSources = [
    { label: 'Confirmed booked labor', detail: 'Booked hours awaiting time approval', value: data?.financial?.cumulative?.bookedLaborPaise, Icon: Clock3 },
    { label: 'Approved labor', detail: 'Approved timesheet cost', value: data?.financial?.cumulative?.laborPaise, Icon: FileCheck2 },
    { label: 'Approved claims', detail: 'Approved employee expenses', value: data?.financial?.cumulative?.claimsPaise, Icon: ReceiptText },
    { label: 'Extra expenditure', detail: 'Posted project costs', value: data?.financial?.cumulative?.extraPaise, Icon: Wallet }
  ];
  const collectedFor = doc => (data?.payments || []).filter(payment => payment.documentId === doc.id && !payment.reversedAt).reduce((sum, payment) => sum + Number(payment.amountPaise), 0);
  const configuredLevels = form.levels.filter(level => level.userIds.length);
  const incompleteRates = configuredLevels.filter(level => !Number.isFinite(Number(level.listRate)) || Number(level.listRate) <= 0 || !Number.isFinite(Number(level.discountPct)) || Number(level.discountPct) < 0 || Number(level.discountPct) > 100 || level.internalCost === '' || !Number.isFinite(Number(level.internalCost)) || Number(level.internalCost) < 0);
  const activeMembers = (data?.members || []).filter(member => member.status === 'active');
  const selectedMember = activeMembers.find(member => member.id === teamUserId)
    || activeMembers.find(member => form.levels.some(level => level.userIds.includes(member.id))) || activeMembers[0];
  const selectedLevelIndex = form.levels.findIndex(level => level.userIds.includes(selectedMember?.id));
  const selectedLevel = form.levels[selectedLevelIndex];
  const ratesDirty = !data?.terms || JSON.stringify(form) !== JSON.stringify(editableForm(data.terms));
  const proposalIssues = [
    !/^[A-Z0-9][A-Z0-9._/-]{0,39}$/.test(form.wbsCode.trim().toUpperCase()) && 'Enter the approved project WBS code',
    !configuredLevels.length && 'Assign at least one person to a designation',
    incompleteRates.length > 0 && `Enter valid client and internal hourly rates and a discount for ${incompleteRates.length} assigned designation${incompleteRates.length === 1 ? '' : 's'}`,
    form.contractType === 'FIXED_FEE' && Number(form.contractValue) <= 0 && 'Enter the fixed-fee contract value'
  ].filter(Boolean);
  const budgetUsage = Number(data?.financial?.budgetPaise) > 0
    ? Math.round(Number(data?.financial?.actualPaise || 0) / Number(data.financial.budgetPaise) * 100) : null;

  return <section className="billing-workspace" aria-label="Billing and costing">
    <div className="billing-header">
      <div><span className="billing-eyebrow"><ShieldCheck size={14} /> PROJECT DETAIL</span><h2>{data?.project?.name || 'Project finance'}</h2><p>Approved cost, capacity, invoices and payments.</p></div>
      <div className="billing-header-actions">
        <label className="billing-month-picker"><span>Reporting month</span><input type="month" aria-label="Billing month" value={billingMonth} onChange={event => { setBillingMonth(event.target.value); setUrl({ month: event.target.value }); }} /></label>
        {allowed.length > 0 && <label className="billing-project-picker"><span>Project</span><select aria-label="Billing project" value={projectId} disabled={busy} onChange={event => { setProjectId(event.target.value); setUrl({ projectId: event.target.value }); setData(null); setNotice(''); }}>
          {allowed.map(project => <option key={project.id} value={project.id}>{project.code} · {project.name}</option>)}
        </select><ChevronDown size={15} /></label>}
        <button className="billing-icon-btn" type="button" aria-label="Refresh billing data" onClick={() => void load(projectId, () => true)} disabled={!projectId || loading}><RefreshCw size={16} /></button>
      </div>
    </div>
    {!projectId && <div className="billing-empty">No managed project is available in this workspace.</div>}
    {error && <div className="billing-alert billing-error" role="alert">{error}</div>}
    {notice && <div className="billing-alert billing-success" role="status">{notice}</div>}
    {loading && <div className="billing-empty">Loading project commercials…</div>}
    {data && !loading && <>
      <div className="billing-metrics" aria-label="Project financial summary">
        <div className="billing-metric"><div className="billing-metric-heading"><span>Approved budget</span><Wallet size={16} aria-hidden="true" /></div><strong>{summaryMoney(data.financial?.budgetPaise)}</strong><div className="billing-metric-footer"><small>Project cost baseline</small></div></div>
        <div className="billing-metric"><div className="billing-metric-heading"><span>Actual expenditure</span><ReceiptText size={16} aria-hidden="true" /></div><strong>{summaryMoney(data.financial?.actualPaise)}</strong><div className="billing-metric-footer"><small>Includes confirmed bookings, approved time, claims & extras</small>{budgetUsage !== null && <span className={`billing-metric-badge${budgetUsage > 100 ? ' billing-metric-overrun' : ''}`}>{budgetUsage}% used</span>}</div></div>
        <div className={`billing-metric billing-metric-remaining${Number(data.financial?.remainingPaise) < 0 ? ' billing-metric-overrun' : ''}`}><div className="billing-metric-heading"><span>Budget remaining</span><ShieldCheck size={16} aria-hidden="true" /></div><strong className={Number(data.financial?.remainingPaise) < 0 ? 'billing-negative' : undefined}>{summaryMoney(data.financial?.remainingPaise)}</strong><div className="billing-metric-footer"><small>{Number(data.financial?.remainingPaise) < 0 ? 'Expenditure exceeds approved budget' : 'Available from approved budget'}</small></div></div>
        <div className="billing-metric"><div className="billing-metric-heading"><span>Client invoices</span><Banknote size={16} aria-hidden="true" /></div><strong>{summaryMoney(data.financial?.invoicedPaise)}</strong><div className="billing-metric-footer"><small>Collected</small><span className="billing-metric-collected">{summaryMoney(data.financial?.collectedPaise)}</span></div></div>
      </div>
      <div className="billing-tabs" role="tablist" aria-label="Billing sections">
        {[['overview', 'Overview', LayoutDashboard], ['team', 'Team billing', UsersRound], ['expenditure', 'Expenditure', ReceiptText], ['billing', 'Billing & payments', Banknote]].map(([id, label, Icon]) => <button key={id} type="button" role="tab" aria-selected={tab === id} aria-label={id === 'expenditure' && data.pendingTime.length ? `${label}, ${data.pendingTime.length} pending time approvals` : label} className={tab === id ? 'active' : ''} onClick={() => { setTab(id); setUrl({ billingTab: id }); }}><Icon size={15} aria-hidden="true" />{label}{id === 'expenditure' && data.pendingTime.length > 0 && <span className="billing-tab-count" title="Pending time approvals">{data.pendingTime.length}</span>}</button>)}
      </div>
      {tab === 'overview' && <div className="billing-panel billing-overview"><div className="billing-panel-head"><div><h3>Financial overview</h3><p>Confirmed bookings and approved costs follow their work or spend dates. Client invoices and payments are tracked separately.</p></div></div>
        <div className="billing-overview-highlights">
          <div className="billing-overview-month"><div className="billing-overview-month-top"><span>THIS MONTH</span><span>{monthLabel}</span></div><strong>{money(data.financial?.monthly?.actualPaise)}</strong><p>Project expenditure from confirmed bookings and approved costs dated this month.</p></div>
          <div className="billing-overview-side">
            <div className="billing-overview-outstanding"><span className="billing-overview-icon"><Banknote size={17} aria-hidden="true" /></span><div><span>Outstanding invoices</span><strong>{money(data.financial?.outstandingPaise)}</strong><small>Gross invoices less recorded payments</small></div></div>
            <div className="billing-overview-legacy"><span>LEGACY REFERENCE · EXCLUDED FROM ACTUAL</span><strong>{money(data.financial?.legacySpentPaise)}</strong><small>Historical manually entered spend</small></div>
          </div>
        </div>
        <div className="billing-source-section"><div className="billing-source-heading"><div><h4>What makes up project expenditure</h4><p>Cumulative through {monthLabel}</p></div><div className="billing-source-total"><span>Total to date</span><strong>{money(data.financial?.actualPaise)}</strong></div></div>
          <div className="billing-cost-sources">{costSources.map(({ label, detail, value, Icon }) => <div className="billing-source-card" key={label}><div className="billing-source-top"><span className="billing-overview-icon"><Icon size={16} aria-hidden="true" /></span><span>{label}</span></div><strong>{money(value)}</strong><small>{detail}</small></div>)}</div>
        </div>
        <div className="billing-trend"><h4>Monthly cost trend</h4>{monthTrend.length ? monthTrend.map(([period, amount]) => <div key={period}><span>{period}</span><div><i style={{ width: `${Math.max(3, amount / trendMax * 100)}%` }} /></div><strong>{money(amount)}</strong></div>) : <p>No cost entries yet.</p>}</div>
        {data.financial?.reconciliationCount > 0 && <div className="billing-hint">{data.financial.reconciliationCount} historical paid record(s) need gross invoice and payment reconciliation. No cash amount has been assumed.</div>}
      </div>}
      {tab === 'team' && <div className="billing-panel billing-team-panel">
        <div className="billing-panel-head"><div><h3>Team billing · {billingMonth}</h3><p>Choose a designation, review leave-adjusted days, then confirm each person's project booking.</p></div>{data.terms && <span className="billing-status">Rate card v{data.terms.version}</span>}</div>
        <div className="billing-person-setup">
          <div className="billing-person-setup-head"><div><h4>Set up one person</h4><p>Select the person and designation, enter the client rate and discount, then save the rate card.</p></div><span>{billingMonth}</span></div>
          {selectedMember ? <div className="billing-person-setup-grid">
            <label>Team member<select aria-label="Team member for billing" value={selectedMember.id} onChange={event => setTeamUserId(event.target.value)}>{activeMembers.map(member => <option key={member.id} value={member.id}>{memberLabel(member)}</option>)}</select></label>
            <label>Designation<select aria-label={`Designation for ${selectedMember.name}`} value={selectedLevel?.code || ''} disabled={!canEditRates} onChange={event => assign(selectedMember.id, event.target.value)}><option value="">Choose designation</option>{form.levels.map(level => <option key={level.code} value={level.code}>{level.code} · {level.name}</option>)}</select></label>
            <label>Client rate / hour (₹)<input aria-label="Client hourly rate" type="number" min="0" step="0.01" value={selectedLevel?.listRate || ''} disabled={!canEditRates || !selectedLevel} onChange={event => updateLevel(selectedLevelIndex, 'listRate', event.target.value)} /></label>
            <label>Internal cost discount %<input aria-label="Internal cost discount" type="number" min="0" max="100" step="0.01" value={selectedLevel?.discountPct || '0'} disabled={!canEditRates || !selectedLevel} onChange={event => updateLevel(selectedLevelIndex, 'discountPct', event.target.value)} /></label>
            <label>Internal cost / hour (₹)<input aria-label="Internal hourly cost" type="number" min="0" step="0.01" value={selectedLevel?.internalCost || ''} disabled={!canEditRates || !selectedLevel} onChange={event => updateLevel(selectedLevelIndex, 'internalCost', event.target.value)} placeholder="Enter delivery cost" /></label>
            <label>Project WBS code<input aria-label="Project WBS code for billing" maxLength="40" placeholder="Approved WBS code" value={form.wbsCode} disabled={!canEditRates} onChange={event => setForm(current => ({ ...current, wbsCode: event.target.value.toUpperCase() }))} /></label>
          </div> : <p className="billing-empty">No active team members are available for this project.</p>}
          <div className="billing-project-terms-inline">
            <label>Billing method<select value={form.contractType} disabled={!canEditRates} onChange={event => setForm(current => ({ ...current, contractType: event.target.value }))}><option value="TIME_MATERIALS">Time & materials</option><option value="FIXED_FEE">Fixed fee · milestones</option></select></label>
            <label>Contract value / ceiling (₹)<input type="number" min="0" step="0.01" value={form.contractValue} disabled={!canEditRates} onChange={event => setForm(current => ({ ...current, contractValue: event.target.value }))} /></label>
            <label>Cost centre code · optional<input maxLength="40" placeholder="Cost centre" value={form.costCenterCode} disabled={!canEditRates} onChange={event => setForm(current => ({ ...current, costCenterCode: event.target.value.toUpperCase() }))} /></label>
          </div>
          {data.pendingTerms && <p className="billing-person-rate-note">A rate card from the previous approval workflow is pending. Review these values and save to activate them directly.</p>}
          {selectedLevel && <p className="billing-person-rate-note">{selectedLevel.name}: client billing = {money(clientRatePaise(selectedLevel))} / hour; internal delivery cost = {selectedLevel.internalCost === '' ? 'not set' : money(paise(selectedLevel.internalCost))} / hour. The discount suggests internal cost until you edit it. Existing booked and approved hours keep their saved rates.</p>}
          {canEditRates && <div className="billing-person-save"><span>{proposalIssues.length ? `Before saving: ${proposalIssues.join(' · ')}.` : ratesDirty ? 'Save this rate card before confirming project days.' : 'Rate card is ready for monthly planning.'}</span><button type="button" className="billing-primary" disabled={busy || !ratesDirty || proposalIssues.length > 0} onClick={submitTerms}><Check size={14} /> Save rate card</button></div>}
        </div>
        <MonthlyBillingAllocations projectId={projectId} month={billingMonth} currentUser={currentUser} termsId={data.terms?.id} levels={form.levels} ratesDirty={ratesDirty} focusUserId={selectedMember?.id} onFinancialChange={() => { void load(projectId, () => true); onFinancialChange?.(); }} onOpenRates={() => { document.querySelector('.billing-person-setup')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }} />
        <details className="billing-leave-detail"><summary>Leave and workload forecast</summary><LeaveBillingForecast workspaceId={allowed.find(project => project.id === projectId)?.workspace_id} projectId={projectId} currentUser={currentUser} month={billingMonth} onFinancialChange={() => { void load(projectId, () => true); onFinancialChange?.(); }} onMonthChange={value => { setBillingMonth(value); setUrl({ month: value }); }} /></details>
      </div>}
      {tab === 'expenditure' && <div className="billing-panel"><div className="billing-panel-head"><div><h3>Expenditure</h3><p>Search confirmed booking costs and approved costs, then review pending time.</p></div><span className="billing-status">{data.pendingTime.length} awaiting review</span></div>
        <div className="billing-extra-form"><h4>Post Extra expenditure</h4><div><label>Date<input type="date" value={extra.spendDate} onChange={e => setExtra({ ...extra, spendDate: e.target.value })} /></label><label>Category<input value={extra.category} maxLength="60" placeholder="Travel, tools, other…" onChange={e => setExtra({ ...extra, category: e.target.value })} /></label><label>Amount (₹)<input type="number" min="0.01" step="0.01" value={extra.amount} onChange={e => setExtra({ ...extra, amount: e.target.value })} /></label><label>Description<input value={extra.description} maxLength="500" placeholder="What was this for?" onChange={e => setExtra({ ...extra, description: e.target.value })} /></label><label>Reference · optional<input value={extra.reference} maxLength="120" onChange={e => setExtra({ ...extra, reference: e.target.value })} /></label><label>Evidence link or note · optional<input value={extra.evidence} maxLength="500" onChange={e => setExtra({ ...extra, evidence: e.target.value })} /></label></div><button type="button" className="billing-primary" disabled={busy || !extra.category.trim() || extra.description.trim().length < 3 || !Number(extra.amount)} onClick={addExtra}><Plus size={14} /> Post expenditure</button></div>
        <div className="billing-ledger-head"><h4>Cost ledger</h4><input aria-label="Search expenditure" placeholder="Search description, source or reference" value={ledgerSearch} onChange={e => setLedgerSearch(e.target.value)} /></div>
        <div className="billing-table-scroll"><table className="billing-table"><thead><tr><th>Date</th><th>Source</th><th>Description</th><th>Category</th><th>Amount</th><th></th></tr></thead><tbody>{ledgerRows.map(row => <tr key={`${row.source}:${row.id}`} className={row.reversed ? 'billing-reversed' : ''}><td>{row.date}</td><td>{row.source === 'claim' ? 'Employee claim' : row.source === 'extra' ? 'Extra expenditure' : row.source === 'booking' ? 'Confirmed booking' : 'Approved labor'}</td><td>{row.description}{row.reference && <small>{row.reference}</small>}{row.reversed && <small>Reversed: {row.reversalReason}</small>}</td><td>{row.category || '—'}</td><td>{money(row.amountPaise)}</td><td>{row.source === 'extra' && !row.reversed && <button type="button" disabled={busy} onClick={() => reverseExtra(row)}>Reverse</button>}</td></tr>)}</tbody></table></div>{!ledgerRows.length && <div className="billing-empty">No ledger entries match the search.</div>}
        <h4 className="billing-subtitle">Pending time approvals</h4>
        <div className="billing-table-scroll"><table className="billing-table"><thead><tr><th>Date</th><th>Person / task</th><th>Hours</th><th>Level</th><th>Decision</th></tr></thead><tbody>{data.pendingTime.slice(0, 100).map(entry => <tr key={entry.id}><td>{entry.date}</td><td>{entry.userName}<small>{entry.taskTitle}</small></td><td>{entry.hours} h</td><td>{entry.levelCode || 'Unassigned'}</td><td><button type="button" disabled={busy || !data.terms || !entry.levelCode || currentUser.id === entry.userId || (manager && entry.userId === data.project.managerId)} onClick={() => approveHours(entry.id)}>Approve hours</button></td></tr>)}</tbody></table></div>
        {!data.pendingTime.length && <div className="billing-empty">No hours are awaiting billing review.</div>}{data.pendingTime.length > 100 && <p className="billing-hint">Showing the latest 100 entries. Approve these to reveal more.</p>}
        <h4 className="billing-subtitle">Approved labor charges</h4><div className="billing-table-scroll"><table className="billing-table"><thead><tr><th>Person</th><th>Hours</th><th>Level</th><th>WBS</th><th>Net billing</th><th>Internal cost</th><th>Status</th></tr></thead><tbody>{data.charges.slice(-100).reverse().map(charge => <tr key={charge.timeEntryId}><td>{charge.userName}</td><td>{Number(charge.hours)} h</td><td>{charge.levelCode}</td><td>{charge.wbsCode || 'Legacy / unset'}</td><td>{money(charge.billAmountPaise)}</td><td>{money(charge.costAmountPaise)}</td><td>{charge.billingDocumentId ? 'Billed' : <button type="button" disabled={busy || currentUser.id === charge.userId} onClick={() => reopenHours(charge.timeEntryId)}>Reopen</button>}</td></tr>)}</tbody></table></div>
        <div className="billing-expense-note"><ReceiptText size={16} /><span>Approved claims through {billingMonth}: <strong>{money(data.financial?.cumulative?.claimsPaise)}</strong>. Client billable claims remain separate from project cost.</span></div>
      </div>}
      {tab === 'billing' && <div className="billing-panel"><div className="billing-panel-head"><div><h3>Billing & payments</h3><p>The assigned Manager finalizes external invoices and records payments. This is an internal tracker.</p></div><FileCheck2 size={19} /></div>
        {manager && <div className="billing-draft-box"><p>Draft period: <strong>{billingMonth}</strong>. Time and billable expenses are selected by their work or spend date in this month.</p>{data.terms?.contractType === 'FIXED_FEE' && <div className="billing-contract-row"><label>Completed milestone<select value={milestoneId} onChange={e => setMilestoneId(e.target.value)}><option value="">Choose a milestone</option>{data.milestones.filter(item => !item.billed).map(item => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label><label>Amount to bill (₹)<input type="number" min="0.01" step="0.01" value={milestoneAmount} onChange={e => setMilestoneAmount(e.target.value)} /></label></div>}
          {!data.terms && <p>Save the project rate card before preparing a bill.</p>}{data.terms && !data.terms.wbsCode && <p>Add and save the project WBS code in Team billing first.</p>}<button type="button" className="billing-primary" disabled={busy || !billingMonth || !data.terms?.wbsCode || (data.terms.contractType === 'FIXED_FEE' && (!milestoneId || !milestoneAmount))} onClick={draftBill}><Plus size={14} /> Create {billingMonth} draft</button></div>}
        <div className="billing-document-list">{data.documents.map(doc => <article key={doc.id} className="billing-document"><div className="billing-document-head"><div><span className="billing-status">{doc.status.replaceAll('_', ' ')}</span><h4>{money(doc.externalInvoiceTotalPaise ?? doc.totalPaise)}</h4><small>{doc.externalInvoiceTotalPaise != null ? 'External gross invoice' : 'Eligible draft amount'} · {doc.periodMonth || 'Legacy period'} · {new Date(doc.createdAt).toLocaleDateString('en-IN')}</small></div><FileCheck2 size={19} /></div><details className="billing-document-details"><summary>{doc.lines.length} source item{doc.lines.length === 1 ? '' : 's'}</summary><div className="billing-document-lines">{doc.lines.map(line => <div key={`${line.sourceType}:${line.sourceId}`}><span>{line.wbsCode ? `${line.wbsCode} · ` : ''}{line.label}</span><strong>{money(line.amountPaise)}</strong></div>)}</div></details>
          {doc.invoiceReference && <p className="billing-reference">Invoice reference: {doc.invoiceReference}</p>}
          {doc.externalInvoiceTotalPaise != null && <p className="billing-reference">Gross invoice: <strong>{money(doc.externalInvoiceTotalPaise)}</strong> · Collected: <strong>{money(collectedFor(doc))}</strong> · Outstanding: <strong>{money(Number(doc.externalInvoiceTotalPaise) - collectedFor(doc))}</strong></p>}
          {doc.status === 'PAID' && doc.externalInvoiceTotalPaise == null && <p className="billing-reference">Legacy — reconciliation needed. Gross invoice and payment amounts were not verified.</p>}
          {['DRAFT', 'SUBMITTED', 'APPROVED'].includes(doc.status) && manager && <div className="billing-review-actions"><input aria-label="External invoice reference" placeholder="External invoice reference" value={noteById[doc.id] || ''} onChange={e => setNoteById({ ...noteById, [doc.id]: e.target.value })} /><input aria-label="Actual gross invoice total" type="number" min="0.01" step="0.01" placeholder="Gross invoice total ₹" value={grossById[doc.id] || ''} onChange={e => setGrossById({ ...grossById, [doc.id]: e.target.value })} /><button type="button" className="billing-primary" disabled={busy || !noteById[doc.id]?.trim() || !Number(grossById[doc.id])} onClick={() => finalize(doc)}>Finalize external invoice</button></div>}
          {['ISSUED', 'PAID'].includes(doc.status) && manager && doc.externalInvoiceTotalPaise != null && Number(doc.externalInvoiceTotalPaise) > collectedFor(doc) && <div className="billing-review-actions"><input aria-label="Payment date" type="date" value={paymentDateById[doc.id] || new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' })} onChange={e => setPaymentDateById({ ...paymentDateById, [doc.id]: e.target.value })} /><input aria-label="Payment reference" placeholder="Payment reference" value={noteById[doc.id] || ''} onChange={e => setNoteById({ ...noteById, [doc.id]: e.target.value })} /><input aria-label="Payment amount" type="number" min="0.01" step="0.01" placeholder="Amount received ₹" value={paymentById[doc.id] || ''} onChange={e => setPaymentById({ ...paymentById, [doc.id]: e.target.value })} /><button type="button" disabled={busy || !noteById[doc.id]?.trim() || !Number(paymentById[doc.id])} onClick={() => addPayment(doc)}><Check size={14} /> Record payment</button></div>}
          {(data.payments || []).filter(payment => payment.documentId === doc.id).map(payment => <div className="billing-payment-row" key={payment.id}><span>{payment.paidDate} · {payment.reference} {payment.reversedAt ? '· Reversed' : ''}</span><strong>{money(payment.amountPaise)}</strong>{manager && !payment.reversedAt && <button type="button" disabled={busy} onClick={() => reversePayment(payment)}>Reverse</button>}</div>)}
        </article>)}</div>{!data.documents.length && <div className="billing-empty">No billing documents yet.</div>}
      </div>}
      <details className="billing-history"><summary><Clock3 size={14} /> Activity history</summary><div>{data.events.map(item => <p key={item.id}><strong>{item.action.replaceAll('_', ' ')}</strong> · {item.entityType} · {new Date(item.createdAt).toLocaleString('en-IN')}</p>)}</div></details>
    </>}
  </section>;
}
