# Architecture and System Design Write-Up

This document details the system design, communication protocols, and architectural decisions made for the **AtomQuest Real-Time Video Support Platform**.

---

## 🏗️ Overall Architecture

The platform follows a decoupled, event-driven client-server architecture. All operations are local, secure, and self-hosted.

```mermaid
graph TD
    subgraph "Clients (Web Browser)"
        Agent["Agent Portal (React)"]
        Customer["Customer Portal (React)"]
    end

    subgraph "Server (Node.js & Express)"
        Express["Express Server (REST API)"]
        SocketIO["Socket.io Engine (WS)"]
        SRMP["SRMP Media Relay Core"]
        DB["JSON DB Manager"]
        FS["Uploads & Recording Store"]
    end

    Agent <-- "1. WebSocket (SRMP & Events)" --> SocketIO
    Customer <-- "1. WebSocket (SRMP & Events)" --> SocketIO
    
    Agent -- "2. POST File / Recording" --> Express
    Customer -- "2. POST File" --> Express
    
    SocketIO --> SRMP
    Express --> DB
    Express --> FS
    SocketIO --> DB
```

---

## ⚡ Server-Routed Media Protocol (SRMP)

Standard WebRTC is designed for peer-to-peer (P2P) communication, which violates the hackathon constraint that **media must route through the server**. While P2P can be server-routed using a Selective Forwarding Unit (SFU) or Multipoint Control Unit (MCU), compiling native C++ dependencies (like Mediasoup or Janus) on Windows is notoriously unstable and prone to local installation failures.

To address this, we engineered **SRMP**, a lightweight, robust, pure JavaScript media routing protocol that operates over WebSockets:

### 1. Video Pipeline (Frame Relay)
- **Capture**: The browser captures the local camera stream. Every 80 milliseconds (~12 FPS), the stream frame is painted onto an offscreen `<canvas>`.
- **Compression**: The canvas frame is serialized to a compressed JPEG Blob (quality = 0.45, resolution = 320x240). This yields an extremely compact payload size (~5-8 KB per frame).
- **Transport**: The Blob is converted to a binary ArrayBuffer and emitted over the WebSocket connection via the `srmp-video` channel.
- **Relay**: The Node.js server receives the binary buffer, logs the packet size to the observability tracker, and immediately broadcasts it to the other client in the room.
- **Rendering**: The receiver reads the incoming ArrayBuffer, instantiates a temporary image URL using `URL.createObjectURL()`, and binds it to an `<img>` element. The previous object URL is immediately revoked via `URL.revokeObjectURL()` to prevent memory leaks.

### 2. Audio Pipeline (PCM Relay)
- **Capture**: The browser captures the local microphone stream. We initialize an `AudioContext` forced to a standard sample rate of 16,000 Hz. A `ScriptProcessorNode` intercepts audio buffers in 2,048-sample slices (approx. 128ms intervals).
- **Compression**: The raw Float32 samples are converted to 16-bit signed Integers (Int16Array), compressing the payload size by 50% without audible quality loss.
- **Transport**: The Int16 buffer is streamed via the `srmp-audio` channel over WebSockets.
- **Relay**: The server relays the binary buffer to the other peer.
- **Playback**: The receiving browser decodes the Int16 buffer back to Float32. It creates a temporary AudioBuffer, copies the samples, and schedules playback using Web Audio API buffer nodes.
- **Gaps Prevention**: To prevent clicking or popping audio gaps, we schedule buffers sequentially using an offset tracker (`nextAudioStartTime = Math.max(currentTime, nextAudioStartTime)`), aligning the start of the next audio buffer precisely with the end of the previous one.

---

## 🎥 Composite Client-Side Session Recording

Conducting call recording on the server side requires spawning resource-heavy headless browsers (like Puppeteer) or running real-time FFMPEG transcoders, which can easily freeze local machines and fail if external binaries are missing.

Our platform solves this via a **Client-Side Composite Mixer**:

