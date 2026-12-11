const express = require('express');
const http = require('http');
const path = require('path');
const { WebSocketServer } = require('ws');
const crypto = require('crypto');

const app = express();
const PORT = process.env.PORT || 3000;

// Enable CORS so externally hosted HTML clients can also query /api/servers
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  next();
});

// Serve static client files from ./public
app.use(express.static(path.join(__dirname, 'public')));

const server = http.createServer(app);
const wss = new WebSocketServer({ server });

// Roblox-style Server Rooms: roomId -> { name, maxPlayers, players: Map, chatHistory: [] }
const rooms = new Map();

function ensureRoom(roomId, roomName) {
  if (!rooms.has(roomId)) {
    rooms.set(roomId, {
      name: roomName || roomId,
      maxPlayers: 20,
      players: new Map(),
      chatHistory: []
    });
  }
  return rooms.get(roomId);
}

// Initialize default main PHC ward
ensureRoom('PHC-Main-Ward', 'Main PHC Ward #1');

function getRoomList() {
  return Array.from(rooms.entries()).map(([roomId, room]) => ({
    roomId,
    name: room.name,
    playerCount: room.players.size,
    maxPlayers: room.maxPlayers
  }));
}

function broadcastToRoom(roomId, data, excludeId = null) {
  const room = rooms.get(roomId);
  if (!room) return;
  const payload = JSON.stringify(data);
  for (const [id, player] of room.players.entries()) {
    if (id !== excludeId && player.ws.readyState === 1) {
      player.ws.send(payload);
    }
  }
}

function pushChatMessage(roomId, entry) {
  const room = rooms.get(roomId);
  if (!room) return;
  room.chatHistory.push(entry);
  if (room.chatHistory.length > 30) room.chatHistory.shift();
  broadcastToRoom(roomId, { type: 'chat_message', message: entry });
}

// Doctor AI Boss evaluation logic (mirrors TinyML clinical risk scoring)
function runDoctorAIEvaluation(vitals) {
  let riskScore = 10;
  const remarks = [];

  if (vitals.bpSys >= 160 || vitals.bpDia >= 100) {
    riskScore += 35;
    remarks.push('Severe Hypertension');
  } else if (vitals.bpSys >= 130 || vitals.bpDia >= 85) {
    riskScore += 18;
    remarks.push('Pre-Hypertension');
  }

  if (vitals.spo2 !== undefined && vitals.spo2 < 92) {
    riskScore += 25;
    remarks.push('Mild Hypoxia');
  } else if (vitals.spo2 !== undefined && vitals.spo2 < 95) {
    riskScore += 10;
  }

  if (vitals.glucose >= 200) {
    riskScore += 25;
    remarks.push('Hyperglycemia');
  } else if (vitals.glucose >= 140) {
    riskScore += 12;
    remarks.push('Impaired Glucose Tolerance');
  }

  if (vitals.temp >= 38.0) {
    riskScore += 12;
    remarks.push('Febrile');
  }

  riskScore = Math.min(100, Math.round(riskScore * 10) / 10);

  let tier = 'LOW RISK';
  if (riskScore >= 60) tier = 'HIGH RISK';
  else if (riskScore >= 25) tier = 'MODERATE RISK';

  return {
    riskScore,
    tier,
    remarks: remarks.length ? remarks.join(', ') : 'All vitals within normal IPHS bounds'
  };
}

// REST endpoint for Roblox-style Server Browser UI
app.get('/api/servers', (req, res) => {
  res.json(getRoomList());
});

// Health check endpoint for Render / Railway / Fly.io
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok', rooms: rooms.size });
});

