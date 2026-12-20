'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { setTimeout: wait } = require('node:timers/promises');
const vm = require('node:vm');
const { WebSocket } = require('ws');
const { createRelay } = require('./server.cjs');

async function fixture(t) {
  const server = createRelay().listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const url = origin.replace('http:', 'ws:') + '/ws';
  const sockets = [];
  const clients = [];
  class BrowserSocket extends WebSocket {
    constructor(target) {
      assert.equal(target, url);
      super(target, { origin });
      sockets.push(this);
    }
  }
  t.after(async () => {
    for (const client of clients) {
      if (client.current) await client.current.leave().catch(() => {});
    }
    for (const ws of sockets) ws.terminate();
    server.close();
  });
  function guest(local = false) {
    const context = vm.createContext({
      clearInterval, setInterval, setTimeout, clearTimeout, performance, URL, URLSearchParams,
      WebSocket: BrowserSocket, location: new URL(origin + '/arena.html' + (local ? '?local' : '')),
    });
    context.window = context;
    for (const name of ['garden-lobby', 'wormy-levels', 'wormy-common', 'wormy-server']) {
      const source = readFileSync(join(__dirname, '..', 'js', name + '.js'), 'utf8');
      vm.runInContext(source, context, { filename: name + '.js' });
    }
    const client = new context.lobby.LobbyClient();
    client.restoreSession();
    clients.push(client);
    return { client, context };
  }
  return { origin, url, guest, sockets };
}

async function create(client, visibility) {
  const draft = await client.createRoom({
    name: 'Patch <b>1</b>', visibility, description: '{"speed":4}',
  });
  return client.joinRoom({ roomId: draft.id });
}

function wire({ client, context }, timeout = 2800) {
  const raw = new context.LobbyClientConnection(client.current);
  const socket = new context.SocketAdapter(raw);
  const messages = [];
  for (const name of ['control', 'd', 'c', 'load']) {
    socket.on(name, data => messages.push({ name, data }));
  }
  async function next(name, filter = () => true) {
    const end = performance.now() + timeout;
    while (performance.now() < end) {
      const index = messages.findIndex(m => m.name === name && filter(m.data));
      if (index >= 0) return messages.splice(index, 1)[0].data;
      await wait(10);
    }
    assert.fail('Expected ' + name + ' message');
  }
  return { socket, next };
}

test('private invite, live turns, ownership, reconnect and creator departure', async t => {
  const { guest, origin } = await fixture(t);
  assert.deepEqual(await (await fetch(origin + '/health')).json(), { ok: true });
  assert.equal((await fetch(origin + '/arena.html')).status, 404);
  const first = guest(), second = guest();
  const a = await create(first.client, 'private');
  assert.match(a.room.code, /^[A-Z2-9]{8}$/);
  assert.doesNotMatch(a.room.name, /[<>]/);
  assert.equal((await second.client.listRooms()).length, 0);
  await assert.rejects(second.client.joinRoom({ code: 'INVALID' }), /not found/);
  const b = await second.client.joinRoom({ code: a.room.code.toLowerCase() });
  const host = wire(first), peer = wire(second);
  host.socket.emit('load');
  peer.socket.emit('load');
  const initial = await host.next('load');
  assert.equal((await peer.next('load')).st, initial.st);
  assert.equal(a.getPeers().length, 1);
  assert.equal(b.getPeers().length, 1);
  assert.notEqual(a.userId, b.userId);
  assert.ok(Math.abs(a.now() - b.now()) < 150);
  host.socket.emit('start', [0, 'Leaf <X>']);
  const assignment = await host.next('control');
  assert.equal(assignment[0], 0);
  const spawn = await peer.next('d', evt => evt.d.t === 'a');
  assert.equal(spawn.d.uid, a.userId + ':0');
  assert.equal(spawn.d.n, 'Leaf X');
  await wait(150);
  const move = { f: Math.floor((a.now() - initial.st) / initial.i), d: { t: 'm', p: 0, d: 1 } };
  host.socket.emit('i', move);
  const event = await peer.next('d', evt => evt.d.t === 'm');
  assert.equal(event.f, move.f);
  assert.equal(event.d.d, 1);

  // Invalid inputs can neither add fake food nor take someone else's worm.
  peer.socket.emit('start', [1000000, 'impossible']);
  peer.socket.emit('d', { t: 'f', ft: 4, fx: 1, fy: 1 });
  peer.socket.emit('i', { f: 0, d: { t: 'p', p: 0, f: 1 } });
  peer.socket.emit('reclaim', [[0, 0, 'other']]);
  peer.socket.emit('start', [0, 'Fern']);
  const assigned = await peer.next('control');
  assert.equal(assigned[0], 1);
  assert.equal(assigned[1], 0);
  const saved = b.userId;
  const reconnected = new Promise(resolve => b.onConnectionChange(event => {
    if (event.status === 'connected') resolve();
  }));
  second.client.socket.terminate();
  await reconnected;
  assert.equal(b.userId, saved);
  peer.socket.emit('reclaim', [[0, 1, 'Fern']]);
  assert.equal((await peer.next('control'))[0], 1);
  await a.leave();
  peer.socket.emit('load');
  assert.ok((await peer.next('load', d => d.f > initial.f)).f > initial.f);
  assert.equal(b.getPeers().length, 0);
});

test('only public rooms are listed, empty rooms close, origin is checked', async t => {
  const { guest, url } = await fixture(t);
  const creator = guest(), friend = guest();
  const room = await create(creator.client, 'public');
  const rooms = await friend.client.listRooms();
  assert.equal(rooms.length, 1);
  assert.equal(rooms[0].id, room.room.code);
  const joined = await friend.client.joinRoom({ roomId: rooms[0].id });
  await joined.leave();
  await room.leave();
  assert.equal((await friend.client.listRooms()).length, 0);
  const other = new WebSocket(url, { origin: 'https://example.invalid' });
  const [error] = await once(other, 'error');
  assert.match(error.message, /403/);
});

test('offline room supports all three keyboard slots without opening a socket', async t => {
  const { guest, sockets } = await fixture(t);
  const { client, context } = guest(true);
  const room = await create(client, 'private');
  assert.equal(room.isBroadcaster, true);
  assert.equal(room.room.code, '');
  const transport = new context.LobbyServerTransport(room);
  const simulation = new context.wormy.Server(transport, room.room.name, 0.4, { clockNow: room.now });
  t.after(() => simulation.close());
  const socket = new context.SocketAdapter(transport.createLocalConnection('local', 'Guest'));
  const controlled = [];
  socket.on('control', data => controlled.push(data[1]));
  for (let i = 0; i < 3; i++) socket.emit('start', [i, 'Player ' + i]);
  await wait(25);
  assert.deepEqual(controlled, [0, 1, 2]);
  assert.equal(sockets.length, 0);
});

test('traffic limits reject oversized and rapid input without stopping other rooms', async t => {
  const { guest, url, origin } = await fixture(t);
  const creator = guest();
  const room = await create(creator.client, 'public');
  for (const expected of [1009, 1008]) {
    const socket = new WebSocket(url, { origin });
    await once(socket, 'open');
    const closed = once(socket, 'close');
    if (expected === 1009) socket.send('x'.repeat(4096));
    else for (let i = 0; i < 110; i++) socket.send('{}');
    const [code] = await closed;
    assert.equal(code, expected);
  }
  const visitor = guest();
  const joined = await visitor.client.joinRoom({ code: room.room.code });
  assert.equal(joined.getPeers().length, 1);
});
