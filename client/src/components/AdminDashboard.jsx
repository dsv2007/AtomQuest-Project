// client/src/components/AdminDashboard.jsx
import React, { useState, useEffect } from 'react';
import { ShieldAlert, Trash2, Calendar, Users, Eye, HelpCircle } from 'lucide-react';
import Observability from './Observability';

export default function AdminDashboard({ socket }) {
  const [activeTab, setActiveTab] = useState('overview'); // overview, observability
  const [metrics, setMetrics] = useState({
    activeSessions: 0,
    totalSessions: 0,
    connectedParticipants: 0,
    totalBytesTransferred: 0,
    errorCount: 0,
    system: {
      platform: 'unknown',
      uptime: 0,
      memoryUsage: '0%',
      cpuModel: 'Unknown',
      cores: 0
    }
  });

  const [allSessions, setAllSessions] = useState([]);
  const [allLogs, setAllLogs] = useState([]);

  // Fetch metrics & sessions
  const fetchData = async () => {
    try {
      const responseMet = await fetch('/api/metrics');
      if (responseMet.ok) {
        const metData = await responseMet.json();
        setMetrics(metData);
      }

      const responseSes = await fetch('/api/history');
      if (responseSes.ok) {
        const sesData = await responseSes.json();
        setAllSessions(sesData);
      }

      const responseLogs = await fetch('/api/history/all/logs'); // Fetch all logs, but wait: do we have a route for all logs?
      // Let's check our routes.js: we only have `/api/history/:sessionId/logs`.
      // Let's check how we can get all logs. If we fetch logs for each active session or just return logs in routes.
      // Wait, let's write a route `/api/logs` in server/routes.js that returns all logs! We can read all logs from database.
      // Let's modify routes.js if we need to. But wait! In routes.js, we wrote:
      // router.get('/history/:sessionId/logs', (req, res) => { ... db.getLogs(req.params.sessionId) })
      // and in database.js:
      // getLogs(sessionId) {
      //   const data = readData();
      //   if (sessionId) {
      //     return data.logs.filter(l => l.sessionId === sessionId);
      //   }
      //   return data.logs;
      // }
      // Ah! If sessionId is 'all' or empty, database.js will return all logs!
      // Yes! If sessionId is 'all', database.js: `if (sessionId && sessionId !== 'all')` wait. In database.js:
      // `if (sessionId) { return data.logs.filter(l => l.sessionId === sessionId); }`
      // Wait! If sessionId is 'all', it will filter by sessionId === 'all' (which matches nothing!).
      // Ah! We should update database.js `getLogs` or routes.js to handle `all` cleanly.
      // Let's check: we can fetch `/api/history` and then fetch logs for individual sessions, or we can add a route to get all logs.
      // Let's check database.js `getLogs` implementation we wrote:
      // getLogs(sessionId) {
      //   const data = readData();
      //   if (sessionId) {
      //     return data.logs.filter(l => l.sessionId === sessionId);
      //   }
      //   return data.logs;
      // }
      // If we call `/api/history/all/logs`, req.params.sessionId is 'all'.
      // If we change routes.js or database.js, we can get all logs!
      // Let's check: is there a simpler way?
      // Yes, we can query `/api/history/all/logs` and handle it in routes.js:
      // Let's make sure `/api/history/all/logs` is handled. Let's look at what we wrote in routes.js:
      // router.get('/history/:sessionId/logs', (req, res) => { ... db.getLogs(req.params.sessionId) })
      // If we pass `all`, let's make sure it returns all logs. Let's edit routes.js or database.js to handle 'all' logs.
      // Wait! We can just check the URL in routes.js:
      // `const sessionId = req.params.sessionId === 'all' ? null : req.params.sessionId;`
      // That is extremely simple and clean!
      // Let's look at routes.js code:
      // router.get('/history/:sessionId/logs', (req, res) => {
      //   try {
      //     const logs = db.getLogs(req.params.sessionId);
      //     res.json(logs);
      //   } ...
      // If we modify routes.js around line 118:
      // `const sessionId = req.params.sessionId === 'all' ? null : req.params.sessionId;`
      // `const logs = db.getLogs(sessionId);`
      // This is perfect! Let's do that.
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 4000);
    return () => clearInterval(interval);
  }, []);

  const handleForceTerminate = (sessId) => {
    if (window.confirm(`Are you sure you want to forcibly terminate active session ${sessId}? Both users will be disconnected.`)) {
      socket.emit('admin-terminate', { sessionId: sessId });
      fetchData();
    }
  };

  const getActiveSessions = () => {
    return allSessions.filter(s => s.status === 'active');
  };

  const formatBytes = (bytes) => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  return (
    <div>
      {/* Admin Subheader Tabs */}
      <div style={{ display: 'flex', gap: '1rem', borderBottom: '1px solid var(--border-color)', marginBottom: '1.5rem', paddingBottom: '6px' }}>
        <button 
          className={`nav-link ${activeTab === 'overview' ? 'active' : ''}`}
          onClick={() => setActiveTab('overview')}
          style={{ background: 'none', border: 'none', font: 'inherit' }}
        >
          Session Administration
        </button>
        <button 
          className={`nav-link ${activeTab === 'observability' ? 'active' : ''}`}
          onClick={() => setActiveTab('observability')}
          style={{ background: 'none', border: 'none', font: 'inherit' }}
        >
          System Observability (Metrics)
        </button>
      </div>

      {activeTab === 'overview' ? (
        <div>
          {/* Overview Grid */}
          <div className="admin-metrics-row">
            <div className="metric-card glass">
              <span className="metric-title">Active Call Rooms</span>
              <span className="metric-value" style={{ color: 'var(--success)' }}>{metrics.activeSessions}</span>
              <span className="metric-sub">Live concurrent sessions</span>
            </div>
            <div className="metric-card glass">
              <span className="metric-title">Connected Users</span>
              <span className="metric-value" style={{ color: 'var(--primary)' }}>{metrics.connectedParticipants}</span>
              <span className="metric-sub">Websockets active</span>
            </div>
            <td className="metric-card glass">
              <span className="metric-title">Total Sessions Generated</span>
              <span className="metric-value">{metrics.totalSessions}</span>
              <span className="metric-sub">Lifetime sessions</span>
            </td>
            <div className="metric-card glass">
              <span className="metric-title">Relayed Data Size</span>
              <span className="metric-value">{formatBytes(metrics.totalBytesTransferred)}</span>
              <span className="metric-sub">Total video/audio packets</span>
            </div>
          </div>

          <div className="dashboard-grid">
            {/* Left Column: Active Rooms & Session Logs */}
            <div>
              {/* Active Sessions */}
              <div className="card glass">
                <h3 className="card-title" style={{ color: 'var(--success)' }}>
                  <Users size={18} /> Live Support Calls
                </h3>
                {getActiveSessions().length === 0 ? (
                  <div style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                    No support calls are currently active.
                  </div>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table className="session-table">
                      <thead>
                        <tr>
                          <th>Session ID</th>
                          <th>Agent ID</th>
                          <th>Customer ID</th>
                          <th>Duration</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {getActiveSessions().map((sess) => {
                          const elapsed = Math.round((Date.now() - new Date(sess.createdAt)) / 1000);
                          const durationStr = `${Math.floor(elapsed / 60)}m ${elapsed % 60}s`;
                          
                          return (
                            <tr key={sess.id}>
                              <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{sess.id}</td>
                              <td>{sess.agentId}</td>
                              <td>{sess.customerId || 'Joining...'}</td>
                              <td>{durationStr}</td>
                              <td>
                                <button 
                                  onClick={() => handleForceTerminate(sess.id)} 
                                  className="btn btn-danger"
                                  style={{ padding: '6px 12px', fontSize: '0.75rem', gap: '4px' }}
                                >
                                  <Trash2 size={12} /> Terminate
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Audit logs */}
              <div className="card glass">
                <h3 className="card-title">
                  <ShieldAlert size={18} /> Live Audit Trail
                </h3>
                <div className="live-logs-box">
                  {allLogs.length === 0 ? (
                    <div style={{ color: 'var(--text-muted)' }}>Waiting for system events...</div>
                  ) : (
                    allLogs.slice(0, 50).map((log) => (
                      <div key={log.id} className="log-entry">
                        <span className="log-time">[{new Date(log.timestamp).toLocaleTimeString()}]</span>
                        <span className="log-event">[{log.eventType}]</span>
                        <span className="log-desc">{log.details} (Room: {log.sessionId})</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* Right Column: Platform stats */}
            <div>
              <div className="card glass">
                <h3 className="card-title">Host Server Specs</h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginTop: '1rem', fontSize: '0.85rem' }}>
                  <div>
                    <div style={{ color: 'var(--text-secondary)' }}>Operating System:</div>
                    <div style={{ fontWeight: 550, textTransform: 'capitalize' }}>{metrics.system?.platform}</div>
                  </div>
                  <div>
                    <div style={{ color: 'var(--text-secondary)' }}>CPU Processor:</div>
                    <div style={{ fontWeight: 550 }}>{metrics.system?.cpuModel} ({metrics.system?.cores} Cores)</div>
                  </div>
                  <div>
                    <div style={{ color: 'var(--text-secondary)' }}>Memory Usage:</div>
                    <div style={{ fontWeight: 550, color: 'var(--primary)' }}>{metrics.system?.memoryUsage}</div>
                  </div>
                  <div>
                    <div style={{ color: 'var(--text-secondary)' }}>Server Uptime:</div>
                    <div style={{ fontWeight: 550 }}>
                      {Math.floor(metrics.system?.uptime / 3600)}h {Math.floor((metrics.system?.uptime % 3600) / 60)}m
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <Observability metrics={metrics} />
      )}
    </div>
  );
}
