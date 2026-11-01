const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
if (process.env.NODE_ENV !== 'test') require('dotenv').config({ path: path.join(__dirname, '.env.local') });
const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const fs = require('fs');
const getModels = () => require('./models/index');

const { verifyToken, requireRole, isAllowedRequestOrigin } = require('./middleware/auth');
const { notificationEvents } = require('./services/notificationEvents');
const rateLimit = require('express-rate-limit');

const app = express();

// Secure Express headers (excluding CSP for client asset compat)
app.use(helmet({ contentSecurityPolicy: false }));

// Configure CORS to support credentialed cookie exchange across ports
app.use(cors({
  origin: (origin, callback) => {
    return callback(null, isAllowedRequestOrigin(origin));
  },
  credentials: true
}));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// Notify signed-in browsers after a successful API change. Clients load their own
// workspace-scoped data; the stream never sends records or bypasses permissions.
const dataSubscribers = new Map();
let dataRevision = 0;
let sqliteBackupWorker = null;
notificationEvents.on('change', change => {
  void (async () => {
    let workspaceId = change.workspaceId;
    if (!workspaceId && change.projectId && !change.recipientId) {
      const project = await getModels().Project.findByPk(change.projectId, { attributes: ['workspace_id'] });
      workspaceId = project?.workspace_id || null;
    }
    for (const [subscriber, scope] of dataSubscribers) {
      const addressed = change.recipientId
        ? scope.userId === change.recipientId || scope.userId === change.senderId
        : (workspaceId && scope.workspaceIds.has(workspaceId)) || scope.userId === change.senderId;
      if (!addressed) continue;
      try { subscriber.write(`event: notification\ndata: ${JSON.stringify({ kind: change.kind })}\n\n`); }
      catch { dataSubscribers.delete(subscriber); }
    }
  })().catch(error => console.warn('[Notifications] Live signal failed:', error.message));
});
function apiSegments(req) {
  const segments = String(req.originalUrl || req.url || '').split('?')[0].split('/').filter(Boolean);
  if (segments[0] === 'api') segments.shift();
  return segments.map(segment => {
    try { return decodeURIComponent(segment); }
    catch { return segment; }
  });
}
async function changedWorkspaceId(req) {
  const segments = apiSegments(req);
  if (segments[0] === 'workspaces' && segments[1] && !['pmo', 'invites', 'verify-code', 'request-by-code'].includes(segments[1])) return segments[1];
  if (segments[0] === 'pmo' && segments[1] === 'workspaces' && segments[2]) return segments[2];
  const models = getModels();
  let projectId = req.body?.projectId || req.body?.project_id;
  if (segments[0] === 'tasks' && segments[1] && segments[1] !== 'import') {
    const task = await models.Task.findByPk(segments[1], { attributes: ['projectId'] });
    projectId = task?.projectId || projectId;
  }
  if (segments[0] === 'expenses' && segments[1] && segments[1] !== 'policy' && segments[1] !== 'budget') {
    const claim = await models.ExpenseClaim.findByPk(segments[1], { attributes: ['workspaceId'] });
    if (claim) return claim.workspaceId;
  }
  if (segments[0] === 'projects' && segments[1]) projectId = segments[1];
  if (segments[0] === 'budget' && segments[1]) projectId = segments[1];
  if (segments[0] === 'billing' && segments[1] === 'projects' && segments[2]) projectId = segments[2];
  if (projectId) {
    const project = await models.Project.findByPk(projectId, { attributes: ['workspace_id'] });
    if (project) return project.workspace_id;
  }
  return req.body?.workspaceId || req.body?.workspace_id || null;
}
app.use('/api', (req, res, next) => {
  const isDataWrite = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)
    && req.path !== '/logs'
    && req.path !== '/predict-eta'
    && !req.path.startsWith('/auth/')
    && !req.path.startsWith('/ai/')
    && !req.path.startsWith('/notifications');
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    res.on('finish', () => {
      if (res.statusCode < 200 || res.statusCode >= 300) return;
      sqliteBackupWorker?.notifyWrite();
      if (!isDataWrite) return;
      dataRevision += 1;
      const revision = dataRevision;
      void changedWorkspaceId(req).catch(() => null).then(workspaceId => {
        for (const [subscriber, scope] of dataSubscribers) {
          if (workspaceId && !scope.workspaceIds.has(workspaceId)) continue;
          try { subscriber.write(`data: ${JSON.stringify({ revision, workspaceId, resource: apiSegments(req)[0] || null })}\n\n`); }
          catch { dataSubscribers.delete(subscriber); }
        }
      });
    });
  }
  next();
});

app.get('/api/data/events', verifyToken, async (req, res) => {
  let workspaceIds;
  try { workspaceIds = new Set(await require('./services/workspaceScope').accessibleWorkspaceIds(req.user)); }
  catch { return res.status(503).json({ error: 'Unable to verify workspace access.' }); }
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    'X-Accel-Buffering': 'no'
  });
  res.flushHeaders();
  res.write('retry: 3000\n\n');
  dataSubscribers.set(res, { workspaceIds, userId: req.user.id });
  const heartbeat = setInterval(() => res.write(': heartbeat\n\n'), 25000);
  heartbeat.unref?.();
  res.on('close', () => {
    clearInterval(heartbeat);
    dataSubscribers.delete(res);
  });
});

