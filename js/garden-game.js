// Solo garden simulation. No wall clock, DOM, or renderer state enters a run.
(function () {
  'use strict';

  const DX = [0, 1, 0, -1],
    DY = [-1, 0, 1, 0];
  const HZ = 60,
    STEP = 1 / HZ;
  const FRUIT = ['apple', 'berry', 'pear'];
  const POINTS = { apple: 25, berry: 30, pear: 35, gold: 100 };
  const SPECIAL = { gold: 12, shield: 18, magnet: 18 };
  const distance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

  function randomSource(seed) {
    let state = seed >>> 0;
    return (n) => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return Math.floor((n * state) / 4294967296);
    };
  }

  function mission(level) {
    const tier = Math.floor((level - 1) / 10);
    return [
      ['fruit', 'Eat fruit', 6 + tier * 2],
      ['apple', 'Eat apples', 4 + tier],
      ['score', 'Reach score', 600 + tier * 150],
      ['combo', 'Best combo', Math.min(5, 3 + tier)],
      ['warp', 'Use portals', 2 + Math.floor(tier / 2)],
      ['berry', 'Eat berries', 5 + tier],
      ['gold', 'Eat gold fruit', 2 + Math.floor(tier / 3)],
      ['pear', 'Eat pears', 5 + tier],
      ['fruit', 'Eat fruit', 10 + tier * 2],
      ['score', 'Reach score', 1400 + tier * 250],
    ][(level - 1) % 10];
  }

  // Keep every floor tile reachable and avoid one-way pockets. This also
  // guarantees that food and portal destinations have at least two exits.
  function openLayout(w, h, rocks) {
    const queue = [0],
      seen = new Set(queue);
    for (let i = 0; i < queue.length; i++) {
      const cell = queue[i],
        x = cell % w;
      let exits = 0;
      for (let d = 0; d < 4; d++) {
        const next = cell + DX[d] + DY[d] * w;
        if (next < 0 || next >= w * h || x + DX[d] < 0 || x + DX[d] >= w || rocks.has(next)) continue;
        exits++;
        if (!seen.has(next)) {
          seen.add(next);
          queue.push(next);
        }
      }
      if (exits < 2) return false;
    }
    return queue.length + rocks.size === w * h;
  }

  // Six families of hand-shaped obstacles: islands, trellises, elbows,
  // shelves, staircases and scattered boulders. Rotate and reflect them on
  // the seeded grid while preserving a runway around the starting worm.
  function garden(w, h, spawn, density, pattern, rand) {
    const rocks = new Set(),
      budget = Math.round(w * h * density);
    const transpose = rand(2),
      mirror = rand(3);
    for (let attempt = 0; attempt < 160 && rocks.size < budget; attempt++) {
      const shape = attempt < 80 ? pattern : 5;
      const ox = 2 + rand(w - 4),
        oy = 2 + rand(h - 4);
      const length = [3, 6, 4, 7, 5, 2][shape] + rand(3) - 1;
      const group = [];
      const add = (a, b) => {
        const x = ox + (transpose ? b : a),
          y = oy + (transpose ? a : b);
        if (x >= w - 2 || y >= h - 2) return;
        group.push({ x, y });
        if (mirror) group.push({ x: w - 1 - x, y: mirror === 1 ? y : h - 1 - y });
      };
      for (let i = 0; i < length; i++) {
        add(i, shape === 4 ? Math.floor(i / 2) : 0);
        if (shape === 0 || (shape === 3 && i % 3 === 0)) add(i, 1);
        if (shape === 2) add(0, i);
      }
      if (group.some((p) => spawn(p))) continue;
      const fresh = group.map((p) => p.x + p.y * w).filter((k) => !rocks.has(k));
      if (!fresh.length) continue;
      for (const k of fresh) rocks.add(k);
      if (!openLayout(w, h, rocks)) for (const k of fresh) rocks.delete(k);
    }
    return rocks;
  }

  function worm(x, y, dir, length) {
    const body = Array.from({ length }, (_, i) => ({ x: x - DX[dir] * i, y: y - DY[dir] * i }));
    return { body, prev: body, dir, growth: 0, alpha: 1 };
  }

  function advance(snake, head, maxLength) {
    snake.prev = snake.body;
    snake.body = [head, ...snake.body];
    if (snake.growth === 0 || snake.body.length > maxLength) snake.body.pop();
    if (snake.growth > 0) snake.growth--;
  }

  class GardenGame {
    constructor({ mode = 'tour', level = 1, seed = 1, cols = 32, rows = 19 } = {}) {
      this.w = Math.max(16, cols | 0);
      this.h = Math.max(15, rows | 0);
      this.mode = mode;
      this.level = Math.max(1, Math.min(60, level | 0));
      this.seed = seed | 0;
      this.score = this.eaten = this.elapsed = this._steps = this._pending = 0;
      this.lives = mode === 'zen' ? Infinity : mode === 'endless' ? 1 : 3;
      this.timeLeft = mode === 'daily' ? 120 : Infinity;
      this.events = [];
      this._map();
    }

    static goalFor(level) {
      const [, label, target] = mission(level);
      return { label, target, value: 0 };
    }

    _key(p) {
      return p.x + p.y * this.w;
    }
    _inside(p) {
      return p.x >= 0 && p.y >= 0 && p.x < this.w && p.y < this.h;
    }
    _runway(p) {
      const dx = p.x - this._start.x,
        dy = Math.abs(p.y - this._start.y);
      return (dx <= 5 && dx >= -9 && dy <= 1) || (Math.abs(dx) <= 1 && dy <= 5);
    }

    _map() {
      const { w, h, level, mode } = this;
      const rand = (this._rand = randomSource(this.seed ^ Math.imul(level, 0x9e3779b1)));
      const stage = (level - 1) % 10;
      const difficulty =
        mode === 'zen'
          ? 0
          : mode === 'daily'
            ? 22
            : mode === 'endless'
              ? Math.min(60, level * 5)
              : level;
      this.speed = mode === 'zen' ? 4 : 4.8 + difficulty * 0.043;
      this._botCount = difficulty < 3 ? 0 : difficulty < 15 ? 1 : difficulty < 36 ? 2 : 3;
      this.goal =
        mode === 'tour'
          ? GardenGame.goalFor(level)
          : mode === 'endless'
            ? { label: 'Eat fruit', value: 0, target: 12 }
            : null;
      this._objective = mode === 'tour' ? mission(level)[0] : 'fruit';
      this._start = { x: Math.max(9, Math.floor(w * 0.4)), y: Math.floor(h / 2) };
      const density = mode === 'zen' ? 0.025 : 0.035 + difficulty * 0.0018 + stage * 0.002;
      const pattern = mode === 'tour' ? (stage + Math.floor((level - 1) / 10)) % 6 : rand(6);
      this._rocks = garden(w, h, (p) => this._runway(p), density, pattern, rand);
      this.walls = Array.from(this._rocks, (k) => ({ x: k % w, y: Math.floor(k / w) }));
      this.portals = [];
      if (
        level % 5 === 0 ||
        mode === 'daily' ||
        (mode === 'endless' && level % 2 === 0) ||
        (level > 10 && stage % 4 === 2)
      ) {
        this._placePortals();
      }
      this.food = [];
      this._specialDelay = { gold: 0, magnet: 0, shield: 0 };
      this._respawn();
      this.food.push({ x: this._start.x + 3, y: this._start.y, type: 'apple', ttl: Infinity });
      this._refill(true);
    }

    _placePortals() {
      // Pick two distant, open landing pads off the spawn runway.
      const pads = [];
      for (let x = 1; x < this.w - 1; x++) {
        for (let y = 1; y < this.h - 1; y++) {
          const p = { x, y };
          if (
            !this._runway(p) &&
            !this._rocks.has(this._key(p)) &&
            DX.every((dx, i) => !this._rocks.has(this._key(p) + dx + DY[i] * this.w))
          )
            pads.push(p);
        }
      }
      const a = pads[this._rand(pads.length)];
      const far = pads.filter((p) => distance(a, p) >= (this.w + this.h) / 3);
      this.portals = [a, far[this._rand(far.length)]];
    }

    _respawn() {
      const { x, y } = this._start;
      this.player = worm(x, y, 1, 9);
      this.alpha = 1;
      this.grace = this.elapsed > 0 ? 1.2 : 0;
      this.combo = 1;
      this.comboTime = this.magnet = 0;
      this.energy = 100;
      this.shield = this.boosting = this.boost = this._tired = false;
      this._turns = [];
      this.food = this.food.filter((f) => {
        if (!this.player.body.some((p) => distance(f, p) === 0)) return true;
        // A timed item covered by the respawn must still return, especially
        // the gold fruit required to finish a hunt.
        if (SPECIAL[f.type]) this._specialDelay[f.type] = 0;
        return false;
      });
      this.bots = [];
      this._botDelay = Array(this._botCount).fill(0);
      for (let i = 0; i < this._botCount; i++) this._spawnBot(i);
      this.status = this.elapsed > 0 && this.mode === 'daily' ? 'playing' : 'ready';
    }

    start() {
      if (this.status === 'ready') this.status = 'playing';
    }

    turn(dir) {
      if (
        !Number.isInteger(dir) ||
        dir < 0 ||
        dir > 3 ||
        (this.status !== 'ready' && this.status !== 'playing')
      )
        return false;
      const queue = this._turns;
      const last = queue.length ? queue[queue.length - 1] : this.player.dir;
      if (queue.length >= 3 || (last + 2) % 4 === dir) return false;
      this.start();
      if (last !== dir) queue.push(dir);
      return true;
    }

    tick(seconds) {
      if (!Number.isFinite(seconds) || seconds <= 0 || this.status !== 'playing') return;
      this._pending += seconds * HZ;
      while (this.status === 'playing' && this._pending >= 1 - 1e-8) {
        this._pending--;
        this._step();
      }
      if (this.status !== 'playing') this._pending = 0;
    }

    _step() {
      this.elapsed = ++this._steps / HZ;
      if (this.mode === 'daily') {
        this.timeLeft = 120 - this.elapsed;
        if (this.timeLeft <= 0) return this._finish('done');
      }
      this.grace = Math.max(0, this.grace - STEP);
      this.magnet = Math.max(0, this.magnet - STEP);
      this.comboTime = Math.max(0, this.comboTime - STEP);
      if (!this.comboTime) this.combo = 1;
      this.boosting = this.boost && !this._tired;
      this.energy = Math.min(100, Math.max(0, this.energy + STEP * (this.boosting ? -32 : 18)));
      if (this.energy === 0) this._tired = true;
      if (this.energy >= 25) this._tired = false;

      for (const f of this.food) f.ttl -= STEP;
      for (const type of Object.keys(SPECIAL)) this._specialDelay[type] -= STEP;
      if (this.food.some((f) => f.ttl <= 0)) {
        for (const f of this.food) if (f.ttl <= 0) this._specialDelay[f.type] = 2;
        this.food = this.food.filter((f) => f.ttl > 0);
      }
      if (Object.keys(SPECIAL).some((type) => this._specialDelay[type] <= 0)) this._refill();

      this.alpha += this.speed * (this.boosting ? 1.7 : 1) * STEP;
      if (this.alpha >= 1) {
        this.alpha -= 1;
        this._move();
        if (this.status !== 'playing') return;
      }
      this.player.alpha = this.alpha;
      for (let id = 0; id < this._botCount; id++) {
        const bot = this.bots.find((b) => b.id === id);
        if (!bot) {
          this._botDelay[id] -= STEP;
          if (this._botDelay[id] <= 0) this._spawnBot(id);
        } else {
          bot.alpha += this.speed * (0.72 + id * 0.07) * STEP;
          if (bot.alpha >= 1) {
            bot.alpha -= 1;
            this._moveBot(bot);
          }
        }
      }
    }

    _occupied(moving) {
      const taken = new Set(this._rocks);
      for (const snake of [this.player, ...this.bots]) {
        // The moving tail vacates its square unless a growth tick is due.
        const limit = snake.body.length - (moving === snake && !snake.growth ? 1 : 0);
        for (let i = 0; i < limit; i++) taken.add(this._key(snake.body[i]));
      }
      return taken;
    }

    _move() {
      const snake = this.player;
      let dir = this._turns.length ? this._turns.shift() : snake.dir;
      const origin = snake.body[0];
      let next = { x: origin.x + DX[dir], y: origin.y + DY[dir] };
      if (this.mode === 'zen') {
        next.x = (next.x + this.w) % this.w;
        next.y = (next.y + this.h) % this.h;
      }
      const taken = this._occupied(snake);
      const gate = this.portals.findIndex((p) => distance(p, next) === 0);
      const exit = gate < 0 ? next : this.portals[1 - gate];
      if (!this._inside(next) || taken.has(this._key(next)) || taken.has(this._key(exit))) {
        if (this.mode !== 'zen' && !this.shield && !this.grace) return this._crash();
        if (this.mode !== 'zen' && !this.grace) {
          this.shield = false;
          this.grace = 0.7;
          this.events.push({ type: 'shield', ...origin });
        }
        this._turns.length = 0;
        const turn = this._steer(snake, taken);
        if (!turn) {
          this._respawn();
          this.start();
          this._refill();
          return;
        }
        next = turn.head;
        dir = turn.dir;
      } else if (gate >= 0) {
        next = exit;
        this.events.push({ type: 'warp', ...exit, from: this.portals[gate] });
        this._credit('warp');
      }
      snake.dir = dir;
      advance(snake, next, Math.min(160, Math.floor((this.w * this.h) / 4)));
      const hit = this.food.findIndex((f) => distance(next, f) === 0);
      if (hit >= 0) this._eat(this.food.splice(hit, 1)[0]);
      // Activate a newly picked-up magnet immediately, regardless of the
      // order in which the fruit happened to spawn.
      if (this.magnet) {
        for (let i = this.food.length - 1; i >= 0; i--) {
          const f = this.food[i];
          if (POINTS[f.type] && distance(next, f) <= 2) {
            this.food.splice(i, 1);
            this._eat(f);
          }
        }
      }
      if (this.goal && this.goal.value >= this.goal.target) {
        if (this.mode === 'tour') return this._finish('won');
        this.level++;
        this.events.push({ type: 'level', ...next });
        this._map();
      } else {
        this._refill();
      }
    }

    _eat(f) {
      const { type, x, y } = f;
      let points = 0;
      if (type === 'shield') this.shield = true;
      else if (type === 'magnet') this.magnet = 8;
      else {
        this.combo = this.comboTime > 0 ? Math.min(5, this.combo + 1) : 1;
        this.comboTime = 4;
        points = POINTS[type] * this.combo;
        this.score += points;
        this.eaten++;
        this.player.growth += type === 'gold' ? 3 : 1;
        this._credit('fruit');
        this._credit(type);
        this._credit('score', points);
        this._credit('combo', this.combo);
      }
      if (SPECIAL[type]) this._specialDelay[type] = type === 'gold' ? 2 : 10;
      this.events.push({ type: 'eat', fruit: type, x, y, points, combo: this.combo });
    }

    _credit(kind, amount = 1) {
      if (!this.goal || this._objective !== kind) return;
      const value = kind === 'combo' ? Math.max(amount, this.goal.value) : this.goal.value + amount;
      this.goal.value = Math.min(this.goal.target, value);
    }

    _finish(status) {
      this.status = status;
      this.player.alpha = this.alpha = 1;
      this.boosting = false;
      this.events.push({ type: status === 'won' ? 'win' : status, ...this.player.body[0] });
    }

    _crash() {
      this.events.push({ type: 'crash', ...this.player.body[0] });
      if (--this.lives <= 0) return this._finish('lost');
      this._respawn();
      this._refill();
    }

    _refill(initial = false) {
      const desired = Math.max(3, Math.round((this.w * this.h) / 108));
      const missing = [];
      for (const type of FRUIT) {
        const count = this.food.filter((f) => f.type === type).length;
        for (let i = count; i < desired; i++) missing.push(type);
      }
      for (const type of Object.keys(SPECIAL)) {
        if (this._specialDelay[type] <= 0 && !this.food.some((f) => f.type === type)) missing.push(type);
      }
      if (!missing.length) return;
      const taken = this._occupied();
      for (const p of [...this.food, ...this.portals]) taken.add(this._key(p));
      const free = [];
      for (let k = 0; k < this.w * this.h; k++) {
        const p = { x: k % this.w, y: Math.floor(k / this.w) };
        if (!taken.has(k) && distance(p, this.player.body[0]) > 2) free.push(p);
      }
      for (const type of missing) {
        if (!free.length) break;
        const [p] = free.splice(this._rand(free.length), 1);
        this.food.push({ ...p, type, ttl: SPECIAL[type] || Infinity });
        if (SPECIAL[type]) {
          this._specialDelay[type] = Infinity;
          if (!initial) this.events.push({ type: 'spawn', fruit: type, ...p });
        }
      }
    }

    _spawnBot(id) {
      const taken = this._occupied();
      for (const p of [...this.food, ...this.portals]) taken.add(this._key(p));
      for (let attempt = 0; attempt < 100; attempt++) {
        const dir = this._rand(4);
        const x = this._rand(this.w),
          y = this._rand(this.h);
        const bot = worm(x, y, dir, 5);
        const lane = [...bot.body, { x: x + DX[dir], y: y + DY[dir] }];
        if (
          lane.some(
            (p) =>
              !this._inside(p) ||
              this._runway(p) ||
              taken.has(this._key(p)) ||
              distance(p, this.player.body[0]) < 6,
          )
        )
          continue;
        bot.id = id;
        this.bots.push(bot);
        return;
      }
      this._botDelay[id] = 0.5;
    }

    // Score each legal turn by reachable food and breathing room, rather than
    // chasing a nearby fruit through a wall or into a sealed corridor.
    _steer(snake, taken) {
      for (const p of this.portals) taken.add(this._key(p));
      const fruit = new Set(this.food.filter((f) => FRUIT.includes(f.type)).map((f) => this._key(f)));
      let best = null;
      for (let dir = 0; dir < 4; dir++) {
        if ((dir + 2) % 4 === snake.dir) continue;
        const head = { x: snake.body[0].x + DX[dir], y: snake.body[0].y + DY[dir] };
        if (!this._inside(head) || taken.has(this._key(head))) continue;
        const queue = [{ ...head, depth: 0 }],
          seen = new Set([this._key(head)]);
        let nearest = 14;
        for (let i = 0; i < queue.length && i < 64; i++) {
          const p = queue[i];
          if (fruit.has(this._key(p))) nearest = Math.min(nearest, p.depth);
          for (let d = 0; d < 4; d++) {
            const next = { x: p.x + DX[d], y: p.y + DY[d], depth: p.depth + 1 };
            const k = this._key(next);
            if (!this._inside(next) || seen.has(k) || taken.has(k)) continue;
            seen.add(k);
            queue.push(next);
          }
        }
        let cost = nearest + Math.max(0, snake.body.length + 3 - seen.size) * 2;
        if (snake !== this.player && distance(head, this.player.body[0]) <= 2) cost += 10;
        cost += this._rand(140) / 100;
        if (!best || cost < best.cost) best = { cost, head, dir };
      }
      return best;
    }

    _moveBot(bot) {
      const turn = this._steer(bot, this._occupied(bot));
      if (!turn) {
        this.events.push({ type: 'botCrash', ...bot.body[0] });
        this.bots.splice(this.bots.indexOf(bot), 1);
        this._botDelay[bot.id] = 2.5;
        return;
      }
      bot.dir = turn.dir;
      advance(bot, turn.head, 22);
      const i = this.food.findIndex((f) => distance(f, turn.head) === 0);
      if (i >= 0) {
        const [f] = this.food.splice(i, 1);
        if (SPECIAL[f.type]) this._specialDelay[f.type] = 1;
        else bot.growth++;
        this._refill();
      }
    }
  }

  globalThis.GardenGame = GardenGame;
})();
