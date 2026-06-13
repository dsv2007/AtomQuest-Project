// client/src/utils/srmp-client.js

export class SRMPClient {
  constructor(socket, isAgent) {
    this.socket = socket;
    this.isAgent = isAgent;
    this.role = isAgent ? 'agent' : 'customer';

    // Media Streams
    this.localStream = null;
    this.videoInterval = null;

    // Web Audio API context for sending and playing audio
    this.audioContext = null;
    this.audioProcessor = null;
    this.audioSource = null;

    // Playback state for remote audio
    this.remoteAudioContext = null;
    this.nextAudioStartTime = 0;

    // Callbacks
    this.onRemoteVideoFrame = null; // callback(imageUrl)
    this.onLocalStreamReady = null; // callback(stream)

    // Active state
    this.videoActive = true;
    this.audioActive = true;
  }

  // Initialize and request mic/camera permissions
  async startLocalMedia() {
    try {
      // 1. Get user media (mic + video at optimized resolution/framerate for server routing)
      this.localStream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 320 },
          height: { ideal: 240 },
          frameRate: { ideal: 12 }
        },
        audio: true
      });

      if (this.onLocalStreamReady) {
        this.onLocalStreamReady(this.localStream);
      }

      // 2. Start streaming video frames over Socket.io
      this.startVideoSender();

      // 3. Start streaming audio PCM over Socket.io
      this.startAudioSender();

      // 4. Initialize remote audio playback context
      this.initRemoteAudio();

      // 5. Setup remote media handlers
      this.setupSocketListeners();

      // Log initial state
      this.socket.emit('media-toggle', {
        videoActive: this.videoActive,
        audioActive: this.audioActive
      });

      return this.localStream;
    } catch (error) {
      console.error('Error starting local media:', error);
      throw error;
    }
  }

  // Loop drawing video element frames to canvas and sending via WebSockets
  startVideoSender() {
    const videoTrack = this.localStream.getVideoTracks()[0];
    if (!videoTrack) return;

    // Create helper video element to read stream data
    const videoEl = document.createElement('video');
    videoEl.srcObject = this.localStream;
    videoEl.muted = true;
    videoEl.playsInline = true;
    videoEl.play().catch(err => console.log('Video play error:', err));

    // Offscreen canvas
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 240;
    const ctx = canvas.getContext('2d');

    // Interval to send frame: 12.5 FPS (every ~80ms)
    this.videoInterval = setInterval(() => {
      if (!this.videoActive || !videoTrack.enabled) return;

      try {
        if (videoEl.readyState === videoEl.HAVE_ENOUGH_DATA) {
          ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
          // Compress canvas frame to highly optimized JPEG (0.45 quality)
          canvas.toBlob((blob) => {
            if (blob) {
              // Read blob into ArrayBuffer and send via Socket.io
              blob.arrayBuffer().then((buffer) => {
                this.socket.emit('srmp-video', buffer);
              });
            }
          }, 'image/jpeg', 0.45);
        }
      } catch (err) {
        console.error('Video capture error:', err);
      }
    }, 80);
  }

  // Web Audio API captures PCM data, compresses to Int16, and streams it
  startAudioSender() {
    const audioTrack = this.localStream.getAudioTracks()[0];
    if (!audioTrack) return;

    try {
      this.audioContext = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 16000 });
      this.audioSource = this.audioContext.createMediaStreamSource(this.localStream);
      
      // ScriptProcessorNode handles chunk-based capture (2048 buffersize at 16kHz is ~128ms slices)
      this.audioProcessor = this.audioContext.createScriptProcessor(2048, 1, 1);
      
      this.audioSource.connect(this.audioProcessor);
      this.audioProcessor.connect(this.audioContext.destination);

      this.audioProcessor.onaudioprocess = (e) => {
        if (!this.audioActive || !audioTrack.enabled) return;

        const inputData = e.inputBuffer.getChannelData(0);
        // Compress Float32Array [-1.0, 1.0] to 16-bit Int16Array to save 50% bandwidth
        const int16Buffer = new Int16Array(inputData.length);
        for (let i = 0; i < inputData.length; i++) {
          int16Buffer[i] = Math.min(1, Math.max(-1, inputData[i])) * 0x7FFF;
        }

        // Send binary buffer directly
        this.socket.emit('srmp-audio', int16Buffer.buffer);
      };
    } catch (err) {
      console.error('Audio sender initialize failed:', err);
    }
  }

  // Initialize Web Audio Context for playing back remote audio stream
  initRemoteAudio() {
    try {
      this.remoteAudioContext = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 16000 });
      this.nextAudioStartTime = this.remoteAudioContext.currentTime;
    } catch (err) {
      console.error('Remote audio playback init failed:', err);
    }
  }

  // Register websocket listeners for incoming media streams
  setupSocketListeners() {
    let lastUrl = null;

    // Receive and render incoming video frames
    this.socket.on('srmp-video', (arrayBuffer) => {
      if (!this.onRemoteVideoFrame) return;

      try {
        const blob = new Blob([arrayBuffer], { type: 'image/jpeg' });
        const imageUrl = URL.createObjectURL(blob);
        
        // Execute callback to update UI
        this.onRemoteVideoFrame(imageUrl);

        // Revoke the previous URL immediately to prevent severe memory leaks
        if (lastUrl) {
          URL.revokeObjectURL(lastUrl);
        }
        lastUrl = imageUrl;
      } catch (err) {
        console.error('Failed to parse remote video frame:', err);
      }
    });

    // Receive and play incoming audio PCM chunks
    this.socket.on('srmp-audio', (arrayBuffer) => {
      if (!this.remoteAudioContext) return;

      try {
        // Decode 16-bit PCM back to 32-bit Float
        const int16Buffer = new Int16Array(arrayBuffer);
        const float32Buffer = new Float32Array(int16Buffer.length);
        for (let i = 0; i < int16Buffer.length; i++) {
          float32Buffer[i] = int16Buffer[i] / 0x7FFF;
        }

        // Create audio buffer for Web Audio playback
        const buffer = this.remoteAudioContext.createBuffer(1, float32Buffer.length, 16000);
        buffer.copyToChannel(float32Buffer, 0);

        const sourceNode = this.remoteAudioContext.createBufferSource();
        sourceNode.buffer = buffer;
        sourceNode.connect(this.remoteAudioContext.destination);
        
        // Connect to recording destination if active
        if (this.additionalAudioDestination) {
          try {
            sourceNode.connect(this.additionalAudioDestination);
          } catch (err) {
            console.error('Error connecting to recorder audio destination:', err);
          }
        }

        // Queue-based playback scheduling to prevent gaps/popping
        const currentTime = this.remoteAudioContext.currentTime;
        const startTime = Math.max(currentTime, this.nextAudioStartTime);
        sourceNode.start(startTime);
        this.nextAudioStartTime = startTime + buffer.duration;
      } catch (err) {
        console.error('Failed to play remote audio chunk:', err);
      }
    });
  }

  // Toggle local mic state
  toggleAudio() {
    this.audioActive = !this.audioActive;
    if (this.localStream) {
      const audioTrack = this.localStream.getAudioTracks()[0];
      if (audioTrack) {
        audioTrack.enabled = this.audioActive;
      }
    }
    this.socket.emit('media-toggle', {
      videoActive: this.videoActive,
      audioActive: this.audioActive
    });
    return this.audioActive;
  }

  // Toggle local camera state
  toggleVideo() {
    this.videoActive = !this.videoActive;
    if (this.localStream) {
      const videoTrack = this.localStream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.enabled = this.videoActive;
      }
    }
    this.socket.emit('media-toggle', {
      videoActive: this.videoActive,
      audioActive: this.audioActive
    });
    return this.videoActive;
  }

  // Clean shutdown of all media captures and playbacks
  stop() {
    console.log('Stopping SRMP client media...');
    
    // Stop intervals
    if (this.videoInterval) {
      clearInterval(this.videoInterval);
      this.videoInterval = null;
    }

    // Stop local camera/mic tracks
    if (this.localStream) {
      this.localStream.getTracks().forEach((track) => track.stop());
      this.localStream = null;
    }

    // Stop audio processors
    if (this.audioProcessor) {
      this.audioProcessor.disconnect();
      this.audioProcessor = null;
    }
    if (this.audioSource) {
      this.audioSource.disconnect();
      this.audioSource = null;
    }
    if (this.audioContext && this.audioContext.state !== 'closed') {
      this.audioContext.close();
      this.audioContext = null;
    }

    // Stop remote audio contexts
    if (this.remoteAudioContext && this.remoteAudioContext.state !== 'closed') {
      this.remoteAudioContext.close();
      this.remoteAudioContext = null;
    }

    // Unregister Socket.io listeners
    this.socket.off('srmp-video');
    this.socket.off('srmp-audio');
  }
}
