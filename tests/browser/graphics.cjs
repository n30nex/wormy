'use strict';

// Run against the local development server from a machine with WebGL 2.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const root = process.argv[2] || 'http://127.0.0.1:19960/';

async function check() {
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || undefined });
  const errors = [];
  try {
    const p = await browser.newPage({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
    p.on('pageerror', (error) => errors.push(error.message));
    p.on('console', (m) => {
      if (m.type() === 'error' && /THREE|WebGL|[Ss]hader/.test(m.text())) errors.push(m.text());
    });
    const click = (selector) => p.locator(selector).first().click();
    const depth = () =>
      p.waitForFunction(() => {
        const c = document.querySelector('.stage3d');
        return c && c.width > 80 && !c.getContext('webgl2').isContextLost();
      });
    const flat = () => p.waitForSelector('.stage3d', { state: 'detached' });

    await p.goto(root);
    await click('[data-action="worms"]');
    for (let i = 0; i < 6; i++) await click('[data-skin="' + i + '"]');
    await click('[data-action="close"]');
    await click('#play');
    await depth();
    await p.keyboard.press('c');
    await p.waitForSelector('#field.play3d:not(.follow)');
    await p.reload();
    await click('#play');
    await p.waitForSelector('#field.play3d:not(.follow)');
    await click('#camera');
    await p.waitForSelector('#field.play3d.follow');

    // Both views must keep working even if the GPU context disappears mid-session.
    const loss = await p.evaluateHandle(() =>
      document.querySelector('.stage3d').getContext('webgl2').getExtension('WEBGL_lose_context'),
    );
    if (await loss.evaluate((ext) => !!ext)) {
      await loss.evaluate((ext) => ext.loseContext());
      await flat();
      await loss.evaluate((ext) => ext.restoreContext());
      await depth();
    }
    await p.keyboard.press('ArrowRight');
    await p.waitForFunction(() => Number(document.querySelector('#score').textContent) > 0);
    await p.keyboard.press('Escape');
    await click('#panel [data-action="settings"]');
    await click('[data-toggle="depth"]');
    await flat();
    await click('[data-toggle="depth"]');
    await depth();
    await click('[data-toggle="reduced"]');
    assert.equal(await p.locator('#camera').isVisible(), false);
    await p.waitForSelector('#field.play3d:not(.follow)');
    assert.equal(await p.textContent('#score'), '25');
    await p.goto(root + 'arena.html?local');
    await click('#join-arena');
    await depth();
    await p.keyboard.press('r');
    await flat();
    await p.keyboard.press('r');
    await depth();

    await p.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        return kind === 'webgl2' ? null : original.call(this, kind, ...args);
      };
    });
    await p.goto(root);
    await click('#play');
    await p.keyboard.press('ArrowRight');
    await p.waitForFunction(() => Number(document.querySelector('#score').textContent) > 0);
    await flat();
    assert.deepEqual(errors, []);
    console.log(
      '3D, cameras, context recovery, progress, accessibility, retro and Canvas fallback passed',
    );
  } finally {
    await browser.close();
  }
}
check().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
