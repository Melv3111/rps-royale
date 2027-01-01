const PREFIX = 'rps-royale-v1-';
const W = 600, H = 800, PICK = 10, BOUNCE = 20, DUEL = 8;
const EMOJI = { r: '🪨', p: '📄', s: '✂️' }, BEATS = { r: 's', p: 'r', s: 'p' }, TYPES = ['r', 'p', 's'];
const $ = id => document.getElementById(id);
const cv = $('map'), g = cv.getContext('2d');
const anyType = () => TYPES[Math.random() * 3 | 0];
const radius = n => Math.max(14, Math.min(34, 190 / Math.sqrt(Math.max(1, n))));

let peer = null, isHost = false, myId = null, hostConn = null, heard = 0;
let view = { phase: 'lobby', players: [], face: [] }, endAt = 0, since = 0;
let dots = new Map(), fx = [], myPick = null, mySpot = null;

const myName = () => $('name').value.trim().slice(0, 12) || 'Player';
const status = t => $('status').textContent = t;
const busy = on => $('hostBtn').disabled = $('joinBtn').disabled = on;
const newPeer = id => new Peer(id, window.PEER_OPTIONS || {});

function fail(message) {
  const old = peer;
  peer = null; hostConn = null; isHost = false; heard = 0;
  if (old) old.destroy();
  $('room').classList.add('hidden'); $('menu').classList.remove('hidden');
  busy(false); status(message);
}
function enter(code) {
  $('menu').classList.add('hidden'); $('room').classList.remove('hidden');
  $('code').textContent = code; status('');
}

const conns = new Map();
let players = [], phase = 'lobby', face = [], phaseEnd = 0, phaseStart = 0, sent = 0, tick = 0;
const find = id => players.find(p => p.id === id);
const alive = () => players.filter(p => p.alive);
const broadcast = m => conns.forEach(c => c.open && c.send(m));
const emit = m => { broadcast(m); receive(m); };
const fresh = (id, name) => ({ id, name, alive: false, pick: null, spot: null, x: 0, y: 0, vx: 0, vy: 0 });

function host(tries = 0) {
  busy(true); status('Creating room…');
  const code = String(1000 + Math.random() * 9000 | 0);
  peer = newPeer(PREFIX + code);
  peer.on('open', id => {
    isHost = true; myId = id; conns.clear(); players = $('hostOnly').checked ? [] : [fresh(id, myName())]; phase = 'lobby';
    enter(code); sync();
  });
  peer.on('connection', conn => {
    conn.on('data', m => {
      if (!m || typeof m !== 'object') return;
      if (m.t === 'hello') {
        if (conns.has(conn.peer)) return;
        conns.set(conn.peer, conn);
        players.push(fresh(conn.peer, String(m.name || 'Player').slice(0, 12)));
        conn.send({ t: 'welcome', id: conn.peer });
        sync();
      } else if (conns.has(conn.peer)) action(conn.peer, m);
    });
    conn.on('close', () => leave(conn.peer));
  });
  peer.on('disconnected', () => peer && !peer.destroyed && peer.reconnect());
  peer.on('error', e => {
    if (e.type === 'unavailable-id' && tries < 5) { peer.destroy(); host(tries + 1); }
    else if (!isHost) fail('Could not reach the connection server (' + e.type + ').');
  });
}

function leave(id) {
  if (!conns.delete(id)) return;
  players = players.filter(p => p.id !== id);
  const n = alive().length;
  if (phase !== 'lobby' && phase !== 'over') {
    if (n < 2) return win();
    if (n === 2 && !(phase.startsWith('duel') && !face.includes(id))) return duel();
  }
  sync();
}

function action(id, m) {
  const p = find(id);
  if (!p || !p.alive || (phase !== 'pick' && phase !== 'duel')) return;
  if (TYPES.includes(m.pick)) p.pick = m.pick;
  if (phase === 'pick' && Array.isArray(m.spot) && m.spot.every(Number.isFinite))
    p.spot = [Math.min(W - 20, Math.max(20, m.spot[0])), Math.min(H - 20, Math.max(20, m.spot[1]))];
}