const PORT = parseInt(process.env.PORT || '5000', 10);

const multer = require('multer');
const { PDFParse } = require('pdf-parse');
const XLSX = require('xlsx');
const mammoth = require('mammoth');

// Attachment bytes and ownership are saved together in the configured database.
app.use('/uploads', verifyToken, async (req, res) => {
    try {
      const { Upload } = getModels();
      const file = await Upload.unscoped().findByPk(path.basename(req.path));
      if (!file) return res.status(404).json({ error: 'File not found.' });
      if (file.ownerId !== req.user.id) {
        if (!file.projectId) return res.status(403).json({ error: 'This file is private.' });
        await require('./services/workspaceScope').requireProject(req.user, file.projectId);
      }
      res.setHeader('Content-Disposition', 'attachment');
      if (!file.content) return res.status(404).json({ error: 'File content is unavailable.' });
      return res.type('application/octet-stream').send(file.content);
    } catch (error) { res.status(error.status || 500).json({ error: 'Unable to verify file access.' }); }
  });

// Configure multer storage
const storage = multer.memoryStorage();

const upload = multer({ storage, limits: { fileSize: 10 * 1024 * 1024, files: 1 }, fileFilter: (req, file, cb) => {
    const allowed = new Set(['.pdf','.docx','.xlsx','.xls','.csv','.txt','.png','.jpg','.jpeg','.webp']);
    cb(allowed.has(path.extname(file.originalname).toLowerCase()) ? null : Object.assign(new Error('Unsupported file type.'), { status: 400 }), allowed.has(path.extname(file.originalname).toLowerCase()));
  } });
const expensiveLimit = rateLimit({ windowMs: 60000, limit: 20, standardHeaders: true, legacyHeaders: false });

// Upload and Parse Endpoint
app.post('/api/upload', verifyToken, expensiveLimit, upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded.' });
    }

    const { originalname, mimetype, size, buffer } = req.file;
    const filename = require('crypto').randomUUID() + path.extname(originalname).toLowerCase();
    const projectId = req.body.projectId || null;
    if (projectId) await require('./services/workspaceScope').requireProject(req.user, projectId);
    await getModels().Upload.create({ id: filename, originalName: originalname, ownerId: req.user.id, projectId, size, mimeType: mimetype, content: buffer });
    const fileUrl = `/uploads/${filename}`;
    const ext = path.extname(originalname).toLowerCase();
    
    let parsedText = '';
    
    if (ext === '.pdf') {
      try {
        const parser = new PDFParse({ data: buffer });
        try { parsedText = (await parser.getText()).text || ''; } finally { await parser.destroy(); }
      } catch (parseErr) {
        console.error('[Upload API] PDF parsing error:', parseErr);
        parsedText = 'Error parsing PDF text.';
      }
    } else if (ext === '.docx') {
      try {
        const result = await mammoth.extractRawText({ buffer });
        parsedText = result.value || '';
      } catch (parseErr) {
        console.error('[Upload API] DOCX parsing error:', parseErr);
        parsedText = 'Error parsing Word Document text.';
      }
    } else if (ext === '.doc') {
      parsedText = 'Old Word formats (.doc) are not fully supported. Please save as .docx for complete analysis.';
    } else if (ext === '.xlsx' || ext === '.xls' || ext === '.csv') {
      try {
        const workbook = XLSX.read(buffer, { type: 'buffer' });
        let sheetTexts = [];
        workbook.SheetNames.forEach(sheetName => {
          const sheet = workbook.Sheets[sheetName];
          const sheetText = XLSX.utils.sheet_to_txt(sheet);
          if (sheetText.trim()) {
            sheetTexts.push(`--- Sheet: ${sheetName} ---\n${sheetText}`);
          }
        });
        let rawText = sheetTexts.join('\n\n') || 'Empty spreadsheet.';
        if (rawText.length > 30000) {
          rawText = rawText.substring(0, 30000) + `\n\n...[Spreadsheet content capped to first 30,000 characters for optimal AI analysis.]`;
        }
        parsedText = rawText;
      } catch (parseErr) {
        console.error('[Upload API] Excel parsing error:', parseErr);
        parsedText = 'Error parsing Excel spreadsheet.';
      }
    } else if (ext === '.txt') {
      try {
        parsedText = buffer.toString('utf8');
      } catch (parseErr) {
        console.error('[Upload API] Text file read error:', parseErr);
        parsedText = 'Error reading text file.';
      }
    } else {
      parsedText = `Uploaded a file of type: ${ext}. No automatic text extraction available.`;
    }

    res.json({
      name: originalname,
      url: fileUrl,
      fileType: mimetype,
      size,
      parsedText
    });
  } catch (err) {
    console.error('[Upload API] Server error:', err);
    res.status(500).json({ error: 'Failed to process file upload.' });
  }
});

// ----------------------------------------------------
// API ENDPOINT: AI GATEWAY PROXY
// ----------------------------------------------------
// =========================================================================
// NVIDIA AI PROXY
// =========================================================================
// All chat requests use the configured NVIDIA model. Provider errors are returned
// to the client; no other AI provider or local answer generator is substituted.
const http = require('http');
const https = require('https');

let gatewayHealth = {
  lastChecked: null,
  isLive: null,
  activeGateway: null
};

