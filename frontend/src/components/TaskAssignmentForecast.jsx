import { useEffect, useRef, useState } from 'react';
import { api } from '../services/api';
import ROLE_LABELS from '../../../shared/role-labels.json';
import { assignmentLabel } from '../utils/assignmentIdentity';

export default function TaskAssignmentForecast({ workspaceId, draftKey, localMembers, assignmentCandidates = [], assignmentLoaded = false, assigneeId, onSelect, onSuggestionChange, onRetry }) {
  const draft = JSON.parse(draftKey);
  delete draft.refresh;
  const [open, setOpen] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [response, setResponse] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [focusIndex, setFocusIndex] = useState(-1);
  const trigger = useRef(null);
  const optionRefs = useRef([]);
  const suppressFocus = useRef(false);
  const sequence = useRef(0);

  useEffect(() => {
    const current = ++sequence.current;
    const controller = new AbortController();
    setResponse(null);
    onSuggestionChange(null);
    setError('');
    if (!workspaceId || !draft.project_id || !draft.task_type || !draft.primary_skill_id) { setLoading(false); return () => controller.abort(); }
    setLoading(true);
    const timer = setTimeout(() => {
      api.post(`/workspaces/${encodeURIComponent(workspaceId)}/task-suggestions`, draft, { signal: controller.signal })
        .then(result => {
          if (current !== sequence.current || controller.signal.aborted) return;
          setResponse(result);
          onSuggestionChange(result);
          setLoading(false);
        })
        .catch(requestError => {
          if (current !== sequence.current || controller.signal.aborted) return;
          setError([400, 401, 403, 404].includes(requestError.status) ? requestError.message : 'The suggestion service is unavailable.');
          setLoading(false);
        });
    }, 500);
    return () => { clearTimeout(timer); controller.abort(); };
  // draftKey is a stable serialization of all request inputs, including estimate.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId, draftKey]);

  const recommended = response?.recommended || [];
  const alternatives = response?.alternatives || [];
  const assignmentById = new Map(assignmentCandidates.map(person => [person.id, person]));
  const allMembers = response?.all_members || (assignmentLoaded ? assignmentCandidates : localMembers.map(member => ({ id: member.id, name: member.name, role: ROLE_LABELS[member.role], email: member.email })));
  const options = [...recommended, ...(showMore ? alternatives : []), ...allMembers];
  const selected = allMembers.find(member => member.id === assigneeId) || recommended.find(member => member.id === assigneeId);
  const label = person => assignmentLabel(person, assignmentById.get(person?.id));
  const close = () => { setOpen(false); setFocusIndex(-1); suppressFocus.current = true; trigger.current?.focus(); };
  const move = step => {
    if (!open) setOpen(true);
    if (!options.length) return;
    const next = focusIndex < 0 ? (step > 0 ? 0 : options.length - 1) : (focusIndex + step + options.length) % options.length;
    setFocusIndex(next);
    setTimeout(() => optionRefs.current[next]?.focus(), 0);
  };
  const choose = id => { onSelect(id); close(); };
  const optionKey = event => {
    if (event.key === 'ArrowDown') { event.preventDefault(); move(1); }
    if (event.key === 'ArrowUp') { event.preventDefault(); move(-1); }
    if (event.key === 'Escape') { event.preventDefault(); close(); }
  };
  const renderCard = (person, index, detailed) => <div key={`${detailed ? 'ranked' : 'member'}-${person.id}`}>
    <button
    type="button"
    role="option"
    aria-selected={assigneeId === person.id}
    ref={element => { optionRefs.current[index] = element; }}
    onClick={() => choose(person.id)}
    className="task-suggestion-option"
  >
    <span className="task-suggestion-heading"><strong>{label(person)}</strong>{detailed && index === 0 && <span className="task-best-badge">Best ranked</span>}</span>
    <small>{person.role}</small>
    {detailed && <><span className="task-suggestion-reasons">{person.reasons?.filter(reason => !reason.startsWith('Model estimate ')).slice(0, 3).map((reason, position) => <small key={position}>{reason}</small>)}</span>
      <small className="task-model-estimate">{person.model_estimate_hours == null ? 'Model estimate unavailable' : `Model estimate ${person.model_estimate_hours} h (${person.estimate_source === 'team average' ? 'team average, ' : ''}${person.confidence} confidence)`}</small>
    </>}
    </button>
    {person.details && <details className="task-suggestion-details"><summary>Ranking details</summary><small>Load: {person.details.load_percentage == null ? 'Unknown' : `${Math.round(person.details.load_percentage * 100)}%`}; assignments in 30 days: {person.details.assignments_30_days}</small></details>}
  </div>;
  const best = recommended[0];
  const weeks = response?.forecast?.weeks || [];
  const gapLabel = value => value > 0 ? `+${value.toFixed(1)} h deficit` : value < 0 ? `${value.toFixed(1)} h spare` : '0 h balanced';

  return <>
    <div className="form-group task-picker-wrap">
      <label className="form-label" htmlFor="task-assignee-picker">Assignee</label>
      <button id="task-assignee-picker" type="button" ref={trigger} className="form-select task-picker-trigger" role="combobox" aria-expanded={open} aria-controls="task-assignee-options" onClick={() => setOpen(true)} onFocus={() => { if (suppressFocus.current) suppressFocus.current = false; else setOpen(true); }} onKeyDown={event => { if (event.key === 'ArrowDown') { event.preventDefault(); move(1); } if (event.key === 'Escape') { event.preventDefault(); close(); } }}>
        {selected ? label(selected) : 'Select assignee'}
      </button>
      {best && !loading && <div className="task-assignee-comparison" aria-live="polite">
        <span className="task-best-badge">Best ranked match</span>
        <strong>{label(best)}</strong>
        <p>{assigneeId && assigneeId !== best.id ? `${selected ? label(selected) : 'Your selection'} is selected. ${label(best)} ranks first among qualified members for this task.` : 'Ranks first among qualified members for this task.'} Ranking uses {response?.dates_missing || response?.leave_status === 'unknown' ? 'current load' : 'task-window load and known leave'}, then recent assignment count.</p>
      </div>}
      {open && <div id="task-assignee-options" className="task-picker-options" role="listbox" aria-label="Assignee suggestions" onKeyDown={optionKey}>
        {!draft.task_type || !draft.primary_skill_id ? <p>Choose a task type and primary skill to see suggestions.</p> : loading ? <p>Loading suggestions…</p> : null}
        {error && <p role="alert">Suggestions couldn't load. {error} You can still choose from All members. <button type="button" className="task-inline-retry" onClick={onRetry}>Retry</button></p>}
        {response?.offline && <p>Based on skills and availability only. The estimate model is offline.</p>}
        {response?.leave_status === 'stale' && <p>Leave data last synced {String(response.leave_last_synced).slice(0, 10)}. Availability may be out of date.</p>}
        {response?.leave_status === 'unknown' && <p>{response.forecast?.sample_data ? 'Workspace leave data is unavailable. The forecast below uses sample leave.' : 'Leave data not available.'}</p>}
        {response?.dates_missing && <p>Add a due date to check availability. Ranking uses skills and current load only.</p>}
        {response && !recommended.length && <p>No one in this workspace holds all required skills. Adjust the skills or choose manually.</p>}
        <h4>Recommended for this task</h4>
        {recommended.map((person, index) => renderCard(person, index, true))}
        {alternatives.length > 0 && !showMore && <button type="button" className="btn" onClick={() => setShowMore(true)}>Show {alternatives.length} more</button>}
        {showMore && alternatives.map((person, index) => renderCard(person, recommended.length + index, true))}
        {response && <p>Not qualified: {response.not_qualified_count} members (missing a required skill).</p>}
        <h4>All members</h4>
        {allMembers.map((person, index) => renderCard(person, recommended.length + (showMore ? alternatives.length : 0) + index, false))}
      </div>}
    </div>
    <section className="task-forecast-panel" aria-label="Forecast for this task">
      <header className="task-forecast-header"><div><span className="task-forecast-eyebrow">SKILL CAPACITY</span><h3>Forecast for this task</h3></div>{weeks.length > 0 && <span className="task-forecast-count">{weeks.length} week{weeks.length === 1 ? '' : 's'}</span>}</header>
      {draft.primary_skill_id && draft.start_date && draft.due_date && draft.estimated_hours == null && <p className="task-forecast-notice">No estimate entered. This task is not counted in the forecast.</p>}
      {!draft.primary_skill_id || !draft.start_date || !draft.due_date ? <p className="task-forecast-state">Set a primary skill and dates to see the forecast.</p> : error ? <p className="task-forecast-state" role="alert">Forecast couldn't load. {error} <button type="button" className="task-inline-retry" onClick={onRetry}>Retry forecast</button></p> : loading || !response ? <p className="task-forecast-state">Loading forecast…</p> : <>
        {response.forecast?.sample_data && <p className="task-forecast-notice" role="note">Sample forecast for illustration. The workspace does not yet have enough recent time entries for this skill; these figures use sample work and leave data.</p>}
        <p className="task-forecast-leave">{response.forecast?.sample_data ? 'Sample leave: one day in the first forecast week.' : response.forecast?.leave_status === 'current' ? `Leave last synced ${String(response.forecast.leave_last_synced).slice(0, 10)}.` : response.forecast?.leave_status === 'stale' ? 'Leave data may be out of date.' : 'Leave data not available.'}</p>
        {weeks.length === 0 && <p className="task-forecast-state">No upcoming weeks fall in this task window.</p>}
        <div className="task-forecast-weeks">{weeks.map(week => <article key={week.week_start} className="task-forecast-week">
          <div className="task-forecast-week-head"><strong>Week of {week.week_start}</strong>{week.status !== 'Not shown' && <span>{response.forecast?.sample_data ? 'Sample data' : `Confidence: ${week.confidence}`}</span>}</div>
          {week.status === 'Not shown' ? <p>Not shown</p> : <div className="task-forecast-metrics">
            <div><span>Demand (P50)</span><strong>{week.demand_p50} h</strong><small>{week.demand_range ? `Range ${week.demand_range[0]}–${week.demand_range[1]} h` : 'Range unavailable'}</small></div>
            <div><span>Supply</span><strong>{week.supply} h</strong>{week.supply_provisional && <small>Leave unverified</small>}</div>
            <div><span>Current gap</span><strong className={week.gap > 0 ? 'task-gap-deficit' : 'task-gap-spare'}>{gapLabel(week.gap)}</strong></div>
            <div><span>If this task is added</span><strong className={week.if_added_gap > 0 ? 'task-gap-deficit' : 'task-gap-spare'}>{gapLabel(week.if_added_gap)}</strong>{week.becomes_deficit && <small className="task-gap-deficit">Moves from spare capacity to deficit</small>}</div>
          </div>}
        </article>)}</div>
      </>}
      <p className="task-forecast-footer">Demand is the higher of committed work and the forecast. Public holidays are not counted as leave.</p>
    </section>
  </>;
}
