# ABHA PHC Roblox-Style Multiplayer 3D Server

A lightweight **Node.js + Express + WebSocket (`ws`)** multiplayer backend for the **ABHA-Integrated Multi-Parameter Health Screening Kiosk 3D Simulator**.

## Features
- **Roblox-Style Multi-Room Browser (`/api/servers`)**: Create or join PHC clinic rooms (`maxPlayers: 20`).
- **GTA-Style 3D Position Sync**: Real-time avatar movement broadcast across all players in the same room.
- **Sensor Station Progression**: Tracks completion across all kiosk stations (ECG, SpO2, BP, Temp, BMI, Glucose, Audiometry).
- **Doctor AI Boss NPC**: Server-side clinical risk scoring (Low / Moderate / High Risk) with automated lobby announcements.
- **ABHA Cloud Sync / MicroSD Offline Queue**: Awards completion bonuses for HL7 FHIR R4 upload or local FAT32 caching.
- **Multiplayer Lobby Chat**: Rolling 30-message room chat history with system, player, and Doctor AI NPC messages.

## Quick Start (Local)
1. Place your exported `ABHA PHC Roblox-Style Multiplayer 3D Server App` HTML file inside the `public/` folder as `public/index.html` and include `<script src="/ws-client.js"></script>`.
2. Install dependencies and start the server:
   ```bash
   npm install
   npm start
   ```
3. Open `http://localhost:3000` in multiple browser tabs or devices on the same network.

## Free Online Hosting (Render.com)
1. Push this folder (`package.json`, `server.js`, `render.yaml`, and `public/`) to a GitHub repository.
2. Create a free account at **https://render.com**.
3. Click **New + -> Web Service** (or **Blueprint** to auto-load `render.yaml`) and connect your GitHub repo.
4. Render will build and provide a live `https://` + `wss://` URL to share with players and your review committee.