function sendUpstreamAI(targetUrl, apiKey, payload, extraHeaders = {}, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    let isSettled = false;
    const safeResolve = (val) => {
      if (!isSettled) {
        isSettled = true;
        resolve(val);
      }
    };
    const safeReject = (err) => {
      if (!isSettled) {
        isSettled = true;
        reject(err);
      }
    };

    const parsedUrl = new URL(targetUrl);
    if (!['http:', 'https:'].includes(parsedUrl.protocol)) return safeReject(new Error('Unsupported AI gateway URL protocol.'));
    const bodyString = JSON.stringify(payload);
    const client = parsedUrl.protocol === 'http:' ? http : https;

    const reqOptions = {
      hostname: parsedUrl.hostname,
      port: parsedUrl.port || (parsedUrl.protocol === 'http:' ? 80 : 443),
      path: parsedUrl.pathname + parsedUrl.search,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
        'Content-Length': Buffer.byteLength(bodyString),
        ...extraHeaders
      },
      rejectUnauthorized: true,
      timeout: timeoutMs
    };

    const upstreamReq = client.request(reqOptions, (upstreamRes) => {
      let data = '';
      upstreamRes.on('data', (chunk) => { data += chunk; });
      upstreamRes.on('end', () => {
        let providerError;
        try { providerError = JSON.parse(data)?.error; } catch { /* A successful chat response may be another content type. */ }
        if (upstreamRes.statusCode >= 200 && upstreamRes.statusCode < 300 && !providerError) {
          safeResolve({ status: upstreamRes.statusCode, data });
        } else {
          const providerCode = Number(providerError?.code);
          const overloaded = providerCode === 503 || /temporarily overloaded|service unavailable/i.test(providerError?.message || '');
          const status = overloaded ? 503
            : upstreamRes.statusCode >= 400 ? upstreamRes.statusCode
              : providerCode >= 400 && providerCode <= 599 ? providerCode : 502;
          const error = new Error(`NVIDIA responded with HTTP ${status}: ${data.slice(0, 300)}`);
          error.status = status;
          safeReject(error);
        }
      });
    });

    upstreamReq.on('error', (err) => safeReject(err));
    upstreamReq.on('timeout', () => {
      upstreamReq.destroy();
      safeReject(new Error('Gateway request timed out'));
    });

    upstreamReq.write(bodyString);
    upstreamReq.end();
  });
}

async function sendNvidiaAI(targetUrl, apiKey, payload) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await sendUpstreamAI(targetUrl, apiKey, payload, {}, 45000);
    } catch (error) {
      if (![429, 500, 502, 503, 504].includes(error.status) || attempt === 2) throw error;
      await new Promise(resolve => setTimeout(resolve, 400 * 2 ** attempt + Math.floor(Math.random() * 200)));
    }
  }
}

app.get('/api/ai/status', (req, res) => {
  const nvidiaKey = process.env.NVIDIA_API_KEY || '';
  const nvidiaModel = process.env.NVIDIA_MODEL || 'nvidia/nemotron-3-ultra-550b-a55b';
  const mode = nvidiaKey && gatewayHealth.isLive !== false ? 'live' : 'unavailable';

  res.json({
    status: 'online',
    nvidiaConfigured: Boolean(nvidiaKey),
    model: nvidiaModel,
    mode,
    activeGateway: 'NVIDIA NIM',
    engine: 'NVIDIA Nemotron'
  });
});

