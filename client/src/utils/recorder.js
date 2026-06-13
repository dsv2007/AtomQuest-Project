// client/src/utils/recorder.js

export class CompositeRecorder {
  constructor(srmpClient, localVideoEl, remoteImgEl) {
    this.srmpClient = srmpClient;
    this.localVideo = localVideoEl;
    this.remoteImg = remoteImgEl;

    this.mediaRecorder = null;
    this.recordedChunks = [];
    this.canvasInterval = null;
    this.compositeStream = null;
    this.recordCanvas = null;
    
    // Status
    this.isRecording = false;
  }

  start() {
    if (this.isRecording) return;
    this.recordedChunks = [];

    try {
      // 1. Create recording canvas
      this.recordCanvas = document.createElement('canvas');
      this.recordCanvas.width = 640;
      this.recordCanvas.height = 360;
      const ctx = this.recordCanvas.getContext('2d');

      // 2. Loop to draw local video and remote image side-by-side
      this.canvasInterval = setInterval(() => {
        // Draw background
        ctx.fillStyle = '#0f172a'; // Slate-900 background
        ctx.fillRect(0, 0, this.recordCanvas.width, this.recordCanvas.height);

        // Draw local video (Agent) on the left
        try {
          if (this.localVideo && this.localVideo.readyState >= 2) {
            ctx.drawImage(this.localVideo, 10, 60, 300, 225);
          } else {
            // Draw placeholder
            ctx.fillStyle = '#1e293b';
            ctx.fillRect(10, 60, 300, 225);
            ctx.fillStyle = '#94a3b8';
            ctx.font = '14px Inter, sans-serif';
            ctx.fillText('Agent Camera (Off)', 90, 180);
          }
        } catch (e) {
          console.error(e);
        }

        // Draw remote image (Customer) on the right
        try {
          if (this.remoteImg && this.remoteImg.src && !this.remoteImg.src.includes('placeholder')) {
            ctx.drawImage(this.remoteImg, 330, 60, 300, 225);
          } else {
            ctx.fillStyle = '#1e293b';
            ctx.fillRect(330, 60, 300, 225);
            ctx.fillStyle = '#94a3b8';
            ctx.font = '14px Inter, sans-serif';
            ctx.fillText('Customer Camera (Off)', 400, 180);
          }
        } catch (e) {
          console.error(e);
        }

        // Add visual styling: glowing labels and timestamps
        ctx.fillStyle = '#38bdf8'; // Sky-400
        ctx.font = 'bold 12px Inter, sans-serif';
        ctx.fillText('AGENT', 15, 45);
        ctx.fillText('CUSTOMER', 335, 45);

        // Watermark / Header
        ctx.fillStyle = '#64748b';
        ctx.font = '10px Inter, sans-serif';
        ctx.fillText('AtomQuest Real-Time Support Platform | Secure Recording', 15, 335);

        const timeString = new Date().toLocaleTimeString();
        ctx.fillText(timeString, 570, 335);
      }, 80); // Draw at 12 FPS

      // 3. Create Audio mix from local stream and remote client
      // Let's create a combined audio stream destination
      const audioCtx = this.srmpClient.audioContext || new AudioContext();
      const mixedAudioDest = audioCtx.createMediaStreamDestination();

      // Connect local mic
      if (this.srmpClient.localStream && this.srmpClient.localStream.getAudioTracks().length > 0) {
        const localAudioSource = audioCtx.createMediaStreamSource(this.srmpClient.localStream);
        localAudioSource.connect(mixedAudioDest);
      }

      // Connect remote audio
      // We instruct the SRMPClient to copy decoded remote buffers into our mixedAudioDest
      this.srmpClient.additionalAudioDestination = mixedAudioDest;

      // 4. Capture composite video stream from canvas
      const canvasVideoStream = this.recordCanvas.captureStream(12);
      const videoTrack = canvasVideoStream.getVideoTracks()[0];
      const audioTrack = mixedAudioDest.stream.getAudioTracks()[0];

      // 5. Build composite media stream
      const tracks = [];
      if (videoTrack) tracks.push(videoTrack);
      if (audioTrack) tracks.push(audioTrack);
      
      this.compositeStream = new MediaStream(tracks);

      // 6. Start MediaRecorder
      const options = { mimeType: 'video/webm;codecs=vp8,opus' };
      this.mediaRecorder = new MediaRecorder(this.compositeStream, options);

      this.mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          this.recordedChunks.push(event.data);
        }
      };

      this.mediaRecorder.start(1000); // chunk every 1 second
      this.isRecording = true;
      console.log('Composite session recording started.');
    } catch (err) {
      console.error('Failed to start composite recording:', err);
      this.stop();
    }
  }

  stop() {
    return new Promise((resolve) => {
      if (!this.isRecording) {
        resolve(null);
        return;
      }

      this.isRecording = false;
      console.log('Stopping composite recording...');

      // Stop canvas loop
      if (this.canvasInterval) {
        clearInterval(this.canvasInterval);
        this.canvasInterval = null;
      }

      // Disconnect audio mapping
      if (this.srmpClient) {
        this.srmpClient.additionalAudioDestination = null;
      }

      // Stop composite stream tracks
      if (this.compositeStream) {
        this.compositeStream.getTracks().forEach((t) => t.stop());
        this.compositeStream = null;
      }

      if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
        this.mediaRecorder.onstop = () => {
          const blob = new Blob(this.recordedChunks, { type: 'video/webm' });
          console.log(`Recording finished. Total size: ${blob.size} bytes`);
          resolve(blob);
        };
        this.mediaRecorder.stop();
      } else {
        resolve(null);
      }
    });
  }
}
