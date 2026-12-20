'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

function maps() {
  const ctx = vm.createContext({ window: {} });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/wormy-levels.js'), 'utf8'), ctx);
  return ctx.window.getLevel;
}

test('arena peers agree on generated maps with open lanes and a classic rotation', () => {
  const host = maps(),
    peer = maps(),
    unique = new Set();
  for (let n = 0; n < 48; n++) {
    const grid = host(n);
    const signature = JSON.stringify(grid);
    assert.equal(signature, JSON.stringify(peer(n)));
    assert.equal(grid.length, 50);
    assert.ok(grid.every((row) => row.length === 80));
    if (n % 3 === 1) {
      assert.equal(signature, JSON.stringify(host(n + 24)));
      continue;
    }
    unique.add(signature);
    const cells = grid.flat().map((cell) => cell[1]);
    const open = new Set([81]);
    for (const k of open) {
      for (const delta of [-1, 1, -80, 80]) {
        const next = k + delta;
        if (
          cells[next] === 0 &&
          (Math.abs(delta) === 80 || Math.floor(k / 80) === Math.floor(next / 80))
        )
          open.add(next);
      }
    }
    assert.equal(open.size, cells.filter((x) => !x).length);
  }
  assert.equal(unique.size, 32);
});
