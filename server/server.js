const express = require('express');
const http = require('http');
const socketIo = require('socket.io');
const path = require('path');
const cors = require('cors');
const db = require('./database');
const { router: apiRouter, systemMetrics, UPLOADS_DIR } = require('./routes');

const app = express();
const server = http.createServer(app);

// Enable CORS for frontend local development
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS']
}));

app.use(express.json());

// Serve uploads directory statically (so users can download shared files and recordings)
app.use('/uploads', express.static(UPLOADS_DIR));

// Integrate API Router
app.use('/api', apiRouter);

// Serve frontend static build files (production fallback)
app.use(express.static(path.join(__dirname, '../client/dist')));
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) {
    return next();
  }
  // Force browser to fetch fresh index.html with new asset hashes on reload
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  res.sendFile(path.join(__dirname, '../client/dist/index.html'));
});

// Setup Socket.io
const io = socketIo(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  },
  maxHttpBufferSize: 1e7 // Increase payload limit to 10MB to accommodate image and audio frames
});

// Active rooms structure
// roomID -> { agent: { socketId, username, connected }, customer: { socketId, username, connected } }
const activeRooms = new Map();

// Grace window timers for unexpected disconnects
// Key: roomID_role -> NodeJS.Timeout
const disconnectTimers = new Map();

