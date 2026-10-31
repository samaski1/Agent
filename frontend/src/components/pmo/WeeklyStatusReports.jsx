import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowUpRight, ChevronDown, Download, Plus, Search } from 'lucide-react';
import { api } from '../../services/api';
import { useApp } from '../../context/AppContext';
import { useWorkspaceData, WorkspaceRequired, PmoError, PmoLoading, Badge, Metric, DateTime } from './PmoUI';
import { reportWithSnapshot } from './reportSnapshot';
import ReportEmailActions from './ReportEmailActions';

function reportDate(value) {
  if (!value) return 'No due date';
  const date = new Date(`${String(value).slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

function reportText(report, focus) {
  const s = report.snapshot;
  const lines = ['# ' + s.workspace.name + ' — Weekly PMO Status', '', 'Period: ' + report.periodStart + ' to ' + report.periodEnd, 'Snapshot: ' + s.asOf, 'Review: ' + report.status, '', focus ? 'Discussion focus: ' + focus : '', '## Delivery', '', ...s.projects.map(p => '- ' + p.code + ': ' + p.health + ', progress ' + p.progress + '%, forecast ' + (p.forecastFinish || 'Needs planning inputs') + ', baseline ' + (p.baselineEndDate || 'Not captured') + (p.progressChange == null ? '' : ', progress change ' + p.progressChange + ' points') + '. ' + p.healthReasons.join('; ')), '', '## Milestones', '', ...s.milestones.map(m => '- ' + m.title + ': ' + (m.dueDate || 'No due date') + ', ' + m.status), '', '## Risks', '', ...s.risks.map(r => '- ' + r.title + ': score ' + r.score + '/10, mitigation: ' + (r.mitigation || 'Missing')), '', '## Actions and decisions', '', ...s.actions.map(a => '- ' + a.title + ': ' + a.nextAction + ' Owner: ' + (a.ownerId || 'Unassigned') + '. Source: ' + a.sourceType + ' ' + a.sourceId), ...s.decisions.map(d => '- Decision: ' + d.title + ', authority: ' + d.authorityLevelRequired + ', due: ' + (d.reviewDueDate || 'Not recorded')), '', '## Planning assumptions', s.assumptions];
  if (report.reviewNote) lines.push('', 'Review note: ' + report.reviewNote, 'Signed off by: ' + report.signedOffBy, 'Signed off at: ' + report.signedOffAt);
  return lines.filter(line => line !== null).join('\n');
}

const EMPTY_REPORTS = [];
const DETAIL_PAGE_SIZE = 8;

function actionCategory(action) {
  const title = String(action?.title || '');
  const separator = title.indexOf(':');
  return separator > 0 ? title.slice(0, separator).trim() : 'Other';
}

function actionSubject(action) {
  const title = String(action?.title || 'Untitled action');
  const separator = title.indexOf(':');
  return separator > 0 ? title.slice(separator + 1).trim() || title : title;
}

export default function WeeklyStatusReports({ board = false, hidden = false, compact = false }) {

  const { state, dispatch } = useApp();
  const [params, setParams] = useSearchParams();
  const query = useWorkspaceData('reports');
  const [selectedId, setSelectedId] = useState(null);
  const [reviewNote, setReviewNote] = useState('');
  const [focus, setFocus] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showDetails, setShowDetails] = useState(false);
  const [detailTab, setDetailTab] = useState('actions');
  const [actionQuery, setActionQuery] = useState('');
  const [actionFilter, setActionFilter] = useState('all');
  const [visibleCount, setVisibleCount] = useState(DETAIL_PAGE_SIZE);
  const [reportDetail, setReportDetail] = useState(null);
  const [linkedReport, setLinkedReport] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  useEffect(() => { setSelectedId(null); setLinkedReport(null); setReviewNote(''); setFocus(''); setError(''); setShowDetails(false); setDetailTab('actions'); setActionQuery(''); setActionFilter('all'); setVisibleCount(DETAIL_PAGE_SIZE); }, [query.workspaceId]);
  const listedReports = query.data || EMPTY_REPORTS;
  const reports = useMemo(() => linkedReport?.workspaceId === query.workspaceId && !listedReports.some(item => item.id === linkedReport.report.id)
    ? [linkedReport.report, ...listedReports] : listedReports, [linkedReport, listedReports, query.workspaceId]);
  useEffect(() => {
    const linkedId = params.get('workspaceId');
    if (!linkedId || linkedId === query.workspaceId) return;
    const workspace = state.workspaces?.find(item => item.id === linkedId);
    if (workspace) dispatch({ type: 'SET_ACTIVE_WORKSPACE', payload: workspace });
  }, [params, query.workspaceId, state.workspaces, dispatch]);
  useEffect(() => {
    const reportId = params.get('reportId');
    if (!reportId || (params.get('workspaceId') && params.get('workspaceId') !== query.workspaceId) || !reports.some(item => item.id === reportId)) return;
    setSelectedId(reportId);
    setParams(previous => { const next = new URLSearchParams(previous); next.delete('reportId'); next.delete('workspaceId'); return next; }, { replace: true });
  }, [params, reports, query.workspaceId, setParams]);
  useEffect(() => {
    const reportId = params.get('reportId');
    if (!reportId || !query.workspaceId || !query.data || query.loading ||
      (params.get('workspaceId') && params.get('workspaceId') !== query.workspaceId) || reports.some(item => item.id === reportId)) return;
    let active = true;
    api.get(query.base + '/reports/' + encodeURIComponent(reportId))
      .then(report => { if (active) setLinkedReport({ workspaceId: query.workspaceId, report }); })
      .catch(error => { if (active) setDetailError(error.message); });
    return () => { active = false; };
  }, [params, reports, query.workspaceId, query.base, query.data, query.loading]);
  const selectedReport = reports.find(r => r.id === selectedId) || reports[0];
  const fullReport = reportWithSnapshot(selectedReport, reportDetail, query.workspaceId);
  const report = fullReport || selectedReport;
  const snapshot = fullReport?.snapshot;
  const actions = snapshot?.actions || [];
  const actionCategories = [...new Set(actions.map(actionCategory))].sort((a, b) => a.localeCompare(b));
  const role = String(state.currentUser?.role || '').toLowerCase();
  const canCreate = ['manager', 'pmo'].includes(role);
  const canSignOff = ['manager', 'pmo', 'leadership'].includes(role);
  useEffect(() => {
    if (!query.workspaceId || !selectedReport?.id || selectedReport.snapshot) return;
    let cancelled = false;
    const load = async () => {
      setDetailLoading(true);
      setDetailError('');
      try {
        const detail = await api.get(query.base + '/reports/' + encodeURIComponent(selectedReport.id));
        if (!cancelled) setReportDetail({ workspaceId: query.workspaceId, report: detail });
      } catch (err) { if (!cancelled) setDetailError(err.message); }
      finally { if (!cancelled) setDetailLoading(false); }
    };
    void load();
    return () => { cancelled = true; };
  }, [query.workspaceId, query.base, selectedReport?.id, selectedReport?.snapshot, reports]);
  const userName = id => {
    if (!id) return 'Unassigned';
    const user = [...(state.users || []), state.currentUser].find(item => item && String(item.id) === String(id));
    return user?.name || user?.fullName || 'Owner unavailable';
  };
  const matchingActions = actions.filter(item => {
    const matchesCategory = actionFilter === 'all' || actionCategory(item) === actionFilter;
    const search = actionQuery.trim().toLocaleLowerCase();
    return matchesCategory && (!search || [item.title, item.nextAction, userName(item.ownerId)].some(value => String(value || '').toLocaleLowerCase().includes(search)));
  });
  const perform = async fn => {
    setBusy(true); setError('');
    try { const result = await fn(); if (result?.id) { setSelectedId(result.id); setReportDetail({ workspaceId: query.workspaceId, report: result }); } await query.reload(); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  const exportReport = format => {
    if (!fullReport) return;
    const value = format === 'json' ? JSON.stringify(fullReport, null, 2) : reportText(fullReport, focus);
    const url = URL.createObjectURL(new Blob([value], { type: format === 'json' ? 'application/json' : 'text/markdown;charset=utf-8' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'PMO_Status_' + report.periodStart + '.' + format; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  if (!query.workspaceId) return <div hidden={hidden}><WorkspaceRequired /></div>;
  if (compact) return <section className="reports-status">
    <div className="reports-controls pmo-no-print">
      <label className="reports-picker" htmlFor="reports-snapshot">Reporting period
        <select id="reports-snapshot" value={report?.id || ''} disabled={!reports.length} onChange={event => { setSelectedId(event.target.value); setReviewNote(''); setShowDetails(false); setDetailTab('actions'); setActionQuery(''); setActionFilter('all'); setVisibleCount(DETAIL_PAGE_SIZE); }}>
          {!reports.length && <option value="">No snapshots yet</option>}
          {reports.map(item => <option key={item.id} value={item.id}>{item.periodStart} to {item.periodEnd} · {new Date(item.generatedAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })} / {item.status}</option>)}
        </select>
      </label>
      <div className="reports-control-actions">
        <button type="button" className="reports-button reports-button-quiet" disabled={!snapshot} onClick={() => window.print()}><Download size={16} aria-hidden="true" />Save PDF</button>
        {snapshot && <ReportEmailActions base={query.base} report={report} canSend={canCreate} />}
        {canCreate && <button type="button" className="reports-button reports-button-primary" disabled={busy} onClick={() => perform(() => api.post(query.base + '/reports', {}))}><Plus size={16} aria-hidden="true" />Create report</button>}
      </div>
    </div>
    <PmoError error={error || query.error || detailError} />
    {!snapshot && (query.loading || detailLoading || Boolean(report)) && !detailError && <PmoLoading loading />}
    {!snapshot && !query.loading && !detailLoading && !detailError && !report && <div className="reports-empty"><h2>No weekly report yet</h2><p>{canCreate ? 'Create a snapshot to review delivery, risks, and decisions for this workspace.' : 'A Manager or PMO can create a snapshot for this workspace.'}</p></div>}
    {snapshot && <div className="reports-snapshot">
      <header className="reports-snapshot-heading">
        <div><h2>{snapshot.workspace.name}</h2><p>{report.periodStart} – {report.periodEnd} · Captured <DateTime value={report.generatedAt} /></p></div>
        <Badge>{report.status}</Badge>
      </header>
      <p className="reports-summary-line"><strong>{snapshot.totals.projects}</strong> projects <span /> <strong>{snapshot.totals.completedThisWeek}</strong> completed <span /> <strong>{snapshot.totals.overdueTasks}</strong> overdue <span /> <strong>{snapshot.totals.openActions}</strong> open actions</p>

      <section className="reports-projects" aria-labelledby="reports-projects-heading">
        <h3 id="reports-projects-heading">Projects <span>{snapshot.projects.length}</span></h3>
        {snapshot.projects.length ? <div className="reports-project-list">{snapshot.projects.map(project => <article className="reports-project" key={project.id}>
          <div className="reports-project-name"><Link to={'/projects/' + project.id}>{project.name}</Link><span>{project.code}</span></div>
          <div className="reports-project-status"><Badge>{project.health}</Badge><span>{project.progress}% complete</span></div>
          <div className="reports-project-forecast"><span>Forecast</span><strong>{project.forecastFinish || 'Not set'}</strong></div>
          {(project.blockedTasks > 0 || project.overdueTasks > 0) && <span className="reports-project-exceptions">{project.blockedTasks > 0 && `${project.blockedTasks} blocked`}{project.blockedTasks > 0 && project.overdueTasks > 0 && ' · '}{project.overdueTasks > 0 && `${project.overdueTasks} overdue`}</span>}
        </article>)}</div> : <p className="reports-panel-empty">No projects in this report.</p>}
      </section>

      <button type="button" className="reports-expand pmo-no-print" aria-expanded={showDetails} aria-controls="reports-full" onClick={() => setShowDetails(open => !open)}>{showDetails ? 'Hide full report' : 'View full report'}<ChevronDown size={16} className={showDetails ? 'open' : ''} aria-hidden="true" /></button>
      <div id="reports-full" className={'reports-full' + (showDetails ? ' is-open' : '')}>
      <section className="reports-panel reports-details" aria-label="Report details">
        <div className="reports-details-heading">
          <div><span className="reports-eyebrow">REPORT INTELLIGENCE</span><h3>Focus for this period</h3><p>Choose an area to review. Open the source record when you need to act.</p></div>
          <span className="reports-detail-total">{snapshot.decisions.length + actions.length + snapshot.milestones.length + snapshot.risks.length} items in snapshot</span>
        </div>
        <nav className="reports-detail-tabs pmo-no-print" aria-label="Report detail sections">
          {[
            ['actions', 'Follow-ups', actions.length],
            ['decisions', 'Decisions', snapshot.decisions.length],
            ['milestones', 'Milestones', snapshot.milestones.length],
            ['risks', 'Risks', snapshot.risks.length],
            ['assumptions', 'Assumptions', snapshot.assumptions ? 1 : 0]
          ].map(([key, label, count]) => <button key={key} type="button" className={detailTab === key ? 'is-active' : ''} aria-current={detailTab === key ? 'page' : undefined} onClick={() => setDetailTab(key)}>{label}<span>{count}</span></button>)}
        </nav>
        <div className="reports-detail-content pmo-no-print">
          {detailTab === 'actions' && <section aria-label="Follow-up actions">
            <div className="reports-section-title"><div><h4>Follow-up actions</h4><p>{actions.length} recorded in this snapshot · {matchingActions.length} matching</p></div><Link to="/pmo-actions" className="reports-source-link">Open action inbox <ArrowUpRight size={15} aria-hidden="true" /></Link></div>
            {actions.length > 0 && <div className="reports-action-filters">
              <label className="reports-action-search"><Search size={16} aria-hidden="true" /><input type="search" value={actionQuery} onChange={event => { setActionQuery(event.target.value); setVisibleCount(DETAIL_PAGE_SIZE); }} placeholder="Search action, next step or owner" aria-label="Search follow-up actions" /></label>
              <label className="reports-action-category">Type<select value={actionFilter} onChange={event => { setActionFilter(event.target.value); setVisibleCount(DETAIL_PAGE_SIZE); }}><option value="all">All types</option>{actionCategories.map(category => <option key={category} value={category}>{category}</option>)}</select></label>
            </div>}
            {matchingActions.length ? <><div className="reports-action-list">{matchingActions.slice(0, visibleCount).map(item => <article className="reports-action-card" key={item.id}>
              <div className="reports-action-main"><span className="reports-action-type">{actionCategory(item)}</span><Link to="/pmo-actions">{actionSubject(item)}</Link><p>{item.nextAction || 'Next step not recorded'}</p></div>
              <div className="reports-action-meta"><span>Owner <strong>{userName(item.ownerId)}</strong></span><span className="reports-action-status">{item.status || 'Open'}</span></div>
            </article>)}</div>
            {matchingActions.length > visibleCount && <button type="button" className="reports-show-more" onClick={() => setVisibleCount(count => count + DETAIL_PAGE_SIZE)}>Show next {Math.min(DETAIL_PAGE_SIZE, matchingActions.length - visibleCount)} <span>{visibleCount} of {matchingActions.length} shown</span><ChevronDown size={16} aria-hidden="true" /></button>}</> : <p className="reports-detail-empty">{actions.length ? 'No actions match these filters.' : 'No follow-up actions in this snapshot.'}</p>}
          </section>}
          {detailTab === 'decisions' && <section aria-label="Decisions needed"><div className="reports-section-title"><div><h4>Decisions needed</h4><p>Requests awaiting a decision or approval.</p></div><Link to="/governance" className="reports-source-link">Open governance <ArrowUpRight size={15} aria-hidden="true" /></Link></div>{snapshot.decisions.length ? <div className="reports-tile-grid">{snapshot.decisions.map(item => <article className="reports-detail-tile" key={item.id}><span className="reports-tile-label">DECISION</span><Link to="/governance">{item.title}</Link><div><span>{item.authorityLevelRequired ? `${item.authorityLevelRequired} approval` : 'Approval pending'}</span><span>{reportDate(item.reviewDueDate)}</span></div></article>)}</div> : <p className="reports-detail-empty">No decisions pending in this snapshot.</p>}</section>}
          {detailTab === 'milestones' && <section aria-label="Milestones"><div className="reports-section-title"><div><h4>Milestones</h4><p>Key delivery dates captured for this period.</p></div></div>{snapshot.milestones.length ? <div className="reports-tile-grid">{snapshot.milestones.map(item => <article className="reports-detail-tile" key={item.id}><span className="reports-tile-label">MILESTONE</span><strong>{item.title}</strong><div><span>{item.status}</span><span>{reportDate(item.dueDate)}</span></div></article>)}</div> : <p className="reports-detail-empty">No milestones recorded.</p>}</section>}
          {detailTab === 'risks' && <section aria-label="Risks"><div className="reports-section-title"><div><h4>Risks</h4><p>Recorded severity and mitigation at the time of the snapshot.</p></div></div>{snapshot.risks.length ? <div className="reports-tile-grid">{snapshot.risks.map(item => <article className="reports-detail-tile" key={item.id}><span className="reports-tile-label">RISK · {item.score}/10</span><strong>{item.title}</strong><p>{item.mitigation || 'Mitigation missing'}</p></article>)}</div> : <p className="reports-detail-empty">No open risks recorded.</p>}</section>}
          {detailTab === 'assumptions' && <section aria-label="Planning assumptions"><div className="reports-section-title"><div><h4>Planning assumptions</h4><p>The context used when this snapshot was created.</p></div></div><p className="reports-assumptions">{snapshot.assumptions || 'No planning assumptions recorded.'}</p></section>}
        </div>
        <div className="reports-print-detail">
          <h3>Decisions needed ({snapshot.decisions.length})</h3>{snapshot.decisions.map(item => <p key={item.id}>{item.title} · {item.authorityLevelRequired || 'Approval pending'} · {reportDate(item.reviewDueDate)}</p>)}
          <h3>Follow-up actions ({actions.length})</h3>{actions.map(item => <p key={item.id}>{item.title} · {item.nextAction} · Owner: {userName(item.ownerId)}</p>)}
          <h3>Milestones ({snapshot.milestones.length})</h3>{snapshot.milestones.map(item => <p key={item.id}>{item.title} · {reportDate(item.dueDate)} · {item.status}</p>)}
          <h3>Risks ({snapshot.risks.length})</h3>{snapshot.risks.map(item => <p key={item.id}>{item.title} · {item.score}/10 · {item.mitigation || 'Mitigation missing'}</p>)}
          <h3>Planning assumptions</h3><p>{snapshot.assumptions || 'None recorded'}</p>
        </div>
      </section>

      <section className={'reports-panel reports-review' + (report.status === 'Approved' ? ' is-approved' : '')} aria-labelledby="reports-review-heading">
        <div><h3 id="reports-review-heading">Review</h3><p>{report.status === 'Approved' ? 'This snapshot is signed off.' : 'Record a note before signing off this snapshot.'}</p></div>
        {report.status === 'Approved' ? <div className="reports-review-record"><p>{fullReport.reviewNote}</p><small>Signed off by {userName(report.signedOffBy)} · <DateTime value={report.signedOffAt} /></small></div> : canSignOff && <form className="pmo-no-print" onSubmit={event => { event.preventDefault(); void perform(() => api.post(query.base + '/reports/' + report.id + '/sign-off', { note: reviewNote })); }}><textarea aria-label="Report review note" required maxLength={4000} value={reviewNote} onChange={event => setReviewNote(event.target.value)} placeholder="Add a short review note" /><button type="submit" className="reports-button reports-button-primary" disabled={busy || !reviewNote.trim()}>Sign off</button></form>}
      </section>
      </div>
    </div>}
  </section>;
  return <section className="pmo-page" hidden={hidden}>
    <div className="pmo-heading"><div><h1>{board ? 'Board Review' : 'Weekly Status Packs'}</h1><p>Saved workspace snapshots with delivery changes, risks and decisions.</p></div><div className="pmo-toolbar pmo-no-print">{canCreate && <button className="btn btn-primary" disabled={busy} onClick={() => perform(() => api.post(query.base + '/reports', {}))}>Create status snapshot</button>}<button className="btn" disabled={query.loading} onClick={query.reload}>Refresh</button></div></div>
    <PmoError error={error || query.error || detailError} /><PmoLoading loading={query.loading || detailLoading} />
    {reports.length > 0 && <div className="pmo-toolbar pmo-no-print"><label>Saved report <select aria-label="Saved report" value={report?.id || ''} onChange={e => { setSelectedId(e.target.value); setReviewNote(''); }}>{reports.map(r => <option key={r.id} value={r.id}>{r.periodStart} · {new Date(r.generatedAt).toLocaleString('en-IN')} · {r.status}</option>)}</select></label><button className="btn" disabled={!snapshot} onClick={() => exportReport('md')}>Export Markdown</button><button className="btn" disabled={!snapshot} onClick={() => exportReport('json')}>Export source snapshot</button>{snapshot && <ReportEmailActions base={query.base} report={report} canSend={canCreate} />}</div>}
    {!snapshot && !query.loading && !detailLoading && !detailError && !report && <div className="pmo-empty">Create a status snapshot to start reporting. A weekly draft is also saved automatically while workspace monitoring is running.</div>}
    {snapshot && <div className="pmo-report">
      <div className="pmo-card"><div className="pmo-heading"><h2>{snapshot.workspace.name} · {report.periodStart} to {report.periodEnd}</h2><Badge>{report.status}</Badge></div><p className="pmo-muted">Data captured <DateTime value={report.generatedAt} />. This saved snapshot does not change when the live project changes. {snapshot.previousPeriodStart ? 'Compared with the report from ' + snapshot.previousPeriodStart + '.' : 'No earlier reporting period is available for comparison.'}</p>{board && <label className="pmo-no-print">Discussion focus<textarea value={focus} onChange={e => setFocus(e.target.value)} placeholder="Add the decisions or topics for this board discussion." /></label>}{focus && <p>Discussion focus: {focus}</p>}</div>
      <div className="pmo-grid"><Metric label="Projects" value={snapshot.totals.projects} /><Metric label="Completed this week" value={snapshot.totals.completedThisWeek} /><Metric label="Overdue tasks" value={snapshot.totals.overdueTasks} /><Metric label="Open actions" value={snapshot.totals.openActions} /></div>
      <div className="pmo-card"><h2>Delivery position</h2><div className="pmo-table-wrap"><table className="pmo-table"><thead><tr><th>Project</th><th>Health</th><th>Progress / change</th><th>Baseline / forecast</th><th>Blocked / overdue</th></tr></thead><tbody>{snapshot.projects.map(p => <tr key={p.id}><td><Link to={'/projects/' + p.id}>{p.code} · {p.name}</Link></td><td><Badge>{p.health}</Badge><small>{p.healthReasons.join(' · ') || 'No active delivery exception'}</small></td><td>{p.progress}%<small>{p.progressChange == null ? 'First reporting period' : (p.progressChange >= 0 ? '+' : '') + p.progressChange + ' points since previous period'}</small></td><td>{p.baselineEndDate || 'Baseline not captured'}<small>{p.forecastFinish || 'Forecast needs planning inputs'}{p.varianceDays == null ? '' : ' · ' + p.varianceDays + ' days variance'}</small></td><td>{p.blockedTasks} / {p.overdueTasks}</td></tr>)}</tbody></table></div></div>
      <div className="pmo-card"><h2>Milestones</h2>{snapshot.milestones.length ? <ul className="pmo-events">{snapshot.milestones.map(m => <li key={m.id}>{m.title} · {m.dueDate || 'No due date'} · {m.status}</li>)}</ul> : <p className="pmo-muted">No milestones recorded.</p>}</div>
      <div className="pmo-card"><h2>Risks ranked by recorded severity</h2>{snapshot.risks.length ? <ul className="pmo-events">{snapshot.risks.map(r => <li key={r.id}><strong>{r.title}</strong> · {r.score}/10 · {r.mitigation || 'Mitigation missing'} · Owner {r.ownerId || 'not assigned'}</li>)}</ul> : <p className="pmo-muted">No open risks recorded.</p>}</div>
      <div className="pmo-card"><h2>Decisions needed</h2>{snapshot.decisions.length ? <ul className="pmo-events">{snapshot.decisions.map(d => <li key={d.id}><Link to="/governance">{d.title}</Link> · {d.authorityLevelRequired} approval · Due {d.reviewDueDate || 'not recorded'}</li>)}</ul> : <p className="pmo-muted">No pending change decisions.</p>}</div>
      <div className="pmo-card"><h2>Follow-up actions and source evidence</h2>{snapshot.actions.length ? <ul className="pmo-events">{snapshot.actions.map(a => <li key={a.id}><Link to="/pmo-actions">{a.title}</Link> · Owner {a.ownerId || 'unassigned'} · {a.status}<br />{a.nextAction}<br /><small>Source: {a.sourceType} {a.sourceId} · Recorded {a.evidence.sourceUpdatedAt ? new Date(a.evidence.sourceUpdatedAt).toLocaleString('en-IN') : 'date unavailable'}</small></li>)}</ul> : <p className="pmo-muted">No active follow-up actions.</p>}</div>
      <div className="pmo-card"><h2>Planning assumptions</h2><p className="pmo-muted">{snapshot.assumptions}</p><p className="pmo-muted">Missing dates or owners are shown as missing inputs. RAG reflects recorded delivery exceptions; it is not a calibrated statistical prediction.</p></div>
      <div className="pmo-card">{report.status === 'Approved' ? <><h2>Review recorded</h2><p>{fullReport.reviewNote}</p><p className="pmo-muted">Signed off by {report.signedOffBy} · <DateTime value={report.signedOffAt} /></p></> : canSignOff && <form className="pmo-no-print" onSubmit={e => { e.preventDefault(); void perform(() => api.post(query.base + '/reports/' + report.id + '/sign-off', { note: reviewNote })); }}><h2>Review and sign off</h2><textarea aria-label="Report review note" required maxLength={4000} value={reviewNote} onChange={e => setReviewNote(e.target.value)} placeholder="Record your review and decisions for this reporting period." /><button className="btn btn-primary" disabled={busy || !reviewNote.trim()}>Sign off this snapshot</button></form>}</div>
    </div>}
  </section>;
}
