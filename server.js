import express from 'express';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { randomInt } from 'node:crypto';
import { createRoom, addPlayer, currentPlayer, host, startGame, moveAim, drop, step, snapshot, advance } from './game.js';

export function createGameServer() {
  const app = express();
  const httpServer = createServer(app);
  const io = new Server(httpServer, { maxHttpBufferSize: 8192, pingTimeout: 15000 });
  const rooms = new Map();
  app.disable('x-powered-by');
  app.use((_req, res, next) => { res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('Referrer-Policy', 'same-origin'); next(); });
  app.use(express.static(fileURLToPath(new URL('./public', import.meta.url))));
  app.get('/health', (_req, res) => res.json({ ok: true }));
  const broadcast = room => io.to(room.code).emit('state', snapshot(room));
  function leave(socket, permanent = false) {
    const room = rooms.get(socket.data.code); if (!room) return;
    for (const p of room.players.filter(p => p.socketId === socket.id)) {
      p.connected = false; p.disconnectedAt = Date.now();
      if (permanent) {
        if (room.phase === 'lobby') room.players.splice(room.players.indexOf(p), 1);
        else p.lives = 0;
      }
    }
    if (permanent && room.phase === 'aiming' && !currentPlayer(room)?.connected) advance(room, Date.now());
    socket.leave(room.code); socket.data.code = null;
    broadcast(room);
  }
  io.on('connection', socket => {
    socket.data.lastAim = 0;
    function respond(fn) { return (data, ack) => { if (typeof ack !== 'function') return; try { fn(data || {}, ack); } catch { ack({ error: 'No se pudo completar la acción.' }); } }; }
    socket.on('create', respond((data, ack) => {
      if (socket.data.code) return ack({ error: 'Sal de tu sala actual primero.' });
      if (rooms.size >= 150) return ack({ error: 'Hay muchas salas activas. Intenta en unos minutos.' });
      let code; do { code = Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[randomInt(32)]).join(''); } while (rooms.has(code));
      const room = createRoom(code, data.mode === 'local' ? 'local' : 'online');
      const names = room.mode === 'local' ? (Array.isArray(data.names) ? data.names.slice(0, 3) : [data.name]) : [data.name];
      if (!names.length) names.push('Jugador');
      const players = names.map(name => addPlayer(room, typeof name === 'string' ? name : 'Jugador', socket.id));
      rooms.set(code, room); socket.data.code = code; socket.join(code);
      ack({ code, playerId: players[0].id, token: players[0].token, mode: room.mode }); broadcast(room);
    }));
    socket.on('join', respond((data, ack) => {
      if (socket.data.code) return ack({ error: 'Ya estás en una sala.' });
      const room = rooms.get(String(data.code || '').trim().toUpperCase());
      if (!room) return ack({ error: 'No encontramos esa sala. Revisa el código.' });
      if (room.mode === 'local') return ack({ error: 'Esta partida es local. Crea una sala online para invitar.' });
      if (room.phase !== 'lobby') return ack({ error: 'Esta partida ya comenzó.' });
      if (room.players.length >= 3) return ack({ error: 'La sala está llena (máximo 3 jugadores).' });
      const p = addPlayer(room, typeof data.name === 'string' ? data.name : 'Jugador', socket.id);
      socket.data.code = room.code; socket.join(room.code);
      ack({ code: room.code, playerId: p.id, token: p.token, mode: room.mode }); broadcast(room);
    }));
    socket.on('resume', respond((data, ack) => {
      if (socket.data.code) return ack({ error: 'Ya estás en una sala.' });
      const room = rooms.get(String(data.code || ''));
      const p = room?.players.find(p => p.token === data.token);
      if (!p || (p.connected && p.socketId !== socket.id)) return ack({ error: 'No se pudo recuperar la sesión.' });
      const members = room.mode === 'local' ? room.players : [p];
      for (const member of members) { member.connected = true; member.socketId = socket.id; member.disconnectedAt = 0; }
      socket.data.code = room.code; socket.join(room.code);
      ack({ code: room.code, playerId: p.id, token: p.token, mode: room.mode }); broadcast(room);
    }));
    socket.on('start', () => {
      const room = rooms.get(socket.data.code);
      if (!room || host(room)?.socketId !== socket.id || !['lobby', 'ended'].includes(room.phase)) return;
      room.players = room.players.filter(p => p.connected);
      startGame(room); broadcast(room);
    });
    const canPlay = room => room && currentPlayer(room)?.socketId === socket.id && currentPlayer(room)?.connected;
    socket.on('aim', data => {
      const now = Date.now(); if (now - socket.data.lastAim < 25) return;
      socket.data.lastAim = now;
      const room = rooms.get(socket.data.code); if (canPlay(room)) moveAim(room, data);
    });
    socket.on('drop', data => {
      const room = rooms.get(socket.data.code); if (!canPlay(room)) return;
      if (data) moveAim(room, data); if (drop(room)) broadcast(room);
    });
    socket.on('leave', (_data, ack) => { leave(socket, true); if (typeof ack === 'function') ack({ ok: true }); });
    socket.on('disconnect', () => leave(socket));
  });
  let ticks = 0;
  const interval = setInterval(() => {
    const now = Date.now();
    for (const [code, room] of rooms) {
      if (!room.players.some(p => p.connected) && now - Math.max(...room.players.map(p => p.disconnectedAt)) > 30000) { rooms.delete(code); continue; }
      for (const p of [...room.players]) {
        if (!p.connected && now - p.disconnectedAt > 25000) {
          if (room.phase === 'lobby') room.players.splice(room.players.indexOf(p), 1);
          else if (p.lives > 0) { p.lives = 0; if (currentPlayer(room) === p && room.phase === 'aiming') advance(room, now); }
        }
      }
      step(room, now); if (ticks % 3 === 0) broadcast(room);
    }
    ticks++;
  }, 1000 / 60);
  return { app, httpServer, io, rooms, close: async () => { clearInterval(interval); await new Promise(resolve => io.close(resolve)); } };
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { httpServer } = createGameServer();
  const port = Number(process.env.PORT) || 3000;
  httpServer.listen(port, '0.0.0.0', () => console.log(`Animal Stack listo en http://localhost:${port}\nPara compartir: ngrok http ${port}`));
}
