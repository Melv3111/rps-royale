const PREFIX = 'rps-royale-v1-';
const W = 1920, H = 1080, PICK = 10, BOUNCE = 25, DUEL = 8;
const EMOJI = { r: '🪨', p: '📄', s: '✂️' }, BEATS = { r: 's', p: 'r', s: 'p' }, TYPES = ['r', 'p', 's'];
const $ = id => document.getElementById(id);
const cv = $('map'), g = cv.getContext('2d');
const anyType = () => TYPES[Math.random() * 3 | 0];
const shrink = age => Math.max(0, Math.min(1, (age - 7) / 13)) * .34;
let zone = 0;
const radius = n => Math.max(16, Math.min(30, 170 / Math.sqrt(Math.max(1, n))));

let peer = null, isHost = false, myId = null, hostConn = null, heard = 0;
let view = { phase: 'lobby', players: [], face: [] }, endAt = 0, since = 0;
let dots = new Map(), fx = [], mine = [{}, {}], slot = 0;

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
  document.body.classList.remove('big');
}
function enter(code) {
  $('menu').classList.add('hidden'); $('room').classList.remove('hidden');
  $('code').textContent = code; status('');
}

const conns = new Map();
let serial = 0, frame = 0;
let round = 0, rounds = 5, quota = 0, balls = [], two = false, players = [], phase = 'lobby', face = [], phaseEnd = 0, phaseStart = 0, sent = 0, tick = 0;
const find = id => players.find(p => p.id === id);
const alive = () => players.filter(p => p.lives > 0);
const broadcast = m => conns.forEach(c => c.open && c.send(m));
const emit = m => { broadcast(m); receive(m); };
const fresh = (id, name) => ({ id, name, n: ++serial, lives: 0, picks: [], spots: [], pick: null });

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
  balls = balls.filter(b => b.id !== id);
  const n = alive().length;
  if (phase !== 'lobby' && phase !== 'over') {
    if (n < 2) return win();
    if (n === 2 && !(['duel', 'keep', 'reveal'].includes(phase) && !face.includes(id))) return duel();
  }
  sync();
}

function action(id, m) {
  const p = find(id);
  if (!p || p.lives < 1) return;
  if (phase === 'keep') {
    if ((m.keep === 0 || m.keep === 1) && face.includes(id)) p.pick = p.picks[m.keep];
    return;
  }
  const k = m.slot === 1 ? 1 : 0;
  if (phase === 'pick' && k < p.lives) {
    if (TYPES.includes(m.pick)) p.picks[k] = m.pick;
    if (Array.isArray(m.spot) && m.spot.every(Number.isFinite))
      p.spots[k] = [Math.min(W - 20, Math.max(20, m.spot[0])), Math.min(H - 40, Math.max(20, m.spot[1]))];
  } else if (phase === 'duel' && face.includes(id) && TYPES.includes(m.pick)) p.picks[two ? k : 0] = m.pick;
}

function setPhase(name, seconds) {
  phase = name; phaseStart = Date.now(); phaseEnd = phaseStart + seconds * 1000; sync();
}
function sync() {
  const shown = phase === 'keep' || phase === 'reveal';
  emit({
    t: 'state', phase, face, round, rounds, two, secs: Math.max(0, (phaseEnd - Date.now()) / 1000),
    players: players.map(p => ({
      id: p.id, n: p.n, name: p.name, lives: p.lives, alive: p.lives > 0,
      pick: phase === 'reveal' && face.includes(p.id) ? p.pick : null,
      hands: shown && face.includes(p.id) ? p.picks : null
    }))
  });
}
function start() {
  if (players.length < 2) return;
  players.forEach(p => p.lives = 2);
  round = 0; rounds = Number($('rounds').value); two = $('twoHands').checked;
  nextRound();
}
function nextRound() {
  if (alive().length === 2) return duel();
  players.forEach(p => { p.picks = []; p.spots = []; });
  face = []; round++; setPhase('pick', PICK);
}
function duel() {
  face = alive().map(p => p.id);
  players.forEach(p => { p.picks = []; p.pick = null; });
  setPhase('duel', DUEL);
}
function win() { phase = 'over'; face = alive().map(p => p.id); phaseEnd = 0; sync(); }