function setPhase(name, seconds) {
  phase = name; phaseStart = Date.now(); phaseEnd = phaseStart + seconds * 1000; sync();
}
function sync() {
  emit({
    t: 'state', phase, face, secs: Math.max(0, (phaseEnd - Date.now()) / 1000),
    players: players.map(p => ({ id: p.id, name: p.name, alive: p.alive, pick: phase === 'reveal' && face.includes(p.id) ? p.pick : null }))
  });
}
function start() {
  if (players.length < 2) return;
  players.forEach(p => p.alive = true);
  nextRound();
}
function nextRound() {
  if (alive().length === 2) return duel();
  players.forEach(p => { p.pick = null; p.spot = null; });
  face = []; setPhase('pick', PICK);
}
function duel() {
  face = alive().map(p => p.id);
  players.forEach(p => p.pick = null);
  setPhase('duel', DUEL);
}
function win() { phase = 'over'; face = alive().map(p => p.id); phaseEnd = 0; sync(); }

function launch() {
  for (const p of alive()) {
    p.pick = p.pick || anyType();
    [p.x, p.y] = p.spot || [40 + Math.random() * (W - 80), 40 + Math.random() * (H - 80)];
    const a = Math.PI / 4 + (Math.random() * 4 | 0) * Math.PI / 2 + (Math.random() - .5) * .5;
    p.vx = Math.cos(a) * 130; p.vy = Math.sin(a) * 130;
  }
  setPhase('bounce', BOUNCE);
}

function move(dt) {
  const list = alive(), r = radius(list.length), age = (Date.now() - phaseStart) / 1000;
  const speed = age > 12 ? 1 + (age - 12) * .15 : 1;
  for (const p of list) {
    p.x += p.vx * speed * dt; p.y += p.vy * speed * dt;
    if (p.x < r) { p.x = r; p.vx = Math.abs(p.vx); }
    if (p.x > W - r) { p.x = W - r; p.vx = -Math.abs(p.vx); }
    if (p.y < r) { p.y = r; p.vy = Math.abs(p.vy); }
    if (p.y > H - r - 20) { p.y = H - r - 20; p.vy = -Math.abs(p.vy); }
  }
  if (age < 1.5) return;
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j];
    if (!a.alive || !b.alive) continue;
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
    if (d >= r * 2) continue;
    if (a.pick === b.pick) {
      const nx = d ? dx / d : 1, ny = d ? dy / d : 0;
      const along = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (along > 0) { a.vx -= along * nx; a.vy -= along * ny; b.vx += along * nx; b.vy += along * ny; }
    } else {
      const [winner, loser] = BEATS[a.pick] === b.pick ? [a, b] : [b, a];
      loser.alive = false;
      emit({ t: 'boom', x: loser.x, y: loser.y, win: winner.pick, lose: loser.pick, name: loser.name });
    }
  }
}

setInterval(() => {
  const now = Date.now(), dt = Math.min(1, (now - (tick || now)) / 1000);
  tick = now;
  if (!isHost) return;
  if (phase === 'pick' && now >= phaseEnd) launch();
  else if (phase === 'bounce') {
    const before = alive().length;
    for (let left = dt; left > 0 && alive().length > 2; left -= .02) move(Math.min(left, .02));
    const list = alive();
    if (list.length < before) sync();
    emit({ t: 'pos', dots: list.map(p => [p.id, Math.round(p.x), Math.round(p.y), p.pick]) });
    const stale = now - phaseStart > 3000 && list.every(p => p.pick === list[0].pick);
    if (list.length < 2) win();
    else if (list.length === 2) { setPhase('pause', 1.5); }
    else if (now >= phaseEnd || stale) setPhase('pause', 1.5);
  } else if (phase === 'pause' && now >= phaseEnd) nextRound();
  else if (phase === 'duel') {
    const two = face.map(find);
    if (now >= phaseEnd || two.every(p => p.pick)) {
      two.forEach(p => p.pick = p.pick || anyType());
      setPhase('reveal', 4);
    }
  } else if (phase === 'reveal' && now >= phaseEnd) {
    const [a, b] = face.map(find);
    if (a.pick === b.pick) return duel();
    (BEATS[a.pick] === b.pick ? b : a).alive = false;
    win();
  }
  if (now - sent > 3000) { sent = now; broadcast({ t: 'ping' }); }
}, 50);

