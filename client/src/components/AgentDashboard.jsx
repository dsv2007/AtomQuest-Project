// client/src/components/AgentDashboard.jsx
import React, { useState, useEffect } from 'react';
import { PlusCircle, Link, Copy, ArrowRight, Video, Calendar, Clock, Download, CheckCircle } from 'lucide-react';

export default function AgentDashboard({ onJoinSession }) {
  const [createdSession, setCreatedSession] = useState(null);
  const [sessionHistory, setSessionHistory] = useState([]);
  const [copied, setCopied] = useState(false);
  const [stats, setStats] = useState({
    total: 0,
    active: 0,
    ended: 0,
    avgDuration: '0s'
  });

  // Fetch session history
  const fetchHistory = async () => {
    try {
      const response = await fetch('/api/history');
      if (response.ok) {
        const data = await response.json();
        
        // Reverse to show newest first
        const sorted = data.reverse();
        setSessionHistory(sorted);

        // Process stats
        const total = sorted.length;
        const active = sorted.filter(s => s.status === 'active').length;
        const ended = sorted.filter(s => s.status === 'ended').length;
        
        const endedSessions = sorted.filter(s => s.status === 'ended');
        let avgDuration = 0;
        if (endedSessions.length > 0) {
          const totalDuration = endedSessions.reduce((acc, s) => acc + (s.duration || 0), 0);
          avgDuration = Math.round(totalDuration / endedSessions.length);
        }

        const formatDuration = (secs) => {
          if (secs < 60) return `${secs}s`;
          const mins = Math.floor(secs / 60);
          const rSecs = secs % 60;
          return `${mins}m ${rSecs}s`;
        };

        setStats({
          total,
          active,
          ended,
          avgDuration: formatDuration(avgDuration)
        });
      }
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    fetchHistory();
    const interval = setInterval(fetchHistory, 5000); // Poll every 5s
    return () => clearInterval(interval);
  }, []);

  const handleCreateSession = async () => {
    try {
      const response = await fetch('/api/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agentId: 'agent-1' })
      });
      if (response.ok) {
        const data = await response.json();
        setCreatedSession(data);
        fetchHistory();
      }
    } catch (err) {
      console.error(err);
      alert('Failed to create call session.');
    }
  };

  const getInviteUrl = (token) => {
    return `${window.location.origin}/join?token=${token}`;
  };

  const handleCopyLink = () => {
    if (!createdSession) return;
    const url = getInviteUrl(createdSession.token);
    navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="dashboard-grid">
      {/* Left Column: Actions and History */}
      <div>
        {/* Create Session Card */}
        <div className="card glass glow-border">
          {!createdSession ? (
            <div className="create-session-box">
              <PlusCircle size={48} className="text-secondary" style={{ marginBottom: '1rem', color: 'var(--primary)' }} />
              <h2 style={{ fontFamily: 'var(--font-display)', marginBottom: '0.5rem' }}>Create Video Support Room</h2>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', maxWidth: '400px', marginBottom: '1.5rem' }}>
                Generate a unique invite link and token to connect with a customer for an interactive video support call.
              </p>
              <button onClick={handleCreateSession} className="btn btn-primary">
                <PlusCircle size={18} /> Generate Support Session
              </button>
            </div>
          ) : (
            <div className="session-info-card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                <h2 style={{ fontFamily: 'var(--font-display)' }}>Support Room Generated</h2>
                <button onClick={() => setCreatedSession(null)} className="btn btn-secondary" style={{ padding: '6px 12px', fontSize: '0.8rem' }}>
                  Reset
                </button>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', marginBottom: '1.5rem' }}>
                <div>
                  <h4 style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Session ID</h4>
                  <p style={{ fontFamily: 'monospace', fontSize: '0.95rem', fontWeight: 600 }}>{createdSession.id}</p>
                </div>
                <div>
                  <h4 style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Invite Token</h4>
                  <p style={{ fontFamily: 'monospace', fontSize: '1.1rem', color: 'var(--primary)', fontWeight: 700 }}>{createdSession.token}</p>
                </div>
                <div>
                  <h4 style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', textTransform: 'uppercase' }}>Share Invite Link</h4>
                  <div className="share-link-group">
                    <input 
                      type="text" 
                      readOnly 
                      value={getInviteUrl(createdSession.token)} 
                      className="input-copy" 
                    />
                    <button onClick={handleCopyLink} className="btn btn-secondary" style={{ padding: '10px' }} title="Copy to clipboard">
                      {copied ? <CheckCircle size={16} className="text-success" /> : <Copy size={16} />}
                    </button>
                  </div>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '4px', display: 'block' }}>
                    {copied ? 'Copied link to clipboard!' : 'Send this URL to the customer.'}
                  </span>
                </div>
              </div>

              <button 
                onClick={() => onJoinSession(createdSession.id, 'agent')} 
                className="btn btn-primary" 
                style={{ width: '100%', padding: '12px' }}
              >
                <Video size={18} /> Join Support Call as Agent <ArrowRight size={16} />
              </button>
            </div>
          )}
        </div>

        {/* Call History Card */}
        <div className="card glass">
          <h3 className="card-title">
            <Calendar size={18} className="text-secondary" /> Support Session History
          </h3>
          {sessionHistory.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)', fontSize: '0.9rem' }}>
              No support calls recorded yet.
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table className="session-table">
                <thead>
                  <tr>
                    <th>Session ID</th>
                    <th>Created At</th>
                    <th>Duration</th>
                    <th>Status</th>
                    <th>Recording</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {sessionHistory.map((session) => (
                    <tr key={session.id}>
                      <td style={{ fontFamily: 'monospace', fontWeight: 500 }}>{session.id}</td>
                      <td>
                        <div>{new Date(session.createdAt).toLocaleDateString()}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                          {new Date(session.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </div>
                      </td>
                      <td>
                        {session.status === 'ended' 
                          ? `${Math.floor(session.duration / 60)}m ${session.duration % 60}s` 
                          : '-'}
                      </td>
                      <td>
                        <span className={`badge badge-${session.status}`}>{session.status}</span>
                      </td>
                      <td>
                        {session.recordingStatus === 'ready' ? (
                          <a 
                            href={session.recordingUrl} 
                            download 
                            style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', color: 'var(--primary)', textDecoration: 'none' }}
                          >
                            <Download size={14} /> Download
                          </a>
                        ) : session.recordingStatus === 'in_progress' ? (
                          <span style={{ color: 'var(--danger)', fontSize: '0.8rem' }}>Recording...</span>
                        ) : (
                          <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>None</span>
                        )}
                      </td>
                      <td>
                        {session.status !== 'ended' && (
                          <button 
                            onClick={() => onJoinSession(session.id, 'agent')} 
                            className="btn btn-primary" 
                            style={{ padding: '6px 12px', fontSize: '0.75rem' }}
                          >
                            Join Call
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Right Column: Statistics & Info */}
      <div>
        <div className="card glass">
          <h3 className="card-title">
            <Clock size={18} className="text-secondary" /> Call Performance
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', marginTop: '1rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-color)', paddingBottom: '8px' }}>
              <span style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>Total Calls Created:</span>
              <span style={{ fontWeight: 600 }}>{stats.total}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-color)', paddingBottom: '8px' }}>
              <span style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>Active Live Calls:</span>
              <span style={{ fontWeight: 600, color: stats.active > 0 ? 'var(--success)' : 'inherit' }}>{stats.active}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid var(--border-color)', paddingBottom: '8px' }}>
              <span style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>Resolved Support Cases:</span>
              <span style={{ fontWeight: 600 }}>{stats.ended}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>Avg. Call Resolution:</span>
              <span style={{ fontWeight: 600, color: 'var(--primary)' }}>{stats.avgDuration}</span>
            </div>
          </div>
        </div>

        <div className="card glass glow-border">
          <h3 className="card-title" style={{ color: 'var(--primary)' }}>
            Quick Tips for Agents
          </h3>
          <ul style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', paddingLeft: '1.25rem', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <li>Provide the customer with the <strong>Invite URL</strong> via email or support portal.</li>
            <li>If they connect, the call status becomes <strong style={{ color: 'var(--success)' }}>active</strong>.</li>
            <li>Clicking <strong>Record</strong> creates a combined recording of both your camera and their camera.</li>
            <li>Encourage customers to upload screenshots or logs in the <strong>Chat window</strong> for diagnosis.</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
