// client/src/components/VideoCall.jsx
import React, { useEffect, useRef, useState } from 'react';
import { 
  Video, VideoOff, Mic, MicOff, PhoneOff, 
  MessageSquare, Settings, ShieldAlert,
  Play, Square, Download, Activity, CheckCircle,
  Pencil, Trash2
} from 'lucide-react';
import { SRMPClient } from '../utils/srmp-client';
import { CompositeRecorder } from '../utils/recorder';
import Chat from './Chat';

export default function VideoCall({ socket, sessionId, role, onCallEnded }) {
  const isAgent = role === 'agent';
  
  // Media refs
  const localVideoRef = useRef(null);
  const remoteImgRef = useRef(null);
  const srmpClientRef = useRef(null);
  const recorderRef = useRef(null);

  // Media states
  const [localStream, setLocalStream] = useState(null);
  const [videoActive, setVideoActive] = useState(true);
  const [audioActive, setAudioActive] = useState(true);
  
  // Peer states
  const [peerState, setPeerState] = useState(null); // { role, videoActive, audioActive, connected }

  // UI state
  const [activeTab, setActiveTab] = useState('chat'); // chat, details
  const [messages, setMessages] = useState([]);
  const [sessionInfo, setSessionInfo] = useState(null);
  const [logs, setLogs] = useState([]);
  
  // Recording states
  const [recordingStatus, setRecordingStatus] = useState('none'); // none, in_progress, processing, ready
  const [recordingUrl, setRecordingUrl] = useState(null);
  const [isProcessingUpload, setIsProcessingUpload] = useState(false);

  // AR Annotation Drawing States
  const [isARActive, setIsARActive] = useState(false);
  const [arColor, setArColor] = useState('#ef4444');
  const [arSize, setArSize] = useState(4);
  
  const drawingCanvasRef = useRef(null);
  const lastPos = useRef({ x: 0, y: 0 });
  const isDrawing = useRef(false);

  // Initialize call
  useEffect(() => {
    if (!socket || !sessionId) return;

    // 1. Create client instance
    const client = new SRMPClient(socket, isAgent);
    srmpClientRef.current = client;

    // Callback when remote frame is received
    client.onRemoteVideoFrame = (imageUrl) => {
      if (remoteImgRef.current) {
        remoteImgRef.current.src = imageUrl;
        syncCanvasSize();
      }
    };

    // Callback when local camera is ready
    client.onLocalStreamReady = (stream) => {
      setLocalStream(stream);
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }
    };

    // 2. Start capturing and join room
    client.startLocalMedia()
      .then(() => {
        socket.emit('join-session', { sessionId, role });
      })
      .catch((err) => {
        alert('Could not access camera or microphone: ' + err.message);
        onCallEnded();
      });

    // 3. Setup socket socket listeners for session management
    socket.on('init-session', ({ session, chatHistory, peerState: initPeerState }) => {
      setSessionInfo(session);
      setMessages(chatHistory);
      setRecordingStatus(session.recordingStatus);
      setRecordingUrl(session.recordingUrl);
      if (initPeerState) {
        setPeerState({
          role: isAgent ? 'customer' : 'agent',
          videoActive: true,
          audioActive: true,
          connected: true
        });
      }
      fetchLogs();
    });

    socket.on('peer-joined', ({ role: peerRole }) => {
      setPeerState({
        role: peerRole,
        videoActive: true,
        audioActive: true,
        connected: true
      });
      fetchLogs();
    });

    socket.on('peer-left', ({ role: peerRole, clean }) => {
      setPeerState(prev => prev ? { ...prev, connected: false } : null);
      if (remoteImgRef.current) {
        remoteImgRef.current.removeAttribute('src');
      }
      fetchLogs();
    });

    socket.on('peer-media-toggle', ({ role: peerRole, videoActive: peerVideo, audioActive: peerAudio }) => {
      setPeerState(prev => prev ? { 
        ...prev, 
        videoActive: peerVideo, 
        audioActive: peerAudio 
      } : null);
      
      // If peer turned off video, remove image source
      if (!peerVideo && remoteImgRef.current) {
        remoteImgRef.current.removeAttribute('src');
      }
      fetchLogs();
    });

    socket.on('chat-message', (msg) => {
      setMessages((prev) => [...prev, msg]);
    });

    socket.on('recording-status', ({ status }) => {
      setRecordingStatus(status);
      fetchLogs();
    });

    socket.on('srmp-draw', ({ x1, y1, x2, y2, color, size }) => {
      const canvas = drawingCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      
      const px1 = x1 * canvas.width;
      const py1 = y1 * canvas.height;
      const px2 = x2 * canvas.width;
      const py2 = y2 * canvas.height;
      
      ctx.strokeStyle = color;
      ctx.lineWidth = size;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(px1, py1);
      ctx.lineTo(px2, py2);
      ctx.stroke();
    });

    socket.on('srmp-clear-draw', () => {
      const canvas = drawingCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    });

    socket.on('session-ended', (data) => {
      alert(data?.reason || 'The session has been ended.');
      onCallEnded();
    });

    socket.on('error-msg', (data) => {
      alert('Error: ' + data.message);
      onCallEnded();
    });

    // Cleanup on unmount
    return () => {
      if (srmpClientRef.current) {
        srmpClientRef.current.stop();
      }
      if (recorderRef.current) {
        recorderRef.current.stop();
      }
      socket.off('init-session');
      socket.off('peer-joined');
      socket.off('peer-left');
      socket.off('peer-media-toggle');
      socket.off('chat-message');
      socket.off('recording-status');
      socket.off('srmp-draw');
      socket.off('srmp-clear-draw');
      socket.off('session-ended');
      socket.off('error-msg');
    };
  }, [socket, sessionId, role]);

  // Fetch session activity logs
  const fetchLogs = async () => {
    try {
      const response = await fetch(`/api/history/${sessionId}/logs`);
      if (response.ok) {
        const data = await response.json();
        setLogs(data);
      }
    } catch (e) {
      console.error(e);
    }
  };

  // Toggle local Audio/Mic
  const handleToggleAudio = () => {
    if (srmpClientRef.current) {
      const active = srmpClientRef.current.toggleAudio();
      setAudioActive(active);
    }
  };

  // Toggle local Video/Camera
  const handleToggleVideo = () => {
    if (srmpClientRef.current) {
      const active = srmpClientRef.current.toggleVideo();
      setVideoActive(active);
    }
  };

  // Send message
  const handleSendMessage = (msg) => {
    socket.emit('chat-message', msg);
  };

  // Start Call Recording (Agent only)
  const handleStartRecording = () => {
    if (!isAgent || !srmpClientRef.current) return;

    socket.emit('recording-control', { action: 'start' });

    // Initialize composite recorder
    const recorder = new CompositeRecorder(
      srmpClientRef.current,
      localVideoRef.current,
      remoteImgRef.current
    );
    recorderRef.current = recorder;
    recorder.start();
  };

  // Stop Call Recording & Upload (Agent only)
  const handleStopRecording = async () => {
    if (!isAgent || !recorderRef.current) return;

    socket.emit('recording-control', { action: 'stop' });
    setRecordingStatus('processing');
    
    // Stop recorder and retrieve file blob
    const recordingBlob = await recorderRef.current.stop();
    recorderRef.current = null;

    if (recordingBlob) {
      setIsProcessingUpload(true);
      const formData = new FormData();
      formData.append('video', recordingBlob);

      try {
        const response = await fetch(`/api/recordings/upload/${sessionId}`, {
          method: 'POST',
          body: formData
        });
        const data = await response.json();
        if (data.success) {
          setRecordingUrl(data.recordingUrl);
          setRecordingStatus('ready');
        } else {
          setRecordingStatus('none');
        }
      } catch (err) {
        console.error(err);
        setRecordingStatus('none');
      } finally {
        setIsProcessingUpload(false);
        fetchLogs();
      }
    } else {
      setRecordingStatus('none');
    }
  };

  // AR Drawing Handlers
  const syncCanvasSize = () => {
    const canvas = drawingCanvasRef.current;
    const img = remoteImgRef.current;
    if (canvas && img) {
      if (canvas.width !== img.clientWidth || canvas.height !== img.clientHeight) {
        canvas.width = img.clientWidth;
        canvas.height = img.clientHeight;
      }
    }
  };

  const handleMouseDown = (e) => {
    if (!isARActive) return;
    const canvas = drawingCanvasRef.current;
    if (!canvas) return;
    
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    
    lastPos.current = { x, y };
    isDrawing.current = true;
  };

  const handleMouseMove = (e) => {
    if (!isARActive || !isDrawing.current) return;
    const canvas = drawingCanvasRef.current;
    if (!canvas) return;
    
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    
    const ctx = canvas.getContext('2d');
    ctx.strokeStyle = arColor;
    ctx.lineWidth = arSize;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    
    ctx.beginPath();
    ctx.moveTo(lastPos.current.x, lastPos.current.y);
    ctx.lineTo(x, y);
    ctx.stroke();
    
    // Emit relative coordinates (normalized)
    const normX1 = lastPos.current.x / canvas.width;
    const normY1 = lastPos.current.y / canvas.height;
    const normX2 = x / canvas.width;
    const normY2 = y / canvas.height;
    
    socket.emit('srmp-draw', {
      x1: normX1,
      y1: normY1,
      x2: normX2,
      y2: normY2,
      color: arColor,
      size: arSize
    });
    
    lastPos.current = { x, y };
  };

  const handleMouseUp = () => {
    isDrawing.current = false;
  };

  const handleClearDraw = () => {
    const canvas = drawingCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    socket.emit('srmp-clear-draw');
  };

  // End call
  const handleLeaveSession = () => {
    if (window.confirm(isAgent ? 'Are you sure you want to end this session? All connections will be closed.' : 'Leave this support call?')) {
      socket.emit('leave-session');
      onCallEnded();
    }
  };

  return (
    <div className="call-layout">
      {/* 1. Main Video Area */}
      <div className="video-area">
        {/* Recording status banner */}
        {recordingStatus === 'in_progress' && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div className="recording-indicator">
              <span className="recording-dot"></span>
              SESSION RECORDING IN PROGRESS
            </div>
          </div>
        )}

        <div className="video-grid">
          {/* Local Participant screen */}
          <div className="video-container local mirrored">
            {videoActive ? (
              <video ref={localVideoRef} autoPlay playsInline muted />
            ) : (
              <div className="camera-placeholder">
                <VideoOff />
                <span>Camera Off</span>
              </div>
            )}
            
            <div className="video-overlay-info">
              <div className="status-dot"></div>
              <span>You ({isAgent ? 'Agent' : 'Customer'})</span>
            </div>

            <div className="video-overlay-controls">
              {!audioActive && (
                <div className="indicator-icon-badge danger">
                  <MicOff size={14} />
                </div>
              )}
            </div>
          </div>

          {/* Remote Participant screen */}
          <div className="video-container">
            {peerState && peerState.connected && peerState.videoActive ? (
              <div className="remote-video-wrapper">
                <img ref={remoteImgRef} alt="Remote stream" />
                <canvas
                  ref={drawingCanvasRef}
                  className={`drawing-canvas ${isARActive ? 'active' : ''}`}
                  onMouseDown={handleMouseDown}
                  onMouseMove={handleMouseMove}
                  onMouseUp={handleMouseUp}
                  onMouseLeave={handleMouseUp}
                />
                
                <div className="ar-tools-floating">
                  <button 
                    className={`ar-tool-btn ${isARActive ? 'active' : ''}`}
                    onClick={() => {
                      setIsARActive(!isARActive);
                      setTimeout(syncCanvasSize, 50);
                    }}
                    title="Toggle AR Drawing Mode"
                  >
                    <Pencil size={14} />
                    <span style={{ fontSize: '0.75rem', fontWeight: 600, marginLeft: '4px' }}>
                      {isARActive ? 'Draw Mode' : 'AR Assist'}
                    </span>
                  </button>
                  
                  {isARActive && (
                    <>
                      <div style={{ width: '1px', height: '16px', background: 'var(--border-color)', margin: '0 4px' }}></div>
                      {['#ef4444', '#38bdf8', '#10b981', '#f59e0b'].map((c) => (
                        <div 
                          key={c}
                          className={`color-dot ${arColor === c ? 'selected' : ''}`}
                          style={{ backgroundColor: c }}
                          onClick={() => setArColor(c)}
                        />
                      ))}
                      <div style={{ width: '1px', height: '16px', background: 'var(--border-color)', margin: '0 4px' }}></div>
                      <button 
                        className="ar-tool-btn text-danger"
                        onClick={handleClearDraw}
                        title="Clear Drawings"
                        style={{ color: 'var(--danger)', padding: '4px' }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ) : (
              <div className="camera-placeholder">
                <VideoOff />
                <span>
                  {!peerState 
                    ? 'Waiting for participant to join...' 
                    : !peerState.connected 
                      ? 'Reconnecting/Offline...' 
                      : 'Camera Off'}
                </span>
              </div>
            )}
            
            <div className="video-overlay-info">
              {peerState && peerState.connected ? (
                <>
                  <div className="status-dot"></div>
                  <span>{isAgent ? 'Customer' : 'Agent'}</span>
                </>
              ) : (
                <span>Disconnected</span>
              )}
            </div>

            <div className="video-overlay-controls">
              {peerState && peerState.connected && !peerState.audioActive && (
                <div className="indicator-icon-badge danger">
                  <MicOff size={14} />
                </div>
              )}
            </div>

            {/* Subtle Reconnect Overlay */}
            {peerState && !peerState.connected && (
              <div className="reconnect-overlay">
                <Activity size={14} className="animate-spin" />
                <span>Connection dropped. Waiting for rejoin...</span>
              </div>
            )}
          </div>
        </div>

        {/* 2. Control Bar */}
        <div className="control-bar">
          <button 
            onClick={handleToggleAudio} 
            className={`btn btn-secondary btn-icon ${!audioActive ? 'btn-danger' : ''}`}
            title={audioActive ? 'Mute Mic' : 'Unmute Mic'}
          >
            {audioActive ? <Mic size={20} /> : <MicOff size={20} />}
          </button>
          
          <button 
            onClick={handleToggleVideo} 
            className={`btn btn-secondary btn-icon ${!videoActive ? 'btn-danger' : ''}`}
            title={videoActive ? 'Stop Camera' : 'Start Camera'}
          >
            {videoActive ? <Video size={20} /> : <VideoOff size={20} />}
          </button>

          {/* Call Recording Controls (Agent Only) */}
          {isAgent && (
            <>
              {recordingStatus === 'none' && (
                <button 
                  onClick={handleStartRecording} 
                  className="btn btn-secondary"
                  title="Record Session"
                  style={{ gap: '6px' }}
                >
                  <Play size={16} /> Record
                </button>
              )}
              {recordingStatus === 'in_progress' && (
                <button 
                  onClick={handleStopRecording} 
                  className="btn btn-danger"
                  title="Stop and Save Recording"
                  style={{ gap: '6px' }}
                  disabled={isProcessingUpload}
                >
                  <Square size={16} /> Stop Recording
                </button>
              )}
              {recordingStatus === 'processing' && (
                <button 
                  className="btn btn-secondary" 
                  disabled 
                  style={{ gap: '6px' }}
                >
                  <Activity size={16} className="animate-spin" /> Processing...
                </button>
              )}
              {recordingStatus === 'ready' && (
                <a 
                  href={recordingUrl} 
                  download 
                  className="btn btn-primary"
                  style={{ gap: '6px', textDecoration: 'none' }}
                >
                  <Download size={16} /> Download Recording
                </a>
              )}
            </>
          )}

          <button 
            onClick={handleLeaveSession} 
            className="btn btn-danger btn-icon"
            title="Leave Call"
          >
            <PhoneOff size={20} />
          </button>
        </div>
      </div>

      {/* 3. Sidebar section (Tabs) */}
      <div className="sidebar glass">
        <div className="sidebar-tabs">
          <div 
            className={`sidebar-tab ${activeTab === 'chat' ? 'active' : ''}`}
            onClick={() => setActiveTab('chat')}
          >
            In-Call Chat
          </div>
          <div 
            className={`sidebar-tab ${activeTab === 'details' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('details');
              fetchLogs();
            }}
          >
            Session Logs
          </div>
        </div>

        <div className="sidebar-content">
          {activeTab === 'chat' ? (
            <Chat 
              messages={messages} 
              onSendMessage={handleSendMessage}
              socket={socket}
              sessionId={sessionId}
            />
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div>
                <h4 style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>SESSION ID</h4>
                <p style={{ fontFamily: 'monospace', fontSize: '0.85rem' }}>{sessionInfo?.id}</p>
              </div>
              <div>
                <h4 style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>INVITE TOKEN</h4>
                <p style={{ fontFamily: 'monospace', fontSize: '0.85rem', color: 'var(--primary)' }}>{sessionInfo?.token}</p>
              </div>
              
              <div>
                <h4 style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '8px' }}>RECORDING STATUS</h4>
                {recordingStatus === 'none' && <span className="badge badge-ended">No recording</span>}
                {recordingStatus === 'in_progress' && <span className="badge badge-active">Recording...</span>}
                {recordingStatus === 'processing' && <span className="badge badge-created">Processing file...</span>}
                {recordingStatus === 'ready' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    <span className="badge badge-active" style={{ width: 'fit-content' }}>Ready for download</span>
                    <a href={recordingUrl} download style={{ color: 'var(--primary)', fontSize: '0.8rem', textDecoration: 'underline' }}>
                      Click to download WebM file
                    </a>
                  </div>
                )}
              </div>

              <div>
                <h4 style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '8px' }}>SESSION ACTIVITY LOGS</h4>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '250px', overflowY: 'auto', paddingRight: '4px' }}>
                  {logs.map((log) => (
                    <div key={log.id} style={{ fontSize: '0.75rem', padding: '6px', borderBottom: '1px solid rgba(255, 255, 255, 0.03)' }}>
                      <div style={{ color: 'var(--text-muted)', fontSize: '0.65rem' }}>
                        {new Date(log.timestamp).toLocaleTimeString()}
                      </div>
                      <div style={{ color: 'var(--text-primary)', marginTop: '2px' }}>{log.details}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
