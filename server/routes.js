const express = require('express');
const router = express.Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const os = require('os');
const db = require('./database');

// Ensure upload folders exist
const UPLOADS_DIR = path.join(__dirname, 'uploads');
const RECORDINGS_DIR = path.join(UPLOADS_DIR, 'recordings');

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}
if (!fs.existsSync(RECORDINGS_DIR)) {
  fs.mkdirSync(RECORDINGS_DIR, { recursive: true });
}

// Multer config for file sharing
const fileStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});
const upload = multer({ storage: fileStorage });

// Multer config for call recordings
const recordingStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, RECORDINGS_DIR);
  },
  filename: (req, file, cb) => {
    cb(null, `recording-${req.params.sessionId}-${Date.now()}.webm`);
  }
});
const uploadRecording = multer({ storage: recordingStorage });

// Global metrics tracker (updated by server.js websocket events)
const systemMetrics = {
  totalBytesTransferred: 0,
  errorCount: 0,
  activeConnections: 0
};

// 1. File Upload endpoint
router.post('/upload', upload.single('file'), (req, res) => {
  try {
    if (!req.file) {
      systemMetrics.errorCount++;
      return res.status(400).json({ error: 'No file uploaded' });
    }
    const fileUrl = `/uploads/${req.file.filename}`;
    res.json({
      fileUrl,
      fileName: req.file.originalname,
      fileSize: req.file.size
    });
  } catch (error) {
    systemMetrics.errorCount++;
    res.status(500).json({ error: error.message });
  }
});

// 2. Recording Upload endpoint
router.post('/recordings/upload/:sessionId', uploadRecording.single('video'), (req, res) => {
  const { sessionId } = req.params;
  try {
    if (!req.file) {
      systemMetrics.errorCount++;
      return res.status(400).json({ error: 'No recording file uploaded' });
    }
    
    const recordingUrl = `/uploads/recordings/${req.file.filename}`;
    db.updateSession(sessionId, {
      recordingStatus: 'ready',
      recordingUrl,
      recordingName: req.file.filename
    });
    
    db.logEvent(sessionId, 'recording_ready', `Recording processed and ready for download: ${req.file.filename}`);
    
    res.json({ success: true, recordingUrl });
  } catch (error) {
    systemMetrics.errorCount++;
    db.updateSession(sessionId, { recordingStatus: 'none' });
    res.status(500).json({ error: error.message });
  }
});

// 3. History Endpoints
router.get('/history', (req, res) => {
  try {
    const sessions = db.getSessions();
    res.json(sessions);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/history/:sessionId/messages', (req, res) => {
  try {
    const messages = db.getMessages(req.params.sessionId);
    res.json(messages);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

router.get('/history/:sessionId/logs', (req, res) => {
  try {
    const targetSessionId = req.params.sessionId === 'all' ? null : req.params.sessionId;
    const logs = db.getLogs(targetSessionId);
    res.json(logs);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 4. Observability Metrics Endpoint
router.get('/metrics', (req, res) => {
  try {
    const sessions = db.getSessions();
    const activeSessions = sessions.filter(s => s.status === 'active').length;
    const totalSessions = sessions.length;
    
    // Server resource usage
    const freeMem = os.freemem();
    const totalMem = os.totalmem();
    const usedMemPercentage = (((totalMem - freeMem) / totalMem) * 100).toFixed(1);
    
    const cpus = os.cpus();
    const cpuModel = cpus.length > 0 ? cpus[0].model : 'Unknown';
    
    res.json({
      activeSessions,
      totalSessions,
      connectedParticipants: systemMetrics.activeConnections,
      totalBytesTransferred: systemMetrics.totalBytesTransferred,
      errorCount: systemMetrics.errorCount,
      system: {
        platform: os.platform(),
        uptime: Math.round(os.uptime()),
        memoryUsage: `${usedMemPercentage}%`,
        cpuModel,
        cores: cpus.length
      }
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = {
  router,
  systemMetrics,
  UPLOADS_DIR,
  RECORDINGS_DIR
};
