// client/src/components/CustomerJoin.jsx
import React, { useState, useEffect } from 'react';
import { Video, ShieldCheck, Activity, AlertTriangle } from 'lucide-react';

export default function CustomerJoin({ onJoinSession }) {
  const [token, setToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Extract token from query params on load
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tokenParam = params.get('token');
    if (tokenParam) {
      setToken(tokenParam);
      // Auto-validate if token is present
      validateAndJoin(tokenParam);
    }
  }, []);

  const validateAndJoin = async (tokenToUse) => {
    const targetToken = tokenToUse || token;
    if (!targetToken.trim()) {
      setError('Please enter a valid invite token.');
      return;
    }

    setLoading(true);
    setError('');

    try {
      // Fetch session by token from backend
      const response = await fetch(`/api/history`);
      if (!response.ok) {
        throw new Error('Server error');
      }

      const sessions = await response.json();
      const matchedSession = sessions.find(s => s.token === targetToken.trim());

      if (!matchedSession) {
        setError('No active support session found matching this token. Please check your link.');
        setLoading(false);
        return;
      }

      if (matchedSession.status === 'ended') {
        setError('This support session has already been resolved and closed.');
        setLoading(false);
        return;
      }

      // If valid, pass the session ID to the parent component to trigger join
      onJoinSession(matchedSession.id, 'customer');
    } catch (err) {
      console.error(err);
      setError('Failed to validate session token. Check your server connection.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    validateAndJoin();
  };

  return (
    <div className="join-container">
      <div className="join-card glass glow-border">
        <div className="join-icon-wrapper">
          <Video size={32} />
        </div>
        
        <h1>Join Video Support Call</h1>
        <p>You have been invited to join a secure live support call with a customer care engineer.</p>

        {error && (
          <div style={{ 
            display: 'flex', 
            alignItems: 'center', 
            gap: '8px', 
            backgroundColor: 'rgba(239, 68, 68, 0.1)', 
            border: '1px solid rgba(239, 68, 68, 0.3)', 
            color: 'var(--danger)', 
            padding: '10px', 
            borderRadius: '6px', 
            fontSize: '0.8rem',
            textAlign: 'left',
            marginBottom: '1.25rem'
          }}>
            <AlertTriangle size={16} style={{ flexShrink: 0 }} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="join-form-group">
            <label htmlFor="token">Invite Token / Access Code</label>
            <input
              id="token"
              type="text"
              placeholder="e.g. x84nd9k1s"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              disabled={loading}
              autoFocus
            />
          </div>

          <button 
            type="submit" 
            className="btn btn-primary" 
            style={{ width: '100%', padding: '12px' }}
            disabled={loading}
          >
            {loading ? (
              <>
                <Activity size={18} className="animate-spin" /> Connecting...
              </>
            ) : (
              'Connect with Support Agent'
            )}
          </button>
        </form>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', marginTop: '1.5rem', color: 'var(--text-muted)', fontSize: '0.75rem' }}>
          <ShieldCheck size={14} className="text-success" />
          <span>Server-routed media encryption active</span>
        </div>
      </div>
    </div>
  );
}
