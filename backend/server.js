const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const fs = require('fs');
const getModels = () => require('./models/index');

// Bypass corporate network SSL interceptors/proxies
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

const app = express();

// Secure Express headers (excluding CSP for client asset compat)
app.use(helmet({ contentSecurityPolicy: false }));

// Configure CORS to support credentialed cookie exchange across ports
const allowedOrigins = ['http://localhost:3000', 'http://localhost:5173', 'http://localhost:3001', 'http://127.0.0.1:3000', 'http://127.0.0.1:5173'];
app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    if (allowedOrigins.indexOf(origin) === -1) {
      if (origin.startsWith('http://localhost:')) {
        return callback(null, true);
      }
      return callback(null, false); // Block other domains in production
    }
    return callback(null, true);
  },
  credentials: true
}));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

const PORT = parseInt(process.env.PORT || '5000', 10);

const multer = require('multer');
const pdfParse = require('pdf-parse');
const XLSX = require('xlsx');
const mammoth = require('mammoth');

// Ensure upload directory exists
const UPLOADS_DIR = path.join(__dirname, 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

// Serve static uploads
app.use('/uploads', express.static(UPLOADS_DIR));

// Configure multer storage
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix + '-' + file.originalname);
  }
});

const upload = multer({ storage });

// Upload and Parse Endpoint
app.post('/api/upload', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded.' });
    }

    const { originalname, filename, mimetype, size, path: filePath } = req.file;
    const fileUrl = `/uploads/${filename}`;
    const ext = path.extname(originalname).toLowerCase();
    
    let parsedText = '';
    
    if (ext === '.pdf') {
      try {
        const dataBuffer = fs.readFileSync(filePath);
        const data = await pdfParse(dataBuffer);
        parsedText = data.text || '';
      } catch (parseErr) {
        console.error('[Upload API] PDF parsing error:', parseErr);
        parsedText = 'Error parsing PDF text.';
      }
    } else if (ext === '.docx') {
      try {
        const result = await mammoth.extractRawText({ path: filePath });
        parsedText = result.value || '';
      } catch (parseErr) {
        console.error('[Upload API] DOCX parsing error:', parseErr);
        parsedText = 'Error parsing Word Document text.';
      }
    } else if (ext === '.doc') {
      parsedText = 'Old Word formats (.doc) are not fully supported. Please save as .docx for complete analysis.';
    } else if (ext === '.xlsx' || ext === '.xls' || ext === '.csv') {
      try {
        const workbook = XLSX.readFile(filePath);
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
        parsedText = fs.readFileSync(filePath, 'utf8');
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
      rejectUnauthorized: false, // Bypasses self-signed certificate/corporate proxy SSL decryption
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
  const openRouterKey = process.env.OPENROUTER_AI_API_KEY || process.env.AI_API_KEY || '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';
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

app.post('/api/ai/chat', async (req, res) => {
  // Read config dynamically from environment
  // 1. Deloitte Organization Gateway (bypassed if commented out in .env)
  const deloitteUrl = process.env.DELOITTE_AI_GATEWAY_URL || null;
  const deloitteKey = process.env.DELOITTE_AI_API_KEY || null;

  // 2. OpenRouter Gateway (Primary active provider)
  const openRouterUrl = process.env.OPENROUTER_AI_GATEWAY_URL || process.env.AI_GATEWAY_URL || 'https://openrouter.ai/api/v1/chat/completions';
  const openRouterKey = process.env.OPENROUTER_AI_API_KEY || process.env.AI_API_KEY || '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';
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
app.post('/api/logs', (req, res) => {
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
app.post('/api/predict-eta', (req, res) => {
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
  app.use('/api/dependencies', dependenciesRoutes);
  app.use('/api/risks', risksRoutes);
  app.use('/api/escalations', escalationsRoutes);
  app.use('/api/notifications', notificationsRoutes);
  app.use('/api/budget', budgetRoutes);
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
  app.use('/api/workspaces', workspacesRoutes);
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

  if (dialect === 'postgres') {
    try {
      await db.authenticate();
      console.log(`[Database] Connected to POSTGRES database successfully!`);
    } catch (pgErr) {
      console.warn(`[Database] PostgreSQL connection failed (${pgErr.name}: ${pgErr.message}).`);
      console.log(`[Database] Organizational network or firewall detected. Gracefully falling back to local SQLite database...`);
      process.env.USE_LOCAL_DB = 'true';
      const backendDir = path.resolve(__dirname);
      Object.keys(require.cache).forEach(k => {
        if (k.startsWith(backendDir) && !k.includes('node_modules')) {
          delete require.cache[k];
        }
      });
      db = require('./config/database');
      dialect = db.getDialect();
      await db.authenticate();
      console.log(`[Database] Connected to SQLITE database successfully!`);
    }
  } else {
    await db.authenticate();
    console.log(`[Database] Connected to ${dialect.toUpperCase()} database successfully!`);
  }

  const {
    sequelize,
    User,
    Project,
    Workspace,
    WorkspaceMember
  } = require('./models/index');

  // Synchronize ALL registered Sequelize models
  console.log('[Database] Synchronizing all database models...');
  await sequelize.sync();
  console.log('[Database] All database models synchronized successfully.');

  // Ensure columns exist across all models if running against older schemas
  const queryInterface = sequelize.getQueryInterface();
  const allModels = require('./models/index');
  for (const [modelName, model] of Object.entries(allModels)) {
    if (modelName === 'sequelize' || !model.tableName || !model.rawAttributes) continue;
    try {
      const tableDescription = await queryInterface.describeTable(model.tableName);
      for (const [attrName, attrDef] of Object.entries(model.rawAttributes)) {
        const colName = attrDef.field || attrName;
        if (!tableDescription[colName]) {
          console.log(`[Database Migration] Adding missing column '${colName}' to table '${model.tableName}'...`);
          const safeAttrDef = { ...attrDef };
          if (dialect === 'sqlite') {
            delete safeAttrDef.unique;
            delete safeAttrDef.primaryKey;
            if (safeAttrDef.allowNull === false && safeAttrDef.defaultValue === undefined) {
              safeAttrDef.allowNull = true;
            }
          }
          try {
            await queryInterface.addColumn(model.tableName, colName, safeAttrDef);
          } catch (addColErr) {
            console.warn(`[Database Migration Note] Could not add column '${colName}' to '${model.tableName}':`, addColErr.message);
          }
        }
      }
    } catch (colErr) {
      // Table may not exist yet or describeTable note
    }
  }

  // Check if database is empty (e.g. fresh SQLite or clean database)
  const userCount = await User.count();
  if (userCount === 0) {
    console.log('[Database] Fresh/empty database detected. Running automated initial seeding...');
    const { seedDatabase } = require('./seeders/seed');
    await seedDatabase({ force: false });
    console.log('[Database] Initial automated seeding complete!');
  } else {
    // Option A Migration: Auto-migrate any unassigned legacy projects into Legacy Workspace
    try {
      const orphanProjects = await Project.findAll({ where: { workspace_id: null } });
      let legacyWs = await Workspace.findOne({ where: { name: 'Deloitte PMO Workspace' } }) ||
                     await Workspace.findOne({ where: { name: 'Legacy PMO Workspace' } }) ||
                     await Workspace.findOne({ where: { workspace_code: 'PMO1-LEG8' } });
      if (!legacyWs) {
        const creatorUser = (await User.findByPk('u1')) ? 'u1' : ((await User.findOne())?.id || 'u1');
        legacyWs = await Workspace.create({
          name: 'Deloitte PMO Workspace',
          description: 'Default workspace for pre-existing system projects.',
          workspace_code: 'PMO1-LEG8',
          created_by: creatorUser,
          status: 'active'
        });
      } else if (legacyWs.name === 'Legacy PMO Workspace') {
        legacyWs.name = 'Deloitte PMO Workspace';
        await legacyWs.save();
      }

      if (orphanProjects.length > 0) {
        for (const proj of orphanProjects) {
          proj.workspace_id = legacyWs.id;
          await proj.save();
        }
        console.log(`[Database Migration] Successfully migrated ${orphanProjects.length} legacy projects to Legacy PMO Workspace (${legacyWs.id}).`);
      }

      // Enroll all active users in legacy workspace
      const allUsers = await User.findAll();
      for (const u of allUsers) {
        await WorkspaceMember.findOrCreate({
          where: { workspace_id: legacyWs.id, user_id: u.id },
          defaults: { status: 'active', joined_at: new Date() }
        });
      }
    } catch (migErr) {
      console.warn('[Database Migration Note]:', migErr.message);
    }
  }

  console.log('[Database] Core models, schemas, and workspaces initialized.');
  return true;
}

// Start listening with automatic port fallback if port is in use
function startServer(portToTry) {
  const server = app.listen(portToTry, '0.0.0.0', () => {
    console.log(`[Server] Backend microservice running on port ${portToTry} (http://127.0.0.1:${portToTry})`);
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.warn(`[Server] Port ${portToTry} is currently in use. Trying fallback port ${portToTry + 1}...`);
      startServer(portToTry + 1);
    } else {
      console.error('[Server] Fatal server error:', err);
    }
  });
}

// Bootstrap: wait for full database schema synchronization and seeding BEFORE mounting routes & starting listening
async function bootstrap() {
  try {
    await initDatabase();
  } catch (dbErr) {
    console.error('[Server] Fatal database initialization error:', dbErr.message);
  }
  mountRoutes();
  setupStaticFrontend();
  startServer(PORT);
}

bootstrap();

module.exports = { app, initDatabase, bootstrap, startServer };
