const $ = id => document.getElementById(id);
const socket = io({ reconnection: true, reconnectionDelay: 600, reconnectionDelayMax: 2500 });
const animals = [
  { key: 'capybara', name: 'Capibara', w: 90, h: 49, color: '#c58d64' },
  { key: 'panda', name: 'Panda', w: 69, h: 61, color: '#f7f4ef' },
  { key: 'fox', name: 'Zorro', w: 81, h: 48, color: '#f7a265' },
  { key: 'frog', name: 'Rana', w: 72, h: 42, color: '#a3c97c' },
  { key: 'cat', name: 'Gato', w: 63, h: 58, color: '#bdabe4' },
  { key: 'pig', name: 'Cerdito', w: 84, h: 51, color: '#f1b2c0' },
  { key: 'bear', name: 'Oso', w: 75, h: 59, color: '#cba577' },
  { key: 'penguin', name: 'Pingüino', w: 52, h: 71, color: '#758293' }
];
let state = null, session = null, aim = { x: 360, angle: 0 }, sound = false, audio, busy = false;
let lastPhase = '', lastTurn = '', lastEvent = 0, lastEmit = 0, toastTimer, camera = 0;
const positions = new Map();
const keys = new Set();
const storage = { get: key => { try { return localStorage.getItem(key); } catch { return null; } }, set: (key, value) => { try { localStorage.setItem(key, value); } catch {} }, remove: key => { try { localStorage.removeItem(key); } catch {} } };
const tabStorage = { get: () => { try { return JSON.parse(sessionStorage.getItem('animal-stack-session')); } catch { return null; } }, set: s => { try { sessionStorage.setItem('animal-stack-session', JSON.stringify(s)); } catch {} }, clear: () => { try { sessionStorage.removeItem('animal-stack-session'); } catch {} } };
$('playerName').value = storage.get('animal-stack-name') || '';
const inviteCode = new URLSearchParams(location.search).get('room');
if (inviteCode) { $('roomCode').value = inviteCode.toUpperCase().slice(0, 5); $('playerName').focus(); }

