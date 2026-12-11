/**
 * ABHA PHC Multiplayer WebSocket Client Module
 * Include this script in your public/index.html or 3D client to connect
 * to the Roblox-style multi-room server.
 */

const isHostedOnServer = location.protocol.startsWith('http') && location.host !== '';
const HTTP_BASE = isHostedOnServer
  ? location.origin
  : 'https://your-app-name.onrender.com'; // Replace if hosting HTML separately
const WS_URL = HTTP_BASE.replace(/^http/, 'ws');

let socket = null;
let myPlayerId = null;
let lastMoveSent = 0;

async function loadServerRooms() {
  try {
    const res = await fetch(`${HTTP_BASE}/api/servers`);
    return await res.json();
  } catch (err) {
    console.warn('Server waking up or unreachable:', err);
    return [];
  }
}

function connectToPHCServer({ name, abhaId, roomId = 'PHC-Main-Ward', roomName = 'Main PHC Ward #1' }, handlers = {}) {
  socket = new WebSocket(WS_URL);

  socket.addEventListener('open', () => {
    socket.send(JSON.stringify({ type: 'join', roomId, roomName, name, abhaId }));
  });

  socket.addEventListener('message', (event) => {
    const data = JSON.parse(event.data);
    switch (data.type) {
      case 'init':
        myPlayerId = data.yourId;
        handlers.onInit?.(data);
        break;
      case 'player_joined':
        handlers.onPlayerJoined?.(data.player);
        break;
      case 'player_moved':
        handlers.onPlayerMoved?.(data);
        break;
      case 'player_progress':
        handlers.onPlayerProgress?.(data);
        break;
      case 'doctor_ai_result':
        handlers.onDoctorAIResult?.(data);
        break;
      case 'leaderboard_update':
        handlers.onLeaderboardUpdate?.(data);
        break;
      case 'sync_confirmed':
        handlers.onSyncConfirmed?.(data);
        break;
      case 'chat_message':
        handlers.onChatMessage?.(data.message);
        break;
      case 'player_left':
        handlers.onPlayerLeft?.(data.id);
        break;
      case 'error':
        handlers.onError?.(data.message);
        break;
    }
  });

  socket.addEventListener('close', () => {
    setTimeout(() => connectToPHCServer({ name, abhaId, roomId, roomName }, handlers), 3000);
  });
}

function syncMovement(x, y, z, rotY) {
  const now = performance.now();
  if (socket?.readyState === WebSocket.OPEN && now - lastMoveSent > 50) {
    socket.send(JSON.stringify({ type: 'move', x, y, z, rotY }));
    lastMoveSent = now;
  }
}

function sendSensorComplete(sensor, readings) {
  if (socket?.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({ type: 'sensor_complete', sensor, readings }));
  }
}

function requestDoctorAIEval() {
  if (socket?.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({ type: 'doctor_ai_eval' }));
  }
}

function sendABHASync(isOnline) {
  if (socket?.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify({ type: 'abha_sync', online: isOnline }));
  }
}

function sendChatMessage(text) {
  if (socket?.readyState === WebSocket.OPEN && text.trim()) {
    socket.send(JSON.stringify({ type: 'chat', text: text.trim() }));
  }
}

window.ABHAPHCClient = {
  loadServerRooms,
  connectToPHCServer,
  syncMovement,
  sendSensorComplete,
  requestDoctorAIEval,
  sendABHASync,
  sendChatMessage,
  getMyPlayerId: () => myPlayerId
};