io.on('connection', (socket) => {
  systemMetrics.activeConnections++;
  let currentRoom = null;
  let currentRole = null; // 'agent' or 'customer'
  let currentUserId = null;

  // 1. Session Join
  socket.on('join-session', ({ sessionId, role, userId }) => {
    // Validate session
    const session = db.getSession(sessionId);
    if (!session) {
      socket.emit('error-msg', { message: 'Invalid session ID or token' });
      return;
    }
    if (session.status === 'ended') {
      socket.emit('error-msg', { message: 'This support session has already ended' });
      return;
    }

    currentRoom = sessionId;
    currentRole = role;
    currentUserId = userId || (role === 'agent' ? 'agent-1' : 'customer-1');

    socket.join(sessionId);

    // Initialize room in map if not exists
    if (!activeRooms.has(sessionId)) {
      activeRooms.set(sessionId, {
        agent: null,
        customer: null
      });
    }

    const roomState = activeRooms.get(sessionId);
    
    // Check if there was an active disconnect timer (Grace window reconnect)
    const graceKey = `${sessionId}_${role}`;
    if (disconnectTimers.has(graceKey)) {
      clearTimeout(disconnectTimers.get(graceKey));
      disconnectTimers.delete(graceKey);
      console.log(`[Grace Reconnect] ${role} re-entered session ${sessionId} within grace window.`);
    }

    // Set connection status in activeRooms
    roomState[role] = {
      socketId: socket.id,
      userId: currentUserId,
      connected: true
    };

    // Update database status to active when the customer joins
    if (role === 'customer') {
      db.updateSession(sessionId, { status: 'active', customerId: currentUserId });
    }

    db.logEvent(sessionId, 'participant_joined', `${role} (${currentUserId}) joined the session.`);

    // Inform other peers in the room
    socket.to(sessionId).emit('peer-joined', { role, userId: currentUserId });

    // Send current states of session (like chat history)
    const chatHistory = db.getMessages(sessionId);
    socket.emit('init-session', {
      session,
      chatHistory,
      peerState: role === 'agent' ? (roomState.customer ? { connected: true } : null) : { connected: true }
    });

    console.log(`Socket ${socket.id} joined room ${sessionId} as ${role}`);
  });

  // 2. Server-Routed Media Protocol (SRMP) relays
  // Video Frame Relay
  socket.on('srmp-video', (data) => {
    if (!currentRoom) return;
    // Track bandwidth metrics
    if (data && data.byteLength) {
      systemMetrics.totalBytesTransferred += data.byteLength;
    } else if (data && typeof data === 'string') {
      systemMetrics.totalBytesTransferred += data.length;
    }
    // Relay frame to all other clients in the room
    socket.to(currentRoom).emit('srmp-video', data);
  });

  // Audio PCM Relay
  socket.on('srmp-audio', (data) => {
    if (!currentRoom) return;
    // Track bandwidth metrics
    if (data && data.byteLength) {
      systemMetrics.totalBytesTransferred += data.byteLength;
    }
    // Relay PCM block to all other clients in the room
    socket.to(currentRoom).emit('srmp-audio', data);
  });

  // AR Drawing / Annotation Relay
  socket.on('srmp-draw', (data) => {
    if (!currentRoom) return;
    socket.to(currentRoom).emit('srmp-draw', data);
  });

  socket.on('srmp-clear-draw', () => {
    if (!currentRoom) return;
    socket.to(currentRoom).emit('srmp-clear-draw');
  });

  // 3. Media Toggle controls
  socket.on('media-toggle', ({ videoActive, audioActive }) => {
    if (!currentRoom || !currentRole) return;
    db.logEvent(currentRoom, 'media_toggle', `${currentRole} toggled media: camera=${videoActive ? 'ON' : 'OFF'}, mic=${audioActive ? 'ON' : 'OFF'}`);
    socket.to(currentRoom).emit('peer-media-toggle', { role: currentRole, videoActive, audioActive });
  });

  // 4. Real-time Chat relay
  socket.on('chat-message', (msg) => {
    if (!currentRoom || !currentRole) return;
    
    // Save to JSON Database
    const savedMsg = db.saveMessage({
      sessionId: currentRoom,
      sender: currentRole,
      text: msg.text,
      fileUrl: msg.fileUrl,
      fileName: msg.fileName
    });

    // Broadcast saved message to room (including sender to verify server persistence roundtrip)
    io.to(currentRoom).emit('chat-message', savedMsg);
  });

  // 5. Recording controls
  socket.on('recording-control', ({ action }) => {
    if (!currentRoom || currentRole !== 'agent') return; // Only Agent can control recording

    const recordingStatus = action === 'start' ? 'in_progress' : 'processing';
    db.updateSession(currentRoom, { recordingStatus });
    db.logEvent(currentRoom, action === 'start' ? 'recording_started' : 'recording_stopped', `Recording was ${action}ed by agent.`);

    // Broadcast state change to room
    io.to(currentRoom).emit('recording-status', { status: recordingStatus });
  });

  // 6. Manual Leave call (Clean Close)
  socket.on('leave-session', () => {
    if (!currentRoom || !currentRole) return;
    
    console.log(`Clean close requested by ${currentRole} in room ${currentRoom}`);
    
    const roomState = activeRooms.get(currentRoom);
    if (roomState) {
      roomState[currentRole] = null;
    }

    db.logEvent(currentRoom, 'participant_left', `${currentRole} left cleanly.`);
    socket.to(currentRoom).emit('peer-left', { role: currentRole, clean: true });
    
    // If agent leaves, or session is explicitly closed, we can automatically end session
    // Or we keep it open. Let's close the active session cleanly in database if ended.
    if (currentRole === 'agent') {
      db.endSession(currentRoom);
      io.to(currentRoom).emit('session-ended');
    }

    socket.leave(currentRoom);
    currentRoom = null;
  });

  // 7. Admin Force Terminate
  socket.on('admin-terminate', ({ sessionId }) => {
    db.endSession(sessionId);
    io.to(sessionId).emit('session-ended', { reason: 'Terminated by Administrator' });
    activeRooms.delete(sessionId);
    console.log(`[Admin] Terminated active session: ${sessionId}`);
  });

  // 8. Unexpected Disconnect (Unclean Close - Connection Drop)
  socket.on('disconnect', () => {
    systemMetrics.activeConnections--;
    if (!currentRoom || !currentRole) return;

    const roomId = currentRoom;
    const role = currentRole;
    const userId = currentUserId;

    const roomState = activeRooms.get(roomId);
    if (!roomState) return;

    // Mark as disconnected, but do NOT notify other peer yet. Hold for grace window.
    if (roomState[role]) {
      roomState[role].connected = false;
    }

    db.logEvent(roomId, 'connection_dropped', `${role} (${userId}) connection dropped unexpectedly.`);

    const graceKey = `${roomId}_${role}`;
    
    // Start 15 seconds grace window timer
    const timer = setTimeout(() => {
      console.log(`[Grace Expired] ${role} failed to reconnect in room ${roomId}. Finalizing exit.`);
      disconnectTimers.delete(graceKey);

      // Clean up room state
      const currentRoomState = activeRooms.get(roomId);
      if (currentRoomState) {
        currentRoomState[role] = null;
      }

      // Notify other peer of the drop
      io.to(roomId).emit('peer-left', { role, clean: false });
      db.logEvent(roomId, 'participant_left_timeout', `${role} removed from session after 15s grace window expired.`);

      // If Agent leaves and times out, we end the session
      if (role === 'agent') {
        db.endSession(roomId);
        io.to(roomId).emit('session-ended', { reason: 'Agent disconnected' });
      }
    }, 15000);

    disconnectTimers.set(graceKey, timer);
  });
});

// Create new support session REST API (called by agent page)
app.post('/api/sessions', (req, res) => {
  const { agentId } = req.body;
  try {
    const sessionId = Math.random().toString(36).substring(2, 11);
    const token = Math.random().toString(36).substring(2, 11);
    
    const newSession = db.createSession({
      id: sessionId,
      token,
      agentId: agentId || 'agent-1'
    });
    
    res.status(201).json(newSession);
  } catch (error) {
    systemMetrics.errorCount++;
    res.status(500).json({ error: error.message });
  }
});

// Server bootup
const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`==================================================`);
  console.log(`ATOMQUEST VIDEO SUPPORT SERVER RUNNING ON PORT ${PORT}`);
  console.log(`Observability dashboard API: http://localhost:${PORT}/api/metrics`);
  console.log(`==================================================`);
});