function join() {
  const code = $('codeIn').value.trim();
  if (!/^\d{4}$/.test(code)) return status('Type the 4-digit code.');
  busy(true); status('Joining…');
  const me = peer = newPeer(undefined);
  let joined = false;
  setTimeout(() => peer === me && !joined && fail('Could not connect. Check the code or try another network.'), 12000);
  me.on('open', () => {
    hostConn = me.connect(PREFIX + code, { reliable: true });
    hostConn.on('open', () => hostConn.send({ t: 'hello', name: myName() }));
    hostConn.on('close', () => peer === me && fail('The host left.'));
    hostConn.on('data', m => {
      heard = Date.now();
      if (m.t === 'welcome') { joined = true; myId = m.id; enter(code); }
      else receive(m);
    });
  });
  me.on('error', e => peer === me && fail(e.type === 'peer-unavailable' ? 'No room with that code.' : 'Connection problem (' + e.type + ').'));
}
setInterval(() => !isHost && heard && Date.now() - heard > 15000 && fail('Lost connection to the host.'), 3000);
addEventListener('pagehide', () => peer && peer.destroy());

function receive(m) {
  if (m.t === 'pos') {
    const next = new Map();
    for (const [id, x, y, type] of m.dots) {
      const old = dots.get(id);
      next.set(id, { x: old ? old.x : x, y: old ? old.y : y, tx: x, ty: y, type });
    }
    dots = next;
  } else if (m.t === 'boom') {
    fx.push({ ...m, at: performance.now() });
  } else if (m.t === 'state') {
    if (m.phase !== view.phase) {
      since = performance.now();
      if (m.phase === 'pick' || m.phase === 'duel') { myPick = null; mySpot = null; dots = new Map(); paintPicks(); }
    }
    view = m; endAt = performance.now() + m.secs * 1000;
    const me = view.players.find(p => p.id === myId);
    const choosing = me && me.alive && (m.phase === 'pick' || m.phase === 'duel');
    $('picks').classList.toggle('hidden', !choosing);
    $('startBtn').classList.toggle('hidden', !(isHost && (m.phase === 'lobby' || m.phase === 'over')));
    $('startBtn').disabled = m.players.length < 2;
    $('startBtn').textContent = m.phase === 'over' ? 'Play again' : 'Start game';
    const left = m.players.filter(p => p.alive).length;
    $('info').textContent = m.phase === 'lobby' ? m.players.length + ' joined' : left + ' left' + (me && !me.alive ? ' · you are watching' : '');
  }
}

const send = m => isHost ? action(myId, m) : hostConn && hostConn.send(m);
const paintPicks = () => document.querySelectorAll('.pick').forEach(b => b.classList.toggle('on', b.dataset.p === myPick));
document.querySelectorAll('.pick').forEach(b => b.onclick = () => { myPick = b.dataset.p; paintPicks(); send({ pick: myPick }); });
cv.addEventListener('pointerdown', e => {
  const me = view.players.find(p => p.id === myId);
  if (view.phase !== 'pick' || !me || !me.alive) return;
  const r = cv.getBoundingClientRect();
  mySpot = [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H];
  send({ spot: mySpot });
});
$('hostBtn').onclick = () => host();
$('joinBtn').onclick = join;
$('startBtn').onclick = start;

function text(t, x, y, size, color = '#1c1c1e', angle = 0) {
  g.save(); g.translate(x, y); g.rotate(angle);
  g.font = (size > 40 ? '' : '600 ') + size + 'px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = color; g.fillText(t, 0, 0); g.restore();
}
const nameOf = id => (view.players.find(p => p.id === id) || {}).name || '';
const ease = t => { t = Math.min(1, t); return 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2; };

