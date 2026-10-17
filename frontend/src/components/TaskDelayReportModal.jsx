import { useEffect, useState } from 'react';
import { AlertCircle, CalendarClock, CheckCircle2, MessageSquare, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import { todayInTimezone } from '../utils/workspaceDate';
import { taskDelayAction, taskDueDate } from '../utils/taskDelay';
import './TaskDelayReportModal.css';

const reasons = [
  ['dependency', 'Waiting for another task'],
  ['resource', 'Resource or capacity'],
  ['approval', 'Awaiting approval'],
  ['client', 'Client input'],
  ['scope', 'Scope changed'],
  ['other', 'Other']
];
const openStatuses = ['Open', 'Acknowledged', 'More Info Requested', 'Change Control Pending'];

export default function TaskDelayReportModal({ task, project, timezone = 'Asia/Kolkata', onSaved, onClose }) {
  const { state } = useApp();
  const [requestMode, setRequestMode] = useState('date');
  const [reasonCode, setReasonCode] = useState('');
  const [description, setDescription] = useState('');
  const [proposedDate, setProposedDate] = useState('');
  const [reply, setReply] = useState('');
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [busy, setBusy] = useState(false);
  const [doneMessage, setDoneMessage] = useState('');
  const taskId = task?.id;
  const today = todayInTimezone(timezone);
  const tomorrow = new Date(Date.parse(`${today}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
  const currentDue = taskDueDate(task);
  const eligible = taskDelayAction(task, state.currentUser?.id, today, null) === 'propose';
  const activeReport = reports.find(report => openStatuses.includes(report.status));

  useEffect(() => {
    if (!taskId) return;
    let active = true;
    api.get(`/task-delay-reports/tasks/${encodeURIComponent(taskId)}`)
      .then(data => { if (active) setReports(Array.isArray(data) ? data : []); })
      .catch(error => { if (active) setFetchError(error.message || 'Report could not be loaded.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [taskId]);

  useEffect(() => {
    if (!task) return;
    const onKeyDown = event => { if (event.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [task, busy, onClose]);

  if (!task) return null;

  const retryLoad = async () => {
    setLoading(true);
    setFetchError('');
    try {
      const data = await api.get(`/task-delay-reports/tasks/${encodeURIComponent(task.id)}`);
      setReports(Array.isArray(data) ? data : []);
    } catch (error) { setFetchError(error.message || 'Report could not be loaded.'); }
    finally { setLoading(false); }
  };

  const submit = async event => {
    event.preventDefault();
    if (busy) return;
    const details = description.trim();
    if (!eligible || !reasonCode || details.length < 10 || details.length > 2000 || (requestMode === 'date' && (!proposedDate || proposedDate <= today))) {
      setSubmitError('Choose a reason, describe the delay, and select a future date.');
      return;
    }
    setBusy(true);
    setSubmitError('');
    try {
      const report = await api.post(`/task-delay-reports/tasks/${encodeURIComponent(task.id)}`, {
        requestType: requestMode === 'date' ? 'date_proposal' : 'support',
        reasonCode,
        description: details,
        proposedDate: requestMode === 'date' ? proposedDate : null
      });
      onSaved?.(report);
      setDoneMessage(requestMode === 'date'
        ? 'Your proposed date was sent to the PMO and project manager. The current deadline stays until approval.'
        : 'Your delay report was sent to the PMO and project manager.');
    } catch (error) {
      setSubmitError(error.message || 'The request could not be sent.');
      if (error.status === 409) void retryLoad();
    } finally { setBusy(false); }
  };

  const sendReply = async event => {
    event.preventDefault();
    if (busy || !activeReport || reply.trim().length < 10) return;
    setBusy(true);
    setSubmitError('');
    try {
      const report = await api.post(`/task-delay-reports/${encodeURIComponent(activeReport.id)}/reply`, { note: reply.trim() });
      onSaved?.(report);
      setDoneMessage('Your reply was sent to the PMO and project manager.');
    } catch (error) { setSubmitError(error.message || 'The reply could not be sent.'); }
    finally { setBusy(false); }
  };

  const canSubmit = reasonCode && description.trim().length >= 10 && description.trim().length <= 2000 && (requestMode === 'support' || proposedDate > today);

  return (
    <div className="modal-overlay" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <div className="modal delay-report-modal" role="dialog" aria-modal="true" aria-labelledby="delay-report-title">
        <header className="delay-report-header">
          <div className="delay-report-heading">
            <span className="delay-report-icon"><CalendarClock size={20} /></span>
            <div>
              <h2 id="delay-report-title">{activeReport ? 'Delay request status' : requestMode === 'date' ? 'Propose a new date' : 'Request support'}</h2>
              <p>{project?.name || 'Project task'} · {task.status || 'To Do'}</p>
            </div>
          </div>
          <button type="button" className="delay-report-close" onClick={onClose} aria-label="Close request" disabled={busy}><X size={18} /></button>
        </header>

        <div className="delay-report-body">
          <div className="delay-report-task">
            <strong>{task.title}</strong>
            <div className="delay-report-dates">
              <span>Current deadline <b>{currentDue || 'Not set'}</b></span>
              <span>Today <b>{today}</b></span>
            </div>
          </div>

          {doneMessage ? (
            <div className="delay-report-notice is-success" role="status"><CheckCircle2 size={18} /><p>{doneMessage}</p></div>
          ) : loading ? (
            <p className="delay-report-muted" role="status">Loading the latest request...</p>
          ) : fetchError ? (
            <div className="delay-report-notice" role="alert"><AlertCircle size={18} /><div><p>{fetchError}</p><button type="button" className="btn btn-ghost" onClick={retryLoad}>Retry</button></div></div>
          ) : activeReport ? (
            <div className="delay-report-existing">
              <div className="delay-report-notice"><AlertCircle size={18} /><p>A request is already open for this task. You can follow its status here.</p></div>
              <div className="delay-report-existing-head"><strong>Request status</strong><span>{activeReport.status}</span></div>
              <div className="delay-report-dates">
                <span>Original deadline <b>{activeReport.originalDueDate || 'Not recorded'}</b></span>
                <span>Proposed deadline <b>{activeReport.proposedDate || 'No date proposed'}</b></span>
              </div>
              <p className="delay-report-existing-description">{activeReport.description}</p>
              {activeReport.managerNote && <p className="delay-report-manager-note"><strong>PMO response</strong><br />{activeReport.managerNote}</p>}
              {activeReport.status === 'Change Control Pending' && <p className="delay-report-muted">The proposed date affects a project milestone or end date. The current task deadline stays in place until Change Control approves it.</p>}
              {activeReport.status === 'More Info Requested' && (
                <form id="delay-report-reply-form" className="delay-report-form" onSubmit={sendReply}>
                  <label htmlFor="delay-report-reply">Reply to PMO</label>
                  <textarea id="delay-report-reply" required minLength={10} maxLength={2000} rows={4} value={reply} onChange={event => setReply(event.target.value)} placeholder="Add the details requested by the PMO." />
                  <small>{reply.trim().length}/2000 characters · at least 10 required</small>
                </form>
              )}
            </div>
          ) : !eligible ? (
            <div className="delay-report-notice" role="status"><AlertCircle size={18} /><p>Only the assigned owner of an open, overdue task can propose a new date.</p></div>
          ) : (
            <form id="delay-report-request-form" className="delay-report-form" onSubmit={submit}>
              <div className="delay-report-mode" role="group" aria-label="Request type">
                <button type="button" className={requestMode === 'date' ? 'is-active' : ''} aria-pressed={requestMode === 'date'} onClick={() => setRequestMode('date')}><CalendarClock size={15} /> Propose new date</button>
                <button type="button" className={requestMode === 'support' ? 'is-active' : ''} aria-pressed={requestMode === 'support'} onClick={() => setRequestMode('support')}><MessageSquare size={15} /> Request support</button>
              </div>
              <div className="delay-report-field">
                <label htmlFor="delay-report-reason">Reason <span>Required</span></label>
                <select id="delay-report-reason" required value={reasonCode} onChange={event => setReasonCode(event.target.value)}>
                  <option value="">Choose a reason</option>
                  {reasons.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </div>
              <div className="delay-report-field">
                <label htmlFor="delay-report-description">What happened? <span>Required</span></label>
                <textarea id="delay-report-description" required minLength={10} maxLength={2000} rows={4} value={description} onChange={event => setDescription(event.target.value)} placeholder="Explain the blocker, its impact, and what is needed to finish." />
                <small>{description.trim().length}/2000 characters · at least 10 required</small>
              </div>
              {requestMode === 'date' && <div className="delay-report-field">
                <label htmlFor="delay-report-date">New completion date <span>Required</span></label>
                <input id="delay-report-date" type="date" required min={tomorrow} value={proposedDate} onChange={event => setProposedDate(event.target.value)} />
                <small>Choose a date after today in the workspace timezone.</small>
              </div>}
              <div className="delay-report-notice is-neutral"><AlertCircle size={16} /><p>{requestMode === 'date' ? 'The current deadline remains unchanged until the PMO or manager approves the request. Milestone changes may need Change Control approval.' : 'Your report goes to the PMO and project manager. Reporting a delay does not change the task deadline.'}</p></div>
            </form>
          )}
          {submitError && <p className="delay-report-error" role="alert">{submitError}</p>}
        </div>

        <footer className="delay-report-footer">
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>{doneMessage ? 'Done' : 'Close'}</button>
          {!doneMessage && !loading && !fetchError && activeReport?.status === 'More Info Requested' && <button type="submit" form="delay-report-reply-form" className="btn btn-primary" disabled={busy || reply.trim().length < 10}>{busy ? 'Sending...' : 'Send reply'}</button>}
          {!doneMessage && !loading && !fetchError && !activeReport && eligible && <button type="submit" form="delay-report-request-form" className="btn btn-primary" disabled={busy || !canSubmit}>{busy ? 'Sending...' : requestMode === 'date' ? 'Send proposed date' : 'Send support request'}</button>}
        </footer>
      </div>
    </div>
  );
}
