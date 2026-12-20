'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
require('../js/garden-game.js');
const Game = globalThis.GardenGame;
const frame = 1 / 60;

function edge(game, x = game.w - 1) {
  const p = game.player;
  p.dir = 1;
  p.prev = p.body = Array.from({ length: 9 }, (_, i) => ({ x: x - i, y: 0 }));
  game.alpha = 1;
  game.food = game.food.filter((f) => f.y > 1);
}

function feed(game, ...types) {
  const { x, y } = game.player.body[0];
  game.food = types.map((type, i) => ({ type, x: x + i + 1, y, ttl: Infinity }));
}

test('all 60 stages have connected floor, safe spawns and reachable goals in both orientations', () => {
  for (const [cols, rows] of [
    [32, 19],
    [19, 26],
  ]) {
    const maps = new Set();
    for (let level = 1; level <= 60; level++) {
      const g = new Game({ cols, rows, level, seed: 783 });
      const key = (p) => p.x + p.y * cols;
      const walls = new Set(g.walls.map(key));
      maps.add(JSON.stringify(g.walls));
      const open = new Set([0]);
      for (const cell of open) {
        const x = cell % cols,
          y = Math.floor(cell / cols);
        const adjacent = [
          [x, y - 1],
          [x + 1, y],
          [x, y + 1],
          [x - 1, y],
        ].filter(([a, b]) => a >= 0 && a < cols && b >= 0 && b < rows && !walls.has(a + b * cols));
        assert.ok(adjacent.length >= 2, 'no dead ends');
        for (const [a, b] of adjacent) open.add(a + b * cols);
      }
      assert.equal(open.size + walls.size, cols * rows);
      const pieces = [...g.food, ...g.portals, ...g.player.body, ...g.bots.flatMap((b) => b.body)];
      for (const p of pieces) assert.ok(open.delete(key(p)), 'unique floor square');
      assert.deepEqual(g.goal, Game.goalFor(level));
      if (g.goal.label === 'Use portals') assert.equal(g.portals.length, 2);
      if (g.goal.label === 'Eat gold fruit') assert.ok(g.food.some((f) => f.type === 'gold'));
      assert.equal(g.player.body.length, 9);
      g.start();
      g.tick(0.45);
      assert.equal(g.status, 'playing');
      assert.ok(g.eaten >= 1, 'first apple lies in the opening lane');
    }
    assert.equal(maps.size, 60);
  }
});

test('seed and inputs determine a daily run across different render rates', () => {
  const a = new Game({ mode: 'daily', seed: 20261220 });
  const b = new Game({ mode: 'daily', seed: 20261220 });
  assert.notDeepEqual(a.walls, new Game({ mode: 'daily', seed: 20261221 }).walls);
  const bot = a.bots[0].body;
  a.start();
  b.start();
  for (const dir of [1, 0, 3, 2, 1, 2, 3, 0]) {
    a.turn(dir);
    b.turn(dir);
    a.tick(0.5);
    for (let i = 0; i < 30; i++) b.tick(frame);
  }
  assert.notDeepEqual(bot, a.bots[0].body);
  for (const field of ['player', 'bots', 'food', 'timeLeft', 'events', 'score', 'lives', 'alpha']) {
    assert.deepEqual(a[field], b[field], field);
  }
});

test('start waits for input and a buffered corner cannot reverse into the neck', () => {
  const g = new Game();
  g.tick(20);
  assert.equal(g.elapsed, 0);
  assert.equal(g.turn(3), false);
  assert.equal(g.status, 'ready');
  assert.equal(g.turn(0), true);
  assert.equal(g.turn(2), false);
  assert.equal(g.turn(3), true);
  g.tick(frame);
  assert.equal(g.player.dir, 0);
  g.tick(0.21);
  assert.equal(g.player.dir, 3);
  assert.equal(g.lives, 3);
});

