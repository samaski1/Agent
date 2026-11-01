import { useEffect, useState } from 'react';
import { Download, Mail, X } from 'lucide-react';
import { api, tabFetch } from '../../services/api';

export default function ReportEmailActions({ base, report, canSend }) {
  const [open, setOpen] = useState(false);
  const [recipients, setRecipients] = useState([]);
  const [deliveries, setDeliveries] = useState([]);
  const [selected, setSelected] = useState([]);
  const [enabled, setEnabled] = useState(null);
  const [deliveryMode, setDeliveryMode] = useState('off');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    let active = true;
    if (canSend) api.get('/outlook/status').then(value => { if (active) { setEnabled(value.reportEmailEnabled); setDeliveryMode(value.deliveryMode); } }).catch(() => { if (active) setEnabled(false); });
    return () => { active = false; };
  }, [canSend]);
  useEffect(() => { setOpen(false); setSelected([]); setDeliveries([]); setMessage(''); }, [base, report?.id]);

  const download = async () => {
    if (!report?.id) return;
    setBusy(true); setMessage('');
    try {
      const response = await tabFetch(`${import.meta.env.VITE_API_URL || '/api'}${base}/reports/${encodeURIComponent(report.id)}/pdf`);
      if (!response.ok) throw new Error('PDF download failed.');
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement('a');
      anchor.href = url; anchor.download = `PMO_Status_${report.periodStart}.pdf`; anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  };

  const openDialog = async () => {
    setMessage(''); setBusy(true);
    try {
      const [people, history] = await Promise.all([
        api.get(`${base}/report-recipients`),
        api.get(`${base}/reports/${encodeURIComponent(report.id)}/deliveries`)
      ]);
      setRecipients(people); setDeliveries(history); setOpen(true);
    }
    catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  };

  const send = async () => {
    setBusy(true); setMessage('');
    try {
      const result = await api.post(`${base}/reports/${encodeURIComponent(report.id)}/send`, { recipientIds: selected });
      const queued = result.deliveries.filter(item => item.status === 'queued').length;
      const already = result.deliveries.length - queued;
      setMessage(`${queued} report email${queued === 1 ? '' : 's'} queued${already ? `; ${already} already sent or awaiting delivery review` : ''}. Check delivery status in the report history.`);
      setOpen(false); setSelected([]);
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  };

  return <>
    <button type="button" className="reports-button reports-button-quiet" disabled={!report || busy} onClick={() => void download()}><Download size={15} />Download PDF</button>
    {canSend && report?.status === 'Approved' && <button type="button" className="reports-button reports-button-primary" disabled={busy || enabled !== true} title={enabled === false ? deliveryMode === 'personal_full' ? 'Report PDFs require the organization mailbox.' : 'Outlook is not configured by the app administrator.' : 'Approved reports are sent automatically to eligible members. Check delivery or retry a definite failure.'} onClick={() => void openDialog()}><Mail size={15} />Report email status</button>}
    {message && <span role="status" className="reports-mail-message">{message}</span>}
    {open && <div className="reports-mail-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setOpen(false); }}>
      <section className="reports-mail-dialog" role="dialog" aria-modal="true" aria-label="Send approved report">
        <div className="reports-mail-title"><div><strong>Report email status</strong><p>Approved reports send automatically. Select a recipient only if no email was sent or delivery definitely failed. Check Sent Items before acting on an uncertain outcome.</p></div><button type="button" aria-label="Close" onClick={() => setOpen(false)}><X size={18} /></button></div>
        <div className="reports-mail-recipients">
          {recipients.length ? recipients.map(person => {
            const delivery = deliveries.find(item => item.recipientId === person.id);
            const status = delivery?.status || 'not sent';
            const selectable = !delivery || ['failed', 'skipped'].includes(status);
            return <label key={person.id}><input type="checkbox" disabled={!selectable} checked={selected.includes(person.id)} onChange={event => setSelected(current => event.target.checked ? [...current, person.id] : current.filter(id => id !== person.id))} /><span><strong>{person.name}</strong><small>{person.email} · {person.role} · {status === 'accepted' ? 'accepted by Microsoft' : status}</small></span></label>;
          }) : <p>No eligible members are available.</p>}
        </div>
        <div className="reports-mail-footer"><span>{selected.length} selected</span><button type="button" className="reports-button reports-button-primary" disabled={!selected.length || busy} onClick={() => void send()}>Queue selected email</button></div>
      </section>
    </div>}
  </>;
}
