import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Download, FileSpreadsheet, Search, Upload, X } from 'lucide-react';
import { api } from '../services/api';
import { useApp } from '../context/AppContext';
import useAssignmentCandidates from '../hooks/useAssignmentCandidates';
import { assignmentLabel } from '../utils/assignmentIdentity';
import { plannedDateLabel, plannedTimeLabel } from '../utils/taskPlanDisplay';
import './ImportKanbanModal.css';

const PAGE_SIZE = 50;
const templateUrl = `${import.meta.env.VITE_API_URL || '/api'}/tasks/import/template`;
const visibleIssues = (row, completionDates, ownerAssignments) => row.issues.filter(issue =>
  !((issue === 'Completed task needs an actual completion date' || issue === 'Existing completed task needs an actual completion date') && completionDates[row.sourceKey]) &&
  !((issue === 'Owner is not a workspace member' || issue === 'Ambiguous owner') && ownerAssignments[row.ownerText]));
const rowCategory = (row, completionDates, ownerAssignments) => row.invalid ? 'invalid' : row.needsCompletionDate ? 'review' : row.duplicate ? 'duplicate' : visibleIssues(row, completionDates, ownerAssignments).length ? 'review' : 'ready';

export default function ImportKanbanModal({ isOpen, onClose, projects, workspaceId, defaultProjectId, initialFile = null, onImported }) {
  const { state } = useApp();
  const canViewAssignmentIds = ['pmo', 'manager'].includes(state.currentUser?.role);
  const { byId: assignmentById } = useAssignmentCandidates(workspaceId, Boolean(isOpen && canViewAssignmentIds));
  const ownerLabel = member => canViewAssignmentIds ? assignmentLabel(member, assignmentById.get(member?.id)) : member?.name;
  const [projectId, setProjectId] = useState('');
  const [file, setFile] = useState(null);
  const [dateOrder, setDateOrder] = useState('');
  const [preview, setPreview] = useState(null);
  const [selected, setSelected] = useState([]);
  const [completionDates, setCompletionDates] = useState({});
  const [ownerAssignments, setOwnerAssignments] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [page, setPage] = useState(1);
  const previousContext = useRef({ isOpen: false, workspaceId: null });

  useEffect(() => {
    if (isOpen && (!previousContext.current.isOpen || previousContext.current.workspaceId !== workspaceId)) {
      setProjectId(defaultProjectId || ''); setFile(initialFile); setDateOrder(''); setPreview(null);
      setSelected([]); setCompletionDates({}); setOwnerAssignments({}); setError(''); setResult(null); setQuery(''); setCategory('all'); setPage(1);
    }
    previousContext.current = { isOpen, workspaceId };
  }, [isOpen, workspaceId, defaultProjectId, initialFile]);
  useEffect(() => {
    if (!isOpen) return undefined;
    const closeOnEscape = event => { if (event.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [isOpen, busy, onClose]);

  const eligible = useMemo(() => projects.filter(project => project.workspace_id === workspaceId), [projects, workspaceId]);
  const unmatchedOwners = useMemo(() => [...new Set((preview?.rows || []).filter(row => row.ownerText && !row.assigneeId).map(row => row.ownerText))], [preview]);
  const counts = useMemo(() => (preview?.rows || []).reduce((totals, row) => {
    totals[rowCategory(row, completionDates, ownerAssignments)] += 1;
    return totals;
  }, { ready: 0, review: 0, invalid: 0, duplicate: 0 }), [preview, completionDates, ownerAssignments]);
  const canSelect = row => !row.invalid && (!row.duplicate || row.needsCompletionDate) && (row.status !== 'Completed' || row.actualEnd || completionDates[row.sourceKey]);
  const selectable = (preview?.rows || []).filter(canSelect);
  const filtered = useMemo(() => (preview?.rows || []).filter(row => {
    if (category !== 'all' && rowCategory(row, completionDates, ownerAssignments) !== category) return false;
    const search = query.trim().toLowerCase();
    return !search || [row.title, row.externalCode, row.sheet, row.ownerText, row.status].some(value => String(value || '').toLowerCase().includes(search));
  }), [preview, category, query, completionDates, ownerAssignments]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const visible = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  if (!isOpen) return null;

  const clearPreview = () => { setPreview(null); setSelected([]); setCompletionDates({}); setOwnerAssignments({}); setResult(null); setError(''); setPage(1); };
  const loadPreview = async event => {
    event.preventDefault();
    if (!projectId || !file) { setError('Choose a project and a workbook.'); return; }
    setBusy(true); setError(''); setPreview(null); setResult(null);
    try {
      const data = new FormData();
      data.append('projectId', projectId);
      data.append('dateOrder', dateOrder);
      data.append('file', file);
      const next = await api.upload('/tasks/import/preview', data);
      setPreview(next);
      setCompletionDates({}); setOwnerAssignments({});
      setSelected(next.rows.filter(row => !row.invalid && !row.duplicate && row.issues.length === 0).map(row => row.sourceKey));
      setCategory('all'); setQuery(''); setPage(1);
    } catch (err) {
      setError(err.status === 404 && err.message === 'Not found'
        ? 'The backend is running an older version. Restart it and try again.' : err.message);
    } finally { setBusy(false); }
  };
  const refreshBoard = async () => {
    try { await onImported(projectId); setError(''); }
    catch { setError('The tasks were imported, but the board could not refresh. Reload the page to see them.'); }
  };
  const commit = async () => {
    if (!selected.length || !preview) return;
    setBusy(true); setError('');
    try {
      const saved = await api.post('/tasks/import/commit', { token: preview.token, selectedKeys: selected, completionDates,
        ownerAssignments: Object.fromEntries(Object.entries(ownerAssignments).filter(([, userId]) => userId)) });
      setResult(saved);
      setPreview(null);
      await refreshBoard();
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };
  const setFilter = value => { setCategory(value); setPage(1); };
  const toggle = (key, checked) => setSelected(current => checked ? [...current, key] : current.filter(item => item !== key));

  return <div className="kanban-import-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <section className="kanban-import-dialog" role="dialog" aria-modal="true" aria-label="Import Excel to Kanban">
      <header className="kanban-import-header">
        <div className="kanban-import-heading"><span className="kanban-import-icon"><FileSpreadsheet size={22} /></span><div><h2>Import Excel to Kanban</h2><p>Map workbook activities into a project. Review every row before saving.</p></div></div>
        <button type="button" className="kanban-import-close" onClick={onClose} disabled={busy} aria-label="Close import"><X size={20} /></button>
      </header>

      <div className="kanban-import-template"><div><strong>Start with the PMO plan format</strong><span>Fill Sheet1 with your tasks. Examples shows 10 real rows from your KRC plan and is ignored during import.</span></div><a className="kanban-import-template-link" href={templateUrl} download="PMO_Kanban_Plan_Template_v3.xlsx"><Download size={16} /> Download Excel template</a></div>

      <form className="kanban-import-form" onSubmit={loadPreview}>
        <label className="kanban-import-field">Project
          <select required className="form-select" value={projectId} disabled={busy} onChange={event => { setProjectId(event.target.value); clearPreview(); }}>
            <option value="">Choose a project</option>{eligible.map(project => <option key={project.id} value={project.id}>{project.code ? `${project.code} · ` : ''}{project.name}</option>)}
          </select>
        </label>
        <label className="kanban-import-field">Workbook
          <input required={!file} className="kanban-import-file" type="file" accept=".xlsx,.xls,.csv" disabled={busy} onChange={event => { setFile(event.target.files?.[0] || null); clearPreview(); }} />
          <span className="kanban-import-hint">{file ? `Selected: ${file.name}` : 'Excel or CSV, up to 10 MB'}</span>
        </label>
        <label className="kanban-import-field">Date format for 02/03/2026
          <select className="form-select" value={dateOrder} disabled={busy} onChange={event => { setDateOrder(event.target.value); clearPreview(); }}>
            <option value="">Ask me if ambiguous</option>
            <option value="DMY">Day / month / year (2 March)</option>
            <option value="MDY">Month / day / year (3 February)</option>
          </select>
        </label>
        <button className="btn btn-primary kanban-import-preview-button" type="submit" disabled={busy || !eligible.length}><Upload size={16} /> {busy && !result ? 'Reading workbook…' : 'Preview tasks'}</button>
      </form>
      {!eligible.length && <p className="kanban-import-warning">There are no projects in this workspace.</p>}
      {error && <div role="alert" className="kanban-import-alert"><AlertTriangle size={17} /><span>{error}</span>{result && <button type="button" className="btn btn-ghost" onClick={refreshBoard}>Retry refresh</button>}</div>}

      {result && <div className="kanban-import-success" role="status"><CheckCircle2 size={20} /><div><strong>{result.created.length} tasks imported</strong><p>{(result.updated || []).length} completion dates repaired · {result.links.length} dependencies linked · {result.skipped.length} duplicates skipped</p></div></div>}
      {result?.warnings?.length > 0 && <div className="kanban-import-notices"><strong>Dependencies needing review</strong><ul>{result.warnings.map((warning, index) => <li key={`${warning}-${index}`}>{warning}</li>)}</ul></div>}

      {preview && <div className="kanban-import-review">
        <div className="kanban-import-summary">
          <div><h3>Review task mapping</h3><p>{preview.rows.length} rows found · Preview expires in {preview.expiresInMinutes} minutes{counts.review ? ' · Rows needing review are not selected automatically' : ''}</p></div>
          <div className="kanban-import-stats"><span>{counts.ready} ready</span><span>{counts.review} review</span><span>{counts.invalid} invalid</span><span>{counts.duplicate} duplicates</span></div>
        </div>
        {preview.warnings.length > 0 && <div className="kanban-import-notices"><strong>Workbook notes</strong><ul>{preview.warnings.map((warning, index) => <li key={`${warning}-${index}`}>{warning}</li>)}</ul></div>}
        {unmatchedOwners.length > 0 && <div className="kanban-import-owner-map">
          <div className="kanban-import-owner-heading"><strong>Match workbook owners</strong><span>Choose an active workspace member for each source owner. Rows without a match can be imported unassigned.</span></div>
          <div className="kanban-import-owner-grid">{unmatchedOwners.map(owner => <label key={owner} className="kanban-import-owner-field"><span>{owner}</span><select className="form-select" value={ownerAssignments[owner] || ''} disabled={busy} onChange={event => setOwnerAssignments(current => ({ ...current, [owner]: event.target.value }))}><option value="">Leave unassigned</option>{(preview.members || []).map(member => <option key={member.id} value={member.id}>{ownerLabel(member)}</option>)}</select></label>)}</div>
        </div>}
        <div className="kanban-import-toolbar">
          <div className="kanban-import-tabs" role="group" aria-label="Filter import rows">{[
            ['all', 'All', preview.rows.length], ['ready', 'Ready', counts.ready], ['review', 'Needs review', counts.review], ['invalid', 'Invalid', counts.invalid], ['duplicate', 'Duplicates', counts.duplicate]
          ].map(([value, label, count]) => <button type="button" key={value} className={category === value ? 'active' : ''} aria-pressed={category === value} onClick={() => setFilter(value)}>{label} <span>{count}</span></button>)}</div>
          <label className="kanban-import-search"><Search size={15} /><input aria-label="Search workbook rows" placeholder="Search tasks, codes, owners" value={query} onChange={event => { setQuery(event.target.value); setPage(1); }} /></label>
        </div>
        <div className="kanban-import-table-wrap"><table className="kanban-import-table"><thead><tr><th scope="col">Import</th><th scope="col">Source</th><th scope="col">Task and owner</th><th scope="col">Schedule</th><th scope="col">Status</th><th scope="col">Review</th></tr></thead><tbody>
          {visible.map(row => <tr key={row.sourceKey} className={row.invalid || (row.duplicate && !row.needsCompletionDate) ? 'kanban-import-muted' : ''}>
            <td><input type="checkbox" aria-label={`Import ${row.sheet} row ${row.rowNumber}`} disabled={!canSelect(row) || busy} checked={selected.includes(row.sourceKey)} onChange={event => toggle(row.sourceKey, event.target.checked)} /></td>
            <td><strong>{row.sheet}</strong><small>Row {row.rowNumber}{row.externalCode ? ` · ${row.externalCode}` : ''}</small></td>
            <td><strong>{row.title}</strong><small>{row.assigneeId ? `${row.ownerText} → ${ownerLabel((preview.members || []).find(member => member.id === row.assigneeId)) || 'Workspace member'}` : ownerAssignments[row.ownerText] ? `${row.ownerText} → ${ownerLabel((preview.members || []).find(member => member.id === ownerAssignments[row.ownerText])) || 'Workspace member'}` : row.ownerText ? `Source owner: ${row.ownerText} · unassigned` : 'Unassigned'}{row.estimatedHours != null ? ` · ${row.estimatedHours}h` : ''}</small></td>
            <td><span>Start {plannedDateLabel(row.plannedStart) || 'not set'}{row.plannedStartTime ? ` · ${plannedTimeLabel(row.plannedStartTime, row.plannedTimeZone)}` : ''}</span><small>Finish / due {plannedDateLabel(row.deadline) || 'not set'}{row.plannedEndTime ? ` · ${plannedTimeLabel(row.plannedEndTime, row.plannedTimeZone)}` : ''}</small>{row.status === 'Completed' && !row.actualEnd && (!row.duplicate || row.needsCompletionDate) && !row.invalid && <label className="kanban-import-completed-date">Actual completion date<input type="date" aria-label={`Actual completion date for ${row.sheet} row ${row.rowNumber}`} value={completionDates[row.sourceKey] || ''} disabled={busy} onChange={event => {
              const value = event.target.value;
              setCompletionDates(current => ({ ...current, [row.sourceKey]: value }));
              if (!value) setSelected(current => current.filter(item => item !== row.sourceKey));
            }} /></label>}</td>
            <td><span className="kanban-import-status">{row.status}</span></td>
            <td><span className={`kanban-import-badge ${rowCategory(row, completionDates, ownerAssignments)}`}>{rowCategory(row, completionDates, ownerAssignments) === 'ready' ? 'Ready' : rowCategory(row, completionDates, ownerAssignments) === 'review' ? 'Review' : rowCategory(row, completionDates, ownerAssignments) === 'duplicate' ? 'Duplicate' : 'Invalid'}</span>{visibleIssues(row, completionDates, ownerAssignments).length > 0 && <small className="kanban-import-issues">{visibleIssues(row, completionDates, ownerAssignments).join('; ')}</small>}{row.status === 'Completed' && !row.actualEnd && completionDates[row.sourceKey] && <small>Completion date added. Select this row to {row.needsCompletionDate ? 'repair' : 'import'}.</small>}</td>
          </tr>)}
          {!visible.length && <tr><td colSpan="6" className="kanban-import-empty">No rows match this filter.</td></tr>}
        </tbody></table></div>
        {pageCount > 1 && <div className="kanban-import-pager"><span>Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, filtered.length)} of {filtered.length}</span><button type="button" className="btn btn-ghost" disabled={page === 1} onClick={() => setPage(value => value - 1)} aria-label="Previous page"><ChevronLeft size={16} /></button><span>Page {page} of {pageCount}</span><button type="button" className="btn btn-ghost" disabled={page === pageCount} onClick={() => setPage(value => value + 1)} aria-label="Next page"><ChevronRight size={16} /></button></div>}
        <footer className="kanban-import-footer"><div><strong>{selected.length} of {selectable.length} available rows selected</strong><div className="kanban-import-selection"><button type="button" onClick={() => setSelected(selectable.map(row => row.sourceKey))}>Select available</button><button type="button" onClick={() => setSelected([])}>Clear</button></div></div><button type="button" className="btn btn-primary" disabled={busy || !selected.length} onClick={commit}>{busy ? 'Saving…' : `Save ${selected.length} selected`}</button></footer>
      </div>}
    </section>
  </div>;
}
