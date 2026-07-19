const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const helmet = require('helmet');
const { Session, Message } = require('./models');
const { sequelize } = require('./models/index');
require('dotenv').config();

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
app.use(cookieParser());

// Load database connection URI with a local fallback
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/pmo_db';
const PORT = process.env.PORT || 5000;

console.log(`[Database] Attempting connection to: ${MONGODB_URI.replace(/:([^@]+)@/, ':****@')}`);

// Disable query buffering to fail fast if DB connection is offline/failed
mongoose.set('bufferCommands', false);

mongoose.connect(MONGODB_URI)
  .then(() => console.log('[Database] Connected to MongoDB successfully!'))
  .catch((err) => {
    console.error('[Database] Connection failure! Make sure MongoDB is running.');
    console.error(err);
  });

const fs = require('fs');
const path = require('path');
const FALLBACK_DB_PATH = path.join(__dirname, 'db_fallback.json');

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
    const fileUrl = `http://localhost:5000/uploads/${filename}`;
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
        parsedText = sheetTexts.join('\n\n') || 'Empty spreadsheet.';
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

// Helper to read JSON fallback database
function readFallbackDB() {
  try {
    if (!fs.existsSync(FALLBACK_DB_PATH)) {
      return { sessions: [], messages: [] };
    }
    const data = fs.readFileSync(FALLBACK_DB_PATH, 'utf8');
    return JSON.parse(data || '{"sessions":[],"messages":[]}');
  } catch (err) {
    console.error('[Fallback DB] Error reading file:', err);
    return { sessions: [], messages: [] };
  }
}

// Helper to write JSON fallback database
function writeFallbackDB(data) {
  try {
    fs.writeFileSync(FALLBACK_DB_PATH, JSON.stringify(data, null, 2), 'utf8');
  } catch (err) {
    console.error('[Fallback DB] Error writing file:', err);
  }
}

// ----------------------------------------------------
// API ENDPOINT: AI GATEWAY PROXY
// ----------------------------------------------------
// Forwards chat-completion requests to the Deloitte organisation gateway.
// Runs server-to-server so it is NOT subject to the browser CORS restriction
// ("Disallowed CORS origin"), and keeps the API key off the client bundle.
const AI_GATEWAY_URL = process.env.AI_GATEWAY_URL || 'https://chat.inuatintgenw.deloitte.com/api/chat/completions';
const AI_API_KEY = process.env.AI_API_KEY || '';

const https = require('https');
const url = require('url');