app.post('/api/ai/chat', verifyToken, expensiveLimit, async (req, res) => {
  // Read config dynamically from environment
  const nvidiaKey = process.env.NVIDIA_API_KEY || '';
  const nvidiaBase = (process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1').replace(/\/+$/, '');
  const nvidiaUrl = nvidiaBase.endsWith('/chat/completions') ? nvidiaBase : `${nvidiaBase}/chat/completions`;
  const nvidiaModel = process.env.NVIDIA_MODEL || 'nvidia/nemotron-3-ultra-550b-a55b';
  const maxTokens = Math.max(256, Math.min(Number(req.body.max_tokens) || 2048, 4096));
  const payload = {
    ...req.body,
    max_tokens: maxTokens
  };

  if (!nvidiaKey) {
    gatewayHealth = { lastChecked: Date.now(), isLive: false, activeGateway: 'NVIDIA NIM' };
    return res.status(503).json({ error: 'NVIDIA_API_KEY is not configured in backend/.env.', provider: 'NVIDIA' });
  }

  // The browser uses one JSON response per tool step. A streaming NVIDIA response
  // would be parsed as JSON by the current chat client, so keep this route non-streaming.
  try {
    const nvidiaPayload = {
      ...payload,
      model: nvidiaModel,
      stream: false,
      temperature: 1,
      top_p: 0.95,
      max_tokens: maxTokens,
      chat_template_kwargs: {
        enable_thinking: Array.isArray(payload.tools) && payload.tools.length > 0
          ? true
          : process.env.NVIDIA_ENABLE_THINKING !== 'false',
        ...(Array.isArray(payload.tools) && payload.tools.length > 0 ? { force_nonempty_content: true } : {})
      }
    };
    // NVIDIA Ultra's hosted runner rejects this legacy parameter even if a client sends it.
    delete nvidiaPayload.reasoning_budget;
    const result = await sendNvidiaAI(nvidiaUrl, nvidiaKey, nvidiaPayload);
    gatewayHealth = { lastChecked: Date.now(), isLive: true, activeGateway: 'NVIDIA NIM' };
    return res.status(result.status).type('application/json').send(result.data);
  } catch (nvidiaErr) {
    console.warn(`[NVIDIA AI] Request failed: ${nvidiaErr.message}`);
    gatewayHealth = { lastChecked: Date.now(), isLive: false, activeGateway: 'NVIDIA NIM' };
    const status = Number.isInteger(nvidiaErr.status) && nvidiaErr.status >= 400 && nvidiaErr.status <= 599 ? nvidiaErr.status : 502;
    return res.status(status).json({
      error: 'NVIDIA AI request failed.',
      detail: nvidiaErr.status ? `NVIDIA returned HTTP ${nvidiaErr.status}.` : 'NVIDIA could not be reached.',
      provider: 'NVIDIA'
    });
  }
});

// ----------------------------------------------------
// API ENDPOINTS: SESSIONS
// ----------------------------------------------------

app.use(['/api/sessions','/api/messages'], verifyToken, async (req, res, next) => {
    try {
      const { Session } = getModels();
      const sessionId = req.baseUrl === '/api/messages' ? (req.params.sessionId || req.path.split('/').filter(Boolean)[0] || req.body.sessionId) : (req.method === 'DELETE' ? req.path.split('/').filter(Boolean)[0] : req.body.id);
      if (req.method === 'GET' && req.baseUrl === '/api/sessions' && req.path.slice(1) !== req.user.id) return res.status(403).json({ error: 'You can only read your own chats.' });
      if (req.body.userId && req.body.userId !== req.user.id) return res.status(403).json({ error: 'Chats belong to the signed-in user.' });
      if (sessionId) {
        const session = await Session.findByPk(sessionId);
        if (session && session.userId !== req.user.id) return res.status(403).json({ error: 'This chat is private.' });
        if (!session && req.baseUrl === '/api/messages') return res.status(404).json({ error: 'Chat not found.' });
      }
      if (req.path === '/bulk-sync') return res.status(410).json({ error: 'Bulk chat import is disabled. Save messages through the authenticated chat endpoints.' });
      if (req.method === 'POST') req.body.userId = req.user.id;
      next();
    } catch { res.status(500).json({ error: 'Unable to verify chat access.' }); }
  });
// Get all chat sessions for a specific user
app.get('/api/sessions/:userId', async (req, res) => {
  const { userId } = req.params;
  try {
    const { Session } = getModels();
    const list = await Session.findAll({ 
      where: { userId }, 
      order: [['lastActive', 'DESC']] 
    });
    res.json(list);
  } catch (err) {
    console.error('[Chat API] Error fetching sessions:', err.message);
    res.status(500).json({ error: 'Failed to fetch chat sessions.' });
  }
});

// Create a new session (or update if already exists)
app.post('/api/sessions', async (req, res) => {
  const { id, userId, title } = req.body;
  try {
    const { Session } = getModels();
    let [sessionObj, created] = await Session.findOrCreate({
      where: { id },
      defaults: { id, userId, title, lastActive: new Date() }
    });
    if (!created) {
      sessionObj.title = title;
      sessionObj.lastActive = new Date();
      await sessionObj.save();
    }
    res.status(201).json(sessionObj);
  } catch (err) {
    console.error('[Chat API] Error saving session:', err.message);
    res.status(500).json({ error: 'Failed to save chat session.' });
  }
});

// Delete a session and its transcript history
app.delete('/api/sessions/:id', async (req, res) => {
  const sessionId = req.params.id;
  try {
    const { Session, Message } = getModels();
    await Message.destroy({ where: { sessionId } });
    await Session.destroy({ where: { id: sessionId } });
    res.json({ success: true, message: `Session ${sessionId} deleted.` });
  } catch (err) {
    console.error('[Chat API] Error deleting session:', err.message);
    res.status(500).json({ error: 'Failed to delete chat session.' });
  }
});

// ----------------------------------------------------
// API ENDPOINTS: MESSAGES
// ----------------------------------------------------

// Get transcript for a session
app.get('/api/messages/:sessionId', async (req, res) => {
  const { sessionId } = req.params;
  try {
    const { Message } = getModels();
    const list = await Message.findAll({ 
      where: { sessionId }, 
      order: [['timestamp', 'ASC']] 
    });
    res.json(list);
  } catch (err) {
    console.error('[Chat API] Error fetching messages:', err.message);
    res.status(500).json({ error: 'Failed to fetch messages.' });
  }
});

// Save a new message
app.post('/api/messages', async (req, res) => {
  const { id, sessionId, userId, sender, text, toolLogs, attachment } = req.body;
  const msgId = id || `msg_${sender}_${Date.now()}`;
  const timestamp = new Date();

  try {
    const { Session, Message } = getModels();
    const [msg, created] = await Message.findOrCreate({
      where: { id: msgId },
      defaults: {
        id: msgId,
        sessionId,
        sender,
        text,
        toolLogs: toolLogs || [],
        attachment,
        timestamp
      }
    });

    if (msg.sessionId !== sessionId) return res.status(409).json({ error: 'Message ID already in use.' });

    await Session.update(
      { lastActive: timestamp },
      { where: { id: sessionId } }
    );

    res.status(201).json(msg);
  } catch (err) {
    console.error('[Chat API] Error saving message:', err.message);
    res.status(500).json({ error: 'Failed to save message.' });
  }
});

// Bulk update / sync sessions list
app.post('/api/sessions/bulk-sync', async (req, res) => {
  const { userId, sessions } = req.body;
  if (!sessions || !Array.isArray(sessions)) {
    return res.status(400).json({ error: 'Sessions array required.' });
  }

  try {
    const { Session, Message } = getModels();
    for (const session of sessions) {
      await Session.upsert({
        id: session.id,
        userId,
        title: session.title,
        lastActive: new Date()
      });

      if (session.messages && Array.isArray(session.messages)) {
        for (const msg of session.messages) {
          await Message.upsert({
            id: msg.id,
            sessionId: session.id,
            sender: msg.sender,
            text: msg.text,
            toolLogs: msg.toolLogs || [],
            attachment: msg.attachment || null,
            timestamp: msg.timestamp || new Date()
          });
        }
      }
    }
    res.json({ success: true, message: 'Sessions synced to Supabase.' });
  } catch (err) {
    console.error('[Supabase DB] Error bulk syncing sessions:', err.message);
    res.status(500).json({ error: 'Failed to bulk sync sessions.' });
  }
});

// Endpoint for receiving client-side diagnostic logs
app.post('/api/logs', verifyToken, expensiveLimit, (req, res) => {
  const { type, message, stack } = req.body;
  console.warn(`[Browser ${type || 'INFO'}] ${message}`);
  if (stack) {
    console.warn(stack);
  }
  res.json({ success: true });
});

// Local JS Fallback Predictor (runs if python is not installed on the system)
function fallbackPredictor(task, history = [], users = []) {
  const taskType = task.taskType || task.task_type || 'Backend';
  const complexity = task.complexity || 'Medium';
  const priority = parseInt(task.priority) || 3;
  const assigneeId = task.assigneeId || task.assignee_id;
  const taskManualEst = parseFloat(task.estimatedHours || task.estimated_hours || 0);

  const baselineEstimates = { Low: 8.0, Medium: 20.0, High: 50.0 };
  let baseline = baselineEstimates[complexity] || 20.0;
  if (taskManualEst > 0) baseline = taskManualEst;

  // Edge Case 2: Brand new task category never completed by anyone
  const tasksOfType = history.filter(h => (h.taskType === taskType || h.task_type === taskType));
  if (!history || history.length === 0 || tasksOfType.length === 0) {
    return {
      predictedHours: baseline,
      confidence: 40,
      basedOn: 0,
      status: 'insufficient_data',
      confidenceLabel: 'insufficient data — first time estimate',
      adjustmentReason: 'insufficient data — first time estimate'
    };
  }

  const now = new Date();
  const scoredTasks = history.map(item => {
    let similarityScore = 0;
    if (item.taskType === taskType || item.task_type === taskType) similarityScore += 40;
    if (item.complexity === complexity) similarityScore += 30;
    if (parseInt(item.priority) === priority) similarityScore += 10;
    if (assigneeId && (item.assigneeId === assigneeId || item.assignee_id === assigneeId)) similarityScore += 20;

    let recencyWeight = 1.0;
    if (item.completedAt || item.completed_at) {
      try {
        const completedAt = new Date(item.completedAt || item.completed_at);
        const ageDays = (now - completedAt) / (1000 * 60 * 60 * 24);
        recencyWeight = Math.exp(-Math.max(0, ageDays) / 60.0);
      } catch (e) {}
    }

    return {
      item,
      similarity: similarityScore,
      weight: similarityScore * recencyWeight
    };
  });

  const matches = scoredTasks
    .filter(x => x.similarity >= 40)
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 8);

  // Edge Case 1: Candidate has ZERO completed tasks of this task_type
  const candidateTypeTasks = history.filter(h => 
    (h.assigneeId === assigneeId || h.assignee_id === assigneeId) &&
    (h.taskType === taskType || h.task_type === taskType) &&
    (h.status === 'Completed' || (h.loggedHours > 0 || h.logged_hours > 0))
  );
  const isCandidateFirstTime = Boolean(assigneeId && candidateTypeTasks.length === 0);

  // If candidate has zero tasks of this type, fall back to team-wide tasks of this task_type
  if (isCandidateFirstTime) {
    const teamTypeMatches = scoredTasks.filter(x => (x.item.taskType === taskType || x.item.task_type === taskType));
    if (teamTypeMatches.length > 0) {
      matches.splice(0, matches.length, ...teamTypeMatches.sort((a, b) => b.weight - a.weight).slice(0, 8));
    }
  }

  let predictedHours = baseline;
  let confidence = 60;
  let basedOn = matches.length;
  let status = 'confident';
  let confidenceLabel = 'confident';
  let adjustmentReason = `Using default baseline estimate for a ${complexity}-complexity task.`;

  if (matches.length > 0) {
    // Edge Case 15: Outlier capping (Winsorization)
    const rawHours = matches.map(m => parseFloat(m.item.loggedHours || m.item.logged_hours || m.item.estimatedHours || m.item.estimated_hours || 0.0));
    const sorted = [...rawHours].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const med = sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    const cap = med > 0 ? med * 2.5 : Infinity;
    const cappedHours = rawHours.map(h => Math.min(h, cap));

    let weightedHoursSum = 0;
    let totalWeight = 0;

    matches.forEach((m, idx) => {
      const logged = cappedHours[idx];
      weightedHoursSum += logged * m.weight;
      totalWeight += m.weight;
    });

    if (totalWeight > 0) {
      const predicted_hours = weightedHoursSum / totalWeight;
      predictedHours = Math.round(predicted_hours * 10) / 10;
    }

    confidence = Math.min(95, 60 + (matches.length * 4) + Math.floor(matches[0].similarity / 4));

    if (isCandidateFirstTime) {
      confidence = Math.min(confidence, 45);
      confidenceLabel = 'low confidence';
      status = 'low_confidence';
    }

    const avgHistEst = matches.reduce((sum, m) => sum + parseFloat(m.item.estimatedHours || m.item.estimated_hours || 1.0), 0) / matches.length;
    const ratio = predictedHours / avgHistEst;

    let userName = 'Unassigned';
    if (assigneeId) {
      const user = users.find(u => u.id === assigneeId);
      if (user) userName = user.name;
    }
    const userStr = assigneeId ? ` when assigned to ${userName}` : '';

    if (isCandidateFirstTime) {
      adjustmentReason = `Candidate has 0 completed ${taskType} tasks; prediction falls back to team-wide average with low confidence.`;
    } else if (ratio > 1.15) {
      const pct = Math.round((ratio - 1.0) * 100);
      adjustmentReason = `AI Engine adjusted estimate upwards by ${pct}% because similar ${taskType} tasks${userStr} historically show scope overruns.`;
    } else if (ratio < 0.85) {
      const pct = Math.round((1.0 - ratio) * 100);
      adjustmentReason = `AI Engine adjusted estimate downwards by ${pct}% because similar ${taskType} tasks${userStr} historically finish ahead of schedule.`;
    } else {
      adjustmentReason = `Estimate verified by AI Engine matching ${matches.length} similar completed ${taskType} tasks.`;
    }
  }

  // Edge Case 16: Sanity-check floor
  if (predictedHours <= 0) {
    predictedHours = baseline > 0 ? baseline : 8.0;
    confidence = 35;
    status = 'insufficient_data';
    confidenceLabel = 'insufficient data — first time estimate';
    adjustmentReason = 'insufficient data — first time estimate';
  }

  return {
    predictedHours,
    confidence,
    basedOn,
    status,
    confidenceLabel,
    isLowConfidence: isCandidateFirstTime,
    isInsufficientData: status === 'insufficient_data',
    adjustmentReason,
    retrainingCadenceDays: 7
  };

}

