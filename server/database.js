const fs = require('fs');
const path = require('path');

const DB_FILE = path.join(__dirname, 'db.json');

// Initialize database with default empty structure
function initDb() {
  if (!fs.existsSync(DB_FILE)) {
    const defaultData = {
      sessions: [],
      messages: [],
      logs: []
    };
    fs.writeFileSync(DB_FILE, JSON.stringify(defaultData, null, 2), 'utf8');
  }
}

// Synchronous helper to read data
function readData() {
  try {
    initDb();
    const data = fs.readFileSync(DB_FILE, 'utf8');
    return JSON.parse(data);
  } catch (error) {
    console.error('Error reading database:', error);
    return { sessions: [], messages: [], logs: [] };
  }
}

// Synchronous helper to write data
function writeData(data) {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2), 'utf8');
    return true;
  } catch (error) {
    console.error('Error writing database:', error);
    return false;
  }
}

const db = {
  // --- Sessions Operations ---
  createSession(session) {
    const data = readData();
    const newSession = {
      id: session.id,
      token: session.token,
      agentId: session.agentId || 'agent-1',
      customerId: null,
      status: 'created', // created, active, ended
      createdAt: new Date().toISOString(),
      endedAt: null,
      duration: 0,
      recordingStatus: 'none', // none, in_progress, processing, ready
      recordingUrl: null,
      recordingName: null,
      ...session
    };
    data.sessions.push(newSession);
    writeData(data);
    this.logEvent(newSession.id, 'session_created', `Session created by agent: ${newSession.agentId}`);
    return newSession;
  },

  getSession(id) {
    const data = readData();
    return data.sessions.find(s => s.id === id || s.token === id);
  },

  updateSession(id, updates) {
    const data = readData();
    const index = data.sessions.findIndex(s => s.id === id || s.token === id);
    if (index !== -1) {
      data.sessions[index] = { ...data.sessions[index], ...updates };
      writeData(data);
      return data.sessions[index];
    }
    return null;
  },

  endSession(id) {
    const data = readData();
    const index = data.sessions.findIndex(s => s.id === id);
    if (index !== -1 && data.sessions[index].status !== 'ended') {
      const now = new Date();
      const createdAt = new Date(data.sessions[index].createdAt);
      const duration = Math.round((now - createdAt) / 1000); // duration in seconds
      
      data.sessions[index].status = 'ended';
      data.sessions[index].endedAt = now.toISOString();
      data.sessions[index].duration = duration;
      
      writeData(data);
      this.logEvent(id, 'session_ended', `Session ended. Total duration: ${duration}s`);
      return data.sessions[index];
    }
    return null;
  },

  getSessions() {
    return readData().sessions;
  },

  // --- Messages Operations ---
  saveMessage(msg) {
    const data = readData();
    const newMessage = {
      id: Math.random().toString(36).substring(2, 11),
      sessionId: msg.sessionId,
      sender: msg.sender, // agent, customer
      text: msg.text || '',
      fileUrl: msg.fileUrl || null,
      fileName: msg.fileName || null,
      timestamp: new Date().toISOString()
    };
    data.messages.push(newMessage);
    writeData(data);
    
    let detail = `Message sent by ${msg.sender}`;
    if (msg.fileUrl) detail = `File shared by ${msg.sender}: ${msg.fileName}`;
    this.logEvent(msg.sessionId, msg.fileUrl ? 'file_shared' : 'message_sent', detail);
    
    return newMessage;
  },

  getMessages(sessionId) {
    const data = readData();
    return data.messages.filter(m => m.sessionId === sessionId);
  },

  // --- Log Operations ---
  logEvent(sessionId, eventType, details) {
    const data = readData();
    const newLog = {
      id: Math.random().toString(36).substring(2, 11),
      sessionId,
      eventType, // session_created, participant_joined, participant_left, media_toggle, message_sent, file_shared, recording_started, recording_stopped, session_ended
      details,
      timestamp: new Date().toISOString()
    };
    data.logs.push(newLog);
    writeData(data);
    return newLog;
  },

  getLogs(sessionId) {
    const data = readData();
    if (sessionId) {
      return data.logs.filter(l => l.sessionId === sessionId);
    }
    return data.logs;
  }
};

module.exports = db;
