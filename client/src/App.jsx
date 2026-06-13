// client/src/App.jsx
import React, { useState, useEffect } from 'react';
import io from 'socket.io-client';
import { ShieldAlert, Video, Users, User, Settings, Shield } from 'lucide-react';
import AgentDashboard from './components/AgentDashboard';
import CustomerJoin from './components/CustomerJoin';
import AdminDashboard from './components/AdminDashboard';
import VideoCall from './components/VideoCall';
import './App.css';

// Dynamically determine WebSocket connection URL
// Vite dev server runs on port 5173, Express backend runs on port 5000
const SOCKET_URL = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
  ? 'http://localhost:5000'
  : window.location.origin;

export default function App() {
  const [view, setView] = useState('agent'); // agent, customer, admin, call
  const [socket, setSocket] = useState(null);
  const [activeSessionId, setActiveSessionId] = useState(null);
  const [activeRole, setActiveRole] = useState(null); // 'agent' or 'customer'
  const [isConnected, setIsConnected] = useState(false);

  // Initialize Socket.io connection
  useEffect(() => {
    const socketConn = io(SOCKET_URL, {
      reconnectionAttempts: 5,
      timeout: 10000
    });

    setSocket(socketConn);

    socketConn.on('connect', () => {
      setIsConnected(true);
      console.log('Connected to signaling server');
    });

    socketConn.on('disconnect', () => {
      setIsConnected(false);
      console.log('Disconnected from signaling server');
    });

    // Handle incoming URL parameters (e.g., direct join link ?token=xxx)
    const params = new URLSearchParams(window.location.search);
    const tokenParam = params.get('token');
    if (tokenParam) {
      setView('customer');
    }

    return () => {
      socketConn.disconnect();
    };
  }, []);

  const handleJoinCall = (sessionId, role) => {
    setActiveSessionId(sessionId);
    setActiveRole(role);
    setView('call');
  };

  const handleCallEnded = () => {
    // Return to the previous dashboard view
    setView(activeRole === 'agent' ? 'agent' : 'customer');
    setActiveSessionId(null);
    setActiveRole(null);
    
    // Clear query params to prevent auto-rejoining on refresh
    if (window.history.pushState) {
      const newurl = window.location.protocol + "//" + window.location.host + window.location.pathname;
      window.history.pushState({ path: newurl }, '', newurl);
    }
  };

  return (
    <div className="app-container">
      <div className="ambient-background">
        <div className="blob blob-1"></div>
        <div className="blob blob-2"></div>
        <div className="blob blob-3"></div>
        
        {/* Floating background particles */}
        <div className="particle particle-1"></div>
        <div className="particle particle-2"></div>
        <div className="particle particle-3"></div>
        <div className="particle particle-4"></div>
        <div className="particle particle-5"></div>
        <div className="particle particle-6"></div>
      </div>

      {view !== 'call' && (
        <header className="app-header">
          <div className="logo-section">
            <div className="logo-icon">AQ</div>
            <div className="logo-text">AtomQuest</div>
            <span className="logo-tag">Support Platform 1.0</span>
          </div>

          <nav className="nav-section">
            <button 
              className={`nav-link ${view === 'agent' ? 'active' : ''}`}
              onClick={() => setView('agent')}
              style={{ background: 'none', border: 'none', font: 'inherit' }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <User size={14} /> Agent Portal
              </span>
            </button>
            <button 
              className={`nav-link ${view === 'customer' ? 'active' : ''}`}
              onClick={() => setView('customer')}
              style={{ background: 'none', border: 'none', font: 'inherit' }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Users size={14} /> Customer Join
              </span>
            </button>
            <button 
              className={`nav-link ${view === 'admin' ? 'active' : ''}`}
              onClick={() => setView('admin')}
              style={{ background: 'none', border: 'none', font: 'inherit' }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Shield size={14} /> Ops Dashboard
              </span>
            </button>
          </nav>

          <div className="status-badge">
            <div className="status-dot"></div>
            <span>{isConnected ? 'Server Online' : 'Connecting...'}</span>
          </div>
        </header>
      )}

      {/* Main viewport router */}
      <main className={view === 'call' ? '' : 'main-content'}>
        {view === 'agent' && (
          <AgentDashboard onJoinSession={handleJoinCall} />
        )}
        
        {view === 'customer' && (
          <CustomerJoin onJoinSession={handleJoinCall} />
        )}
        
        {view === 'admin' && (
          <AdminDashboard socket={socket} />
        )}
        
        {view === 'call' && socket && (
          <VideoCall 
            socket={socket} 
            sessionId={activeSessionId} 
            role={activeRole} 
            onCallEnded={handleCallEnded} 
          />
        )}
      </main>
    </div>
  );
}