test('fruit chains award points, grow the worm and complete a stage once', () => {
  const g = new Game();
  feed(g, 'apple', 'apple', 'apple');
  g.start();
  g.tick(0.45);
  assert.equal(g.combo, 3);
  assert.equal(g.score, 150);
  assert.equal(g.player.body.length, 11);
  assert.equal(g.goal.value, 3);
  feed(g, 'berry', 'gold', 'pear');
  g.tick(1);
  assert.equal(g.combo, 5);
  assert.equal(g.eaten, 6);
  assert.equal(g.status, 'won');
  const score = g.score;
  g.tick(10);
  assert.equal(score, g.score);
  assert.equal(g.events.filter((e) => e.type === 'win').length, 1);
});

test('paired gates warp to the exit without interpolating a fake chain of body squares', () => {
  const g = new Game({ level: 5 });
  const { x, y } = g.player.body[0];
  g.portals = [
    { x: x + 1, y },
    { x: x + 4, y },
  ];
  g.food = [];
  g.start();
  g.tick(frame);
  assert.deepEqual(g.player.body[0], g.portals[1]);
  assert.deepEqual(g.player.body[1], { x, y });
  assert.equal(g.goal.value, 1);
  assert.equal(g.events[0].type, 'warp');
});

test('shield deflects a crash, magnet collects nearby fruit, boost drains and recharges', () => {
  const g = new Game();
  feed(g, 'shield', 'magnet', 'berry');
  g.food[2].y++;
  g.boost = true;
  g.start();
  g.tick(0.2);
  assert.ok(g.shield && g.magnet > 0 && g.boosting);
  assert.equal(g.eaten, 1);
  const energy = g.energy;
  assert.ok(energy < 100);
  edge(g);
  g.boost = false;
  g.tick(frame);
  assert.equal(g.shield, false);
  assert.ok(g.events.some((e) => e.type === 'shield'));
  assert.equal(g.player.dir, 2);
  assert.equal(g.lives, 3);
  assert.ok(g.energy > energy);
});

test('tour crashes require a new input and cannot remove the required gold permanently', () => {
  const g = new Game({ level: 7 });
  const respawn = g.player.body[4];
  for (let i = 1; i <= 3; i++) {
    edge(g);
    g.grace = 0;
    g.food = [{ ...respawn, type: 'gold', ttl: 10 }];
    g.start();
    g.tick(1);
    assert.equal(g.lives, 3 - i);
    assert.equal(g.status, i < 3 ? 'ready' : 'lost');
    if (i < 3)
      assert.ok(g.food.some((f) => f.type === 'gold' && (f.y !== respawn.y || f.x !== respawn.x)));
  }
  assert.equal(g.events.at(-1).type, 'lost');
});

test('endless carries the score into the next map, while zen wraps safely', () => {
  const g = new Game({ mode: 'endless' });
  g.goal.value = 11;
  feed(g, 'apple');
  g.start();
  g.tick(frame);
  assert.equal(g.level, 2);
  assert.equal(g.status, 'ready');
  assert.equal(g.score, 25);
  assert.equal(g.goal.value, 0);
  const z = new Game({ mode: 'zen' });
  edge(z);
  z.start();
  z.tick(frame);
  assert.deepEqual(z.player.body[0], { x: 0, y: 0 });
  z.tick(60);
  assert.equal(z.status, 'playing');
  assert.equal(z.lives, Infinity);
});

test('daily clock ends at 120 seconds and stays frozen afterwards', () => {
  const g = new Game({ mode: 'daily' });
  // An empty perimeter lets the clock run uninterrupted.
  g.bots = [];
  g._botCount = 0;
  edge(g, 9);
  g.start();
  for (let i = 0; i < 120 * 60; i++) {
    const { x, y } = g.player.body[0];
    const dir = g.player.dir;
    if ([y === 0, x === g.w - 1, y === g.h - 1, x === 0][dir]) g.turn((dir + 1) % 4);
    g.tick(frame);
  }
  assert.equal(g.status, 'done');
  assert.equal(g.timeLeft, 0);
  assert.equal(g.events.at(-1).type, 'done');
  g.tick(1);
  assert.equal(g.elapsed, 120);
});