function draw(now) {
  requestAnimationFrame(draw);
  g.clearRect(0, 0, W, H);
  const t = (now - since) / 1000, secs = Math.max(0, Math.ceil((endAt - now) / 1000)), ph = view.phase;
  if (ph === 'lobby') {
    text('Waiting to start…', W / 2, 60, 32);
    view.players.slice(0, 40).forEach((p, i) =>
      text(p.name, 160 + (i % 2) * 280, 130 + (i >> 1) * 32 + Math.sin(now / 300 + i) * 3, 24));
    if (view.players.length > 40) text('+' + (view.players.length - 40) + ' more', W / 2, 775, 22);
  } else if (ph === 'pick') {
    const me = view.players.find(p => p.id === myId);
    text(me && me.alive ? 'Pick, then tap your spot' : 'Players are picking…', W / 2, 60, 30);
    text(secs, W / 2, H / 2, 140, '#1c1c1e1f');
    if (mySpot) {
      const s = 60 * ease(t * 3) + Math.sin(now / 150) * 4;
      text(myPick ? EMOJI[myPick] : '📍', mySpot[0], mySpot[1], Math.max(41, s));
    }
  } else if (ph === 'bounce' || ph === 'pause') {
    const r = radius(dots.size);
    for (const [id, d] of dots) {
      d.x += (d.tx - d.x) * .3; d.y += (d.ty - d.y) * .3;
      if (id === myId) { g.beginPath(); g.arc(d.x, d.y, r * 1.25, 0, 7); g.fillStyle = '#c8372d33'; g.fill(); }
      g.save(); g.translate(d.x, d.y);
      const s = ph === 'bounce' ? ease(t * 2) : 1;
      g.scale(s, s); g.font = r * 1.8 + 'px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = '#000'; g.fillText(EMOJI[d.type], 0, 0); g.restore();
      text(nameOf(id), d.x, d.y + r + 10, 16);
    }
    if (ph === 'bounce') text(secs, W - 40, 30, 28);
  } else if (ph === 'duel' || ph === 'reveal') {
    const [a, b] = view.face.map(id => view.players.find(p => p.id === id));
    if (!a || !b) return;
    const shaking = ph === 'reveal' && t < 1.8, shown = ph === 'reveal' && !shaking;
    const bob = shaking ? -Math.abs(Math.sin(t * Math.PI / .6)) * 70 : 0;
    const clash = shown ? ease((t - 1.8) * 3) * 50 : 0;
    text('Final duel', W / 2, 50, 38, '#c8372d');
    text(a.name, W / 2, 110, 30); text(b.name, W / 2, 720, 30);
    text(shown ? EMOJI[a.pick] : '✊', W / 2, 230 + clash - bob, 150);
    text(shown ? EMOJI[b.pick] : '✊', W / 2, 590 - clash + bob, 150);
    const word = ph === 'duel' ? 'Choose ' + secs : shaking ? ['Rock…', 'Paper…', 'Scissors'][Math.min(2, t / .6 | 0)]
      : a.pick === b.pick ? 'Tie, go again' : '💥';
    text(word, W / 2, H / 2, 44);
  } else if (ph === 'over') {
    for (let i = 0; i < 90; i++) {
      g.fillStyle = ['#c8372d', '#1c1c1e', '#a1a1a6'][i % 4];
      g.fillRect((i * 97) % W + Math.sin(now / 500 + i) * 20, (i * 53 + now / (4 + i % 5)) % H, 9, 14);
    }
    const s = ease(t);
    text('🏆', W / 2, 300, Math.max(41, 180 * s));
    text(nameOf(view.face[0]) + ' wins', W / 2, 480, 48);
  }
  fx = fx.filter(f => now - f.at < 1200);
  for (const f of fx) {
    const k = (now - f.at) / 1200;
    g.globalAlpha = 1 - k;
    for (let i = 0; i < 10; i++) {
      g.beginPath(); g.arc(f.x + Math.cos(i * .63) * k * 110, f.y + Math.sin(i * .63) * k * 110, 7 * (1 - k), 0, 7);
      g.fillStyle = '#c8372d'; g.fill();
    }
    if (k < .35) text('💥', f.x, f.y, 60 + k * 150);
    text(EMOJI[f.lose], f.x, f.y - Math.sin(k * 3) * 90, 55, '#000', k * 12);
    text(f.name + ' is out', f.x, f.y + 45 - k * 40, 22, '#c8372d');
    g.globalAlpha = 1;
  }
}
requestAnimationFrame(draw);
