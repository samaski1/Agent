const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const { Session, Message } = require('./models');
require('dotenv').config();

const app = express();

app.use(cors());
app.use(express.json());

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
  const { id, sessionId, userId, sender, text, toolLogs } = req.body;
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

// Start listening
app.listen(PORT, () => {
  console.log(`[Server] Backend microservice running on port ${PORT}`);
});