// API endpoint for Python-based ETA predictions
const { spawn } = require('child_process');
app.post('/api/predict-eta', verifyToken, expensiveLimit, (req, res) => {
  const { task, history, users } = req.body;

  let spawned = false;
  let pythonProcess;

  try {
    pythonProcess = spawn('python', [path.join(__dirname, 'predictor.py')]);
    spawned = true;
  } catch (err) {
    console.warn(`[Predictor API] Python sync spawn failed: ${err.message}. Running local fallback.`);
    const result = fallbackPredictor(task, history, users);
    return res.json(result);
  }

  let stdoutData = '';
  let stderrData = '';

  pythonProcess.on('error', (err) => {
    console.warn(`[Predictor API] Python spawn error: ${err.message}. Running local fallback.`);
    if (!res.headersSent) {
      const result = fallbackPredictor(task, history, users);
      res.json(result);
    }
  });

  pythonProcess.stdout.on('data', (data) => {
    stdoutData += data.toString();
  });

  pythonProcess.stderr.on('data', (data) => {
    stderrData += data.toString();
  });

  pythonProcess.on('close', (code) => {
    if (res.headersSent) return;

    if (code !== 0) {
      console.warn(`[Predictor API] Python process failed with code ${code}. Running local fallback.`);
      const result = fallbackPredictor(task, history, users);
      return res.json(result);
    }

    try {
      const result = JSON.parse(stdoutData.trim());
      res.json(result);
    } catch (parseErr) {
      console.warn(`[Predictor API] Failed to parse Python stdout. Running local fallback.`);
      const result = fallbackPredictor(task, history, users);
      res.json(result);
    }
  });

  // Write payload to stdin and close the stream
  try {
    pythonProcess.stdin.write(JSON.stringify({ task, history, users }));
    pythonProcess.stdin.end();
  } catch (err) {
    // Write error, close listener handles it
  }
});

