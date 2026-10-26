import { useEffect, useId, useRef, useState } from 'react';
import { Check, ChevronDown, FolderKanban, MessageSquareText, Search, Send } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import { WorkspaceRequired, PmoError, DateTime } from '../components/pmo/PmoUI';
import './Collaboration.css';

function ProjectPicker({ projects, value, onChange }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef(null);
  const searchRef = useRef(null);
  const triggerRef = useRef(null);
  const listId = useId();
  const selected = projects.find(project => String(project.id) === String(value));
  const filtered = projects.filter(project => project.name.toLowerCase().includes(search.trim().toLowerCase()));

  useEffect(() => {
    if (!open) return undefined;
    searchRef.current?.focus();
    const onPointerDown = event => {
      if (!containerRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  const close = () => {
    setOpen(false);
    setSearch('');
    triggerRef.current?.focus();
  };
  const select = id => {
    onChange(id);
    close();
  };
  const options = () => Array.from(containerRef.current?.querySelectorAll('[role="option"]') || []);
  const onOptionKeyDown = event => {
    if (event.key === 'Escape') { event.preventDefault(); close(); }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const items = options();
      const index = items.indexOf(event.currentTarget);
      items[(index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
    }
  };

  return <div className="collab-project-picker" ref={containerRef}>
    <button ref={triggerRef} type="button" className={`collab-project-trigger${open ? ' is-open' : ''}`} aria-label={`Project: ${selected?.name || 'All projects'}`} aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? listId : undefined} onClick={() => { setOpen(previous => !previous); setSearch(''); }}>
      <span className="collab-project-trigger-icon"><FolderKanban size={18} /></span>
      <span className="collab-project-trigger-copy"><small>PROJECT</small><strong>{selected?.name || 'All projects'}</strong></span>
      <ChevronDown size={17} className="collab-project-chevron" />
    </button>
    {open && <div className="collab-project-popover">
      <label className="collab-project-search"><Search size={16} /><input ref={searchRef} value={search} onChange={event => setSearch(event.target.value)} onKeyDown={event => {
        if (event.key === 'Escape') { event.preventDefault(); close(); }
        if (event.key === 'ArrowDown') { event.preventDefault(); options()[0]?.focus(); }
        if (event.key === 'Enter' && filtered.length === 1) { event.preventDefault(); select(filtered[0].id); }
      }} placeholder="Search projects" aria-label="Search projects" /></label>
      <div className="collab-project-options" id={listId} role="listbox" aria-label="Projects">
        {!search.trim() && <button type="button" role="option" aria-selected={!selected} className="collab-project-option" onClick={() => select('')} onKeyDown={onOptionKeyDown}><span className="collab-project-option-icon">All</span><span className="collab-project-option-name">All projects<small>View updates across your projects</small></span>{!selected && <Check size={16} />}</button>}
        {filtered.map(project => <button key={project.id} type="button" role="option" aria-selected={String(project.id) === String(value)} className="collab-project-option" onClick={() => select(project.id)} onKeyDown={onOptionKeyDown}><span className="collab-project-option-icon">{project.name.slice(0, 2).toUpperCase()}</span><span className="collab-project-option-name">{project.name}</span>{String(project.id) === String(value) && <Check size={16} />}</button>)}
        {filtered.length === 0 && <p className="collab-project-no-results">No matching projects</p>}
      </div>
      <div className="collab-project-count">{projects.length} available {projects.length === 1 ? 'project' : 'projects'}</div>
    </div>}
  </div>;
}

export default function Collaboration() {
  const { state } = useApp();
  const workspaceId = state.activeWorkspaceId;
  const currentWorkspace = useRef(workspaceId);
  currentWorkspace.current = workspaceId;
  const [projectId, setProjectId] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [feed, setFeed] = useState([]);
  const [feedSearch, setFeedSearch] = useState('');

  useEffect(() => {
    let active = true;
    setProjectId(new URLSearchParams(window.location.search).get('projectId') || '');
    setText('');
    setFeedSearch('');
    setFeed([]);
    setError('');
    setLoading(Boolean(workspaceId));
    if (workspaceId) api.get(`/activity-feed?workspaceId=${encodeURIComponent(workspaceId)}`).then(data => {
      if (active) setFeed(Array.isArray(data) ? data : []);
    }).catch(err => {
      if (active) setError(err.message);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [workspaceId]);

  if (!workspaceId) return <WorkspaceRequired />;
  const projects = state.projects || [];
  const projectMap = new Map(projects.map(project => [String(project.id), project]));
  const selectedProject = projectMap.get(String(projectId));
  const activeProjectId = selectedProject ? projectId : '';
  const searchTerm = feedSearch.trim().toLowerCase();
  const availableFeed = feed.filter(item => projectMap.has(String(item.projectId)));
  const visible = availableFeed.filter(item => {
    if (activeProjectId && String(item.projectId) !== String(activeProjectId)) return false;
    if (!searchTerm) return true;
    const projectName = projectMap.get(String(item.projectId))?.name || '';
    return `${item.detail || ''} ${item.userName || ''} ${projectName}`.toLowerCase().includes(searchTerm);
  });

  const postUpdate = async event => {
    event.preventDefault();
    if (busy || !selectedProject || !text.trim()) return;
    setBusy(true);
    setError('');
    try {
      const posted = await api.post('/activity-feed', {
        userId: state.currentUser.id,
        userName: state.currentUser.name,
        action: 'posted update',
        target: selectedProject.name,
        detail: text.trim(),
        projectId: selectedProject.id,
        timestamp: new Date().toISOString(),
      });
      if (currentWorkspace.current !== workspaceId) return;
      setText('');
      if (posted?.id) setFeed(previous => [posted, ...previous.filter(item => item.id !== posted.id)]);
    } catch (err) {
      if (currentWorkspace.current === workspaceId) setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return <div className="pmo-page collab-page">
    <header className="collab-hero">
      <div className="collab-hero-icon"><MessageSquareText size={23} /></div>
      <div className="collab-hero-copy"><span className="collab-eyebrow">WORKSPACE / COMMUNICATION</span><h1>Chat &amp; Collaboration</h1><p>Share project updates and keep the team aligned in one place.</p></div>
      <span className="collab-hero-count">{availableFeed.length} {availableFeed.length === 1 ? 'update' : 'updates'}</span>
    </header>
    <PmoError error={error} />
    <div className="collab-layout">
      <section className="collab-panel collab-composer" aria-labelledby="collab-compose-title">
        <div className="collab-panel-heading"><span className="collab-section-icon"><Send size={17} /></span><div><h2 id="collab-compose-title">Share an update</h2><p>Post a status, decision, or blocker to a project.</p></div></div>
        <form onSubmit={postUpdate}>
          <div className="collab-field-label">PROJECT</div>
          <ProjectPicker projects={projects} value={activeProjectId} onChange={setProjectId} />
          <label className="collab-update-label" htmlFor="collab-update-text">YOUR UPDATE</label>
          <textarea id="collab-update-text" maxLength={4000} value={text} onChange={event => setText(event.target.value)} placeholder="What changed? What is blocked? What happens next?" />
          <div className="collab-compose-footer"><span>{selectedProject ? `Posting to ${selectedProject.name}` : 'Choose a project to post an update'}</span><span>{text.length}/4000</span></div>
          <button className="collab-submit" type="submit" disabled={busy || !text.trim() || !selectedProject}>{busy ? 'Posting...' : <>Post update <Send size={15} /></>}</button>
        </form>
      </section>
      <section className="collab-panel collab-feed" aria-labelledby="collab-feed-title">
        <div className="collab-feed-header"><div><span className="collab-eyebrow">ACTIVITY FEED</span><h2 id="collab-feed-title">{selectedProject?.name || 'All project updates'}</h2><p>{selectedProject ? 'Updates for the selected project' : 'Updates from projects in this workspace'}</p></div><span className="collab-feed-total">{visible.length}</span></div>
        <div className="collab-feed-toolbar"><label className="collab-feed-search"><Search size={16} /><input value={feedSearch} onChange={event => setFeedSearch(event.target.value)} placeholder="Search updates" aria-label="Search updates" /></label></div>
        {loading ? <div className="collab-empty" role="status">Loading updates...</div> : visible.length === 0 ? <div className="collab-empty"><MessageSquareText size={24} /><strong>{searchTerm ? 'No matching updates' : 'No updates yet'}</strong><span>{searchTerm ? 'Try a different search.' : selectedProject ? 'Be the first to share an update for this project.' : 'Choose a project and share the first update.'}</span></div> :
          <div className="collab-feed-list">{visible.map(item => {
            const name = item.userName || item.userId || 'Team member';
            const project = projectMap.get(String(item.projectId));
            return <article key={item.id} className="collab-entry"><div className="collab-entry-avatar" aria-hidden="true">{name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase()}</div><div className="collab-entry-body"><div className="collab-entry-top"><strong>{name}</strong><time><DateTime value={item.timestamp || item.createdAt} /></time></div><div className="collab-entry-meta"><span className="collab-entry-project"><FolderKanban size={12} />{project?.name || item.target}</span><span>{item.action || 'posted update'}</span></div><p>{item.detail}</p></div></article>;
          })}</div>}
      </section>
    </div>
  </div>;
}
