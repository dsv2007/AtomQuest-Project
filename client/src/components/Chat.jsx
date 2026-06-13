// client/src/components/Chat.jsx
import React, { useState, useRef, useEffect } from 'react';
import { Send, Paperclip, Download, FileText, Image } from 'lucide-react';

export default function Chat({ messages, onSendMessage, socket, sessionId }) {
  const [inputText, setInputText] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  
  const messagesEndRef = useRef(null);
  const fileInputRef = useRef(null);

  // Auto scroll to bottom
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleSend = (e) => {
    e.preventDefault();
    if (!inputText.trim()) return;

    onSendMessage({ text: inputText });
    setInputText('');
  };

  const handleFileChange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    setIsUploading(true);
    const formData = new FormData();
    formData.append('file', file);

    try {
      const response = await fetch('/api/upload', {
        method: 'POST',
        body: formData
      });

      if (!response.ok) {
        throw new Error('File upload failed');
      }

      const data = await response.json();
      
      // Send message with file information
      onSendMessage({
        text: `Shared a file: ${file.name}`,
        fileUrl: data.fileUrl,
        fileName: data.fileName
      });
    } catch (err) {
      console.error(err);
      alert('Error uploading file: ' + err.message);
    } finally {
      setIsUploading(false);
      // Reset input value to allow uploading the same file again
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  // Helper to format file sizes
  const formatBytes = (bytes, decimals = 2) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
  };

  const isImageFile = (fileName) => {
    if (!fileName) return false;
    const ext = fileName.split('.').pop().toLowerCase();
    return ['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(ext);
  };

  return (
    <div className="chat-container">
      <div className="messages-list">
        {messages.length === 0 ? (
          <div style={{ textAlign: 'center', color: 'var(--text-muted)', marginTop: '2rem', fontSize: '0.85rem' }}>
            No messages yet. Start the conversation.
          </div>
        ) : (
          messages.map((msg) => (
            <div key={msg.id} className={`message-bubble ${msg.sender}`}>
              <div className="message-header">{msg.sender}</div>
              <div className="message-content">
                {msg.text}
                
                {msg.fileUrl && (
                  <div className="file-attachment">
                    {isImageFile(msg.fileName) ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', width: '100%' }}>
                        <img 
                          src={msg.fileUrl} 
                          alt={msg.fileName} 
                          style={{ maxWidth: '100%', borderRadius: '6px', maxHeight: '150px', objectFit: 'cover' }}
                        />
                        <div style={{ display: 'flex', alignItems: 'center', justifyBetween: 'space-between', gap: '8px' }}>
                          <span className="file-name" style={{ fontSize: '0.75rem' }}>{msg.fileName}</span>
                          <a href={msg.fileUrl} download={msg.fileName} className="file-btn-download">
                            <Download size={14} />
                          </a>
                        </div>
                      </div>
                    ) : (
                      <>
                        <FileText size={20} className="text-secondary" />
                        <div className="file-info">
                          <div className="file-name">{msg.fileName}</div>
                        </div>
                        <a href={msg.fileUrl} download={msg.fileName} className="file-btn-download">
                          <Download size={16} />
                        </a>
                      </>
                    )}
                  </div>
                )}
              </div>
              <div className="message-time">
                {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </div>
            </div>
          ))
        )}
        <div ref={messagesEndRef} />
      </div>

      <form onSubmit={handleSend} className="chat-input-bar">
        <input
          type="file"
          ref={fileInputRef}
          onChange={handleFileChange}
          style={{ display: 'none' }}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="file-upload-label"
          disabled={isUploading}
          title="Share a file"
        >
          <Paperclip size={18} />
        </button>
        <input
          type="text"
          className="chat-input"
          placeholder={isUploading ? "Uploading file..." : "Type a message..."}
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          disabled={isUploading}
        />
        <button type="submit" className="btn btn-primary" style={{ padding: '10px' }} disabled={isUploading || !inputText.trim()}>
          <Send size={16} />
        </button>
      </form>
    </div>
  );
}