function launch() {
  balls = [];
  for (const p of alive()) for (let k = 0; k < p.lives; k++) {
    const [x, y] = p.spots[k] || [40 + Math.random() * (W - 80), 40 + Math.random() * (H - 100)];
    const a = Math.PI / 4 + (Math.random() * 4 | 0) * Math.PI / 2 + (Math.random() - .5) * .5;
    balls.push({ key: p.n * 2 + k, id: p.id, pick: p.picks[k] || anyType(), x, y, vx: Math.cos(a) * 110, vy: Math.sin(a) * 110, dead: false });
  }
  quota = Math.max(1, Math.ceil((alive().length - 2) / Math.max(1, rounds - round + 1)));
  setPhase('bounce', BOUNCE);
}

function move(dt) {
  const list = balls.filter(b => !b.dead), r = radius(list.length), age = (Date.now() - phaseStart) / 1000;
  const speed = age > 15 ? 1 + (age - 15) * .1 : 1;
  const left = W * shrink(age), top = H * shrink(age);
  for (const p of list) {
    p.x += p.vx * speed * dt; p.y += p.vy * speed * dt;
    if (p.x < left + r) { p.x = left + r; p.vx = Math.abs(p.vx); }
    if (p.x > W - left - r) { p.x = W - left - r; p.vx = -Math.abs(p.vx); }
    if (p.y < top + r) { p.y = top + r; p.vy = Math.abs(p.vy); }
    if (p.y > H - top - r - 24) { p.y = H - top - r - 24; p.vy = -Math.abs(p.vy); }
  }
  if (age < 1.5) return;
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j];
    if (a.dead || b.dead) continue;
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
    if (d >= r * 2) continue;
    if (a.id === b.id || a.pick === b.pick || quota < 1 || alive().length < 3) {
      const nx = d ? dx / d : 1, ny = d ? dy / d : 0;
      const along = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (along > 0) { a.vx -= along * nx; a.vy -= along * ny; b.vx += along * nx; b.vy += along * ny; }
    } else {
      const [winner, loser] = BEATS[a.pick] === b.pick ? [a, b] : [b, a];
      const owner = find(loser.id);
      loser.dead = true; owner.lives--;
      if (!owner.lives) quota--;
      emit({ t: 'boom', x: loser.x, y: loser.y, win: winner.pick, lose: loser.pick, name: owner.name, left: owner.lives });
    }
  }
}