function notify(text) { $('toast').textContent = text; $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').hidden = true, 3400); }
function beep(kind) {
  if (!sound) return;
  try {
    audio ||= new (window.AudioContext || window.webkitAudioContext)(); audio.resume();
    const osc = audio.createOscillator(), gain = audio.createGain(); osc.connect(gain); gain.connect(audio.destination);
    const t = audio.currentTime; osc.type = 'sine'; osc.frequency.setValueAtTime(kind === 'fall' ? 220 : kind === 'turn' ? 520 : 720, t);
    osc.frequency.exponentialRampToValueAtTime(kind === 'fall' ? 90 : 360, t + 0.2);
    gain.gain.setValueAtTime(0.075, t); gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24); osc.start(t); osc.stop(t + 0.25);
  } catch {}
}
$('soundButton').onclick = () => { sound = !sound; $('soundOff').hidden = sound; $('soundButton').setAttribute('aria-label', sound ? 'Desactivar sonido' : 'Activar sonido'); $('soundButton').title = sound ? 'Desactivar sonido' : 'Activar sonido'; beep('turn'); };
$('helpButton').onclick = () => $('helpDialog').showModal();
$('closeHelp').onclick = $('gotIt').onclick = () => $('helpDialog').close();
$('helpDialog').addEventListener('click', e => { if (e.target === $('helpDialog')) { const r = e.target.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) e.target.close(); } });
function setMode(local) {
  $('onlineOptions').hidden = local; $('localOptions').hidden = !local;
  for (const [id, selected] of [['localTab', local], ['onlineTab', !local]]) { $(id).classList.toggle('active', selected); $(id).setAttribute('aria-selected', String(selected)); }
  $('homeError').textContent = '';
}
$('localTab').onclick = () => setMode(true); $('onlineTab').onclick = () => setMode(false);
$('playerCount').onchange = () => { $('name2').hidden = Number($('playerCount').value) < 2; $('name3').hidden = Number($('playerCount').value) < 3; };
function request(event, data) { return new Promise(resolve => socket.timeout(6000).emit(event, data, (err, result) => resolve(err ? { error: 'No pudimos contactar al servidor. Revisa tu conexión e inténtalo de nuevo.' } : result))); }
async function enter(event, data) {
  if (busy) return;
  if (!socket.connected) { $('homeError').textContent = 'Esperando conexión con el servidor…'; return; }
  busy = true; $('homeError').textContent = ''; updateHomeButtons();
  const name = $('playerName').value.trim() || 'Jugador 1'; storage.set('animal-stack-name', name);
  const result = await request(event, { ...data, name });
  busy = false; updateHomeButtons();
  if (result.error) { $('homeError').textContent = result.error; return; }
  session = result; tabStorage.set(session); state = null; positions.clear(); camera = 0; lastPhase = ''; lastTurn = ''; lastEvent = 0;
  $('home').hidden = true; $('roomView').hidden = false;
}
function updateHomeButtons() { for (const id of ['createButton', 'localButton']) $(id).disabled = busy || !socket.connected; $('joinForm').querySelector('button').disabled = busy || !socket.connected; }
$('createButton').onclick = () => enter('create', { mode: 'online' });
$('joinForm').onsubmit = e => { e.preventDefault(); const code = $('roomCode').value.trim().toUpperCase(); if (code.length !== 5) { $('homeError').textContent = 'Introduce un código de 5 caracteres.'; return; } enter('join', { code }); };
$('roomCode').addEventListener('input', () => { $('roomCode').value = $('roomCode').value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
$('localButton').onclick = async () => {
  const names = [$('playerName').value.trim() || 'Jugador 1', $('name2').value.trim() || 'Jugador 2', $('name3').value.trim() || 'Jugador 3'].slice(0, Number($('playerCount').value));
  await enter('create', { mode: 'local', names }); if (session?.mode === 'local') socket.emit('start');
};
socket.on('connect', async () => {
  $('connectionDot').className = 'online'; $('connectionText').textContent = 'En línea'; updateHomeButtons();
  const saved = session || tabStorage.get();
  if (saved) {
    const result = await request('resume', saved);
    if (result.error) { resetHome(); notify('La sala anterior ya no está disponible. Puedes crear otra.'); }
    else { session = result; tabStorage.set(session); $('home').hidden = true; $('roomView').hidden = false; }
  }
});
socket.on('disconnect', () => { $('connectionDot').className = ''; $('connectionText').textContent = 'Reconectando'; updateHomeButtons(); keys.clear(); if (session) { $('turnText').textContent = 'Reconectando… espera un momento'; disableControls(true); } });
socket.on('connect_error', () => { $('connectionText').textContent = 'Sin conexión'; updateHomeButtons(); });
function resetHome() { session = null; state = null; positions.clear(); tabStorage.clear(); $('home').hidden = false; $('roomView').hidden = true; keys.clear(); history.replaceState(null, '', location.pathname); }
$('leaveButton').onclick = async () => { if (socket.connected) await request('leave', {}); resetHome(); };
$('startButton').onclick = $('restartButton').onclick = () => socket.emit('start');
async function copy(text, label) {
  try { await navigator.clipboard.writeText(text); notify(label); }
  catch { const field = document.createElement('textarea'); field.value = text; field.style.position = 'fixed'; field.style.opacity = '0'; document.body.append(field); field.select(); const ok = document.execCommand('copy'); field.remove(); if (ok) notify(label); else notify(text); }
}
$('copyCode').onclick = () => { if (state) copy(state.code, 'Código copiado. ¡Reúne a la manada!'); };
$('inviteButton').onclick = () => {
  if (!state) return;
  const url = new URL(location.href); url.search = ''; url.searchParams.set('room', state.code);
  copy(url.href, 'Invitación copiada');
  if (['localhost', '127.0.0.1'].includes(location.hostname)) setTimeout(() => notify('Para invitar por internet, abre primero tu enlace de ngrok.'), 1800);
};
function myTurn() { return !!(state && session && socket.connected && state.phase === 'aiming' && (session.mode === 'local' || state.turnId === session.playerId)); }
function isHost() { return session && (session.mode === 'local' || session.playerId === state?.hostId); }
function disableControls(disabled) { for (const id of ['dropButton', 'moveLeft', 'moveRight', 'rotateLeft', 'rotateRight']) $(id).disabled = disabled; }
let playerSignature = '';
function renderPlayers() {
  const sig = JSON.stringify([state.players, state.turnId, state.phase, session?.playerId]); if (sig === playerSignature) return; playerSignature = sig;
  $('playerList').replaceChildren();
  for (const p of state.players) {
    const row = document.createElement('div'); row.className = 'player-row' + (state.turnId === p.id && ['aiming', 'settling'].includes(state.phase) ? ' active' : '') + (p.lives === 0 ? ' out' : '');
    const avatar = document.createElement('span'); avatar.className = 'avatar'; avatar.style.backgroundColor = p.color; avatar.textContent = p.name.slice(0, 1).toUpperCase();
    const info = document.createElement('div'); info.className = 'player-info';
    const name = document.createElement('span'); name.className = 'player-name'; name.textContent = p.name + (p.id === session?.playerId && session.mode !== 'local' ? ' (tú)' : '');
    const label = document.createElement('span'); label.className = 'player-label'; label.textContent = p.lives === 0 ? 'Fuera de la torre' : !p.connected ? 'Reconectando…' : state.phase === 'lobby' ? (p.id === state.hostId ? 'Anfitrión · listo' : 'Listo para apilar') : `${p.score} ${p.score === 1 ? 'animal colocado' : 'animales colocados'}`;
    info.append(name, label);
    const hearts = document.createElement('span'); hearts.className = 'hearts'; hearts.setAttribute('aria-label', `${p.lives} vidas`);
    for (let i = 0; i < 3; i++) { const h = document.createElement('span'); h.textContent = '♥'; if (i >= p.lives) h.className = 'heart-lost'; hearts.append(h); }
    row.append(avatar, info, hearts); $('playerList').append(row);
  }
  if (state.phase === 'lobby' && state.mode !== 'local') for (let i = state.players.length; i < 3; i++) { const row = document.createElement('div'); row.className = 'empty-player'; const plus = document.createElement('span'); plus.textContent = '+'; row.append(plus, document.createTextNode('Un sitio para un amigo')); $('playerList').append(row); }
}
socket.on('state', data => {
  // Acknowledgements arrive before the first state; do not accept a former room's packets.
  if (!session || data.code !== session.code) return;
  state = data;
  renderPlayers();
  const turnChanged = lastTurn !== data.turnId || (lastPhase !== 'aiming' && data.phase === 'aiming');
  if (turnChanged || !myTurn()) aim = { ...data.aim };
  if (turnChanged && myTurn()) beep('turn');
  if (lastPhase === 'aiming' && data.phase === 'settling') beep('drop');
  lastTurn = data.turnId; lastPhase = data.phase;
  for (const event of data.events) if (event.id > lastEvent) { notify(event.text); beep(event.type); lastEvent = event.id; }
  const known = new Set(data.animals.map(a => a.id)); for (const id of positions.keys()) if (!known.has(id)) positions.delete(id);
  $('stackCount').textContent = String(data.animals.length).padStart(2, '0'); $('heightCount').textContent = data.height;
  $('displayCode').textContent = data.mode === 'local' ? 'LOCAL' : data.code;
  $('roomType').textContent = data.mode === 'local' ? 'EN EL MISMO EQUIPO' : 'TU SALA';
  $('playerBadge').textContent = `${data.players.length} / 3`;
  $('inviteButton').hidden = $('copyCode').hidden = data.mode === 'local';
  $('inviteHelp').textContent = data.mode === 'local' ? 'Pasad el teclado: una torre para toda la manada.' : 'Comparte el enlace o el código con tu manada.';
  const lobby = data.phase === 'lobby', ended = data.phase === 'ended';
  $('startButton').hidden = !lobby || !isHost(); $('waitHost').hidden = !lobby || isHost();
  $('lobbyHint').hidden = !lobby; $('resultPanel').hidden = !ended;
  $('controls').hidden = lobby || ended; $('nextCard').hidden = lobby || ended;
  $('restartButton').hidden = !isHost(); $('restartWait').hidden = isHost();
  $('phaseLabel').textContent = lobby ? 'LA SALA DE ESPERA' : ended ? 'UNA TORRE PARA RECORDAR' : 'EL RETO DEL EQUILIBRIO';
  $('timer').hidden = data.phase !== 'aiming'; $('timer').textContent = `${Math.ceil(data.remaining / 1000)} s`;
  const turnPlayer = data.players.find(p => p.id === data.turnId);
  $('turnText').textContent = lobby ? 'Reúne a tu pequeña manada' : ended ? 'La gravedad ha decidido' : data.phase === 'settling' ? 'Un momento… que encuentre el equilibrio' : myTurn() ? (data.mode === 'local' ? `Turno de ${turnPlayer?.name}` : '¡Tu turno! Con cuidado…') : `Turno de ${turnPlayer?.name || 'tu amigo'}`;
  disableControls(!myTurn());
  if (!lobby && !ended) { $('nextName').textContent = animals[data.next].name; drawNext(data.next); }
  if (ended) {
    const winner = data.players.find(p => p.id === data.winner);
    $('resultTitle').textContent = winner ? `¡Gana ${winner.name}!` : data.players.length === 1 ? '¡Qué buena torre!' : 'La torre ganó esta vez';
    const best = Number(storage.get('animal-stack-best')) || 0;
    const record = data.placed > best;
    if (record) storage.set('animal-stack-best', String(data.placed));
    $('resultText').textContent = `${data.placed} animales colocados · ${data.height} m de altura máxima. ${data.players.length === 1 ? (record ? '¡Nuevo récord personal!' : `Tu récord: ${Math.max(best, data.placed)} animales.`) : '¿Una revancha con la manada?'}`;
  }
});
function emitAim(force = false) { if (!myTurn()) return; const now = performance.now(); if (force || now - lastEmit > 45) { socket.emit('aim', aim); lastEmit = now; } }
function adjust(dx, angle) { if (!myTurn()) return; aim.x = Math.max(95, Math.min(625, aim.x + dx)); aim.angle = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, aim.angle + angle)); emitAim(true); }
function release() { if (!myTurn()) return; socket.emit('drop', aim); disableControls(true); }
$('dropButton').onclick = release;
$('moveLeft').onclick = () => adjust(-18, 0); $('moveRight').onclick = () => adjust(18, 0);
$('rotateLeft').onclick = () => adjust(0, -Math.PI / 12); $('rotateRight').onclick = () => adjust(0, Math.PI / 12);
function inField() { return ['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement?.tagName) || $('helpDialog').open; }
window.addEventListener('keydown', e => {
  if (inField() || !myTurn()) return;
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'q', 'Q', 'e', 'E', 'a', 'A', 'd', 'D'].includes(e.key)) e.preventDefault();
  if (e.key === ' ' && !e.repeat) release();
  if (['q', 'Q', 'ArrowUp'].includes(e.key) && !e.repeat) adjust(0, -Math.PI / 12);
  if (['e', 'E', 'ArrowDown'].includes(e.key) && !e.repeat) adjust(0, Math.PI / 12);
  keys.add(e.key.toLowerCase());
});
window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase())); window.addEventListener('blur', () => keys.clear());
const canvas = $('gameCanvas'), ctx = canvas.getContext('2d');
function pointerAim(e) { if (!myTurn()) return; const r = canvas.getBoundingClientRect(), scale = r.height / 900, offsetX = r.width / 2 - 360 * scale; aim.x = Math.max(95, Math.min(625, (e.clientX - r.left - offsetX) / scale)); emitAim(); }
canvas.addEventListener('pointermove', pointerAim);
canvas.addEventListener('pointerdown', e => { pointerAim(e); canvas.focus({ preventScroll: true }); if (e.pointerType === 'touch') canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointerup', e => { if (e.pointerType === 'mouse' && e.button === 0) release(); });

// All illustration is drawn locally; playing needs no external fonts or image services.
function round(c, x, y, w, h, r = 10) { c.beginPath(); c.roundRect(x, y, w, h, r); }
function ellipse(c, x, y, rx, ry, fill) { c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); c.fillStyle = fill; c.fill(); }
function line(c, points, color, width = 1.6) { c.beginPath(); c.moveTo(...points[0]); for (const p of points.slice(1)) c.lineTo(...p); c.strokeStyle = color; c.lineWidth = width; c.lineCap = 'round'; c.lineJoin = 'round'; c.stroke(); }
function animal(c, kind, x, y, angle = 0, scale = 1, alpha = 1) {
  const a = animals[kind], w = a.w, h = a.h, ink = '#564554';
  c.save(); c.globalAlpha = alpha; c.translate(x, y); c.rotate(angle); c.scale(scale, scale);
  const ear = (ex, ey, r, fill = a.color) => { ellipse(c, ex, ey, r, r, fill); c.strokeStyle = '#63485625'; c.lineWidth = 1.4; c.stroke(); };
  if (['capybara', 'bear', 'pig', 'panda'].includes(a.key)) { ear(-w * .26, -h / 2 + 2, a.key === 'panda' ? 10 : 8, a.key === 'panda' ? '#665969' : a.color); ear(w * .27, -h / 2 + 2, a.key === 'panda' ? 10 : 8, a.key === 'panda' ? '#665969' : a.color); }
  if (['fox', 'cat'].includes(a.key)) for (const ex of [-w * .3, w * .3]) { c.beginPath(); c.moveTo(ex - 10, -h / 2 + 9); c.lineTo(ex - 5, -h / 2 - 15); c.quadraticCurveTo(ex - 4, -h / 2 - 19, ex + 1, -h / 2 - 13); c.lineTo(ex + 12, -h / 2 + 8); c.closePath(); c.fillStyle = a.color; c.fill(); c.strokeStyle = '#63485635'; c.lineWidth = 1.2; c.stroke(); line(c, [[ex - 5, -h / 2 + 1], [ex - 3, -h / 2 - 8], [ex + 3, -h / 2 + 2]], '#e9b5b5', 3); }
  if (a.key === 'frog') { ear(-w * .29, -h / 2 + 3, 12); ear(w * .29, -h / 2 + 3, 12); }
  if (a.key === 'penguin') { ellipse(c, -w / 2 + 1, 5, 8, 20, '#697788'); ellipse(c, w / 2 - 1, 5, 8, 20, '#697788'); }
  c.shadowColor = '#614c6620'; c.shadowBlur = 6; c.shadowOffsetY = 3;
  round(c, -w / 2, -h / 2, w, h, Math.min(12, h / 4)); c.fillStyle = a.color; c.fill(); c.shadowColor = 'transparent'; c.strokeStyle = '#654d632d'; c.lineWidth = 1.4; c.stroke();
  c.save(); round(c, -w / 2, -h / 2, w, h, Math.min(12, h / 4)); c.clip();
  const shine = c.createLinearGradient(0, -h / 2, 0, h / 2); shine.addColorStop(0, '#ffffff24'); shine.addColorStop(.6, '#ffffff00'); shine.addColorStop(1, '#59405b0c'); c.fillStyle = shine; c.fillRect(-w / 2, -h / 2, w, h);
  if (a.key === 'panda') { ellipse(c, 0, h * .3, w * .45, 15, '#695c6b'); ellipse(c, -14, -3, 10, 12, '#736476'); ellipse(c, 14, -3, 10, 12, '#736476'); }
  if (a.key === 'penguin') ellipse(c, 0, 10, 19, 30, '#f8f1e8');
  if (a.key === 'fox') { ellipse(c, -17, 5, 20, 17, '#fbe6cd'); ellipse(c, 17, 5, 20, 17, '#fbe6cd'); }
  if (a.key === 'capybara') { round(c, w * .05, -4, w * .4, 27, 10); c.fillStyle = '#d7a47a'; c.fill(); }
  if (a.key === 'bear') ellipse(c, 0, 12, 20, 14, '#e2c19a');
  c.restore();
  if (!['frog', 'penguin'].includes(a.key)) for (const px of [-w * .29, w * .29]) { round(c, px - 7, h / 2 - 8, 14, 9, 4); c.fillStyle = a.key === 'panda' ? '#695c6b' : a.color; c.fill(); line(c, [[px - 2, h / 2 - 5], [px - 2, h / 2]], '#63485625', 1); }
  const eyesY = a.key === 'frog' ? -h / 2 + 2 : -5, eyesX = a.key === 'frog' ? w * .29 : a.key === 'capybara' ? 12 : 13;
  for (const ex of [-eyesX, eyesX]) { const actual = ex + (a.key === 'capybara' ? 12 : 0); ellipse(c, actual, eyesY, 2.1, 2.7, a.key === 'panda' ? '#fff8ef' : ink); }
  if (a.key === 'pig') { ellipse(c, 0, 12, 14, 9, '#d88f9e'); ellipse(c, -4.3, 12, 1.5, 2.2, '#9c6178'); ellipse(c, 4.3, 12, 1.5, 2.2, '#9c6178'); }
  else if (a.key === 'penguin') { c.beginPath(); c.moveTo(-5, 2); c.lineTo(5, 2); c.lineTo(0, 9); c.closePath(); c.fillStyle = '#e2ac6c'; c.fill(); }
  else if (a.key === 'frog') { c.beginPath(); c.arc(0, 0, 12, .18, Math.PI - .18); c.strokeStyle = '#5d7a54'; c.lineWidth = 1.5; c.stroke(); }
  else if (a.key === 'capybara') { ellipse(c, 31, 6, 2.5, 1.6, '#75504a'); line(c, [[19, 17], [26, 17]], '#875d50', 1.2); }
  else { ellipse(c, 0, 7, 3.3, 2.4, ink); line(c, [[0, 9], [0, 13], [4, 14]], ink, 1.1); }
  if (a.key === 'cat') for (const side of [-1, 1]) { line(c, [[side * 19, 7], [side * 29, 4]], '#8c73ab', 1); line(c, [[side * 19, 11], [side * 29, 13]], '#8c73ab', 1); }
  if (['pig', 'frog', 'cat'].includes(a.key)) { ellipse(c, -w * .28, h * .12, 5, 2.5, '#ed9aaa60'); ellipse(c, w * .28, h * .12, 5, 2.5, '#ed9aaa60'); }
  c.restore();
}
function plant(c, x, y, flip = 1) {
  c.save(); c.translate(x, y); c.scale(flip, 1); line(c, [[0, 0], [3, -20], [12, -40]], '#9ca99a', 2);
  c.save(); c.translate(6, -23); c.rotate(-.7); ellipse(c, 0, 0, 6, 13, '#b3bfaa'); c.restore();
  c.save(); c.translate(4, -13); c.rotate(.9); ellipse(c, 0, 0, 5, 12, '#b8c4ac'); c.restore();
  c.save(); c.translate(12, -35); c.rotate(.6); ellipse(c, 0, 0, 5, 11, '#b4c0a9'); c.restore(); c.restore();
}
function island(c, y = 775, home = false) {
  const x = 360;
  ellipse(c, x, y + 120, 133, 13, '#a68fbc0b');
  c.beginPath(); c.moveTo(x - 137, y + 9); c.bezierCurveTo(x - 120, y + 61, x - 64, y + 90, x - 5, y + 103); c.bezierCurveTo(x + 58, y + 99, x + 115, y + 67, x + 137, y + 9); c.closePath(); c.fillStyle = '#cfbddc'; c.fill();
  c.beginPath(); c.moveTo(x - 84, y + 32); c.lineTo(x - 20, y + 95); c.lineTo(x + 4, y + 102); c.lineTo(x - 7, y + 30); c.closePath(); c.fillStyle = '#c3afd2'; c.fill();
  c.beginPath(); c.moveTo(x + 35, y + 30); c.lineTo(x + 9, y + 101); c.lineTo(x + 86, y + 60); c.lineTo(x + 101, y + 24); c.closePath(); c.fillStyle = '#bca8cd'; c.fill();
  round(c, x - 137, y, 274, 23, 12); c.fillStyle = '#b7c6a8'; c.fill(); ellipse(c, x, y + 5, 137, 12, '#ced5bd');
  line(c, [[x - 110, y + 8], [x - 79, y + 10], [x - 54, y + 8]], '#b3c29e', 2); line(c, [[x + 74, y + 6], [x + 109, y + 5]], '#b3c29e', 2);
  plant(c, x - 119, y + 1, -1); plant(c, x + 120, y + 2, 1);
  if (home) { ellipse(c, x - 167, y + 70, 7, 4, '#cab8d5'); ellipse(c, x + 159, y + 47, 9, 5, '#d3c5dc'); }
}
function cloud(c, x, y, size, opacity = .3) { c.save(); c.globalAlpha = opacity; c.fillStyle = '#fffdfb'; round(c, x, y, size, size * .28, 25); c.fill(); ellipse(c, x + size * .32, y, size * .21, size * .21, '#fffdfb'); ellipse(c, x + size * .6, y + size * .03, size * .16, size * .18, '#fffdfb'); c.restore(); }
function sparkle(c, x, y, size, color = '#c1acd2') { line(c, [[x - size, y], [x + size, y]], color, 1.5); line(c, [[x, y - size], [x, y + size]], color, 1.5); }
function drawPreview(time) {
  const c = $('previewCanvas').getContext('2d'); c.clearRect(0, 0, 720, 900);
  const motion = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : Math.sin(time / 2500) * .008;
  cloud(c, 65, 320, 105, .6); cloud(c, 505, 535, 126, .6); cloud(c, 470, 150, 75, .4);
  sparkle(c, 180, 190, 7); sparkle(c, 565, 390, 7); sparkle(c, 159, 581, 5); ellipse(c, 538, 253, 3, 3, '#cab7d9'); ellipse(c, 209, 420, 2, 2, '#c4b1d1');
  island(c, 775, true);
  animal(c, 0, 354, 730, -.025, 1.65);
  animal(c, 1, 365, 642, .055, 1.65);
  animal(c, 2, 348, 555, -.06, 1.65);
  animal(c, 3, 354, 481, -.015, 1.65);
  animal(c, 4, 366, 398, .08 + motion, 1.65);
  animal(c, 7, 357, 286, -.1 + motion * 1.4, 1.65);
}
function drawNext(kind) { const c = $('nextCanvas').getContext('2d'); c.clearRect(0, 0, 130, 105); animal(c, kind, 65, 56, -.05, 1); }
function drawGame(dt, time) {
  const r = canvas.getBoundingClientRect(); if (!r.height) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(r.width * dpr) || canvas.height !== Math.round(r.height * dpr)) { canvas.width = Math.round(r.width * dpr); canvas.height = Math.round(r.height * dpr); }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, r.width, r.height);
  const scale = r.height / 900; ctx.translate(r.width / 2, 0); ctx.scale(scale, scale); ctx.translate(-360, 0);
  cloud(ctx, 52, 203, 105, .42); cloud(ctx, 530, 430, 100, .45); cloud(ctx, 52, 652, 80, .4);
  sparkle(ctx, 116, 408, 5, '#cab8d960'); sparkle(ctx, 594, 218, 6, '#cab8d980'); sparkle(ctx, 580, 688, 5, '#cab8d960');
  const target = state && ['aiming', 'settling'].includes(state.phase) ? Math.max(0, 245 - state.spawnY) : state?.phase === 'ended' ? camera : 0;
  camera += (target - camera) * Math.min(1, dt / 180);
  ctx.translate(0, camera); island(ctx);
  if (!state || state.phase === 'lobby') { animal(ctx, 0, 360, 750, -.02, 1); animal(ctx, 3, 368, 700, .03, 1); return; }
  for (const a of state.animals) {
    let p = positions.get(a.id);
    if (!p) { p = { x: a.x, y: a.y, angle: a.angle }; positions.set(a.id, p); }
    const blend = Math.min(1, dt / 55); p.x += (a.x - p.x) * blend; p.y += (a.y - p.y) * blend; p.angle += (a.angle - p.angle) * blend;
    animal(ctx, a.kind, p.x, p.y, p.angle);
  }
  if (state.phase === 'aiming') {
    const p = myTurn() ? aim : state.aim;
    ctx.save(); ctx.setLineDash([4, 9]); line(ctx, [[p.x, state.spawnY + 47], [p.x, 775]], '#b7a0d14a', 1.5); ctx.restore();
    animal(ctx, state.next, p.x, state.spawnY, p.angle, 1, myTurn() ? .85 : .6);
    if (myTurn()) { ctx.fillStyle = '#a38bbd'; ctx.font = '9px Segoe UI'; ctx.textAlign = 'center'; ctx.fillText('↓', p.x, state.spawnY - 65); }
  }
}
let prevTime = performance.now();
function frame(time) {
  const dt = Math.min(50, time - prevTime); prevTime = time;
  if ($('home').hidden) {
    if (myTurn() && !$('helpDialog').open && !inField()) {
      let dx = 0; if (keys.has('arrowleft') || keys.has('a')) dx -= dt * .25; if (keys.has('arrowright') || keys.has('d')) dx += dt * .25;
      if (dx) { aim.x = Math.max(95, Math.min(625, aim.x + dx)); emitAim(); }
    }
    drawGame(dt, time);
  } else drawPreview(time);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