// --- Function to Mount REST API Routes ---
function mountRoutes() {
  const authRoutes = require('./routes/auth');
  const usersRoutes = require('./routes/users');
  const projectsRoutes = require('./routes/projects');
  const tasksRoutes = require('./routes/tasks');
  const dependenciesRoutes = require('./routes/dependencies');
  const risksRoutes = require('./routes/risks');
  const escalationsRoutes = require('./routes/escalations');
  const notificationsRoutes = require('./routes/notifications');
  const budgetRoutes = require('./routes/budget');
  const auditLogsRoutes = require('./routes/audit-logs');
  const knowledgeBaseRoutes = require('./routes/knowledge-base');
  const vendorsRoutes = require('./routes/vendors');
  const changeRequestsRoutes = require('./routes/change-requests');
  const meetingsRoutes = require('./routes/meetings');
  const dailyPlanRoutes = require('./routes/daily-plan');
  const activityFeedRoutes = require('./routes/activity-feed');
  const activityRequestsRoutes = require('./routes/activity-requests');
  const taskHistoryRoutes = require('./routes/task-history');

  // New Routes for Advanced PMO Governance
  const assumptionsRoutes = require('./routes/assumptions');
  const issuesRoutes = require('./routes/issues');
  const programsRoutes = require('./routes/programs');
  const benefitsRoutes = require('./routes/benefits');
  const documentsRoutes = require('./routes/documents');
  const contractsRoutes = require('./routes/contracts');
  const workspacesRoutes = require('./routes/workspaces');

  app.use('/auth', authRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/users', usersRoutes);
  app.use('/api/projects', projectsRoutes);
  app.use('/api/tasks', tasksRoutes);
  app.use('/api/task-delay-reports', require('./routes/task-delay-reports'));
  app.use('/api/time-entries', require('./routes/time-entries'));
  app.use('/api', require('./routes/task-catalog'));
  app.use('/api/dependencies', dependenciesRoutes);
  app.use('/api/risks', risksRoutes);
  app.use('/api/escalations', escalationsRoutes);
  app.use('/api/notifications', notificationsRoutes);
  app.use('/api/outlook', require('./routes/outlook'));
  app.use('/api/budget', budgetRoutes);
  app.use('/api/billing', require('./routes/billing'));
  app.use('/api/leadership', require('./routes/leadership'));
  app.use('/api/leave', require('./routes/leave-planning'));
  app.use('/api/expenses', require('./routes/expenses'));
  app.use('/api/audit-logs', auditLogsRoutes);
  app.use('/api/knowledge-base', knowledgeBaseRoutes);
  app.use('/api/vendors', vendorsRoutes);
  app.use('/api/change-requests', changeRequestsRoutes);
  app.use('/api/meetings', meetingsRoutes);
  app.use('/api/daily-plan', dailyPlanRoutes);
  app.use('/api/activity-feed', activityFeedRoutes);
  app.use('/api/activity-requests', activityRequestsRoutes);
  app.use('/api/task-history', taskHistoryRoutes);

  // New mounted endpoints
  app.use('/api/assumptions', assumptionsRoutes);
  app.use('/api/issues', issuesRoutes);
  app.use('/api/programs', programsRoutes);
  app.use('/api/benefits', benefitsRoutes);
  app.use('/api/documents', documentsRoutes);
  app.use('/api/contracts', contractsRoutes);
  const reviews = require('./routes/post-project-reviews');
  app.use('/api/workspaces', reviews.router);
  app.use('/api/recommendations', reviews.statusRouter);
  app.use('/api/workspaces', require('./routes/task-suggestions'));
  app.use('/api/workspaces', require('./routes/assignment-candidates'));
  app.use('/api/workspaces', workspacesRoutes);
  app.use('/api/account-requests', require('./routes/account-requests'));
  app.use('/api/access-request', require('./routes/access-request'));
  app.use('/api/sign-up', require('./routes/sign-up'));
  app.use('/api/pmo', require('./routes/pmo-dashboard'));
  app.use('/api/pmo', require('./routes/pmo'));

  // GET /api/me returns the current user's app profile. Never returns decision_reason or request_note.
  app.get('/api/me', verifyToken, async (req, res) => {
    const claim = req.user.status === 'pending'
      ? await require('./services/employeeIdentity').latestClaim(req.user.id) : null;
    return res.json({
      id: req.user.id,
      employee_id: req.user.employee_id || null,
      requested_employee_id: claim?.status === 'submitted' ? claim.employee_id : null,
      employee_id_claim_status: claim?.status || null,
      name: req.user.name,
      email: req.user.email,
      role: req.user.role,
      status: req.user.status,
      requested_role: req.user.requested_role,
      is_access_approver: req.user.is_access_approver === true,
      avatar: req.user.avatar,
      avatar_url: req.user.avatar_url,
      department: req.user.department,
      skills: req.user.skills,
      workload: req.user.workload,
      notificationPreferences: req.user.notificationPreferences || {}
    });
  });

  // Standard 404 handler for unknown API routes
  app.use('/api', (req, res) => {
    res.status(404).json({ error: 'Not found' });
  });
}

// Serve static frontend production build if it exists (Serverwise Single-Port Mode)
function setupStaticFrontend() {
  const frontendDistPath = path.join(__dirname, '../frontend/dist');
  if (fs.existsSync(frontendDistPath)) {
    console.log(`[Server] Production mode: Serving static frontend from ${frontendDistPath}`);
    app.use(express.static(frontendDistPath));
    // Catch-all route to serve index.html for Single Page App routing
    app.get('*', (req, res) => {
      if (!req.url.startsWith('/api') && !req.url.startsWith('/uploads')) {
        res.sendFile(path.join(frontendDistPath, 'index.html'));
      }
    });
  }
}

// Initialize Database connection, synchronize all models, and auto-seed if empty
async function initDatabase() {
  let db = require('./config/database');
  let dialect = db.getDialect();
  const useLocalDb = process.env.USE_LOCAL_DB === 'true';

  if (dialect !== 'postgres' && process.env.NODE_ENV !== 'test' && !useLocalDb) {
    throw new Error('The PMO app requires its Supabase PostgreSQL database. Set USE_LOCAL_DB=true in backend/.env to run in offline local database mode.');
  }

  await db.authenticate();
  if (dialect === 'sqlite') {
    // Readers such as report pages should not block the PMO scan's writes.
    await db.query('PRAGMA journal_mode = WAL');
    await db.query('PRAGMA busy_timeout = 5000');
  }
  if (dialect === 'postgres') {
    console.log('[Database] Connected to Supabase PostgreSQL database successfully!');
  } else {
    console.log('[Database] Running in local SQLite mode (offline storage).');
  }
  const {
    sequelize,
    User,
    Project,
    Workspace,
    WorkspaceMember
  } = require('./models/index');

  if (dialect === 'sqlite') {
    await require('./scripts/migrate').migrate();
    if (await User.count() === 0) await require('./seeders/seed').seedDatabase({ force: false });
    await require('./services/localAccessAdmin').ensureLocalAccessAdmin();
  } else {
    const drift = await require('./services/schema').schemaDrift();
    if (drift.length) throw new Error('Database schema is out of date. Run npm run db:migrate. ' + drift.join('; '));
  }
  console.log('[Database] Core models, schemas, and workspaces initialized.');
  return true;
}

// Listen on the configured backend port; keep the Vite proxy on the same port.
function startServer(portToTry) {
  const server = app.listen(portToTry, process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1', () => {
    console.log(`[Server] Backend microservice running on port ${portToTry} (http://127.0.0.1:${portToTry})`);
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.warn(`[Server] Port ${portToTry} is already in use. Stop the old server before restarting.`);
      process.exitCode = 1; // The frontend proxy must not silently target the wrong server.
    } else {
      console.error('[Server] Fatal server error:', err);
    }
  });
}

