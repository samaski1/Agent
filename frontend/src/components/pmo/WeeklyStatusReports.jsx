import { formatRupees } from '../../utils/currency.js';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../services/api';
import { ENABLE_FINANCIAL_METRICS } from '../../config/features';
import { useWorkspaceData, WorkspaceRequired, PmoError, PmoLoading, Badge, Metric, DateTime } from './PmoUI';

function reportText(report, focus, financials) {
  const s = report.snapshot;
  const lines = ['# ' + s.workspace.name + ' — Weekly PMO Status', '', 'Period: ' + report.periodStart + ' to ' + report.periodEnd, 'Snapshot: ' + s.asOf, 'Review: ' + report.status, '', focus ? 'Discussion focus: ' + focus : '', '## Delivery', '', ...s.projects.map(p => '- ' + p.code + ': ' + p.health + ', progress ' + p.progress + '%, forecast ' + (p.forecastFinish || 'Needs planning inputs') + ', baseline ' + (p.baselineEndDate || 'Not captured') + (p.progressChange == null ? '' : ', progress change ' + p.progressChange + ' points') + '. ' + p.healthReasons.join('; ')), '', '## Milestones', '', ...s.milestones.map(m => '- ' + m.title + ': ' + (m.dueDate || 'No due date') + ', ' + m.status), '', '## Risks', '', ...s.risks.map(r => '- ' + r.title + ': score ' + r.score + '/10, mitigation: ' + (r.mitigation || 'Missing')), '', '## Actions and decisions', '', ...s.actions.map(a => '- ' + a.title + ': ' + a.nextAction + ' Owner: ' + (a.ownerId || 'Unassigned') + '. Source: ' + a.sourceType + ' ' + a.sourceId), ...s.decisions.map(d => '- Decision: ' + d.title + ', authority: ' + d.authorityLevelRequired + ', due: ' + (d.reviewDueDate || 'Not recorded')), '', '## Planning assumptions', s.assumptions];
  if (financials) lines.push('', '## Financial position', 'Approved budget: ' + formatRupees(s.totals.budget), 'Recorded spend: ' + formatRupees(s.totals.spent));
  if (report.reviewNote) lines.push('', 'Review note: ' + report.reviewNote, 'Signed off by: ' + report.signedOffBy, 'Signed off at: ' + report.signedOffAt);
  return lines.filter(line => line !== null).join('\n');
}

