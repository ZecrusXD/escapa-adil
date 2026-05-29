const WebSocket = require('ws');
const http = require('http');

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('Escapa de Adil Dil Dul - Server OK');
});

const wss = new WebSocket.Server({ server });

const rooms = {}; // { code: { players: {id: playerData}, host: id } }

function generateCode() {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}

function broadcast(room, message, excludeId = null) {
  if (!rooms[room]) return;
  const msg = JSON.stringify(message);
  Object.entries(rooms[room].players).forEach(([id, player]) => {
    if (id !== excludeId && player.ws && player.ws.readyState === WebSocket.OPEN) {
      player.ws.send(msg);
    }
  });
}

function broadcastAll(room, message) {
  broadcast(room, message, null);
}

let clientIdCounter = 0;

wss.on('connection', (ws) => {
  const clientId = 'player_' + (++clientIdCounter) + '_' + Date.now();
  let currentRoom = null;
  let playerName = 'Jugador';

  ws.on('message', (data) => {
    let msg;
    try { msg = JSON.parse(data); } catch { return; }

    switch (msg.type) {
      case 'create_room': {
        const code = generateCode();
        playerName = msg.name || 'Jugador';
        rooms[code] = {
          players: {
            [clientId]: {
              ws, name: playerName, id: clientId,
              x: 0, y: 1, z: 0, rotY: 0, state: 'idle',
              dead: false, score: 0
            }
          },
          host: clientId,
          easterEgg: false
        };
        currentRoom = code;
        ws.send(JSON.stringify({
          type: 'room_created',
          code,
          id: clientId,
          players: getPlayersData(code)
        }));
        break;
      }

      case 'join_room': {
        const code = msg.code?.toUpperCase();
        playerName = msg.name || 'Jugador';
        if (!rooms[code]) {
          ws.send(JSON.stringify({ type: 'error', message: 'Sala no encontrada' }));
          return;
        }
        rooms[code].players[clientId] = {
          ws, name: playerName, id: clientId,
          x: Math.random() * 10 - 5, y: 1, z: Math.random() * 10 - 5,
          rotY: 0, state: 'idle', dead: false, score: 0
        };
        currentRoom = code;
        ws.send(JSON.stringify({
          type: 'room_joined',
          code,
          id: clientId,
          players: getPlayersData(code),
          easterEgg: rooms[code].easterEgg
        }));
        broadcast(code, {
          type: 'player_joined',
          id: clientId,
          name: playerName,
          players: getPlayersData(code)
        }, clientId);
        break;
      }

      case 'move': {
        if (!currentRoom || !rooms[currentRoom]) return;
        const p = rooms[currentRoom].players[clientId];
        if (!p) return;
        p.x = msg.x; p.y = msg.y; p.z = msg.z;
        p.rotY = msg.rotY; p.state = msg.state;
        broadcast(currentRoom, {
          type: 'player_moved',
          id: clientId,
          x: msg.x, y: msg.y, z: msg.z,
          rotY: msg.rotY, state: msg.state
        }, clientId);
        break;
      }

      case 'chat': {
        if (!currentRoom || !rooms[currentRoom]) return;
        const text = msg.text || '';
        // Easter egg check
        if (text.trim().toLowerCase() === '271k') {
          rooms[currentRoom].easterEgg = true;
          broadcastAll(currentRoom, { type: 'easter_egg' });
        }
        broadcastAll(currentRoom, {
          type: 'chat',
          id: clientId,
          name: playerName,
          text: text.substring(0, 200)
        });
        break;
      }

      case 'died': {
        if (!currentRoom || !rooms[currentRoom]) return;
        const p = rooms[currentRoom].players[clientId];
        if (p) p.dead = true;
        broadcastAll(currentRoom, { type: 'player_died', id: clientId, name: playerName });
        // Auto respawn after 3s
        setTimeout(() => {
          if (rooms[currentRoom] && rooms[currentRoom].players[clientId]) {
            rooms[currentRoom].players[clientId].dead = false;
            rooms[currentRoom].players[clientId].x = Math.random() * 20 - 10;
            rooms[currentRoom].players[clientId].z = Math.random() * 20 - 10;
            ws.send(JSON.stringify({ type: 'respawn', x: rooms[currentRoom].players[clientId].x, z: rooms[currentRoom].players[clientId].z }));
            broadcastAll(currentRoom, { type: 'player_respawned', id: clientId });
          }
        }, 3000);
        break;
      }
    }
  });

  ws.on('close', () => {
    if (!currentRoom || !rooms[currentRoom]) return;
    delete rooms[currentRoom].players[clientId];
    broadcast(currentRoom, { type: 'player_left', id: clientId, name: playerName });
    if (Object.keys(rooms[currentRoom].players).length === 0) {
      delete rooms[currentRoom];
    }
  });
});

function getPlayersData(code) {
  if (!rooms[code]) return {};
  const data = {};
  Object.entries(rooms[code].players).forEach(([id, p]) => {
    data[id] = { id, name: p.name, x: p.x, y: p.y, z: p.z, rotY: p.rotY, state: p.state, dead: p.dead };
  });
  return data;
}

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Server running on port ${PORT}`));