wss.on('connection', (ws) => {
  const playerId = crypto.randomUUID().slice(0, 8);
  let currentRoomId = null;

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }

    // 1. Player enters a PHC Server Room with ABHA ID & Name
    if (msg.type === 'join') {
      currentRoomId = (msg.roomId || 'PHC-Main-Ward').trim().slice(0, 40);
      const room = ensureRoom(currentRoomId, msg.roomName);

      if (room.players.size >= room.maxPlayers) {
        ws.send(JSON.stringify({ type: 'error', message: `Server room ${room.name} is full (${room.maxPlayers}/${room.maxPlayers}).` }));
        return;
      }

      const playerState = {
        id: playerId,
        name: (msg.name || `Patient-${playerId}`).trim().slice(0, 32),
        abhaId: (msg.abhaId || `91-${Math.floor(1000 + Math.random() * 9000)}-${Math.floor(1000 + Math.random() * 9000)}`).trim().slice(0, 24),
        x: msg.x ?? 0,
        y: msg.y ?? 0,
        z: msg.z ?? 6,
        rotY: 0,
        vitals: {},
        completedSensors: [],
        score: 0,
        ws
      };

      room.players.set(playerId, playerState);

      const snapshot = Array.from(room.players.values()).map(({ ws: _, ...rest }) => rest);
      ws.send(JSON.stringify({
        type: 'init',
        yourId: playerId,
        roomId: currentRoomId,
        roomName: room.name,
        players: snapshot,
        chatHistory: room.chatHistory
      }));

      const { ws: _, ...publicInfo } = playerState;
      broadcastToRoom(currentRoomId, { type: 'player_joined', player: publicInfo }, playerId);

      pushChatMessage(currentRoomId, {
        id: 'SYSTEM',
        name: 'PHC Reception',
        role: 'system',
        text: `${playerState.name} checked in (ABHA: ${playerState.abhaId}).`,
        timestamp: Date.now()
      });
    }

    // 2. GTA-style 3D movement sync
    else if (msg.type === 'move') {
      if (!currentRoomId) return;
      const room = rooms.get(currentRoomId);
      const p = room?.players.get(playerId);
      if (!p) return;

      p.x = msg.x;
      p.y = msg.y;
      p.z = msg.z;
      p.rotY = msg.rotY;

      broadcastToRoom(currentRoomId, {
        type: 'player_moved',
        id: playerId,
        x: p.x,
        y: p.y,
        z: p.z,
        rotY: p.rotY
      }, playerId);
    }

    // 3. Sensor station completed (ECG, SpO2, BP, Temp, BMI, Glucose, Audiometry)
    else if (msg.type === 'sensor_complete') {
      if (!currentRoomId) return;
      const room = rooms.get(currentRoomId);
      const p = room?.players.get(playerId);
      if (!p) return;

      Object.assign(p.vitals, msg.readings || {});
      if (msg.sensor && !p.completedSensors.includes(msg.sensor)) {
        p.completedSensors.push(msg.sensor);
        p.score += 100;
      }

      broadcastToRoom(currentRoomId, {
        type: 'player_progress',
        id: playerId,
        completedSensors: p.completedSensors,
        score: p.score
      });
    }

    // 4. Doctor AI Boss NPC evaluates full patient screening
    else if (msg.type === 'doctor_ai_eval') {
      if (!currentRoomId) return;
      const room = rooms.get(currentRoomId);
      const p = room?.players.get(playerId);
      if (!p) return;

      const evaluation = runDoctorAIEvaluation(p.vitals);
      const processBonus = p.completedSensors.length >= 7 ? 300 : p.completedSensors.length * 30;
      p.score += processBonus;

      ws.send(JSON.stringify({
        type: 'doctor_ai_result',
        id: playerId,
        name: p.name,
        abhaId: p.abhaId,
        evaluation,
        score: p.score
      }));

      broadcastToRoom(currentRoomId, {
        type: 'leaderboard_update',
        id: playerId,
        name: p.name,
        score: p.score,
        tier: evaluation.tier
      }, playerId);

      pushChatMessage(currentRoomId, {
        id: 'DOCTOR_AI',
        name: 'Doctor AI (Boss)',
        role: 'npc',
        text: `Evaluated ${p.name}: ${evaluation.tier} (Score: ${evaluation.riskScore}/100).`,
        timestamp: Date.now()
      });
    }

    // 5. ABHA FHIR Sync / MicroSD Offline Queue
    else if (msg.type === 'abha_sync') {
      if (!currentRoomId) return;
      const room = rooms.get(currentRoomId);
      const p = room?.players.get(playerId);
      if (!p) return;

      p.score += msg.online ? 150 : 100;

      ws.send(JSON.stringify({
        type: 'sync_confirmed',
        mode: msg.online ? 'ABDM FHIR R4 Cloud' : 'Local MicroSD FAT32 Queue',
        score: p.score
      }));
    }

    // 6. Multiplayer Lobby Chat
    else if (msg.type === 'chat') {
      if (!currentRoomId) return;
      const room = rooms.get(currentRoomId);
      const p = room?.players.get(playerId);
      if (!p || typeof msg.text !== 'string') return;

      const cleanText = msg.text.trim().slice(0, 200);
      if (!cleanText) return;

      pushChatMessage(currentRoomId, {
        id: playerId,
        name: p.name,
        role: 'player',
        text: cleanText,
        timestamp: Date.now()
      });
    }
  });

  ws.on('close', () => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room) return;

    if (room.players.has(playerId)) {
      const leavingName = room.players.get(playerId).name;
      room.players.delete(playerId);
      broadcastToRoom(currentRoomId, { type: 'player_left', id: playerId });
      pushChatMessage(currentRoomId, {
        id: 'SYSTEM',
        name: 'PHC Reception',
        role: 'system',
        text: `${leavingName} left the clinic.`,
        timestamp: Date.now()
      });
    }

    // Clean up custom rooms when empty, keep default PHC-Main-Ward
    if (currentRoomId !== 'PHC-Main-Ward' && room.players.size === 0) {
      rooms.delete(currentRoomId);
    }
  });
});

server.listen(PORT, () => {
  console.log(`ABHA PHC Roblox-Style Multiplayer Server running on http://localhost:${PORT}`);
});