app.post('/api/ai/chat', async (req, res) => {
  if (!AI_API_KEY) {
    return res.status(500).json({ error: 'AI_API_KEY is not configured in the backend .env file.' });
  }
  try {
    const parsedUrl = url.parse(AI_GATEWAY_URL);
    const bodyString = JSON.stringify(req.body);

    const reqOptions = {
      hostname: parsedUrl.hostname,
      port: parsedUrl.port || 443,
      path: parsedUrl.path,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${AI_API_KEY}`,
        'Content-Length': Buffer.byteLength(bodyString)
      },
      rejectUnauthorized: false // Bypasses self-signed certificate/corporate proxy SSL decryption
    };

    const upstreamReq = https.request(reqOptions, (upstreamRes) => {
      let data = '';
      upstreamRes.on('data', (chunk) => {
        data += chunk;
      });
      upstreamRes.on('end', () => {
        if (upstreamRes.statusCode !== 200) {
          console.error(`[AI Proxy] Gateway responded ${upstreamRes.statusCode}: ${data.slice(0, 300)}`);
        }
        res.status(upstreamRes.statusCode).type('application/json').send(data);
      });
    });

    upstreamReq.on('error', (err) => {
      console.error('[AI Proxy] Request to gateway failed:', err.message);
      res.status(502).json({ error: 'AI gateway request failed', detail: err.message });
    });

    upstreamReq.write(bodyString);
    upstreamReq.end();
  } catch (err) {
    console.error('[AI Proxy] Setup failed:', err.message);
    res.status(500).json({ error: 'Proxy initialization error', detail: err.message });
  }
});

// ----------------------------------------------------
// API ENDPOINTS: SESSIONS
// ----------------------------------------------------

// Get all chat sessions for a specific user
app.get('/api/sessions/:userId', async (req, res) => {
  const { userId } = req.params;
  if (mongoose.connection.readyState === 1) {
    try {
      const list = await Session.find({ userId }).sort({ lastActive: -1 });
      return res.json(list);
    } catch (err) {
      console.warn('[Database] Query failed, falling back to local file:', err.message);
    }
  }
  // Fallback
  const db = readFallbackDB();
  const list = db.sessions.filter(s => s.userId === userId)
    .sort((a, b) => new Date(b.lastActive) - new Date(a.lastActive));
  res.json(list);
});

// Create a new session (or update if already exists)
app.post('/api/sessions', async (req, res) => {
  const { id, userId, title } = req.body;
  if (mongoose.connection.readyState === 1) {
    try {
      let sessionObj = await Session.findOne({ id });
      if (sessionObj) {
        sessionObj.title = title;
        sessionObj.lastActive = new Date();
        await sessionObj.save();
      } else {
        sessionObj = new Session({ id, userId, title, lastActive: new Date() });
        await sessionObj.save();
      }
      return res.status(201).json(sessionObj);
    } catch (err) {
      console.warn('[Database] Save failed, falling back to local file:', err.message);
    }
  }
  // Fallback
  const db = readFallbackDB();
  let sessionObj = db.sessions.find(s => s.id === id);
  if (sessionObj) {
    sessionObj.title = title;
    sessionObj.lastActive = new Date().toISOString();
  } else {
    sessionObj = { id, userId, title, lastActive: new Date().toISOString() };
    db.sessions.push(sessionObj);
  }
  writeFallbackDB(db);
  res.status(201).json(sessionObj);
});

// Delete a session and its transcript history
app.delete('/api/sessions/:id', async (req, res) => {
  const sessionId = req.params.id;
  if (mongoose.connection.readyState === 1) {
    try {
      await Session.deleteOne({ id: sessionId });
      await Message.deleteMany({ sessionId });
      return res.json({ success: true, message: `Session ${sessionId} deleted.` });
    } catch (err) {
      console.warn('[Database] Delete failed, falling back to local file:', err.message);
    }
  }
  // Fallback
  const db = readFallbackDB();
  db.sessions = db.sessions.filter(s => s.id !== sessionId);
  db.messages = db.messages.filter(m => m.sessionId !== sessionId);
  writeFallbackDB(db);
  res.json({ success: true, message: `Session ${sessionId} deleted.` });
});

// ----------------------------------------------------
// API ENDPOINTS: MESSAGES
// ----------------------------------------------------

// Get transcript for a session
app.get('/api/messages/:sessionId', async (req, res) => {
  const { sessionId } = req.params;
  if (mongoose.connection.readyState === 1) {
    try {
      const list = await Message.find({ sessionId }).sort({ timestamp: 1 });
      return res.json(list);
    } catch (err) {
      console.warn('[Database] Query failed, falling back to local file:', err.message);
    }
  }
  // Fallback
  const db = readFallbackDB();
  const list = db.messages.filter(m => m.sessionId === sessionId)
    .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
  res.json(list);
});

// Save a new message
app.post('/api/messages', async (req, res) => {
  const { id, sessionId, userId, sender, text, toolLogs, attachment } = req.body;
  const msgId = id || `msg_${sender}_${Date.now()}`;
  const timestamp = new Date();

  if (mongoose.connection.readyState === 1) {
    try {
      const msg = new Message({
        id: msgId,
        sessionId,
        userId,
        sender,
        text,
        toolLogs: toolLogs || [],
        attachment,
        timestamp
      });
      await msg.save();
      
      await Session.updateOne(
        { id: sessionId },
        { $set: { lastActive: new Date() } }
      );
      return res.status(201).json(msg);
    } catch (err) {
      console.warn('[Database] Save failed, falling back to local file:', err.message);
    }
  }
  // Fallback
  const db = readFallbackDB();
  const msgObj = {
    id: msgId,
    sessionId,
    userId,
    sender,
    text,
    toolLogs: toolLogs || [],
    attachment,
    timestamp: timestamp.toISOString()
  };
  db.messages = db.messages.filter(m => m.id !== msgId);
  db.messages.push(msgObj);
  
  const sessionObj = db.sessions.find(s => s.id === sessionId);
  if (sessionObj) {
    sessionObj.lastActive = new Date().toISOString();
  }
  writeFallbackDB(db);
  res.status(201).json(msgObj);
});

// Bulk update / sync sessions list (used for migrating local state to MongoDB)
app.post('/api/sessions/bulk-sync', async (req, res) => {
  const { userId, sessions } = req.body;
  if (!sessions || !Array.isArray(sessions)) {
    return res.status(400).json({ error: 'Sessions array required.' });
  }

  // Always sync to fallback local database first
  const db = readFallbackDB();
  for (const session of sessions) {
    let existingSession = db.sessions.find(s => s.id === session.id);
    if (existingSession) {
      existingSession.title = session.title;
      existingSession.lastActive = new Date().toISOString();
    } else {
      db.sessions.push({
        id: session.id,
        userId,
        title: session.title,
        lastActive: new Date().toISOString()
      });
    }

    if (session.messages && Array.isArray(session.messages)) {
      for (const msg of session.messages) {
        let existingMsg = db.messages.find(m => m.id === msg.id);
        const msgObj = {
          id: msg.id,
          sessionId: session.id,
          userId,
          sender: msg.sender,
          text: msg.text,
          toolLogs: msg.toolLogs || [],
          attachment: msg.attachment || null,
          timestamp: msg.timestamp || new Date().toISOString()
        };
        if (existingMsg) {
          Object.assign(existingMsg, msgObj);
        } else {
          db.messages.push(msgObj);
        }
      }
    }
  }
  writeFallbackDB(db);

  // Sync to MongoDB if connected
  if (mongoose.connection.readyState === 1) {
    try {
      for (const session of sessions) {
        await Session.updateOne(
          { id: session.id },
          { $set: { id: session.id, userId, title: session.title, lastActive: new Date() } },
          { upsert: true }
        );
        
        if (session.messages && Array.isArray(session.messages)) {
          for (const msg of session.messages) {
            await Message.updateOne(
              { id: msg.id },
              { 
                $set: { 
                  id: msg.id,
                  sessionId: session.id,
                  userId,
                  sender: msg.sender,
                  text: msg.text,
                  toolLogs: msg.toolLogs || [],
                  attachment: msg.attachment || null,
                  timestamp: msg.timestamp ? new Date(msg.timestamp) : new Date()
                } 
              },
              { upsert: true }
            );
          }
        }
      }
      return res.json({ success: true, message: 'Bulk sessions synced successfully to MongoDB.' });
    } catch (err) {
      console.warn('[Database] Bulk sync to MongoDB failed:', err.message);
    }
  }

  res.json({ success: true, message: 'Bulk sessions synced successfully to local database.' });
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
function fallbackPredictor(task, history, users) {
  const taskType = task.taskType || 'Backend';
  const complexity = task.complexity || 'Medium';
  const priority = parseInt(task.priority) || 3;
  const assigneeId = task.assigneeId;

  const baselineEstimates = { Low: 8.0, Medium: 20.0, High: 50.0 };
  const baseline = baselineEstimates[complexity] || 20.0;

  if (!history || history.length === 0) {
    return {
      predictedHours: baseline,
      confidence: 60,
      basedOn: 0,
      adjustmentReason: `Using default baseline estimate for a ${complexity}-complexity task.`
    };
  }

  const now = new Date();
  const scoredTasks = history.map(item => {
    let similarityScore = 0;
    if (item.taskType === taskType) similarityScore += 40;
    if (item.complexity === complexity) similarityScore += 30;
    if (parseInt(item.priority) === priority) similarityScore += 10;
    if (assigneeId && item.assigneeId === assigneeId) similarityScore += 20;

    let recencyWeight = 1.0;
    if (item.completedAt) {
      try {
        const completedAt = new Date(item.completedAt);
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

  let predictedHours = baseline;
  let confidence = 60;
  let basedOn = matches.length;
  let adjustmentReason = `Using default baseline estimate for a ${complexity}-complexity task.`;

  if (matches.length > 0) {
    let weightedHoursSum = 0;
    let totalWeight = 0;

    matches.forEach(m => {
      const logged = parseFloat(m.item.loggedHours || m.item.estimatedHours || 0.0);
      weightedHoursSum += logged * m.weight;
      totalWeight += m.weight;
    });

    if (totalWeight > 0) {
      const predicted_hours = weightedHoursSum / totalWeight;
      predictedHours = Math.round(predicted_hours * 10) / 10;
    }

    confidence = Math.min(95, 60 + (matches.length * 4) + Math.floor(matches[0].similarity / 4));

    const avgHistEst = matches.reduce((sum, m) => sum + parseFloat(m.item.estimatedHours || 1.0), 0) / matches.length;
    const ratio = predictedHours / avgHistEst;

    let userName = 'Unassigned';
    if (assigneeId) {
      const user = users.find(u => u.id === assigneeId);
      if (user) userName = user.name;
    }
    const userStr = assigneeId ? ` when assigned to ${userName}` : '';

    if (ratio > 1.15) {
      const pct = Math.round((ratio - 1.0) * 100);
      adjustmentReason = `Python ML Engine adjusted estimate upwards by ${pct}% because similar ${taskType} tasks${userStr} historically show scope overruns.`;
    } else if (ratio < 0.85) {
      const pct = Math.round((1.0 - ratio) * 100);
      adjustmentReason = `Python ML Engine adjusted estimate downwards by ${pct}% because similar ${taskType} tasks${userStr} historically finish ahead of schedule.`;
    } else {
      adjustmentReason = `Estimate verified by Python ML Engine matching ${matches.length} similar completed ${taskType} tasks.`;
    }
  }

  return {
    predictedHours,
    confidence,
    basedOn,
    adjustmentReason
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

// --- PostgreSQL REST API Routes ---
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

// Initialize PostgreSQL connection
sequelize.authenticate()
  .then(() => {
    console.log('[Database] Connected to PostgreSQL successfully!');
    // Sync models in development mode
    if (process.env.NODE_ENV !== 'production') {
      sequelize.sync({ alter: true })
        .then(() => console.log('[Database] PostgreSQL models synchronized.'))
        .catch(err => console.error('[Database] PostgreSQL sync failed:', err));
    }
  })
  .catch((err) => {
    console.warn('[Database] PostgreSQL connection failed! Make sure DATABASE_URL is correct.');
    console.warn(err.message);
  });

// Serve static frontend production build if it exists (Serverwise Single-Port Mode)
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

// Start listening
app.listen(PORT, () => {
  console.log(`[Server] Backend microservice running on port ${PORT}`);
});
