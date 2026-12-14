import Matter from 'matter-js';
import { randomBytes } from 'node:crypto';

const { Engine, Bodies, Body, Composite } = Matter;
export const ANIMALS = [
  { key: 'capybara', name: 'Capibara', w: 90, h: 49, color: '#c58d64' },
  { key: 'panda', name: 'Panda', w: 69, h: 61, color: '#f7f4ef' },
  { key: 'fox', name: 'Zorro', w: 81, h: 48, color: '#f7a265' },
  { key: 'frog', name: 'Rana', w: 72, h: 42, color: '#a3c97c' },
  { key: 'cat', name: 'Gato', w: 63, h: 58, color: '#bdabe4' },
  { key: 'pig', name: 'Cerdito', w: 84, h: 51, color: '#f1b2c0' },
  { key: 'bear', name: 'Oso', w: 75, h: 59, color: '#cba577' },
  { key: 'penguin', name: 'Pingüino', w: 52, h: 71, color: '#758293' }
];
export const COLORS = ['#ad94ec', '#eaa269', '#8abda5'];
export const TURN_MS = 25000;
export const token = () => randomBytes(18).toString('hex');
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
export function createRoom(code, mode = 'online') {
  const engine = Engine.create({ enableSleeping: true, positionIterations: 8, velocityIterations: 8 });
  engine.gravity.y = 1;
  const ground = Bodies.rectangle(360, 790, 270, 30, { isStatic: true, friction: 0.85 });
  Composite.add(engine.world, ground);
  return { code, mode, engine, ground, players: [], phase: 'lobby', turn: 0, animals: [], next: 0, aim: { x: 360, angle: 0 }, deadline: 0, placed: 0, height: 0, penalty: false, events: [], updated: Date.now(), sequence: 0 };
}
export function addPlayer(room, name, socketId) {
  const color = COLORS.find(c => !room.players.some(p => p.color === c)) || COLORS[0];
  const player = { id: token(), token: token(), name: String(name || 'Jugador').trim().slice(0, 18) || 'Jugador', socketId, connected: true, disconnectedAt: 0, lives: 3, score: 0, color };
  room.players.push(player);
  return player;
}
export function currentPlayer(room) { return room.players[room.turn]; }
export function host(room) { return room.players.find(p => p.connected); }
export function top(room) { return Math.min(775, ...room.animals.map(a => a.body.bounds.min.y)); }
function nextAnimal(room) { room.next = Math.floor(Math.random() * ANIMALS.length); }
function aiming(room, now) {
  room.phase = 'aiming'; room.deadline = now + TURN_MS; room.aim = { x: 360, angle: 0 }; nextAnimal(room);
}
export function startGame(room, now = Date.now()) {
  for (const animal of room.animals) Composite.remove(room.engine.world, animal.body);
  room.animals = []; room.players.forEach(p => { p.lives = p.connected ? 3 : 0; p.score = 0; });
  room.turn = room.players.findIndex(p => p.connected); room.placed = 0; room.height = 0; room.penalty = false; room.winner = null;
  if (room.turn < 0) return;
  aiming(room, now);
}
export function moveAim(room, value) {
  if (room.phase !== 'aiming' || !value || !Number.isFinite(value.x) || !Number.isFinite(value.angle)) return false;
  room.aim = { x: clamp(value.x, 95, 625), angle: clamp(value.angle, -Math.PI / 2, Math.PI / 2) }; return true;
}
export function drop(room, now = Date.now()) {
  if (room.phase !== 'aiming' || !currentPlayer(room)?.connected || currentPlayer(room).lives <= 0) return false;
  const spec = ANIMALS[room.next];
  const body = Bodies.rectangle(room.aim.x, top(room) - 116, spec.w, spec.h, {
    angle: room.aim.angle, chamfer: { radius: Math.min(12, spec.h / 4) },
    friction: 0.72, frictionStatic: 1, restitution: 0.06, density: 0.002, frictionAir: 0.008,
    sleepThreshold: 45
  });
  Composite.add(room.engine.world, body);
  room.animals.push({ id: ++room.sequence, kind: room.next, body, owner: currentPlayer(room).id });
  room.phase = 'settling'; room.droppedAt = now; room.penalty = false;
  return true;
}
function finish(room) {
  room.phase = 'ended'; room.winner = room.players.length === 1 ? null : room.players.find(p => p.lives > 0)?.id || null;
}
export function advance(room, now) {
  const live = room.players.filter(p => p.lives > 0);
  if (live.length === 0 || (room.players.length > 1 && live.length <= 1)) { finish(room); return; }
  for (let i = 0; i < room.players.length; i++) {
    room.turn = (room.turn + 1) % room.players.length;
    if (currentPlayer(room).lives > 0 && currentPlayer(room).connected) { aiming(room, now); return; }
  }
  finish(room);
}
export function step(room, now = Date.now()) {
  if (!['aiming', 'settling'].includes(room.phase)) return;
  Engine.update(room.engine, 1000 / 60);
  const fallen = room.animals.filter(a => a.body.position.y > 900 || a.body.position.x < -120 || a.body.position.x > 840);
  if (fallen.length) {
    for (const a of fallen) Composite.remove(room.engine.world, a.body);
    room.animals = room.animals.filter(a => !fallen.includes(a));
    if (!room.penalty) {
      room.penalty = true;
      const p = currentPlayer(room); if (p) p.lives = Math.max(0, p.lives - 1);
      room.events.push({ id: ++room.sequence, text: `¡Se cayó! ${p?.name || 'Jugador'} pierde una vida.`, type: 'fall' });
      room.events = room.events.slice(-4);
    }
  }
  if (room.phase === 'settling') {
    const elapsed = now - room.droppedAt;
    const stable = room.animals.every(a => a.body.speed < 0.4 && Math.abs(a.body.angularVelocity) < 0.012);
    if (elapsed > 4500 || (elapsed > 1300 && stable)) {
      room.height = Math.max(room.height, Math.round((775 - top(room)) / 10));
      if (!room.penalty) { currentPlayer(room).score++; room.placed++; }
      advance(room, now);
    }
  } else if (now >= room.deadline) {
    if (currentPlayer(room)?.connected && currentPlayer(room).lives > 0) drop(room, now);
    else advance(room, now);
  }
}
export function snapshot(room) {
  return {
    code: room.code, mode: room.mode, phase: room.phase, hostId: host(room)?.id, turnId: currentPlayer(room)?.id,
    players: room.players.map(({ token: secret, socketId, disconnectedAt, ...publicPlayer }) => publicPlayer),
    animals: room.animals.map(a => ({ id: a.id, kind: a.kind, x: a.body.position.x, y: a.body.position.y, angle: a.body.angle })),
    next: room.next, aim: room.aim, spawnY: top(room) - 116, remaining: Math.max(0, room.deadline - Date.now()),
    placed: room.placed, height: room.height, winner: room.winner, events: room.events
  };
}
