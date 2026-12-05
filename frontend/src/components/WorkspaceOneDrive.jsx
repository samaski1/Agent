import { useEffect, useRef, useState } from 'react';
import { Cloud, ExternalLink, Plus } from 'lucide-react';
import { api } from '../services/api';
import './WorkspaceOneDrive.css';

const blankLink = { title: '', url: '' };

export default function WorkspaceOneDrive({ workspaceId }) {
  const endpoint = `/workspaces/${encodeURIComponent(workspaceId)}/onedrive-links`;
  const [listing, setListing] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [retry, setRetry] = useState(0);
  const [form, setForm] = useState(null);
  const [confirmId, setConfirmId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const titleInput = useRef(null);
  const formOpen = Boolean(form);

  useEffect(() => {
    if (formOpen) titleInput.current?.focus();
  }, [formOpen, form?.id]);

  useEffect(() => {
    let active = true;
    api.get(endpoint).then(result => {
      if (active) setListing(result);
    }).catch(err => {
      if (active) setLoadError({ status: err.status, message: err.message || 'Unable to load OneDrive links.' });
    });
    return () => { active = false; };
  }, [endpoint, retry]);

  const resetMessages = () => {
    setError('');
    setNotice('');
  };

  const startEdit = (link = blankLink) => {
    resetMessages();
    setConfirmId(null);
    setForm(link);
  };

  const save = async event => {
    event.preventDefault();
    if (busy || !form) return;
    setBusy(true);
    resetMessages();
    try {
      const fields = { title: form.title.trim(), url: form.url.trim() };
      const saved = form.id
        ? await api.patch(`${endpoint}/${form.id}`, fields)
        : await api.post(endpoint, fields);
      setListing(current => ({
        ...current,
        links: form.id ? current.links.map(link => link.id === saved.id ? saved : link) : [saved, ...current.links]
      }));
      setNotice(form.id ? 'Link updated.' : 'Link added.');
      setForm(null);
    } catch (err) {
      setError(err.message || 'Unable to save the link.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async link => {
    if (busy) return;
    setBusy(true);
    resetMessages();
    try {
      await api.delete(`${endpoint}/${link.id}`);
      setListing(current => ({ ...current, links: current.links.filter(item => item.id !== link.id) }));
      setConfirmId(null);
      setNotice('Link removed.');
    } catch (err) {
      setError(err.message || 'Unable to remove the link.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section id="workspace-onedrive" className="card workspace-onedrive" aria-labelledby="workspace-onedrive-heading">
      <div className="workspace-onedrive-header">
        <div>
          <h2 id="workspace-onedrive-heading">OneDrive</h2>
          <p>Files and folders shared with this workspace. Microsoft manages who can open them.</p>
        </div>
        {listing?.canManage && !form && (
          <button type="button" className="btn btn-primary" onClick={() => startEdit()} disabled={busy}>
            <Plus size={16} aria-hidden="true" /> Add link
          </button>
        )}
      </div>

      {loadError ? (
        <div className="workspace-onedrive-empty">
          {loadError.status === 403 ? (
            <p role="alert">Only active members of this workspace can see its OneDrive links.</p>
          ) : (
            <>
              <p role="alert">{loadError.message}</p>
              <button type="button" className="btn btn-secondary" onClick={() => { setLoadError(null); setRetry(count => count + 1); }}>
                Try again
              </button>
            </>
          )}
        </div>
      ) : !listing ? <p role="status">Loading OneDrive links…</p> : (
        <>
          {form && (
            <form className="workspace-onedrive-form" onSubmit={save}>
              <div className="workspace-onedrive-fields">
                <label className="form-label" htmlFor="onedrive-title">Title
                  <input ref={titleInput} id="onedrive-title" className="form-input" required maxLength={120}
                    value={form.title} onChange={event => setForm({ ...form, title: event.target.value })} disabled={busy} />
                </label>
                <label className="form-label" htmlFor="onedrive-url">Sharing link
                  <input id="onedrive-url" className="form-input" type="url" required maxLength={4096}
                    placeholder="https://…" aria-describedby="onedrive-sharing-help" value={form.url}
                    onChange={event => setForm({ ...form, url: event.target.value })} disabled={busy} />
                </label>
              </div>
              <p id="onedrive-sharing-help">Copy the link from OneDrive or SharePoint. Choose “People with existing access” if Microsoft offers that option.</p>
              <div className="workspace-onedrive-actions">
                <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save link'}</button>
                <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => { setForm(null); resetMessages(); }}>Cancel</button>
              </div>
            </form>
          )}
          {error && <p role="alert" className="workspace-onedrive-error">{error}</p>}
          {notice && <p role="status">{notice}</p>}
          {listing.links.length === 0 && !form && (
            <div className="workspace-onedrive-empty">
              <Cloud size={22} aria-hidden="true" />
              <strong>No OneDrive links yet</strong>
              <p>{listing.canManage ? 'Add a link to a file or folder your workspace uses.' : 'Links added by a Manager or PMO will appear here.'}</p>
            </div>
          )}
          {listing.links.length > 0 && (
            <ul className="workspace-onedrive-list">
              {listing.links.map(link => (
                <li key={link.id}>
                  <div className="workspace-onedrive-file"><Cloud size={18} aria-hidden="true" /><strong>{link.title}</strong></div>
                  {confirmId === link.id ? (
                    <div className="workspace-onedrive-actions">
                      <span>Remove this link from PMO?</span>
                      <button type="button" className="btn btn-danger" disabled={busy} onClick={() => void remove(link)}>{busy ? 'Removing…' : 'Remove link'}</button>
                      <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => { setConfirmId(null); resetMessages(); }}>Cancel</button>
                    </div>
                  ) : (
                    <div className="workspace-onedrive-actions">
                      <a className="btn btn-secondary" href={link.url} target="_blank" rel="noopener noreferrer">
                        Open in OneDrive <ExternalLink size={14} aria-hidden="true" />
                      </a>
                      {listing.canManage && (
                        <>
                          <button type="button" className="btn btn-ghost" aria-label={`Edit ${link.title}`} disabled={busy} onClick={() => startEdit(link)}>Edit</button>
                          <button type="button" className="btn btn-ghost" aria-label={`Remove ${link.title}`} disabled={busy}
                            onClick={() => { setForm(null); resetMessages(); setConfirmId(link.id); }}>Remove</button>
                        </>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
