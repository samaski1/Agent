import { useState, useEffect, useRef, useEffectEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { useToast } from './Toast';
import { callGeminiAgent } from '../services/geminiService';
import { buildToolHandlers } from '../services/agentTools';
import { isWorkbook, wantsKanbanImport } from '../services/workbookIntent';
import ImportKanbanModal from './ImportKanbanModal';
import { 
  Bot, Send, Plus, Trash2, Sparkles, AlertTriangle, 
  Terminal, ShieldCheck, CheckCircle2, ChevronRight, Zap,
  Paperclip, FileText, Download, RefreshCw, X
} from 'lucide-react';

const SESSIONS_KEY = 'pmo_agent_sessions_linear';

// Helper to parse markdown tables, list items, headers, code blocks, and bold/italic/code inline text
const parseMarkdown = (text) => {
  if (!text) return null;
  
  // Standardize line endings
  const cleanText = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines = cleanText.split('\n');
  const elements = [];
  
  let currentTable = null;
  let currentList = null;
  let currentCodeBlock = null;
  
  const flushTable = (key) => {
    if (currentTable) {
      if (currentTable.headers.length > 0 || currentTable.rows.length > 0) {
        elements.push(
          <div key={key} className="chat-table-container">
            <table className="chat-table">
              {currentTable.headers.length > 0 && (
                <thead>
                  <tr>
                    {currentTable.headers.map((h, i) => (
                      <th key={i}>{parseInline(h)}</th>
                    ))}
                  </tr>
                </thead>
              )}
              <tbody>
                {currentTable.rows.map((row, rIdx) => (
                  <tr key={rIdx}>
                    {row.map((cell, cIdx) => (
                      <td key={cIdx}>{parseInline(cell)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      }
      currentTable = null;
    }
  };
  
  const flushList = (key) => {
    if (currentList) {
      const ListTag = currentList.type;
      elements.push(
        <ListTag key={key} className={`chat-${currentList.type}`}>
          {currentList.items.map((item, idx) => (
            <li key={idx}>{parseInline(item)}</li>
          ))}
        </ListTag>
      );
      currentList = null;
    }
  };

  const flushCodeBlock = (key) => {
    if (currentCodeBlock) {
      elements.push(
        <div key={key} className="chat-code-block">
          <div className="chat-code-header">
            <span>{currentCodeBlock.language || 'code'}</span>
          </div>
          <pre><code>{currentCodeBlock.lines.join('\n')}</code></pre>
        </div>
      );
      currentCodeBlock = null;
    }
  };

  const flushAll = (key) => {
    flushTable(`${key}_t`);
    flushList(`${key}_l`);
    flushCodeBlock(`${key}_c`);
  };

  const parseInline = (txt) => {
    if (!txt) return '';
    
    // Regex matches bold (**), italic (*), and inline code (`)
    const regex = /(\*\*.*?\*\*|\*.*?\*|`.*?`)/g;
    const tokens = txt.split(regex);
    
    return tokens.map((token, idx) => {
      if (token.startsWith('**') && token.endsWith('**')) {
        return <strong key={idx}>{token.slice(2, -2)}</strong>;
      }
      if (token.startsWith('*') && token.endsWith('*')) {
        return <em key={idx}>{token.slice(1, -1)}</em>;
      }
      if (token.startsWith('`') && token.endsWith('`')) {
        return <code key={idx} className="inline-code">{token.slice(1, -1)}</code>;
      }
      return token;
    });
  };

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();
    
    // 1. Code Block Handler
    if (trimmed.startsWith('```')) {
      if (currentCodeBlock) {
        flushCodeBlock(`code_${i}`);
      } else {
        flushAll(`before_code_${i}`);
        const language = trimmed.slice(3).trim();
        currentCodeBlock = { language, lines: [] };
      }
      continue;
    }
    
    if (currentCodeBlock) {
      currentCodeBlock.lines.push(rawLine);
      continue;
    }
    
    // 2. Table Handler
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      flushList(`before_table_${i}`);
      
      const cells = trimmed.split('|')
        .map(c => c.trim())
        .filter((_, idx, arr) => idx > 0 && idx < arr.length - 1);
        
      const isDivider = cells.every(c => c.match(/^:?-+:?$/));
      
      if (isDivider) {
        if (!currentTable) {
          currentTable = { headers: [], rows: [] };
        }
        continue;
      }
      
      if (!currentTable) {
        currentTable = { headers: cells, rows: [] };
      } else {
        currentTable.rows.push(cells);
      }
      continue;
    } else {
      flushTable(`before_plain_${i}`);
    }
    
    // 3. List Handler
    const ulMatch = trimmed.match(/^[-*+]\s+(.*)/);
    const olMatch = trimmed.match(/^(\d+)\.\s+(.*)/);
    
    if (ulMatch) {
      flushTable(`before_ul_${i}`);
      if (!currentList || currentList.type !== 'ul') {
        flushList(`before_ul_new_${i}`);
        currentList = { type: 'ul', items: [] };
      }
      currentList.items.push(ulMatch[1]);
      continue;
    } else if (olMatch) {
      flushTable(`before_ol_${i}`);
      if (!currentList || currentList.type !== 'ol') {
        flushList(`before_ol_new_${i}`);
        currentList = { type: 'ol', items: [] };
      }
      currentList.items.push(olMatch[2]);
      continue;
    } else {
      flushList(`before_plain_list_${i}`);
    }
    
    // 4. Headers and Plain text
    if (trimmed === '') {
      elements.push(<div key={`empty_${i}`} className="chat-spacer" />);
      continue;
    }
    
    if (trimmed.startsWith('#### ')) {
      elements.push(<h5 key={`h5_${i}`} className="chat-h5">{parseInline(trimmed.substring(5))}</h5>);
    } else if (trimmed.startsWith('### ')) {
      elements.push(<h4 key={`h4_${i}`} className="chat-h4">{parseInline(trimmed.substring(4))}</h4>);
    } else if (trimmed.startsWith('## ')) {
      elements.push(<h3 key={`h3_${i}`} className="chat-h3">{parseInline(trimmed.substring(3))}</h3>);
    } else if (trimmed.startsWith('# ')) {
      elements.push(<h2 key={`h2_${i}`} className="chat-h2">{parseInline(trimmed.substring(2))}</h2>);
    } else {
      elements.push(<p key={`p_${i}`} className="chat-p">{parseInline(trimmed)}</p>);
    }
  }
  
  flushAll('final');
  return elements;
};

function AIChatLoadingBubble() {
  const [msgIndex, setMsgIndex] = useState(0);
  const telemetryLines = [
    "Analyzing query context & PMO parameters...",
    "Scanning Deloitte PostgreSQL database clusters...",
    "Evaluating KNN Estimation & Risk Audit models...",
    "Synthesizing executive briefing response..."
  ];

  useEffect(() => {
    const timer = setInterval(() => {
      setMsgIndex((prev) => (prev + 1) % telemetryLines.length);
    }, 1100);
    return () => clearInterval(timer);
  }, [telemetryLines.length]);

  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      gap: '12px',
      padding: '10px 14px',
      borderRadius: '8px',
      backgroundColor: 'var(--bg-elevated)',
      border: '1px solid var(--border)',
      margin: '8px 0',
      maxWidth: '85%',
      boxSizing: 'border-box'
    }}>
      {/* Avatar Icon */}
      <div style={{
        position: 'relative',
        width: '28px',
        height: '28px',
        borderRadius: '6px',
        backgroundColor: 'var(--bg-card)',
        border: '1px solid var(--border)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0
      }}>
        <Sparkles size={14} style={{ color: 'var(--text-primary)' }} />
        <span style={{
          position: 'absolute',
          top: '-2px',
          right: '-2px',
          width: '6px',
          height: '6px',
          borderRadius: '50%',
          backgroundColor: 'var(--text-primary)'
        }} />
      </div>

      {/* Middle Text Column */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--text-primary)', letterSpacing: '0.01em' }}>
            PMO AI Engine
          </span>
          <span style={{ 
            fontSize: '9px', 
            fontWeight: 600, 
            color: 'var(--text-secondary)', 
            backgroundColor: 'var(--bg-card)', 
            padding: '1px 5px', 
            borderRadius: '4px',
            border: '1px solid var(--border)',
            letterSpacing: '0.05em'
          }}>
            PROCESSING
          </span>
        </div>

        <span style={{ 
          fontSize: '11px', 
          color: 'var(--text-secondary)',
          fontWeight: 400,
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          lineHeight: '1.3'
        }}>
          {telemetryLines[msgIndex]}
        </span>
      </div>

      {/* Right Equalizer Waves */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '3px', height: '16px', flexShrink: 0 }}>
        <span className="ai-eq-bar bar-1" />
        <span className="ai-eq-bar bar-2" />
        <span className="ai-eq-bar bar-3" />
        <span className="ai-eq-bar bar-4" />
      </div>

      <style>{`
        .ai-eq-bar {
          width: 3px;
          border-radius: 2px;
          background: var(--text-primary);
          animation: aiWave 0.9s ease-in-out infinite alternate;
        }
        .bar-1 { height: 8px; animation-delay: 0s; }
        .bar-2 { height: 14px; animation-delay: 0.2s; }
        .bar-3 { height: 10px; animation-delay: 0.4s; }
        .bar-4 { height: 6px; animation-delay: 0.6s; }

        @keyframes aiWave {
          0% { transform: scaleY(0.4); opacity: 0.4; }
          100% { transform: scaleY(1.0); opacity: 0.9; }
        }
      `}</style>
    </div>
  );
}

const sessionFetch = (url, options = {}) => fetch(url, { ...options, credentials: 'include' });
export default function PMOAIAgent({ embedded = false }) {
  const { state, dispatch } = useApp();
  const { currentUser } = state;
  const { showToast } = useToast();
  const navigate = useNavigate();
  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);
  const fileInputRef = useRef(null);
  const uploadedWorkbookRef = useRef(null);

  const [sessions, setSessions] = useState([]);
  const [activeSessionId, setActiveSessionId] = useState('default');
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const [attachment, setAttachment] = useState(null);
  const [importFile, setImportFile] = useState(null);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [aiEngineMode, setAiEngineMode] = useState('unavailable'); // 'live' | 'unavailable'

  // Tool handlers instance
  const toolHandlers = buildToolHandlers(state, dispatch, navigate);

  const welcomeMessage = {
    id: 'welcome',
    sender: 'assistant',
    text: 'Hi! How can I help with your PMO work today? Ask a question or choose a quick action below.',
    timestamp: new Date().toISOString()
  };

  const API_BASE = import.meta.env.VITE_API_URL || '/api';

  // Check whether backend AI proxy is operational on mount
  useEffect(() => {
    let isMounted = true;
    const checkGatewayStatus = async () => {
      try {
        const controller = new AbortController();
        const tid = setTimeout(() => controller.abort(), 2500);
        const res = await sessionFetch(`${API_BASE}/ai/status`, { signal: controller.signal });
        clearTimeout(tid);
        if (res.ok && isMounted) {
          const data = await res.json();
          if (data.mode === 'live') {
            setAiEngineMode('live');
          } else {
            setAiEngineMode('unavailable');
          }
        } else if (isMounted) {
          setAiEngineMode('unavailable');
        }
      } catch (e) {
        if (isMounted) setAiEngineMode('unavailable');
      }
    };
    checkGatewayStatus();
    return () => { isMounted = false; };
  }, [API_BASE]);

  // Fetch session history from MongoDB
  const fetchMessagesForSession = async (sessionId) => {
    try {
      const res = await sessionFetch(`${API_BASE}/messages/${sessionId}`);
      if (res.ok) {
        const data = await res.json();
        // If server returns empty but it's the welcome/default session, populate welcome message
        if (data.length === 0 && (sessionId.startsWith('default_') || sessionId === 'default')) {
          return [welcomeMessage];
        }
        return data;
      }
    } catch (e) {
      console.error('Failed to fetch messages for session:', e);
    }
    return [];
  };

  const saveMessageToDB = async (msgObj, sessionId) => {
    try {
      await sessionFetch(`${API_BASE}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: msgObj.id,
          sessionId,
          userId: currentUser.id,
          sender: msgObj.sender,
          text: msgObj.text,
          toolLogs: msgObj.toolLogs || [],
          attachment: msgObj.attachment || null
        })
      });
    } catch (e) {
      console.error('Failed to save message to MongoDB:', e);
    }
  };

  // Initialize chat sessions
  const initializeChat = useEffectEvent(() => {
    if (!currentUser) return;

    const loadSessionsFromDB = async () => {
      try {
        // 1. Fetch sessions list from MongoDB
        const res = await sessionFetch(`${API_BASE}/sessions/${currentUser.id}`);
        if (res.ok) {
          const dbSessions = await res.json();
          
          if (dbSessions.length > 0) {
            // Found sessions on server, set them
            // Clean any legacy standup titles to match async framing
            const sanitized = dbSessions.map(s => ({
              ...s,
              title: (s.title && s.title.toLowerCase().includes('stand')) ? 'Async Status Summary' : s.title,
              messages: []
            }));
            setSessions(sanitized);
            
            // Set active session to the most recent one
            const activeId = sanitized[0].id;
            setActiveSessionId(activeId);
            
            // Fetch messages for active session
            const msgs = await fetchMessagesForSession(activeId);
            setSessions(prev => prev.map(s => s.id === activeId ? { ...s, messages: msgs } : s));
            return;
          }
        }
      } catch (e) {
        console.error('Failed to connect to MongoDB backend. Checking local storage fallback...', e);
      }

      // 2. Fallback / Migration: Check local storage
      const userSessionKey = `${SESSIONS_KEY}_${currentUser.id}`;
      try {
        const localStored = localStorage.getItem(userSessionKey);
        if (localStored) {
          const parsed = JSON.parse(localStored);
          if (parsed.length > 0) {
            // Clean any legacy standup titles to match async framing
            const sanitizedLocal = parsed.map(s => ({
              ...s,
              title: (s.title && s.title.toLowerCase().includes('stand')) ? 'Async Status Summary' : s.title
            }));
            
            // Attempt to bulk sync local history to MongoDB backend
            try {
              const syncRes = await sessionFetch(`${API_BASE}/sessions/bulk-sync`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ userId: currentUser.id, sessions: sanitizedLocal })
              });
              if (syncRes.ok) {
                console.log('Successfully synced local chat sessions to MongoDB.');
              }
            } catch (syncErr) {
              console.error('Failed to sync to DB, sticking to local memory:', syncErr);
            }
            
            setSessions(sanitizedLocal);
            setActiveSessionId(sanitizedLocal[0].id);
            return;
          }
        }
      } catch (e) {
        console.error('Failed to load sessions from local storage fallback:', e);
      }

      // 3. Fallback: Initialize new default session
      const defaultId = `default_${currentUser.id}`;
      const defaultSession = {
        id: defaultId,
        title: 'Orchestrator Control',
        messages: [welcomeMessage]
      };
      
      setSessions([defaultSession]);
      setActiveSessionId(defaultId);

      // Save default session to DB in the background
      sessionFetch(`${API_BASE}/sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: defaultId, userId: currentUser.id, title: 'Orchestrator Control' })
      }).then(() => {
        saveMessageToDB({
          id: `welcome_${defaultId}`,
          sender: 'assistant',
          text: welcomeMessage.text
        }, defaultId);
      }).catch(dbErr => {
        console.error('Failed to create default session in DB:', dbErr);
      });
    };

    loadSessionsFromDB();
  });
  useEffect(() => { initializeChat(); }, [currentUser?.id]);

  // Load messages on-demand when active session changes
  const loadActiveMessages = useEffectEvent(() => {
    if (!activeSessionId || sessions.length === 0) return;
    
    const active = sessions.find(s => s.id === activeSessionId);
    if (active && (!active.messages || active.messages.length === 0)) {
      const loadMessages = async () => {
        const msgs = await fetchMessagesForSession(activeSessionId);
        setSessions(prev => prev.map(s => s.id === activeSessionId ? { ...s, messages: msgs } : s));
      };
      loadMessages();
    }
  });
  useEffect(() => { loadActiveMessages(); }, [activeSessionId, sessions.length]);

  // Persist sessions to local storage whenever they change (with local backup per user)
  useEffect(() => {
    if (!currentUser || sessions.length === 0) return;
    const userSessionKey = `${SESSIONS_KEY}_${currentUser.id}`;
    try {
      localStorage.setItem(userSessionKey, JSON.stringify(sessions));
    } catch (e) {
      console.error('Failed to save sessions to localStorage:', e);
    }
  }, [sessions, currentUser]);

  const activeSession = sessions.find(s => s.id === activeSessionId) || sessions[0];

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeSession?.messages, loading]);

  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
      textareaRef.current.style.height = `${textareaRef.current.scrollHeight}px`;
    }
  }, [inputText]);

  const handleCreateSession = async () => {
    const id = `session_${Date.now()}`;
    const newSession = {
      id,
      title: `Session ${sessions.length + 1}`,
      messages: [welcomeMessage]
    };
    
    setSessions(prev => [newSession, ...prev]);
    setActiveSessionId(id);
    
    try {
      await sessionFetch(`${API_BASE}/sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, userId: currentUser.id, title: newSession.title })
      });
      await saveMessageToDB({
        id: `welcome_${id}`,
        sender: 'assistant',
        text: welcomeMessage.text
      }, id);
    } catch (e) {
      console.error('Failed to create session in MongoDB:', e);
    }
  };

  const handleDeleteSession = async (id, e) => {
    e.stopPropagation();
    
    const updated = sessions.filter(s => s.id !== id);
    
    if (updated.length === 0) {
      const defaultId = `default_${currentUser.id}`;
      const defaultSession = {
        id: defaultId,
        title: 'Orchestrator Control',
        messages: [welcomeMessage]
      };
      setSessions([defaultSession]);
      setActiveSessionId(defaultId);
      
      try {
        await sessionFetch(`${API_BASE}/sessions/${id}`, { method: 'DELETE' });
        await sessionFetch(`${API_BASE}/sessions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: defaultId, userId: currentUser.id, title: 'Orchestrator Control' })
        });
        await saveMessageToDB({
          id: `welcome_${defaultId}`,
          sender: 'assistant',
          text: welcomeMessage.text
        }, defaultId);
      } catch (dbErr) {
        console.error('Failed to reset default session in DB:', dbErr);
      }
      return;
    }

    setSessions(updated);
    if (activeSessionId === id) {
      setActiveSessionId(updated[0].id);
    }
    
    try {
      await sessionFetch(`${API_BASE}/sessions/${id}`, { method: 'DELETE' });
    } catch (err) {
      console.error('Failed to delete session in MongoDB:', err);
    }
  };

  const handleFileChange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    // Edge Case: Validate file size (10MB limit)
    const MAX_SIZE = 10 * 1024 * 1024;
    if (file.size > MAX_SIZE) {
      showToast(`File "${file.name}" exceeds the 10MB size limit.`, 'warning');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    // Edge Case: Validate file type (PDF, Word, Excel, CSV, Text, and Images)
    const ext = file.name.substring(file.name.lastIndexOf('.')).toLowerCase();
    const allowedExtensions = ['.pdf', '.png', '.jpeg', '.jpg', '.webp', '.gif', '.docx', '.doc', '.xlsx', '.xls', '.csv', '.txt'];
    if (!allowedExtensions.includes(ext)) {
      showToast('Unsupported file type. Please upload a PDF, Word document, Excel sheet, CSV, plain text, or Image.', 'warning');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setUploadingFile(true);
    const formData = new FormData();
    formData.append('file', file);

    try {
      const res = await sessionFetch(`${API_BASE}/upload`, {
        method: 'POST',
        body: formData
      });
      if (res.ok) {
        const data = await res.json();
        uploadedWorkbookRef.current = isWorkbook(data) ? { url: data.url, file } : null;
        setAttachment(data);
        showToast(`File "${file.name}" uploaded successfully!`, 'success');
      } else {
        showToast('Failed to upload file.', 'error');
      }
    } catch (err) {
      console.error('File upload error:', err);
      showToast('Error uploading file.', 'error');
    } finally {
      setUploadingFile(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemoveAttachment = () => {
    setAttachment(null);
    uploadedWorkbookRef.current = null;
  };

  const handleSend = async (textToSend) => {
    const text = (textToSend || inputText).trim();
    if (!text && !attachment) return;

    if (!textToSend) setInputText('');

    const userMsg = {
      id: `msg_user_${Date.now()}`,
      sender: 'user',
      text: text || `Uploaded document: ${attachment?.name || 'file'}`,
      timestamp: new Date().toISOString(),
      ...(attachment && { 
        attachment: {
          ...attachment,
          ...(attachment.parsedText && {
            parsedText: attachment.parsedText.length > 12000
              ? attachment.parsedText.substring(0, 12000) + '\n\n...[Spreadsheet content capped to first 12,000 characters for optimal AI analysis.]'
              : attachment.parsedText
          })
        }
      })
    };

    setAttachment(null);

    const currentSession = sessions.find(s => s.id === activeSessionId) || sessions[0];
    if (!currentSession) return;
    const workbook = attachment
      ? (isWorkbook(attachment) ? attachment : null)
      : [...(currentSession.messages || [])].reverse().find(message => isWorkbook(message.attachment))?.attachment;
    if (workbook && (!text || wantsKanbanImport(text))) {
      const allowed = ['manager', 'pmo', 'leadership'].includes(String(currentUser?.role || '').toLowerCase());
      let file = uploadedWorkbookRef.current?.url === workbook.url ? uploadedWorkbookRef.current.file : null;
      let importError = '';
      if (allowed && !file) {
        setLoading(true);
        try {
          if (!/^\/uploads\/[a-zA-Z0-9._-]+$/.test(workbook.url || '')) throw new Error('The uploaded workbook is unavailable.');
          const response = await sessionFetch(workbook.url);
          if (!response.ok) throw new Error('The uploaded workbook could not be loaded.');
          file = new File([await response.blob()], workbook.name, { type: workbook.fileType || 'application/octet-stream' });
        } catch { importError = 'I could not reopen that workbook. Please attach it again and retry.'; }
        finally { setLoading(false); }
      }
      const assistantMsg = {
        id: `msg_ai_${Date.now()}`,
        sender: 'assistant',
        text: !allowed
          ? 'Workbook imports require a PMO, Manager, or Leadership login. Ask one of them to import these tasks into the project.'
          : importError || 'I opened the workbook import preview. Choose the destination project, review all rows, then save the tasks you want. Nothing is imported until you confirm.',
        timestamp: new Date().toISOString()
      };
      setSessions(previous => previous.map(session => session.id === currentSession.id
        ? { ...session, messages: [...(session.messages || []), userMsg, assistantMsg] }
        : session));
      void saveMessageToDB(userMsg, currentSession.id);
      void saveMessageToDB(assistantMsg, currentSession.id);
      if (allowed && file) setImportFile(file);
      return;
    }
    const updatedMessages = [...(currentSession.messages || []), userMsg];
    
    const isDefaultTitle = currentSession.title === 'Orchestrator Control' || currentSession.title.startsWith('Session');
    const newTitle = isDefaultTitle 
      ? (text.toLowerCase().includes('status summary') || text.toLowerCase().includes('standup') 
          ? 'Async Status Summary' 
          : text.substring(0, 24)) 
      : currentSession.title;
    
    setSessions(prev => prev.map(s => 
      s.id === currentSession.id 
        ? { ...s, messages: updatedMessages, title: newTitle }
        : s
    ));
    setLoading(true);

    // Save user message to database in the background (do not block chat UI)
    saveMessageToDB(userMsg, currentSession.id);
    
    // Sync title update if needed in the background
    if (isDefaultTitle) {
      sessionFetch(`${API_BASE}/sessions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: currentSession.id, userId: currentUser.id, title: newTitle })
      }).catch(e => console.error('Failed to sync session title in DB:', e));
    }

    const historyForAI = updatedMessages.filter(m => m.id !== 'welcome');

    const result = await callGeminiAgent(historyForAI, state, toolHandlers);
    setAiEngineMode(result.mode === 'live' ? 'live' : 'unavailable');

    const assistantMsg = {
      id: `msg_ai_${Date.now()}`,
      sender: 'assistant',
      text: result.text,
      toolLogs: result.toolLogs || [],
      timestamp: new Date().toISOString(),
      mode: result.mode || 'error',
      isOffline: result.isOffline ?? false
    };

    setSessions(prev => prev.map(s => 
      s.id === currentSession.id 
        ? { ...s, messages: [...(s.messages || []), assistantMsg] }
        : s
    ));
    setLoading(false);

    // Save assistant message to database in the background
    saveMessageToDB(assistantMsg, currentSession.id);

    const mutativeTools = [
      'update_task_status', 'update_task', 'create_task', 'delete_task', 'close_task', 
      'reassign_task', 'create_risk', 'resolve_escalation', 'add_daily_plan_item', 
      'update_daily_plan_item', 'delete_daily_plan_item', 'schedule_meeting',
      'sync_external_calendar', 'create_daily_plan_from_action_item', 
      'create_dependency', 'delete_dependency', 'create_notification'
    ];
    const calledMutations = assistantMsg.toolLogs.filter(l => mutativeTools.includes(l.toolName) && l.status === 'success');
    
    if (calledMutations.length > 0) {
      showToast(`Agentic Actions Completed: ${calledMutations.map(c => c.toolName).join(', ')}`, 'success');
    }
  };

  const quickActions = [
    { label: 'Risk Scan', prompt: 'Run a portfolio risk scan and list flagged insights.' },
    { label: 'Status Summary', prompt: 'Generate a real-time async status summary.' },
    { label: 'Health Index', prompt: 'Show me the portfolio health metrics.' },
    { label: 'Overdue Tasks', prompt: 'List all overdue tasks in the portfolio.' },
    { label: 'Open Escalations', prompt: 'Fetch open escalations and status.' },
    { label: 'Capacity Forecast', prompt: 'Provide a resource capacity forecast.' },
    { label: 'Sync Calendar', prompt: 'Sync my Outlook and Teams calendars.' }
  ];

  const getStatusIcon = (status) => {
    switch (status) {
      case 'success': return <CheckCircle2 size={14} style={{ color: 'var(--success)' }} />;
      case 'error': return <AlertTriangle size={14} style={{ color: 'var(--danger)' }} />;
      default: return <Zap size={14} className="spin" style={{ color: 'var(--warning)' }} />;
    }
  };

  // Helper to extract navigation links from tool logs
  const getNavLinks = (toolLogs = []) => {
    const links = [];
    toolLogs.forEach(log => {
      if (log.toolName === 'navigate_to_page' && log.status === 'success') {
        links.push({ label: `View ${log.args.path.substring(1)}`, path: log.args.path });
      }
      if ((log.toolName === 'reassign_task' || log.toolName === 'update_task' || log.toolName === 'delete_task' || log.toolName === 'create_task') && log.status === 'success') {
        links.push({ label: 'Check Tasks', path: '/tasks' });
      }
      if (log.toolName === 'create_risk' && log.status === 'success') {
        links.push({ label: 'Check Risk Register', path: '/risks' });
      }
      if (log.toolName === 'resolve_escalation' && log.status === 'success') {
        links.push({ label: 'Check Escalations', path: '/escalations' });
      }
      if (log.toolName === 'create_project' && log.status === 'success') {
        links.push({ label: 'View Projects', path: '/projects' });
      }
      if (log.toolName === 'update_project' && log.status === 'success') {
        links.push({ label: 'View Project Details', path: `/projects/${log.args.projectId}` });
      }
      if ((log.toolName === 'create_dependency' || log.toolName === 'delete_dependency') && log.status === 'success') {
        links.push({ label: 'Check Dependencies', path: '/dependencies' });
      }
      if (log.toolName === 'create_notification' && log.status === 'success') {
        links.push({ label: 'Check Notifications', path: '/notifications' });
      }
    });
    return links;
  };

  return (
    <div className="chat-page" style={{ height: embedded ? '100%' : 'calc(100vh - 48px)' }}>
      <ImportKanbanModal
        isOpen={Boolean(importFile)}
        onClose={() => setImportFile(null)}
        projects={Array.isArray(state.projects) ? state.projects : []}
        workspaceId={state.activeWorkspaceId}
        defaultProjectId={state.projects?.some(project => project.id === state.activeProjectId && project.workspace_id === state.activeWorkspaceId) ? state.activeProjectId : ''}
        initialFile={importFile}
        onImported={async () => {
          const result = await dispatch({ type: 'LOAD_PAGE_DATA' });
          if (!result?.success) throw new Error(result?.error || 'The task board could not refresh.');
        }}
      />
      {/* Session list sidebar */}
      <div className="chat-sidebar">
        <button className="btn btn-primary" onClick={handleCreateSession} style={{ marginBottom: '12px', fontSize: '11px' }}>
          <Plus size={12} /> New Session
        </button>
        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '4px' }}>
          {sessions.map(session => (
            <div 
              key={session.id}
              onClick={() => setActiveSessionId(session.id)}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '8px 10px',
                borderRadius: '6px',
                fontSize: '12px',
                cursor: 'pointer',
                backgroundColor: activeSessionId === session.id ? 'var(--bg-elevated)' : 'transparent',
                border: activeSessionId === session.id ? '1px solid var(--border)' : '1px solid transparent',
                color: activeSessionId === session.id ? 'var(--text-primary)' : 'var(--text-secondary)'
              }}
            >
              <span style={{ 
                overflow: 'hidden', 
                textOverflow: 'ellipsis', 
                whiteSpace: 'nowrap', 
                marginRight: '8px',
                fontWeight: activeSessionId === session.id ? 500 : 400
              }}>
                {session.title}
              </span>
              <button 
                onClick={(e) => handleDeleteSession(session.id, e)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  padding: '2px',
                  borderRadius: '4px'
                }}
                className="delete-session-btn"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Main chat viewport */}
      <div className="chat-area">
        <div className="chat-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Bot size={18} style={{ color: 'var(--accent)' }} />
            <span style={{ fontSize: '13px', fontWeight: 600 }}>Orchestrator CLI</span>
          </div>
          <span style={{ 
            fontSize: '11px', 
            fontFamily: 'var(--font-mono)',
            padding: '3px 10px',
            borderRadius: '12px',
            border: '1px solid var(--border)',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            backgroundColor: 'var(--bg-elevated)',
            color: 'var(--text-primary)',
            fontWeight: 500
          }}>
            {aiEngineMode === 'live' ? (
              <>
                <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: 'var(--accent)' }} />
                AI Gateway Connected
              </>
            ) : (
              <>
                <ShieldCheck size={12} style={{ color: 'var(--accent)' }} />
                Operating in Enterprise Offline / Smart Heuristic Mode
              </>
            )}
          </span>
        </div>

        <div className="chat-messages">
          {activeSession?.messages.map((msg) => (
            <div key={msg.id} className={`message-bubble ${msg.sender === 'user' ? 'message-user' : 'message-assistant'}`}>
              {msg.sender === 'assistant' && (msg.isOffline || msg.mode === 'heuristic') && msg.id !== 'welcome' && (
                <div style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  fontSize: '10px',
                  fontFamily: 'var(--font-mono)',
                  color: 'var(--text-secondary)',
                  marginBottom: '8px',
                  padding: '2px 8px',
                  borderRadius: '4px',
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border)'
                }}>
                  <ShieldCheck size={11} />
                  <span>Smart PMO Heuristic Engine</span>
                </div>
              )}
              <div style={{ whiteSpace: 'pre-wrap' }}>
                {parseMarkdown(
                  msg.sender === 'assistant' &&
                  (msg.id === 'welcome' || String(msg.id).startsWith('welcome_')) &&
                  msg.text?.includes('NEXUS Master PMO Orchestrator')
                    ? welcomeMessage.text
                    : msg.text
                )}
              </div>

              {msg.attachment && (
                <div className="message-attachment" style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  marginTop: '10px',
                  padding: '8px 12px',
                  borderRadius: '6px',
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border)',
                  maxWidth: '300px',
                  width: 'fit-content'
                }}>
                  {msg.attachment.fileType?.startsWith('image/') ? (
                    <a href={msg.attachment.url} target="_blank" rel="noopener noreferrer" style={{ display: 'block' }}>
                      <img 
                        src={msg.attachment.url} 
                        alt={msg.attachment.name} 
                        style={{
                          maxWidth: '120px',
                          maxHeight: '120px',
                          borderRadius: '4px',
                          cursor: 'pointer',
                          display: 'block'
                        }} 
                      />
                    </a>
                  ) : (
                    <FileText size={20} style={{ color: 'var(--accent)', flexShrink: 0 }} />
                  )}
                  
                  {!msg.attachment.fileType?.startsWith('image/') && (
                    <div style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', minWidth: '100px' }}>
                      <span style={{ 
                        fontSize: '11px', 
                        fontWeight: 500, 
                        overflow: 'hidden', 
                        textOverflow: 'ellipsis', 
                        whiteSpace: 'nowrap',
                        color: 'var(--text-primary)'
                      }}>
                        {msg.attachment.name}
                      </span>
                      <span style={{ fontSize: '9px', color: 'var(--text-muted)' }}>
                        {Math.round(msg.attachment.size / 1024)} KB · {msg.attachment.fileType?.split('/')[1]?.toUpperCase() || 'FILE'}
                      </span>
                    </div>
                  )}

                  <a 
                    href={msg.attachment.url} 
                    download={msg.attachment.name} 
                    style={{ marginLeft: msg.attachment.fileType?.startsWith('image/') ? '8px' : 'auto', display: 'flex', alignItems: 'center' }}
                    className="btn btn-ghost btn-icon"
                    title={`Download ${msg.attachment.name}`}
                  >
                    <Download size={14} />
                  </a>
                </div>
              )}

              {/* Action logs */}
              {msg.toolLogs && msg.toolLogs.length > 0 && (
                <div className="tool-action-log">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginBottom: '6px', fontWeight: 600 }}>
                    <Terminal size={14} />
                    <span>Agent Execution Logs:</span>
                  </div>
                  {msg.toolLogs.map((log) => (
                    <div key={log.id} className="tool-action-item">
                      {getStatusIcon(log.status)}
                      <span>
                        {log.toolName}({Object.keys(log.args || {}).map(k => `${k}: "${log.args[k]}"`).join(', ')})
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Contextual navigation shortcuts */}
              {msg.toolLogs && getNavLinks(msg.toolLogs).length > 0 && (
                <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
                  {getNavLinks(msg.toolLogs).map((link, linkIdx) => (
                    <button 
                      key={linkIdx} 
                      className="btn btn-ghost btn-primary"
                      onClick={() => navigate(link.path)}
                      style={{ fontSize: '10px', padding: '4px 8px' }}
                    >
                      {link.label} <ChevronRight size={14} />
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}

          {loading && <AIChatLoadingBubble />}
          <div ref={messagesEndRef} />
        </div>

        {/* Action shortcut pills */}
        <div className="pills-container">
          {quickActions.map((action, idx) => (
            <button 
              key={idx} 
              className="pill-btn" 
              onClick={() => handleSend(action.prompt)}
              disabled={loading}
            >
              {action.label}
            </button>
          ))}
        </div>

        {aiEngineMode === 'unavailable' && (
          <div style={{
            padding: '5px 16px',
            fontSize: '11px',
            color: 'var(--text-muted)',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            backgroundColor: 'var(--bg-elevated)',
            borderTop: '1px solid var(--border)'
          }}>
            <ShieldCheck size={13} style={{ color: 'var(--text-secondary)', flexShrink: 0 }} />
            <span>NVIDIA AI is unavailable. Check the backend connection or retry shortly.</span>
          </div>
        )}

        <div className="chat-input-container">
          {attachment && (
            <div className="attachment-preview" style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              padding: '6px 12px',
              margin: '0 20px 8px 20px',
              backgroundColor: 'var(--bg-elevated)',
              border: '1px solid var(--border)',
              borderRadius: '6px',
              width: 'fit-content',
              maxWidth: '300px'
            }}>
              {attachment.fileType?.startsWith('image/') ? (
                <img 
                  src={attachment.url} 
                  alt="preview" 
                  style={{ width: '28px', height: '28px', borderRadius: '4px', objectFit: 'cover' }} 
                />
              ) : (
                <FileText size={16} style={{ color: 'var(--accent)' }} />
              )}
              <div style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', fontSize: '11px' }}>
                <span style={{ fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--text-primary)' }}>
                  {attachment.name}
                </span>
                <span style={{ fontSize: '9px', color: 'var(--text-muted)' }}>
                  {Math.round(attachment.size / 1024)} KB
                </span>
              </div>
              <button 
                className="btn btn-ghost btn-icon" 
                onClick={handleRemoveAttachment}
                style={{ width: '20px', height: '20px', marginLeft: '8px' }}
              >
                <X size={14} />
              </button>
            </div>
          )}

          <div className="chat-input-wrapper">
            <input 
              type="file" 
              ref={fileInputRef} 
              style={{ display: 'none' }} 
              accept=".pdf,.docx,.doc,.xlsx,.xls,.csv,.txt,image/png,image/jpeg,image/jpg" 
              onChange={handleFileChange}
            />
            <button 
              className="btn btn-ghost btn-icon" 
              onClick={() => fileInputRef.current?.click()}
              disabled={loading || uploadingFile}
              style={{ width: '28px', height: '28px', marginRight: '4px' }}
              title="Attach document or image"
            >
              {uploadingFile ? <RefreshCw size={15} className="spin" /> : <Paperclip size={15} />}
            </button>
            <Sparkles size={16} style={{ color: 'var(--accent)', marginRight: '8px' }} />
            <textarea 
              ref={textareaRef}
              placeholder="Command the portfolio (e.g. reassign task t2 to u3, run portfolio risk scan...)"
              className="chat-input"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              disabled={loading}
              rows={1}
            />
            <button 
              className="btn btn-ghost btn-icon" 
              onClick={() => handleSend()}
              disabled={loading || (!inputText.trim() && !attachment)}
              style={{ width: '28px', height: '28px' }}
            >
              <Send size={15} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