setInterval(() => {
  const now = Date.now(), dt = Math.min(1, (now - (tick || now)) / 1000);
  tick = now;
  if (!isHost) return;
  if (phase === 'pick' && now >= phaseEnd) launch();
  else if (phase === 'bounce') {
    const count = () => balls.filter(b => !b.dead).length;
    const before = count();
    for (let left = dt; left > 0 && alive().length > 2; left -= .02) move(Math.min(left, .02));
    const list = balls.filter(b => !b.dead);
    if (list.length < before) sync();
    if (++frame % 2 === 0) {
      const msg = { t: 'pos', zone: shrink((now - phaseStart) / 1000), dots: list.map(b => [b.key, Math.round(b.x), Math.round(b.y), b.pick]) };
      conns.forEach(c => c.open && (!c.dataChannel || c.dataChannel.bufferedAmount < 32000) && c.send(msg));
      receive(msg);
    }
    const stale = now - phaseStart > 3000 && list.every(b => b.pick === list[0].pick);
    if (alive().length < 2) win();
    else if (alive().length === 2 || now >= phaseEnd || stale || quota < 1) setPhase('pause', 1.5);
  } else if (phase === 'pause' && now >= phaseEnd) nextRound();
  else if (phase === 'duel') {
    const pair = face.map(find), need = two ? 2 : 1;
    if (now >= phaseEnd || pair.every(p => p.picks.filter(Boolean).length === need)) {
      pair.forEach(p => { for (let k = 0; k < need; k++) p.picks[k] = p.picks[k] || anyType(); if (!two) p.pick = p.picks[0]; });
      if (two) setPhase('keep', DUEL); else setPhase('reveal', 4);
    }
  } else if (phase === 'keep') {
    const pair = face.map(find);
    if (now >= phaseEnd || pair.every(p => p.pick)) {
      pair.forEach(p => p.pick = p.pick || p.picks[Math.random() * 2 | 0]);
      setPhase('reveal', 4);
    }
  } else if (phase === 'reveal' && now >= phaseEnd) {
    const [a, b] = face.map(find);
    if (a.pick === b.pick) return duel();
    (BEATS[a.pick] === b.pick ? b : a).lives = 0;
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
    for (const [key, x, y, type] of m.dots) {
      const id = (view.players.find(p => p.n === key >> 1) || {}).id;
      const old = dots.get(key);
      next.set(key, { id, x: old ? old.x : x, y: old ? old.y : y, tx: x, ty: y, type });
    }
    dots = next; zone = m.zone;
  } else if (m.t === 'boom') {
    fx.push({ ...m, at: performance.now() });
  } else if (m.t === 'state') {
    const changed = m.phase !== view.phase;
    if (changed) {
      since = performance.now();
      if (m.phase === 'pick' || m.phase === 'duel') { mine = [{}, {}]; slot = 0; dots = new Map(); zone = 0; }
    }
    view = m; endAt = performance.now() + m.secs * 1000;
    panel(changed);
  }
}

const meNow = () => view.players.find(p => p.id === myId);
const slotCount = () => view.phase === 'pick' ? meNow().lives : view.two ? 2 : 1;

function panel(changed) {
  const m = view, me = meNow(), live = me && me.alive, fighting = m.face.includes(myId);
  const choosing = live && (m.phase === 'pick' || (m.phase === 'duel' && fighting));
  $('picks').classList.toggle('hidden', !choosing);
  $('slots').classList.toggle('hidden', !choosing || slotCount() < 2);
  $('keep').classList.toggle('hidden', !(m.phase === 'keep' && fighting));
  if (m.phase === 'keep' && fighting && changed)
    document.querySelectorAll('#keep button').forEach(b => { b.textContent = EMOJI[me.hands[b.dataset.k]]; b.classList.remove('on'); });
  $('setup').classList.toggle('hidden', !(isHost && (m.phase === 'lobby' || m.phase === 'over')));
  document.body.classList.toggle('big', isHost && !me && m.phase !== 'lobby' && m.phase !== 'over');
  $('startBtn').disabled = m.players.length < 2;
  $('startBtn').textContent = m.phase === 'over' ? 'Play again' : 'Start game';
  const left = m.players.filter(p => p.alive).length;
  const inRound = m.phase === 'pick' || m.phase === 'bounce' || m.phase === 'pause';
  $('info').textContent = m.phase === 'lobby' ? m.players.length + ' joined'
    : (inRound ? 'Round ' + m.round + (m.round > m.rounds ? ' (extra)' : ' of ' + m.rounds) + ' · ' : '') + left + ' left' + (me && !me.alive ? ' · you are watching' : '');
  if (choosing) paint();
}

const send = m => isHost ? action(myId, m) : hostConn && hostConn.send(m);
function paint() {
  document.querySelectorAll('.slot').forEach(b => {
    const k = Number(b.dataset.k), c = mine[k];
    b.textContent = (k + 1) + ' ' + (c.pick ? EMOJI[c.pick] : '?');
    b.classList.toggle('on', k === slot);
  });
  document.querySelectorAll('#picks .pick').forEach(b => b.classList.toggle('on', b.dataset.p === mine[slot].pick));
}
function advance() {
  const done = c => c.pick && (view.phase === 'duel' || c.spot);
  if (slotCount() === 2 && done(mine[slot]) && !done(mine[1 - slot])) slot = 1 - slot;
  paint();
}
document.querySelectorAll('.slot').forEach(b => b.onclick = () => { slot = Number(b.dataset.k); paint(); });
document.querySelectorAll('#picks .pick').forEach(b => b.onclick = () => {
  mine[slot].pick = b.dataset.p; send({ slot, pick: b.dataset.p }); advance();
});
document.querySelectorAll('#keep button').forEach(b => b.onclick = () => {
  document.querySelectorAll('#keep button').forEach(x => x.classList.toggle('on', x === b));
  send({ keep: Number(b.dataset.k) });
});
cv.addEventListener('pointerdown', e => {
  const me = meNow();
  if (view.phase !== 'pick' || !me || !me.alive) return;
  const r = cv.getBoundingClientRect();
  const spot = [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H];
  mine[slot].spot = spot; send({ slot, spot }); advance();
});
$('hostBtn').onclick = () => host();
$('joinBtn').onclick = join;
$('startBtn').onclick = () => {
  const el = document.documentElement;
  if (!meNow() && !document.fullscreenElement && el.requestFullscreen) el.requestFullscreen().catch(() => {});
  start();
};

function text(t, x, y, size, color = '#1c1c1e', angle = 0) {
  g.save(); g.translate(x, y); g.rotate(angle);
  g.font = (size > 44 ? '' : '600 ') + size + 'px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = color; g.fillText(t, 0, 0); g.restore();
}
const nameOf = id => (view.players.find(p => p.id === id) || {}).name || '';
const ease = t => { t = Math.min(1, t); return 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2; };

function draw(now) {
  requestAnimationFrame(draw);
  g.clearRect(0, 0, W, H);
  const t = (now - since) / 1000, secs = Math.max(0, Math.ceil((endAt - now) / 1000)), ph = view.phase;
  const arena = ph === 'pick' || ph === 'bounce' || ph === 'pause';
  g.save();
  if (!arena) g.scale(1.5, 1.5);
  if (ph === 'lobby') {
    const site = (location.host + location.pathname).replace(/index\.html$/, '').replace(/\/$/, '');
    if (isHost) {
      text('1. On your phone, go to', 640, 50, 32, '#66666b');
      text(site, 640, 112, site.length > 34 ? 44 : 56);
      text('2. Type your name and this code, then tap Join', 640, 190, 32, '#66666b');
      text($('code').textContent.split('').join(' '), 640, 290, 130, '#c8372d');
      text(view.players.length + ' joined', 640, 390, 32);
    } else text('You are in. Waiting for the host', 640, 70, 44);
    const top = isHost ? 440 : 160, max = isHost ? 30 : 60;
    view.players.slice(0, max).forEach((p, i) =>
      text(p.name, 160 + (i % 5) * 240, top + Math.floor(i / 5) * 42 + Math.sin(now / 300 + i) * 3, 28));
    if (view.players.length > max) text('+' + (view.players.length - max) + ' more', 640, 700, 28);
  } else if (ph === 'pick') {
    const me = meNow(), live = me && me.alive;
    text(!live ? 'Players are picking' : me.lives === 2 ? 'Pick a hand and tap a spot for both pieces' : 'One piece left, pick and tap a spot', W / 2, 60, 36);
    text(secs, W / 2, H / 2, 180, '#1c1c1e1f');
    if (live) mine.slice(0, me.lives).forEach((c, k) => {
      if (!c.spot) return;
      text(c.pick ? EMOJI[c.pick] : '📍', c.spot[0], c.spot[1], 64 + Math.sin(now / 150 + k) * 4);
      text(k + 1, c.spot[0], c.spot[1] + 50, 24, '#c8372d');
    });
  } else if (ph === 'bounce' || ph === 'pause') {
    const r = radius(dots.size);
    if (zone > 0) {
      g.fillStyle = '#c8372d14';
      g.beginPath(); g.rect(0, 0, W, H); g.rect(W * zone, H * zone, W * (1 - 2 * zone), H * (1 - 2 * zone)); g.fill('evenodd');
      g.strokeStyle = '#c8372d'; g.lineWidth = 4; g.strokeRect(W * zone, H * zone, W * (1 - 2 * zone), H * (1 - 2 * zone));
    }
    for (const d of dots.values()) {
      d.x += (d.tx - d.x) * .2; d.y += (d.ty - d.y) * .2;
      if (d.id === myId) { g.beginPath(); g.arc(d.x, d.y, r * 1.25, 0, 7); g.fillStyle = '#c8372d33'; g.fill(); }
      g.save(); g.translate(d.x, d.y);
      const s = ph === 'bounce' ? ease(t * 2) : 1;
      g.scale(s, s); g.font = r * 1.8 + 'px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = '#000'; g.fillText(EMOJI[d.type], 0, 0); g.restore();
      text(nameOf(d.id), d.x, d.y + r + 12, Math.round(Math.max(20, 9 * W / (cv.clientWidth || W))));
    }
    if (ph === 'bounce') text(secs, W - 50, 90, 36);
  } else if (ph === 'duel' || ph === 'keep' || ph === 'reveal') {
    const pair = view.face.map(id => view.players.find(p => p.id === id));
    if (!pair[0] || !pair[1]) return;
    const [a, b] = pair;
    const shaking = ph === 'reveal' && t < 1.8, shown = ph === 'reveal' && !shaking;
    const bob = shaking ? -Math.abs(Math.sin(t * Math.PI / .6)) * 70 : 0;
    const clash = shown ? ease((t - 1.8) * 3) * 80 : 0;
    text('Final duel', 640, 60, 48, '#c8372d');
    text(a.name, 300, 160, 40); text(b.name, 980, 160, 40);
    const hand = p => ph === 'keep' ? p.hands.map(h => EMOJI[h]).join(' ') : shown ? EMOJI[p.pick] : '✊';
    const size = ph === 'keep' ? 120 : 200;
    text(hand(a), 300 + clash, 380 + bob, size);
    text(hand(b), 980 - clash, 380 + bob, size);
    const word = ph === 'duel' ? (view.two ? 'Throw two  ' : 'Choose  ') + secs : ph === 'keep' ? 'Keep one  ' + secs
      : shaking ? ['Rock', 'Paper', 'Scissors'][Math.min(2, t / .6 | 0)] : a.pick === b.pick ? 'Tie, go again' : '💥';
    text(word, 640, 620, 56);
  } else if (ph === 'over') {
    for (let i = 0; i < 120; i++) {
      g.fillStyle = ['#c8372d', '#1c1c1e', '#a1a1a6'][i % 3];
      g.fillRect((i * 97) % 1280 + Math.sin(now / 500 + i) * 20, (i * 53 + now / (4 + i % 5)) % 720, 10, 16);
    }
    text('🏆', 640, 260, Math.max(45, 220 * ease(t)));
    text(nameOf(view.face[0]) + ' wins', 640, 480, 72);
  }
  g.restore();
  if (arena) {
    g.textAlign = 'left'; g.font = '600 32px system-ui'; g.fillStyle = '#66666b';
    g.fillText('Round ' + view.round + ' · ' + view.players.filter(p => p.alive).length + ' left', 24, 40);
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
    text(f.name + (f.left ? ' lost a piece' : ' is out'), f.x, f.y + 45 - k * 40, 22, '#c8372d');
    g.globalAlpha = 1;
  }
}
requestAnimationFrame(draw);