function validateConfig() {
  if (process.env.NODE_ENV !== 'production') return;

  const required = [
    'TENANT_ID',
    'CLIENT_ID',
    'CLIENT_SECRET',
    'REDIRECT_URI',
    'APP_ORIGIN',
    'SESSION_SECRET',
    'DATABASE_URL',
    'NODE_ENV',
    'DEV_LOGIN_ENABLED',
    'ALLOWED_EMAIL_DOMAIN'
  ];


  for (const key of required) {
    const val = process.env[key] || (
      key === 'TENANT_ID' ? process.env.MICROSOFT_TENANT_ID :
      key === 'CLIENT_ID' ? process.env.MICROSOFT_CLIENT_ID :
      key === 'CLIENT_SECRET' ? process.env.MICROSOFT_CLIENT_SECRET :
      key === 'REDIRECT_URI' ? process.env.MICROSOFT_REDIRECT_URI :
      key === 'APP_ORIGIN' ? (process.env.APP_URL || process.env.FRONTEND_URL) :
      key === 'SESSION_SECRET' ? process.env.JWT_SECRET :
      key === 'DEV_LOGIN_ENABLED' ? process.env.ENABLE_LOCAL_QUICK_LOGIN : null
    );
    if (!val || String(val).trim() === '') {
      throw new Error(`Production configuration error: Missing required environment variable ${key}`);
    }
  }

  const sessionSecret = process.env.SESSION_SECRET || process.env.JWT_SECRET || '';
  if (sessionSecret.length < 32) {
    throw new Error('Production configuration error: SESSION_SECRET must be at least 32 characters long');
  }

  const { getMicrosoftConfig, microsoftConfigIssues } = require('./config/microsoft');
  const appOrigin = process.env.APP_ORIGIN || process.env.APP_URL || process.env.FRONTEND_URL || '';
  const microsoftIssues = microsoftConfigIssues(getMicrosoftConfig(appOrigin));
  if (microsoftIssues.length) {
    throw new Error(`Production Microsoft configuration error: ${microsoftIssues.join('; ')}`);
  }
}

