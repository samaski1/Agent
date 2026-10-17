const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const fs = require('fs');
const getModels = () => require('./models/index');

const { verifyToken, requireRole, isAllowedRequestOrigin } = require('./middleware/auth');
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
const dataSubscribers = new Set();
let dataRevision = 0;
app.use('/api', (req, res, next) => {
  const isDataWrite = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)
    && req.path !== '/logs'
    && req.path !== '/predict-eta'
    && !req.path.startsWith('/auth/')
    && !req.path.startsWith('/ai/');
  if (isDataWrite) {
    res.on('finish', () => {
      if (res.statusCode < 200 || res.statusCode >= 300) return;
      dataRevision += 1;
      for (const subscriber of dataSubscribers) {
        try { subscriber.write(`data: ${dataRevision}\n\n`); }
        catch { dataSubscribers.delete(subscriber); }
      }
    });
  }
  next();
});

app.get('/api/data/events', verifyToken, (req, res) => {
  res.set({
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    'X-Accel-Buffering': 'no'
  });
  res.flushHeaders();
  res.write('retry: 3000\n\n');
  dataSubscribers.add(res);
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
    const allowed = new Set(['.pdf','.docx','.xlsx','.csv','.txt','.png','.jpg','.jpeg','.webp']);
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
// AI SMART PROXY: DUAL-GATEWAY ARCHITECTURE (DELOITTE ORG + OPENROUTER)
// =========================================================================
// Forwards AI requests to the Deloitte Organization Gateway when inside the corporate
// network, and seamlessly falls back to OpenRouter AI Gateway on personal/local networks.
const http = require('http');
const https = require('https');
const url = require('url');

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

    const parsedUrl = url.parse(targetUrl);
    const bodyString = JSON.stringify(payload);
    const client = parsedUrl.protocol === 'http:' ? http : https;

    const reqOptions = {
      hostname: parsedUrl.hostname,
      port: parsedUrl.port || (parsedUrl.protocol === 'http:' ? 80 : 443),
      path: parsedUrl.path,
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
        if (upstreamRes.statusCode >= 200 && upstreamRes.statusCode < 300) {
          safeResolve({ status: upstreamRes.statusCode, data });
        } else {
          safeReject(new Error(`Gateway responded with HTTP ${upstreamRes.statusCode}: ${data.slice(0, 300)}`));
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

app.get('/api/ai/status', (req, res) => {
  // Deloitte Organization Gateway credentials (null if commented out in .env)
  const deloitteUrl = process.env.DELOITTE_AI_GATEWAY_URL || null;
  const deloitteKey = process.env.DELOITTE_AI_API_KEY || null;

  // OpenRouter Gateway credentials (active primary)
  const openRouterKey = process.env.OPENROUTER_AI_API_KEY || process.env.AI_API_KEY || '';
  const openRouterModel = process.env.OPENROUTER_MODEL || process.env.AI_MODEL || 'google/gemini-2.5-flash';
  
  const isConfigured = Boolean((deloitteUrl && deloitteKey) || openRouterKey);
  const mode = gatewayHealth.isLive === false ? 'heuristic' : (isConfigured ? 'live' : 'heuristic');

  res.json({
    status: 'online',
    deloitteGatewayConfigured: Boolean(deloitteUrl && deloitteKey),
    openRouterConfigured: Boolean(openRouterKey),
    model: openRouterModel,
    mode,
    activeGateway: gatewayHealth.activeGateway || (deloitteUrl && deloitteKey ? 'Deloitte AI Gateway' : 'OpenRouter AI Gateway'),
    engine: 'Enterprise PMO Knowledge Engine'
  });
});

app.post('/api/ai/chat', verifyToken, expensiveLimit, async (req, res) => {
  // Read config dynamically from environment
  // 1. Deloitte Organization Gateway (bypassed if commented out in .env)
  const deloitteUrl = process.env.DELOITTE_AI_GATEWAY_URL || null;
  const deloitteKey = process.env.DELOITTE_AI_API_KEY || null;

  // 2. OpenRouter Gateway (Primary active provider)
  const openRouterUrl = process.env.OPENROUTER_AI_GATEWAY_URL || process.env.AI_GATEWAY_URL || 'https://openrouter.ai/api/v1/chat/completions';
  const openRouterKey = process.env.OPENROUTER_AI_API_KEY || process.env.AI_API_KEY || '';
  const defaultModel = process.env.OPENROUTER_MODEL || process.env.AI_MODEL || 'google/gemini-2.5-flash';

  const payload = {
    ...req.body,
    // Cap max_tokens safely to prevent OpenRouter 402 credit cap errors
    max_tokens: Math.min(req.body.max_tokens || 2048, 4096)
  };

  // 1. Try Deloitte Organization Gateway ONLY if explicitly configured in .env
  if (deloitteUrl && deloitteKey) {
    try {
      const deloittePayload = {
        ...payload,
        model: payload.model && !payload.model.includes('gemini') ? payload.model : 'gpt-4o'
      };
      const result = await sendUpstreamAI(deloitteUrl, deloitteKey, deloittePayload, {}, 3500);
      console.log(`[AI Smart Proxy] Successfully processed by Deloitte Organization AI Gateway (200 OK)`);
      gatewayHealth = { lastChecked: Date.now(), isLive: true, activeGateway: 'Deloitte AI Gateway' };
      return res.status(result.status).type('application/json').send(result.data);
    } catch (deloitteErr) {
      console.warn(`[AI Smart Proxy] Deloitte Gateway unavailable (${deloitteErr.message}). Seamlessly routing to OpenRouter fallback...`);
    }
  }

  // 2. OpenRouter Gateway (Primary Active Provider)
  if (openRouterUrl && openRouterKey) {
    try {
      let openRouterModel = payload.model;
      if (!openRouterModel || openRouterModel.includes('gemini-2.0-flash-001') || openRouterModel.includes('gptoss-120b')) {
        openRouterModel = defaultModel;
      }
      const openRouterPayload = { 
        ...payload, 
        model: openRouterModel,
        max_tokens: Math.min(payload.max_tokens || 2048, 4096)
      };
      const result = await sendUpstreamAI(openRouterUrl, openRouterKey, openRouterPayload, {
        'HTTP-Referer': 'http://localhost:5173',
        'X-Title': 'Deloitte PMO Platform'
      }, 7500);
      console.log(`[AI Smart Proxy] Successfully processed by OpenRouter AI Gateway (200 OK, Model: ${openRouterModel})`);
      gatewayHealth = { lastChecked: Date.now(), isLive: true, activeGateway: 'OpenRouter AI Gateway' };
      return res.status(result.status).type('application/json').send(result.data);
    } catch (openRouterErr) {
      console.error(`[AI Smart Proxy] OpenRouter Gateway failed:`, openRouterErr.message);
      gatewayHealth = { lastChecked: Date.now(), isLive: false, activeGateway: 'Enterprise PMO Knowledge Engine' };
      return res.status(502).json({ error: 'AI Gateway request failed', detail: openRouterErr.message, fallbackSuggested: true });
    }
  }

  gatewayHealth = { lastChecked: Date.now(), isLive: false, activeGateway: 'Enterprise PMO Knowledge Engine' };
  return res.status(500).json({ error: 'No AI Gateway credentials configured in backend .env file.', fallbackSuggested: true });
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
  app.use('/api/budget', budgetRoutes);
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
  app.use('/api/workspaces', workspacesRoutes);
  app.use('/api/account-requests', require('./routes/account-requests'));
  app.use('/api/access-request', require('./routes/access-request'));
  app.use('/api/sign-up', require('./routes/sign-up'));
  app.use('/api/pmo', require('./routes/pmo-dashboard'));
  app.use('/api/pmo', require('./routes/pmo'));

  // GET /api/me returns the current user's app profile. Never returns decision_reason or request_note.
  app.get('/api/me', verifyToken, (req, res) => {
    return res.json({
      id: req.user.id,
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
    await sequelize.sync();
    await require('./migrations/20261020_expenses').up(sequelize);
    await require('./migrations/20261022_pmo_dashboard').up(sequelize);
    if (await User.count() === 0) await require('./seeders/seed').seedDatabase({ force: false });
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
  } catch (dbErr) {
    console.error('[Server] Fatal database initialization error:', dbErr.message);
    process.exitCode = 1;
    return;
  }
  mountRoutes();
  setupStaticFrontend();
  startServer(PORT);
  require('./services/pmoOperations').startAutomation();
}

if (require.main === module) bootstrap();

app.use((error, req, res, next) => { if (res.headersSent) return next(error); res.status(error.code === 'LIMIT_FILE_SIZE' ? 413 : error.status || 500).json({ error: error.code === 'LIMIT_FILE_SIZE' ? 'Files must be 10 MB or smaller.' : error.status ? error.message : 'The request could not be completed.' }); });

module.exports = { app, initDatabase, bootstrap, startServer, mountRoutes, validateConfig };
