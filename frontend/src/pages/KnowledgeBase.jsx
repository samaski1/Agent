import { useEffect, useState } from 'react';
import { useApp } from '../context/AppContext';
import { Search, Plus, X } from 'lucide-react';
import { SpotlightCard } from '../components/ui/spotlight';
import { ShimmerButton } from '../components/ui/shimmer-button';

export default function KnowledgeBase() {
  const { state, dispatch } = useApp();
  const { knowledgeBase } = state;

  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState('All');
  const [createOpen, setCreateOpen] = useState(false);
  const [openArticle, setOpenArticle] = useState(null);
  useEffect(() => { setOpenArticle(null); }, [state.activeWorkspaceId]);
  useEffect(() => {
    if (!openArticle) return;
    const closeOnEscape = event => { if (event.key === 'Escape') setOpenArticle(null); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [openArticle]);
  const [formData, setFormData] = useState({
    title: '',
    category: 'Technical',
    type: 'Guide',
    preview: '',
    content: '',
    tagsInput: ''
  });

  const categories = ['All', 'Technical', 'PMO', 'QA', 'Retrospective'];

  const handleCreateArticle = async (e) => {
    e.preventDefault();
    if (!formData.title || !formData.content) return;

    const tags = formData.tagsInput.split(',').map(t => t.trim()).filter(t => t !== '');
    const newId = `kb_${Date.now()}`;

    const articleObj = {
      id: newId,
      title: formData.title,
      category: formData.category,
      type: formData.type,
      preview: formData.preview || formData.content.substring(0, 100) + '...',
      content: formData.content,
      author: state.currentUser?.name || 'Thrishin Anchan',
      tags,
      views: 1,
      createdDate: new Date().toISOString().substring(0, 10)
    };

    const saved = await dispatch({
      type: 'ADD_KNOWLEDGE',
      payload: articleObj
    });
    if (saved?.success === false) return;

    dispatch({
      type: 'ADD_AUDIT_LOG',
      payload: {
        actionType: 'CREATE_ARTICLE',
        entity: `Article (${newId})`,
        detail: `Created knowledge base article: "${formData.title}".`,
        ipAddress: '192.168.10.12'
      }
    });

    setFormData({
      title: '',
      category: 'Technical',
      type: 'Guide',
      preview: '',
      content: '',
      tagsInput: ''
    });
    setCreateOpen(false);
  };

  const filtered = knowledgeBase.filter(article => {
    const matchesCategory = activeCategory === 'All' || article.category === activeCategory;
    const matchesSearch = 
      article.title.toLowerCase().includes(search.toLowerCase()) ||
      article.preview.toLowerCase().includes(search.toLowerCase()) ||
      article.tags.some(t => t.toLowerCase().includes(search.toLowerCase()));
    return matchesCategory && matchesSearch;
  });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h1 style={{ fontSize: '18px', fontWeight: 600, letterSpacing: '-0.02em' }}>Knowledge Base</h1>
          <p style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>Reference guides, standard operating procedures, and sprint retrospectives.</p>
        </div>
        {['manager', 'pmo'].includes(state.currentUser?.role) && <ShimmerButton onClick={() => setCreateOpen(!createOpen)} className="text-xs">
          {createOpen ? <X size={14} /> : <Plus size={14} />} Write Article
        </ShimmerButton>}
      </div>

      {createOpen && (
        <div className="card">
          <span className="card-title">Compose Article</span>
          <form onSubmit={handleCreateArticle} style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginTop: '8px' }}>
            <div className="grid-3">
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Article Title</label>
                <input 
                  type="text" required className="form-input"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  placeholder="e.g. CIBIL Decryption setups"
                />
              </div>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Category</label>
                <select 
                  className="form-select"
                  value={formData.category}
                  onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                >
                  <option value="Technical">Technical</option>
                  <option value="PMO">PMO</option>
                  <option value="QA">QA</option>
                  <option value="Retrospective">Retrospective</option>
                </select>
              </div>
              <div className="form-group" style={{ margin: 0 }}>
                <label className="form-label">Type</label>
                <select 
                  className="form-select"
                  value={formData.type}
                  onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                >
                  <option value="Guide">Guide</option>
                  <option value="Regulation">Regulation</option>
                  <option value="Architecture">Architecture</option>
                  <option value="SOP">SOP</option>
                  <option value="Post-Mortem">Post-Mortem</option>
                </select>
              </div>
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Summary Preview</label>
              <input 
                type="text" className="form-input"
                value={formData.preview}
                onChange={(e) => setFormData({ ...formData, preview: e.target.value })}
                placeholder="Brief summary sentence..."
              />
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Article Content</label>
              <textarea 
                required className="form-textarea"
                value={formData.content}
                onChange={(e) => setFormData({ ...formData, content: e.target.value })}
                placeholder="Compose full markdown article..."
                style={{ minHeight: '120px' }}
              />
            </div>

            <div className="form-group" style={{ margin: 0 }}>
              <label className="form-label">Tags (comma-separated)</label>
              <input 
                type="text" className="form-input"
                value={formData.tagsInput}
                onChange={(e) => setFormData({ ...formData, tagsInput: e.target.value })}
                placeholder="e.g. API, SOAP, Java"
              />
            </div>

            <button type="submit" className="btn btn-primary" style={{ display: 'flex', alignSelf: 'flex-end' }}>
              Publish Article
            </button>
          </form>
        </div>
      )}

      {/* Filter Tab bar & Search */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div className="tabs">
          {categories.map(cat => (
            <div 
              key={cat}
              className={`tab ${activeCategory === cat ? 'active' : ''}`}
              onClick={() => setActiveCategory(cat)}
            >
              {cat}
            </div>
          ))}
        </div>

        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          background: 'transparent',
          border: '1px solid var(--border)',
          borderRadius: '6px',
          padding: '4px 10px',
          width: '240px'
        }}>
          <Search size={12} className="text-secondary" />
          <input 
            type="text"
            className="topbar-search-input"
            placeholder="Search keywords..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ fontSize: '11px' }}
          />
        </div>
      </div>

      {/* Grid of Articles */}
      <div className="grid-3">
        {filtered.map(article => (
          <SpotlightCard key={article.id} className="card" style={{ padding: '16px', gap: '10px' }}>
            <div style={{ display: 'flex', justifySelf: 'flex-start', alignItems: 'center', gap: '6px' }}>
              <span className="badge" style={{ fontSize: '9px' }}>{article.category}</span>
              <span className="badge" style={{ fontSize: '9px', fontFamily: 'var(--font-mono)' }}>{article.type}</span>
            </div>
            
            <span className="card-title" style={{ fontSize: '12px', height: '36px', overflow: 'hidden' }}>{article.title}</span>
            
            <span className="card-body" style={{ fontSize: '11px', height: '54px', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {article.preview}
            </span>

            <button type="button" className="btn btn-ghost" onClick={() => setOpenArticle(article)}>
              Read article
            </button>

            {/* Tags & Views */}
            <div style={{ 
              display: 'flex', 
              justifyContent: 'space-between', 
              borderTop: '1px solid var(--border)',
              paddingTop: '10px',
              marginTop: '4px',
              fontSize: '10px',
              color: 'var(--text-muted)'
            }}>
              <span>By {article.author}</span>
              <span>{article.views} views · {article.createdDate}</span>
            </div>
          </SpotlightCard>
        ))}
      </div>
      {openArticle && (
        <div className="modal-overlay" role="presentation" onClick={() => setOpenArticle(null)}>
          <div className="modal" role="dialog" aria-modal="true" aria-label={openArticle.title}
            style={{ width: '720px' }} onClick={event => event.stopPropagation()}>
            <div className="modal-header">
              <div>
                <span className="badge">{openArticle.category}</span>
                <h2 className="modal-title" style={{ marginTop: '8px' }}>{openArticle.title}</h2>
              </div>
              <button type="button" className="btn btn-ghost btn-icon" aria-label="Close article"
                onClick={() => setOpenArticle(null)}><X size={16} /></button>
            </div>
            <div className="modal-body" style={{ whiteSpace: 'pre-wrap', lineHeight: 1.6 }}>
              {openArticle.content || openArticle.preview}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