```mermaid
sequenceDiagram
    participant Agent as Agent Browser
    participant Server as Node.js Server

    Note over Agent: Call is Active
    Agent->>Agent: Create Composite Canvas (640x360)
    Agent->>Agent: Mix Local Video + Remote Video frames
    Agent->>Agent: Mix Local Audio + Remote Audio buffers
    Agent->>Agent: Feed Composite Stream to MediaRecorder
    
    Agent->>Server: emit("recording-control", { action: "start" })
    Server->>Server: Update session recording status: "in_progress"
    
    Note over Agent: Call continues, recording chunks accumulate...
    
    Agent->>Server: emit("recording-control", { action: "stop" })
    Server->>Server: Update session recording status: "processing"
    
    Agent->>Agent: Compile recorded chunks into WebM Blob
    Agent->>Server: POST /api/recordings/upload/:sessionId (WebM Blob)
    Server->>Server: Save WebM file, update status to "ready"
    Server-->>Agent: Respond success with recordingUrl
```

- **Video Mixing**: The Agent's browser runs a secondary canvas loop drawing the local `<video>` element on the left side and the remote `<img>` element on the right side of a 640x360 container, complete with overlays and timestamps.
- **Audio Mixing**: In the Web Audio API context, we route both the local mic stream node and the decoded remote audio source nodes to a `MediaStreamAudioDestinationNode`.
- **Compilation**: We extract the video track from the canvas (`canvas.captureStream(12)`) and the audio track from the destination node, merging them into a composite `MediaStream` recorded via `MediaRecorder`.
- **Upload**: Once stopped, the final WebM blob is uploaded via HTTP POST to `/api/recordings/upload/:sessionId` where the server stores it securely and makes it immediately downloadable.

---

## 🔄 Reconnect Grace Window Logic

When a client loses connection unexpectedly, standard Socket.io setups immediately fire disconnect notifications, causing the call to crash. Our platform implements a **grace period queue**:

```mermaid
stateDiagram-v2
    [*] --> Active : Peer Joins
    Active --> DisconnectTimerActive : Socket Drops Unexpectedly
    
    state DisconnectTimerActive {
        [*] --> TimerRunning : Start 15s Timer
        TimerRunning --> Expired : 15s Passes
    }
    
    DisconnectTimerActive --> Active : Peer Reconnects (Token Matches)
    note right of Active: Timer Cleared cleanly, other peer never notified!
    
    Expired --> Terminated : Finalize Disconnect
    note right of Terminated: Notify Peer, End session in DB
```

- The server starts a `setTimeout` for 15 seconds. It does **not** notify the opposing peer that they left, preventing UI disruptions.
- If the dropped user reconnects with their valid token within 15 seconds, the server clears the timeout. The call resumes seamlessly.
- If the 15-second timer expires, the server marks the participant as officially departed, ends the session in the database, and alerts the remaining participant.

---

## 📊 Observability & System Diagnostics

Observability is handled via a dedicated `/api/metrics` endpoint exposing:
1. **Concurrent Rooms**: Active call sessions count.
2. **Websocket Connections**: Active participant socket count.
3. **Relay Bandwidth**: Sum of all relayed binary video and audio bytes.
4. **Host Server Resource Allocation**: Real-time CPU core specifications, memory load percentage (retrieved via Node's native `os` module), and system uptime.

These stats are rendered dynamically on the **Ops Dashboard** using custom SVG charts that poll the telemetry endpoint in real-time, providing immediate observability without requiring heavy external databases.

---

## 🎨 AR Annotation & Screen Normalization

To assist technicians and customers in troubleshooting physical setups, we implemented a real-time drawing overlay that floats over the remote camera viewport.

1. **Resolution Normalization**: The agent's and customer's browser screens have different layout widths and heights. To ensure lines appear exactly in the same spatial position on both ends, coordinates are normalized relative to the video frame's bounding rect:
   - $X_{normalized} = X_{local} / Width_{canvas}$
   - $Y_{normalized} = Y_{local} / Height_{canvas}$
2. **Real-time Synced Drawing**: As the cursor drags, normalized coordinates $(X_{1}, Y_{1})$ and $(X_{2}, Y_{2})$ are emitted to the server via the `srmp-draw` WebSocket channel.
3. **Denormalization**: The opposing browser translates coordinates back to local resolution before drawing the vector segment:
   - $X_{remote} = X_{normalized} \times Width_{remote\_canvas}$
   - $Y_{remote} = Y_{normalized} \times Height_{remote\_canvas}$
4. **Latency & Performance**: Relayed in pure JSON, drawings update in less than 30ms, providing a smooth, high-fidelity experience that simulates physical overlays.

