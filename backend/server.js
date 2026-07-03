const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const { Session, Message } = require('./models');
require('dotenv').config();

// Bypass corporate network SSL interceptors/proxies
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

const app = express();

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ limit: '10mb', extended: true }));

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
    const extension = path.extname(originalname).toLowerCase();
    
    let parsedText = '';
    
    if (mimetype === 'application/pdf' || extension === '.pdf') {
      try {
        const dataBuffer = fs.readFileSync(filePath);
        const uint8 = new Uint8Array(dataBuffer);
        const parser = new pdfParse.PDFParse(uint8);
        await parser.load();
        const textObj = await parser.getText();
        
        let combinedText = '';
        if (textObj) {
          if (typeof textObj === 'string') {
            combinedText = textObj;
          } else if (textObj.text) {
            combinedText = textObj.text;
          }
        }
        parsedText = combinedText;
      } catch (parseErr) {
        console.error('[Upload API] PDF parsing error:', parseErr);
        parsedText = 'Error parsing PDF text.';
      }
    } else if (
      mimetype === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' || 
      mimetype === 'application/vnd.ms-excel' || 
      extension === '.xlsx' || 
      extension === '.xls'
    ) {
      try {
        const workbook = XLSX.readFile(filePath);
        let excelText = '';
        workbook.SheetNames.forEach(sheetName => {
          const sheet = workbook.Sheets[sheetName];
          const csv = XLSX.utils.sheet_to_csv(sheet);
          excelText += `--- Sheet: ${sheetName} ---\n${csv}\n\n`;
        });
        parsedText = excelText;
      } catch (parseErr) {
        console.error('[Upload API] Excel parsing error:', parseErr);
        parsedText = 'Error parsing Excel spreadsheet.';
      }
    } else if (
      mimetype === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' || 
      mimetype === 'application/msword' || 
      extension === '.docx' || 
      extension === '.doc'
    ) {
      try {
        const result = await mammoth.extractRawText({ path: filePath });
        parsedText = result.value || '';
      } catch (parseErr) {
        console.error('[Upload API] Word parsing error:', parseErr);
        parsedText = 'Error parsing Word document.';
      }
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

// Proxy endpoint to route AI requests through backend and avoid browser CORS blocks
app.post('/api/proxy-ai', async (req, res) => {
  const { url, apiKey, model, messages, tools, tool_choice } = req.body;
  
  if (!apiKey) {
    return res.status(400).json({ error: 'API key is required.' });
  }
  if (!url) {
    return res.status(400).json({ error: 'Endpoint URL is required.' });
  }

  try {
    const isNvidia = apiKey.startsWith('nvapi-');
    const headers = {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    };
    if (!isNvidia) {
      headers['HTTP-Referer'] = 'http://localhost:5173';
      headers['X-Title'] = 'Nexus PMO';
    }

    const response = await fetch(url, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify({
        model,
        messages,
        ...(tools && tools.length > 0 && { tools }),
        ...(tool_choice && { tool_choice })
      })
    });

    const responseText = await response.text();
    let data;
    try {
      data = JSON.parse(responseText);
    } catch (e) {
      data = { error: responseText };
    }

    if (!response.ok) {
      return res.status(response.status).json(data);
    }
    
    res.json(data);
  } catch (err) {
    console.error('[AI Proxy Error]:', err);
    res.status(500).json({ error: err.message });
  }
});

// Start listening
app.listen(PORT, () => {
  console.log(`[Server] Backend microservice running on port ${PORT}`);
});
