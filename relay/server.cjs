'use strict';

// Browser rooms use the same Wormy simulation as shared-keyboard play. Only
// the server can issue snapshots, assign worms, place food and advance levels.
const { randomBytes, randomInt } = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const vm = require('node:vm');
const { WebSocketServer, WebSocket } = require('ws');

const root = path.join(__dirname, '..');
const runtime = vm.createContext({ performance, clearTimeout });
runtime.window = runtime;
for (const name of ['wormy-levels.js', 'wormy-common.js', 'wormy-server.js']) {
  const source = fs.readFileSync(path.join(root, 'js', name), 'utf8');
  vm.runInContext(source, runtime, { filename: name });
}
// A single supervised timer ticks all rooms. A simulation error in one room
// must not stop matches in other rooms or leave a runaway timer.
runtime.wormy.Server.prototype.scheduleNextStep_ = function () {};

const CODE = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_ROOMS = 24;
const MAX_PEERS = 16;
const MAX_CONNECTIONS = 128;
const RECONNECT_MS = 20000;
const inRange = (n, max) => Number.isSafeInteger(n) && n >= 0 && n <= max;

function label(value, limit, fallback) {
  if (typeof value !== 'string') return fallback;
  return value.normalize('NFC').replace(/[^\p{L}\p{N} _.,!?'’-]/gu, '')
    .trim().slice(0, limit) || fallback;
}

function budget(rate, burst) {
  let left = burst;
  let last = performance.now();
  return function spend(cost = 1) {
    const now = performance.now();
    left = Math.min(burst, left + rate * (now - last) / 1000);
    last = now;
    if (left < cost) return false;
    left -= cost;
    return true;
  };
}

function send(ws, message) {
  if (ws.readyState !== WebSocket.OPEN) return;
  if (ws.bufferedAmount > 256 * 1024) return ws.terminate();
  ws.send(typeof message === 'string' ? message : JSON.stringify(message));
}

// Rebuild every game command from allowed primitives. Never pass an arbitrary
// event (especially a spawn, snapshot or role assignment) to SocketAdapter.
function command(message, player) {
  const { t, d } = message;
  if (t === 'load' || t === 'oos' || t === 'reclaim') {
    // load automatically restores worms by the server-issued owner ID.
    if (player.snapshot()) return { t: 'load' };
  } else if (t === 'start' && Array.isArray(d) && inRange(d[0], 2)) {
    return { t, d: [d[0], label(d[1], 20, player.alias)] };
  } else if (t === 'd' && d) {
    if ((d.t === 'd' && inRange(d.p, 2)) ||
        (d.t === 'r' && inRange(d.p, 15) && player.entry.worms.includes(d.p))) {
      return { t, d: { t: d.t, p: d.p } };
    }
  } else if (t === 'i' && d && inRange(d.f, 0x7fffffff) && d.d) {
    const input = d.d;
    const p = input.p;
    if (!inRange(p, 15)) return;
    const game = player.room.game;
    const worm = game.state_.p[p];
    // The rollback window can include frames before this worm existed.
    // Don't schedule a turn there or read another owner's old worm.
    if (!worm || worm.s !== 0 || !player.entry.worms.includes(p) ||
        d.f < worm.sf || d.f > game.frame + game.playAt ||
        d.f < game.frame - (game.buffer - game.playAt - 1)) {
      if (player.snapshot()) return { t: 'load' };
      return;
    }
    if (input.t === 'm' && inRange(input.d, 3)) {
      return { t, d: { f: d.f, d: { t: 'm', p, d: input.d } } };
    }
    if (input.t === 'p' && inRange(input.f, 1)) {
      return { t, d: { f: d.f, d: { t: 'p', p, f: input.f } } };
    }
  }
}

function makeRoom(code, options) {
  const start = performance.now();
  const speed = Number.isFinite(options.speed) ? Math.max(0, Math.min(10, options.speed)) : 4;
  const room = {
    code,
    name: label(options.name, 36, 'Garden party'),
    visibility: options.visibility === 'public' ? 'public' : 'private',
    now: () => performance.now() - start,
    members: new Set(),
    tickets: new Map(),
    describe() {
      const status = this.game.serverStatus();
      const description = JSON.stringify({
        level: status.level + 1, playing: status.players, speed,
      });
      return { id: code, code, name: this.name, visibility: this.visibility,
        description, active_players: this.members.size };
    },
    peers() {
      return [...this.members].map(p => ({
        clientId: p.userId, userId: p.userId, alias: p.alias,
      }));
    },
    notify() {
      const update = { op: 'presence', peers: this.peers(), room: this.describe() };
      for (const member of this.members) send(member.ws, update);
    },
  };
  // Attach server connections explicitly when a guest joins below.
  const transport = { addEventListener() {}, close() {} };
  room.game = new runtime.wormy.Server(transport, room.name, speed / 10, {
    clockNow: room.now,
    onStatusChange: () => { if (room.game) room.notify(); },
  });
  return room;
}

function attach(player, room, request) {
  const saved = room.tickets.get(request.ticket);
  player.room = room;
  if (saved && saved.until > performance.now()) {
    player.userId = saved.userId;
    player.alias = saved.alias;
    room.tickets.delete(request.ticket);
  } else {
    player.userId = 'g' + randomBytes(10).toString('hex');
    player.alias = typeof request.alias === 'string' && /^Guest [A-F0-9]{4}$/.test(request.alias)
      ? request.alias : 'Guest ' + player.userId.slice(-4).toUpperCase();
  }
  player.ticket = randomBytes(24).toString('base64url');
  room.members.add(player);
  const events = {};
  player.events = events;
  room.game.addClient({
    userId: player.userId, clientId: player.userId, alias: player.alias,
    addEventListener(type, fn) { events[type] = fn; },
    send(raw) { send(player.ws, raw); },
  });
  player.entry = room.game.clients.at(-1);
  send(player.ws, { id: request.id, data: {
    room: room.describe(), alias: player.alias, userId: player.userId,
    ticket: player.ticket, time: room.now(), peers: room.peers(),
  } });
  room.notify();
}

function createRelay({ origin, dev = false } = {}) {
  const rooms = new Map();
  const app = http.createServer((req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      return res.end('{"ok":true}');
    }
    if (dev && serveDevelopment(req, res)) return;
    res.writeHead(404).end();
  });
  const sockets = new WebSocketServer({
    noServer: true, maxPayload: 2048, perMessageDeflate: false, allowSynchronousEvents: false,
  });
  const accept = budget(16, 48);
  const openRoom = budget(1, 12);
  app.on('upgrade', (req, socket, head) => {
    const expected = origin || 'http://127.0.0.1:' + app.address().port;
    if (req.headers.origin !== expected || req.url !== '/ws' ||
        sockets.clients.size >= MAX_CONNECTIONS || !accept()) {
      return socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
    }
    sockets.handleUpgrade(req, socket, head, ws => sockets.emit('connection', ws));
  });

  function removeRoom(room) {
    rooms.delete(room.code);
    room.game.close();
    for (const member of room.members) {
      member.room = null;
      member.ws.close(1011, 'Room closed');
    }
    room.members.clear();
    room.tickets.clear();
  }

  function detach(player, lost) {
    const room = player.room;
    if (!room) return;
    room.members.delete(player);
    player.room = null;
    player.events.close();
    player.events = null;
    player.entry = null;
    if (lost) {
      if (room.tickets.size >= MAX_PEERS * 2) room.tickets.delete(room.tickets.keys().next().value);
      room.tickets.set(player.ticket, {
        userId: player.userId, alias: player.alias, until: performance.now() + RECONNECT_MS,
      });
    }
    if (!room.members.size && !room.tickets.size) removeRoom(room);
    else room.notify();
  }

  function handle(player, message) {
    if (!message || typeof message !== 'object') return;
    const room = player.room;
    if (room && message.t) {
      const input = command(message, player);
      if (input) player.events.message({ data: JSON.stringify(input) });
      return;
    }
    const { id, op } = message;
    if (!inRange(id, 0x7fffffff)) return;
    const fail = error => send(player.ws, { id, error });
    if (op === 'time' && room) return send(player.ws, { id, data: room.now() });
    if (op === 'leave') {
      detach(player, false);
      return send(player.ws, { id, data: true });
    }
    if (!player.lobby()) return fail('Please wait a moment and try again.');
    if (room) return fail('Already in a room.');
    if (op === 'list') {
      const data = [...rooms.values()]
        .filter(r => r.visibility === 'public' && r.members.size > 0)
        .map(r => r.describe());
      return send(player.ws, { id, data });
    }
    if (op === 'create') {
      if (rooms.size >= MAX_ROOMS || !openRoom()) return fail('Rooms are busy. Try again shortly.');
      let code;
      do {
        code = Array.from({ length: 8 }, () => CODE[randomInt(CODE.length)]).join('');
      } while (rooms.has(code));
      const created = makeRoom(code, message);
      rooms.set(code, created);
      return attach(player, created, message);
    }
    if (op === 'join') {
      const code = typeof message.code === 'string' ? message.code.trim().toUpperCase() : '';
      const target = rooms.get(code);
      if (!target) return fail('Room not found. Check the invite code.');
      // A browser can discover a broken connection before the server receives
      // the TCP close. A valid single-use ticket can replace that old socket.
      if (typeof message.ticket === 'string') {
        for (const previous of target.members) {
          if (previous.ticket !== message.ticket) continue;
          detach(previous, true);
          previous.ws.terminate();
          break;
        }
      }
      if (target.members.size >= MAX_PEERS) return fail('This room is full.');
      return attach(player, target, message);
    }
    fail('Unknown request.');
  }

  sockets.on('connection', ws => {
    const player = { ws, room: null, lobby: budget(1, 6), snapshot: budget(2, 4) };
    const traffic = budget(30, 60);
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => ws.terminate());
    ws.on('close', () => detach(player, true));
    ws.on('message', (raw, binary) => {
      if (binary || !traffic()) return ws.close(1008, 'Invalid or excessive traffic');
      let message;
      try { message = JSON.parse(raw); }
      catch { return ws.close(1007, 'Expected JSON'); }
      try { handle(player, message); }
      catch { ws.close(1011, 'Request failed'); }
    });
  });

  const tick = setInterval(() => {
    const now = performance.now();
    for (const room of rooms.values()) {
      for (const [ticket, guest] of room.tickets) {
        if (guest.until < now) room.tickets.delete(ticket);
      }
      if (!room.members.size && !room.tickets.size) removeRoom(room);
      else {
        try { room.game.step(); }
        catch { removeRoom(room); }
      }
    }
  }, 20);
  const heartbeat = setInterval(() => {
    for (const ws of sockets.clients) {
      if (!ws.alive) ws.terminate();
      else {
        ws.alive = false;
        ws.ping();
      }
    }
  }, 20000);
  app.on('close', () => {
    clearInterval(tick);
    clearInterval(heartbeat);
    for (const room of rooms.values()) removeRoom(room);
  });
  return app;
}

// Development only. Production Caddy serves all game files independently.
function serveDevelopment(req, res) {
  const file = req.url.split('?')[0].slice(1) || 'index.html';
  const types = {
    '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
    '.webp': 'image/webp', '.png': 'image/png', '.woff2': 'font/woff2',
    '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json',
  };
  const type = types[path.extname(file)];
  if (!type || !/^(?:(?:js|gfx|css|fonts|assets)\/)?[\w.-]+$/.test(file)) return false;
  const full = path.join(root, file);
  if (!fs.existsSync(full)) return false;
  res.writeHead(200, { 'Content-Type': type });
  fs.createReadStream(full).on('error', () => res.destroy()).pipe(res);
  return true;
}

module.exports = { createRelay };
if (require.main === module) {
  const dev = process.argv.includes('--dev');
  const host = dev ? '127.0.0.1' : (process.env.HOST || '127.0.0.1');
  const port = Number(process.env.PORT || 19960);
  const origin = dev ? undefined : process.env.ORIGIN;
  if (host !== '127.0.0.1' && !origin) throw Error('Set ORIGIN to the public game origin');
  createRelay({ origin, dev }).listen(port, host, () => {
    console.log('Wormy relay listening on ' + host + ':' + port);
  });
}
