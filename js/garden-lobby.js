// Small compatibility layer for the classic Wormy client. In a network room
// the relay is the broadcaster. In ?local the browser hosts the entire game.
(function () {
  'use strict';

  var local = new URLSearchParams(window.location.search).has('local');
  var offline = 'Can’t reach the game room. Try again or play on one keyboard.';

  function signal() {
    var callbacks = new Set();
    function on(callback) {
      callbacks.add(callback);
      return function () {
        callbacks.delete(callback);
      };
    }
    on.emit = function () {
      var args = arguments;
      callbacks.forEach(function (callback) {
        callback.apply(null, args);
      });
    };
    return on;
  }

  function LobbyClient() {
    this.session = null;
    this.socket = null;
    this.current = null;
    this.pending = new Map();
    this.sequence = 0;
  }

  LobbyClient.prototype.handleRedirectCallback = function () {
    return null;
  };
  LobbyClient.prototype.restoreSession = function () {
    var suffix = Math.floor(65536 * Math.random())
      .toString(16)
      .padStart(4, '0')
      .toUpperCase();
    this.session = { user: { alias: 'Guest ' + suffix, username: 'guest' } };
    if (local) {
      setTimeout(function () {
        if (window.client && !window.client.activeRoom_) window.client.createGame();
      }, 0);
    }
    return this.session;
  };
  LobbyClient.prototype.logout = function () {
    if (this.socket) this.socket.close();
    this.session = null;
  };
  LobbyClient.prototype.startRedirectAuth = function () {
    window.location.reload();
  };

  LobbyClient.prototype.open = function () {
    var client = this;
    if (client.socket && client.socket.readyState === WebSocket.OPEN) return Promise.resolve();
    if (client.opening) return client.opening;
    var target = new URL('./ws', window.location.href);
    target.protocol = target.protocol === 'https:' ? 'wss:' : 'ws:';
    var ws = (client.socket = new WebSocket(target.href));
    client.opening = new Promise(function (resolve, reject) {
      var timeout = setTimeout(function () {
        ws.close();
      }, 6500);
      ws.onopen = function () {
        clearTimeout(timeout);
        client.opening = null;
        resolve();
      };
      ws.onmessage = function (event) {
        if (client.socket !== ws) return;
        var msg = JSON.parse(event.data);
        if (msg.id && client.pending.has(msg.id)) {
          var call = client.pending.get(msg.id);
          client.pending.delete(msg.id);
          clearTimeout(call.timer);
          if (msg.error) call.reject(new Error(msg.error));
          else call.resolve(msg.data);
        } else if (client.current) {
          if (msg.op === 'presence') client.current.presence(msg);
          else if (msg.t) {
            client.current.mesh.onMessage.emit('relay', 'ordered', {
              __wormy: 's2c',
              raw: event.data,
            });
          }
        }
      };
      ws.onclose = function () {
        clearTimeout(timeout);
        reject(new Error(offline));
        if (client.socket !== ws) return;
        client.opening = client.socket = null;
        client.pending.forEach(function (call) {
          clearTimeout(call.timer);
          call.reject(new Error(offline));
        });
        client.pending.clear();
        if (client.current && client.current.connectionStatus === 'connected') {
          client.current.reconnect();
        }
      };
    });
    return client.opening;
  };

  LobbyClient.prototype.call = async function (message) {
    await this.open();
    var client = this;
    return new Promise(function (resolve, reject) {
      var id = (message.id = ++client.sequence);
      var timer = setTimeout(function () {
        client.pending.delete(id);
        reject(new Error(offline));
        if (client.socket) client.socket.close();
      }, 6000);
      client.pending.set(id, { timer: timer, resolve: resolve, reject: reject });
      client.socket.send(JSON.stringify(message));
    });
  };

  LobbyClient.prototype.listRooms = function () {
    return local ? [] : this.call({ op: 'list' });
  };

  // The client immediately follows createRoom with joinRoom. Use one atomic
  // server request, so rooms are never left waiting for their creator.
  LobbyClient.prototype.createRoom = function (options) {
    this.draft = {
      op: 'create',
      name: options.name,
      visibility: options.visibility,
      speed: JSON.parse(options.description).speed,
    };
    return { id: 'draft' };
  };

  LobbyClient.prototype.joinRoom = async function (options) {
    var request =
      options.roomId === 'draft' && this.draft
        ? this.draft
        : { op: 'join', code: options.code || options.roomId };
    this.draft = null;
    if (local) {
      return (this.current = new Room(this, {
        room: {
          name: 'Shared keyboard',
          code: '',
          description: JSON.stringify({
            speed: request.speed === undefined ? 4 : request.speed,
          }),
        },
        userId: 'local',
        time: 0,
      }));
    }
    request.alias = this.session.user.alias;
    var data = await this.call(request);
    return (this.current = new Room(this, data));
  };

  function Room(client, data) {
    var self = this;
    var peers = (data.peers || []).filter(function (p) {
      return p.userId !== data.userId;
    });
    var speed = JSON.parse(data.room.description).speed / 10;
    var offset = data.time - performance.now();
    var last = data.time;
    var latency = null;
    var timer,
      retry,
      attempts = 0;

    this.room = data.room;
    this.clientId = this.userId = data.userId;
    this.isBroadcaster = local;
    this.broadcasterClientId = local ? this.clientId : 'relay';
    this.epoch = 1;
    this.connectionStatus = 'connected';
    this.onConnectionChange = signal();
    this.onBroadcasterChange = signal();
    this.onPeerPingUpdate = signal();
    this.getPeers = function () {
      return peers;
    };
    this.getPairPing = function (id) {
      return id === self.userId ? latency : null;
    };
    this.waitForBroadcaster = function () {
      return Promise.resolve();
    };
    this.now = function () {
      last = Math.max(last, performance.now() + offset);
      return last;
    };

    this.description = {
      on: signal(),
      set: async function (text) {
        if (!local) return;
        self.room.description = text;
        self.description.on.emit();
      },
    };
    this.defineState = function () {
      return {
        config: {
          speed: {
            get: function () {
              return speed;
            },
          },
        },
        ordered: {
          config: {
            set: async function (config) {
              if (local) speed = config.speed;
            },
          },
        },
      };
    };
    this.mesh = {
      onMessage: signal(),
      onPeerReady: signal(),
      onPeerLeft: signal(),
      getReadyPeerIds: function () {
        return [];
      },
      sendTo: function (id, channel, packet) {
        var socket = client.socket;
        if (
          id === 'relay' &&
          socket &&
          socket.readyState === WebSocket.OPEN &&
          self.connectionStatus === 'connected' &&
          client.current === self
        ) {
          socket.send(packet.raw);
        }
      },
    };
    this.presence = function (update) {
      var old = peers;
      peers = update.peers.filter(function (p) {
        return p.userId !== self.userId;
      });
      self.room = update.room;
      self.description.on.emit();
      if (peers.length < old.length) self.mesh.onPeerLeft.emit();
      else self.mesh.onPeerReady.emit();
    };

    async function syncClock() {
      if (self.connectionStatus !== 'connected' || client.current !== self) return;
      var start = performance.now();
      try {
        var serverTime = await client.call({ op: 'time' });
        var end = performance.now();
        var rtt = end - start;
        if (rtt < 1500) {
          var sample = serverTime - (end + start) / 2;
          offset += (sample - offset) * (latency === null || rtt <= latency ? 1 : 0.2);
          latency = Math.round(rtt);
          self.onPeerPingUpdate.emit();
        }
      } catch (_) {
        // The socket close handler starts reconnection.
      }
    }
    function status(value) {
      self.connectionStatus = value;
      self.onConnectionChange.emit({ status: value, attempt: attempts });
    }
    this.reconnect = function () {
      if (local || client.current !== self || self.connectionStatus === 'reconnecting') return;
      attempts = 0;
      function attempt() {
        if (client.current !== self) return;
        attempts++;
        status('reconnecting');
        retry = setTimeout(
          async function () {
            try {
              var fresh = await client.call({
                op: 'join',
                code: self.room.code,
                ticket: data.ticket,
                alias: client.session.user.alias,
              });
              if (client.current !== self) return;
              if (fresh.userId !== self.userId) {
                // Our old reconnect ticket expired. Drop stale keyboard
                // ownership before the client requests the fresh snapshot.
                for (var i = 0; i < 3; i++) {
                  self.mesh.onMessage.emit('relay', 'ordered', {
                    __wormy: 's2c',
                    raw: JSON.stringify({ t: 'control', d: [-1, i] }),
                  });
                }
              }
              self.clientId = self.userId = fresh.userId;
              data = fresh;
              offset = fresh.time - performance.now();
              latency = null;
              status('connected');
              syncClock();
            } catch (_) {
              if (attempts < 5) attempt();
              else status('disconnected');
            }
          },
          Math.min(3000, 300 * Math.pow(2, attempts - 1)),
        );
      }
      attempt();
    };
    this.leave = async function () {
      clearTimeout(retry);
      clearInterval(timer);
      if (client.current !== self) return;
      client.current = null;
      if (client.socket && client.socket.readyState === WebSocket.OPEN) {
        await client.call({ op: 'leave' });
      } else if (client.socket) {
        client.socket.close();
      }
    };
    if (!local) {
      timer = setInterval(syncClock, 5000);
      setTimeout(syncClock, 0);
    }
  }

  window.lobby = { LobbyClient: LobbyClient };
})();
