const mongoose = require('mongoose');

// Session Schema: Represents a chat session created by a user
const SessionSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true }, // unique string (e.g. session_1234567 or default_u3)
  userId: { type: String, required: true },          // e.g. u1, u2, u3
  title: { type: String, required: true },           // e.g. "Orchestrator Control" or user title
  lastActive: { type: Date, default: Date.now }
});

// Message Schema: Represents individual message bubbles in a session
const MessageSchema = new mongoose.Schema({
  id: { type: String, required: true, unique: true }, // e.g. msg_user_123456 or msg_ai_123456
  sessionId: { type: String, required: true },       // references Session.id
  userId: { type: String, required: true },          // references user
  sender: { type: String, enum: ['user', 'assistant'], required: true },
  text: { type: String, required: true },
  toolLogs: { type: Array, default: [] },            // array of agent tool execution logs
  attachment: {
    name: { type: String },
    url: { type: String },
    fileType: { type: String },
    size: { type: Number },
    parsedText: { type: String }
  },
  timestamp: { type: Date, default: Date.now }
});

const Session = mongoose.model('Session', SessionSchema);
const Message = mongoose.model('Message', MessageSchema);

module.exports = { Session, Message };