// Bootstrap: wait for full database schema synchronization and seeding BEFORE mounting routes & starting listening
async function bootstrap() {
  try {
    validateConfig();
    await initDatabase();
    const db = require('./models/index').sequelize;
    if (db.getDialect() === 'sqlite' && process.env.PMO_BACKUP_ENABLED !== 'false' && process.env.NODE_ENV !== 'test') {
      sqliteBackupWorker = await require('./services/sqliteBackup').startSqliteBackup({ sourcePath: db.options.storage });
      if (!sqliteBackupWorker.settings.offsiteDir) console.warn('[PMO Backup] Off-PC backup destination is not configured. Set PMO_BACKUP_OFFSITE_DIR to an absolute network or synced folder.');
    }
  } catch (dbErr) {
    console.error('[Server] Fatal database initialization error:', dbErr.message);
    process.exitCode = 1;
    return;
  }
  mountRoutes();
  setupStaticFrontend();
  startServer(PORT);
  // A secondary local instance may serve the same SQLite data while the
  // primary instance owns scheduled PMO scans and backups.
  if (process.env.PMO_AUTOMATION_ENABLED !== 'false') require('./services/pmoOperations').startAutomation();
  require('./services/outlookWorker').startOutlookWorker();
}

if (require.main === module) bootstrap();

app.use((error, req, res, next) => { if (res.headersSent) return next(error); res.status(error.code === 'LIMIT_FILE_SIZE' ? 413 : error.status || 500).json({ error: error.code === 'LIMIT_FILE_SIZE' ? 'Files must be 10 MB or smaller.' : error.status ? error.message : 'The request could not be completed.' }); });

module.exports = { app, initDatabase, bootstrap, startServer, mountRoutes, validateConfig };