export default function WeeklyStatusReports({ board = false }) {

  const query = useWorkspaceData('reports');
  const [selectedId, setSelectedId] = useState(null);
  const [reviewNote, setReviewNote] = useState('');
  const [focus, setFocus] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { setSelectedId(null); setReviewNote(''); setFocus(''); setError(''); }, [query.workspaceId]);
  const reports = query.data || [];
  const report = reports.find(r => r.id === selectedId) || reports[0];
  const snapshot = report?.snapshot;
  const perform = async fn => {
    setBusy(true); setError('');
    try { const result = await fn(); if (result?.id) setSelectedId(result.id); await query.reload(); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  const exportReport = format => {
    const value = format === 'json' ? JSON.stringify(report, null, 2) : reportText(report, focus, ENABLE_FINANCIAL_METRICS);
    const url = URL.createObjectURL(new Blob([value], { type: format === 'json' ? 'application/json' : 'text/markdown;charset=utf-8' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'PMO_Status_' + report.periodStart + '.' + format; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  if (!query.workspaceId) return <WorkspaceRequired />;
  return <section className="pmo-page">
    <div className="pmo-heading"><div><h1>{board ? 'Board Review' : 'Weekly Status Packs'}</h1><p>Saved workspace snapshots with delivery changes, risks and decisions.</p></div><div className="pmo-toolbar pmo-no-print"><button className="btn btn-primary" disabled={busy} onClick={() => perform(() => api.post(query.base + '/reports', {}))}>Create status snapshot</button><button className="btn" disabled={query.loading} onClick={query.reload}>Refresh</button></div></div>
    <PmoError error={error || query.error} /><PmoLoading loading={query.loading} />
    {reports.length > 0 && <div className="pmo-toolbar pmo-no-print"><label>Saved report <select aria-label="Saved report" value={report?.id || ''} onChange={e => { setSelectedId(e.target.value); setReviewNote(''); }}>{reports.map(r => <option key={r.id} value={r.id}>{r.periodStart} · {new Date(r.generatedAt).toLocaleString('en-IN')} · {r.status}</option>)}</select></label><button className="btn" onClick={() => exportReport('md')}>Export Markdown</button><button className="btn" onClick={() => exportReport('json')}>Export source snapshot</button><button className="btn" onClick={() => window.print()}>Print / Save PDF</button></div>}
    {!snapshot && !query.loading && <div className="pmo-empty">Create a status snapshot to start reporting. A weekly draft is also saved automatically while workspace monitoring is running.</div>}
    {snapshot && <div className="pmo-report">
      <div className="pmo-card"><div className="pmo-heading"><h2>{snapshot.workspace.name} · {report.periodStart} to {report.periodEnd}</h2><Badge>{report.status}</Badge></div><p className="pmo-muted">Data captured <DateTime value={report.generatedAt} />. This saved snapshot does not change when the live project changes. {snapshot.previousPeriodStart ? 'Compared with the report from ' + snapshot.previousPeriodStart + '.' : 'No earlier reporting period is available for comparison.'}</p>{board && <label className="pmo-no-print">Discussion focus<textarea value={focus} onChange={e => setFocus(e.target.value)} placeholder="Add the decisions or topics for this board discussion." /></label>}{focus && <p>Discussion focus: {focus}</p>}</div>
      <div className="pmo-grid"><Metric label="Projects" value={snapshot.totals.projects} /><Metric label="Completed this week" value={snapshot.totals.completedThisWeek} /><Metric label="Overdue tasks" value={snapshot.totals.overdueTasks} /><Metric label="Open actions" value={snapshot.totals.openActions} /></div>
      <div className="pmo-card"><h2>Delivery position</h2><div className="pmo-table-wrap"><table className="pmo-table"><thead><tr><th>Project</th><th>Health</th><th>Progress / change</th><th>Baseline / forecast</th><th>Blocked / overdue</th></tr></thead><tbody>{snapshot.projects.map(p => <tr key={p.id}><td><Link to={'/projects/' + p.id}>{p.code} · {p.name}</Link></td><td><Badge>{p.health}</Badge><small>{p.healthReasons.join(' · ') || 'No active delivery exception'}</small></td><td>{p.progress}%<small>{p.progressChange == null ? 'First reporting period' : (p.progressChange >= 0 ? '+' : '') + p.progressChange + ' points since previous period'}</small></td><td>{p.baselineEndDate || 'Baseline not captured'}<small>{p.forecastFinish || 'Forecast needs planning inputs'}{p.varianceDays == null ? '' : ' · ' + p.varianceDays + ' days variance'}</small></td><td>{p.blockedTasks} / {p.overdueTasks}</td></tr>)}</tbody></table></div></div>
      <div className="pmo-card"><h2>Milestones</h2>{snapshot.milestones.length ? <ul className="pmo-events">{snapshot.milestones.map(m => <li key={m.id}>{m.title} · {m.dueDate || 'No due date'} · {m.status}</li>)}</ul> : <p className="pmo-muted">No milestones recorded.</p>}</div>
      <div className="pmo-card"><h2>Risks ranked by recorded severity</h2>{snapshot.risks.length ? <ul className="pmo-events">{snapshot.risks.map(r => <li key={r.id}><strong>{r.title}</strong> · {r.score}/10 · {r.mitigation || 'Mitigation missing'} · Owner {r.ownerId || 'not assigned'}</li>)}</ul> : <p className="pmo-muted">No open risks recorded.</p>}</div>
      <div className="pmo-card"><h2>Decisions needed</h2>{snapshot.decisions.length ? <ul className="pmo-events">{snapshot.decisions.map(d => <li key={d.id}><Link to="/governance">{d.title}</Link> · {d.authorityLevelRequired} approval · Due {d.reviewDueDate || 'not recorded'}</li>)}</ul> : <p className="pmo-muted">No pending change decisions.</p>}</div>
      <div className="pmo-card"><h2>Follow-up actions and source evidence</h2>{snapshot.actions.length ? <ul className="pmo-events">{snapshot.actions.map(a => <li key={a.id}><Link to="/pmo-actions">{a.title}</Link> · Owner {a.ownerId || 'unassigned'} · {a.status}<br />{a.nextAction}<br /><small>Source: {a.sourceType} {a.sourceId} · Recorded {a.evidence.sourceUpdatedAt ? new Date(a.evidence.sourceUpdatedAt).toLocaleString('en-IN') : 'date unavailable'}</small></li>)}</ul> : <p className="pmo-muted">No active follow-up actions.</p>}</div>
      {ENABLE_FINANCIAL_METRICS && <div className="pmo-grid"><Metric label="Recorded approved budget (₹)" value={formatRupees(snapshot.totals.budget)} /><Metric label="Recorded spend (₹)" value={formatRupees(snapshot.totals.spent)} /></div>}
      <div className="pmo-card"><h2>Planning assumptions</h2><p className="pmo-muted">{snapshot.assumptions}</p><p className="pmo-muted">Missing dates or owners are shown as missing inputs. RAG reflects recorded delivery exceptions; it is not a calibrated statistical prediction.</p></div>
      <div className="pmo-card">{report.status === 'Approved' ? <><h2>Review recorded</h2><p>{report.reviewNote}</p><p className="pmo-muted">Signed off by {report.signedOffBy} · <DateTime value={report.signedOffAt} /></p></> : <form className="pmo-no-print" onSubmit={e => { e.preventDefault(); void perform(() => api.post(query.base + '/reports/' + report.id + '/sign-off', { note: reviewNote })); }}><h2>Review and sign off</h2><textarea aria-label="Report review note" required maxLength={4000} value={reviewNote} onChange={e => setReviewNote(e.target.value)} placeholder="Record your review and decisions for this reporting period." /><button className="btn btn-primary" disabled={busy || !reviewNote.trim()}>Sign off this snapshot</button></form>}</div>
    </div>}
  </section>;
}
