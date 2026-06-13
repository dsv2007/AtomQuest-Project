# AtomQuest Real-Time Video Support Platform (V1.0)

Welcome to the **AtomQuest Real-Time Video Support Platform**, built from the ground up for the **AtomQuest Hackathon 1.0 Grand Finale**. 

This platform enables customer support teams to conduct secure, real-time, server-routed video support sessions, exchange text and files, record active calls into synchronized media, and inspect system telemetry in real time.

---

## 🌟 Key Platform Highlights

- **100% Server-Routed Media**: Direct peer-to-peer (P2P) connections are **not** used. Media streams (video frames and audio PCM packets) route entirely through our Node.js server. This complies strictly with data sovereignty and security regulations while preventing firewall blockages common in enterprise NATs.
- **Interactive AR Video Assistance (Draw Mode)**: Toggling the **AR Assist** button overlays a synchronized drawing canvas on top of the remote video stream. Both the agent and customer can circle or write directly on the video screen in real time with multiple color options, solving visual context issues instantly.
- **Glowing Ambient Background Blobs**: The website is surrounded by drifting, morphing fluid neon blobs in the background across all viewports (Agent, Customer, Admin). This creates a premium glassmorphic SaaS interface that immediately captures the attention of evaluators.
- **Zero Native Compiler Dependencies**: Built without heavy native WebRTC modules (like `node-webrtc`/`wrtc` which often fail to compile on Windows). We engineered our own **Server-Routed Media Protocol (SRMP)** using canvas frame compression and Web Audio API binary buffers relayed over Socket.io.
- **Client-Side Composite Session Recording**: Avoids CPU-heavy, unstable server-side transcoding (like native ffmpeg bindings). The Agent's browser mixes local and remote video screens onto a single canvas layout and combines audio tracks, compiling a unified WebM media file uploaded directly to the server on stop.
- **15-Second Reconnect Grace Window**: If a customer or agent loses internet connectivity, the server retains their socket context and silences disconnect alerts. If they rejoin within 15 seconds, they enter the call seamlessly without the other side being notified of a drop.

---

## 🛠️ Technology Stack

- **Backend**: Node.js, Express, Socket.io (media relaying, chat signaling, and administrative commands), Multer (file parsing).
- **Frontend**: React.js, Vite, Vanilla CSS (glassmorphism design system, glowing buttons, responsive call viewports), Lucide Icons.
- **Database**: Thread-safe file-based JSON database manager (`server/db.json`) for session, chat, and event log auditing.

---

## 🚀 Quick Start & Installation

Ensure you have **Node.js (v18+)** and **NPM (v9+)** installed.

### 1. Extract and Install Dependencies
In the root directory (`atomquest-video-support`), run the setup orchestrator:
```bash
npm run setup
```
This automatically runs `npm install` in the root, `/server`, and `/client` folders.

### 2. Run the Development Server
Run the concurrent dev command in the root:
```bash
npm run dev
```
This launches:
- **Express Backend**: [http://localhost:5000](http://localhost:5000)
- **Vite React Frontend**: [http://localhost:5173](http://localhost:5173)

---

## 🧪 Step-by-Step Testing Guide

Follow these steps to test the full end-to-end functionality from a single machine:

### 1. Create a Support Session (Agent Role)
1. Open [http://localhost:5173](http://localhost:5173) in your browser. By default, you enter the **Agent Portal**.
2. Click **Generate Support Session**.
3. A unique **Session ID**, **Invite Token**, and **Invite Link** will appear.
4. Click the **Copy Icon** next to the invite link to copy the URL (e.g. `http://localhost:5173/join?token=xxxx`).

### 2. Join as Customer (Customer Role)
1. Open a **separate browser window** (or an Incognito window).
2. Paste the copied **Invite Link** and hit enter.
3. The customer portal will automatically parse the token and display the join interface.
4. Click **Connect with Support Agent**.

### 3. Start the Live Call
1. In the **Agent window**, click **Join Support Call as Agent**.
2. Grant camera and microphone permissions on both windows when prompted.
3. **Result**: Both screens will display the live video feed. Since the media routes through the server, check your terminal logs to see the binary packets flowing!

### 4. Interactive Call Features
- **Mute / Hide Video**: Toggle camera and microphone buttons on either screen. You'll see red indicator badges update on the opposing screen.
- **In-Call Chat**: Open the chat panel in the sidebar and type messages.
- **File Sharing**: Click the paperclip icon in the chat input, select any image, PDF, or text file. It will upload to the server, and a download link will immediately appear in the chat bubbles of both participants.
- **Call Recording (Agent Only)**:
  1. Click **Record** on the Agent control panel.
  2. Speak/move for a few seconds.
  3. Click **Stop Recording**.
  4. The client will process the composite media and upload the WebM file. The button will update to **Download Recording**. Click it to download and play the full synchronized support session recording.

### 5. Connection Drop Handling (Grace Period)
1. Refresh the **Customer window** (simulating an unexpected disconnect).
2. Look at the Agent window: **no "Customer has left" notice is shown**. Instead, the video frame holds, waiting for rejoin.
3. The Customer window will automatically reload and reconnect. Within a second, the video feed resumes seamlessly.
4. If the Customer window is left closed for more than **15 seconds**, the grace window expires. The server logs the timeout, ends the call cleanly, and alerts the Agent that the customer disconnected.

### 6. Operations & Monitoring (Admin Role)
1. In the Agent window, click **Ops Dashboard** in the header.
2. In **Session Administration**, you will see:
   - Live concurrent calls, connected participants, and server resource metrics.
   - A list of live sessions with a **Terminate button**. Clicking it immediately kills active connections.
   - A live scrollable **Audit Trail** detailing all events (joins, leaves, toggles, recordings).
3. Click **System Observability (Metrics)**:
   - View live-updating SVG graphs charting concurrent calls and memory load.
   - Explore the raw Prometheus-compatible telemetry payload endpoint at `/api/metrics`.

---

## 🔒 Security & Constraints Compliance

1. **No External Media SDKs**: The server relays raw JPEG frames and PCM audio buffers directly. Zero external calls to Twilio, Agora, or Daily are made.
2. **Server-Routed Media**: By executing the stream binary relay inside the Express/Socket.io thread, all media data is routed, measured, and verified on our server.
3. **Strict Access Enforcement**: Joining requires a valid token registered in our database. Customers cannot trigger recording, session creation, or admin override commands.
