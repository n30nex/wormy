// All positions in the simulation are cells. Interpolate only at paint time.
(function () {
  'use strict';
  const TAU = 2 * Math.PI;
  const items = ['apple', 'berry', 'pear', 'gold', 'shield', 'magnet'];
  const shades = ['#ff6c45', '#ff4d97', '#ffc742', '#ffe053', '#4ef1ff', '#f998ca'];
  const biomes = [
    ['Glow Grove', '#154e44', '#062c32', '#aeff8d'],
    ['Blossom Brook', '#704254', '#321e3b', '#ffc5ac'],
    ['Crystal Caves', '#135175', '#102142', '#73e8ff'],
    ['Paradise Cay', '#096568', '#073744', '#72ffce'],
    ['Maple Hollow', '#77482b', '#371f26', '#ffb769'],
    ['Starfall Vale', '#553570', '#1c1c42', '#e7a7ff'],
  ];
  function image(name) {
    const img = new Image();
    img.src = 'gfx/' + name + '.webp';
    return img;
  }
  const terrain = image('rocks'),
    fruit = image('fruit');

  function stamp(ctx, img, i, x, y, size) {
    if (!img.naturalWidth) return;
    const w = img.naturalWidth / 3;
    ctx.drawImage(img, (i % 3) * w, Math.floor(i / 3) * w, w, w, x - size / 2, y - size / 2, size, size);
  }

  function disc(ctx, x, y, r, col) {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }

  // Radial lights, including the soft contact shadows, are small reusable textures.
  const lights = new Map();
  function light(ctx, x, y, r, color) {
    if (!lights.has(color)) {
      const tile = document.createElement('canvas');
      tile.width = tile.height = 96;
      const c = tile.getContext('2d');
      const g = c.createRadialGradient(48, 48, 0, 48, 48, 48);
      g.addColorStop(0, color);
      g.addColorStop(0.44, color + '70');
      g.addColorStop(1, color + '00');
      c.fillStyle = g;
      c.fillRect(0, 0, 96, 96);
      lights.set(color, tile);
    }
    ctx.drawImage(lights.get(color), x - r, y - r, 2 * r, 2 * r);
  }

  function floor(ctx, game, world, s, grid) {
    const w = ctx.canvas.width,
      h = ctx.canvas.height;
    const [, center, edge, accent] = biomes[world];
    const ramp = ctx.createRadialGradient(
      w * 0.52,
      h * 0.38,
      0,
      w * 0.5,
      h * 0.5,
      Math.hypot(w, h) * 0.57,
    );
    ramp.addColorStop(0, center);
    ramp.addColorStop(1, edge);
    ctx.fillStyle = ramp;
    ctx.fillRect(0, 0, w, h);
    let seed = 530 + world;
    function rand() {
      seed = Math.imul(16807, seed) >>> 0;
      return seed / 4294967296;
    }
    for (let i = 0; i < 32; i++) {
      ctx.globalAlpha = rand() * 0.075;
      light(ctx, rand() * w, rand() * h, (1 + rand() * 6) * s, i % 2 ? accent : '#001427');
    }
    ctx.globalAlpha = 1;
    for (let j = 0; j < game.h; j++) {
      for (let i = 0; i < game.w; i++) {
        const x = i * s,
          y = j * s;
        if ((i + j) % 2) {
          ctx.fillStyle = grid ? '#ccffef0d' : '#d4fff904';
          ctx.fillRect(x, y, s, s);
        }
        if (grid) {
          ctx.fillStyle = '#ffffff0f';
          ctx.fillRect(x, y, s, 1);
          ctx.fillRect(x, y, 1, s);
        }
        if (rand() < 0.2) {
          const u = x + s * 0.5,
            v = y + s * 0.5;
          for (let k = -1; k < 2; k++) {
            ctx.beginPath();
            ctx.ellipse(u + k * 0.08 * s, v, s * 0.045, s * (k === 0 ? 0.15 : 0.1), k * 0.8, 0, TAU);
            ctx.fillStyle = accent + '15';
            ctx.fill();
          }
        } else if (rand() < 0.3) disc(ctx, x + s * rand(), y + s * rand(), s * 0.023, accent + '34');
      }
    }
    // Pool of shadow at the foot of each rock.
    ctx.shadowBlur = s * 0.17;
    ctx.shadowOffsetY = s * 0.11;
    ctx.shadowColor = '#001420cb';
    for (const { x, y } of game.walls) {
      if (terrain.naturalWidth) stamp(ctx, terrain, world, (x + 0.5) * s, (y + 0.46) * s, s * 1.21);
      else disc(ctx, (x + 0.5) * s, (y + 0.5) * s, s * 0.47, accent);
    }
    ctx.shadowColor = 'transparent';
  }

  function portal(ctx, x, y, s, t) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(t * 2);
    light(ctx, 0, 0, s * 1.58, '#ce73ff');
    disc(ctx, 0, 0, s * 0.48, '#31165c');
    for (let i = 0; i < 8; i++) {
      ctx.rotate(TAU / 8);
      ctx.beginPath();
      ctx.arc(-s * 0.13, 0, s * (0.3 + 0.04 * Math.cos(t * 4)), 0, 1.6);
      ctx.strokeStyle = i % 2 ? '#fe9dff' : '#a39aff';
      ctx.lineWidth = s * 0.07;
      ctx.stroke();
      disc(ctx, s * 0.56, 0, s * 0.04, '#ffecff');
    }
    ctx.restore();
  }

  function segments(snake, s, a, offset = 0.5) {
    return snake.body.map((p, i) => {
      const from = snake.prev[i] || p;
      const k = Math.abs(from.x - p.x) + Math.abs(from.y - p.y) > 1 ? 1 : a;
      return {
        x: (from.x + offset + (p.x - from.x) * k) * s,
        y: (from.y + offset + (p.y - from.y) * k) * s,
      };
    });
  }

  class Scene {
    constructor(canvas) {
      this.ctx = canvas.getContext('2d');
      this.baked = document.createElement('canvas');
      this.particles = [];
      this.hurt = this.eat = 0;
    }

    burst(event, reduced) {
      const { x, y, type, fruit, points } = event;
      if (type === 'crash') this.hurt = 1;
      if (type === 'eat') this.eat = 1;
      if (reduced) return;
      const color = shades[items.indexOf(fruit)] || (type === 'warp' ? '#fdacff' : '#fff7b0');
      const count = type === 'win' ? 70 : type === 'spawn' ? 6 : 16;
      for (let i = 0; i < count; i++) {
        const angle = i * 2.4,
          speed = (1 + Math.random() * 3) * (count > 20 ? 3 : 1);
        this.particles.push({
          x: x + 0.5,
          y: y + 0.5,
          dx: Math.cos(angle) * speed,
          dy: Math.sin(angle) * speed - 1,
          age: 0,
          duration: 0.36 + Math.random() * 0.4,
          color: i % 2 ? color : '#fff4ba',
        });
      }
      if (type === 'eat' || type === 'shield') {
        const text = points
          ? '+' + points
          : type === 'shield'
            ? 'Saved!'
            : fruit === 'magnet'
              ? 'Magnet!'
              : 'Shield!';
        this.particles.push({
          x: x + 0.5,
          y: Math.max(y, 2),
          dx: 0,
          dy: -1.6,
          age: 0,
          duration: 0.84,
          color: '#fff9cb',
          text,
        });
      }
    }

    paint(game, world, options, time, dt) {
      const ctx = this.ctx,
        { width: w, height: h } = ctx.canvas,
        s = w / game.w;
      const t = options.reduced ? 0 : time;
      const key = [world, game.level, w, h, options.grid, terrain.naturalWidth].join('/');
      if (this.key !== key || this.game !== game) {
        this.baked.width = w;
        this.baked.height = h;
        floor(this.baked.getContext('2d'), game, world, s, options.grid);
        this.key = key;
        this.game = game;
      }
      ctx.save();
      ctx.drawImage(this.baked, 0, 0);
      // Sparse ambient motes use a different wind and tint in each garden.
      const tint = biomes[world][3];
      for (let i = 1; i <= 26; i++) {
        const phase = t * (0.32 + (i % 3) * 0.16) + i;
        const x = ((i * 0.618) % 1) * w + Math.sin(phase) * s;
        const y = ((((i * 0.371 + t * (world === 4 ? 0.018 : -0.011)) % 1) + 1) % 1) * h;
        ctx.globalAlpha = 0.26 + 0.2 * Math.sin(phase * 2);
        light(ctx, x, y, s * 0.34, tint);
        ctx.fillStyle = tint;
        ctx.beginPath();
        const petal = world === 1 || world === 4;
        ctx.ellipse(x, y, s * (petal ? 0.095 : 0.04), s * 0.045, phase, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (!options.reduced && this.hurt > 0.3) ctx.translate(Math.sin(t * 93) * this.hurt * 0.11 * s, 0);
      for (const p of game.portals) portal(ctx, (p.x + 0.5) * s, (p.y + 0.5) * s, s, t);
      for (const p of game.food) {
        const i = items.indexOf(p.type),
          x = (p.x + 0.5) * s,
          y = (p.y + 0.5) * s;
        const pulse = Math.sin(t * 3 + p.x * 3 + p.y);
        const alpha = p.ttl < 2 && Math.sin(t * 14) > 0 ? 0.55 : 1;
        const scale = (i >= 3 ? 1.29 : 1.06) + pulse * 0.055;
        ctx.globalAlpha = 0.45;
        light(ctx, x, y + s * 0.26, s * 0.59, '#00121b');
        ctx.globalAlpha = i >= 3 ? 0.61 : 0.23;
        light(ctx, x, y, (i >= 3 ? 1.41 : 1.08) * s, shades[i]);
        ctx.globalAlpha = alpha;
        if (fruit.naturalWidth) stamp(ctx, fruit, i, x, y + pulse * s * 0.07, s * scale);
        else disc(ctx, x, y, s * 0.39, shades[i]);
        if (i >= 3) {
          for (let j = 0; j < 3; j++) {
            const a = t * 1.8 + (j * TAU) / 3;
            disc(ctx, x + Math.sin(a) * s * 0.61, y + Math.cos(a) * s * 0.62, s * 0.037, '#fffaef');
          }
        }
      }
      ctx.globalAlpha = 1;
      for (const bot of game.bots) {
        const skin = (options.skin + bot.id + 1) % 6;
        GardenWorm.draw(ctx, segments(bot, s, bot.alpha), s, t, {
          skin,
          dir: bot.dir,
          reduced: options.reduced,
        });
      }
      const body = segments(game.player, s, game.alpha),
        head = body[0];
      if (game.magnet > 0) {
        ctx.strokeStyle = '#ffb3bd8a';
        ctx.lineWidth = s * 0.05;
        ctx.beginPath();
        ctx.arc(head.x, head.y, (2 + Math.sin(t * 6) * 0.12) * s, 0, TAU);
        ctx.stroke();
      }
      ctx.globalAlpha = 0.21;
      light(ctx, head.x, head.y, 2.7 * s, GardenWorm.skins[options.skin].color);
      ctx.globalAlpha = 1;
      GardenWorm.draw(ctx, body, s, t, {
        skin: options.skin,
        dir: game.player.dir,
        boost: game.boosting,
        eat: this.eat,
        hurt: this.hurt,
        shield: game.shield || game.grace > 0,
        reduced: options.reduced,
      });
      if (game.status === 'ready') {
        ctx.fillStyle = '#fffbd1';
        ctx.beginPath();
        const y = head.y - s * (1.35 + 0.07 * Math.sin(t * 5));
        ctx.moveTo(head.x, y);
        ctx.lineTo(head.x - 0.21 * s, y - 0.22 * s);
        ctx.lineTo(head.x + 0.21 * s, y - 0.22 * s);
        ctx.fill();
      }
      this.eat = Math.max(0, this.eat - dt * 3.5);
      this.hurt = Math.max(0, this.hurt - dt * 2);
      for (const p of this.particles) {
        p.age += dt;
        p.x += p.dx * dt;
        p.y += p.dy * dt;
        ctx.globalAlpha = Math.min(1, Math.max(0, 2 * (1 - p.age / p.duration)));
        if (p.text) {
          ctx.fillStyle = p.color;
          ctx.strokeStyle = '#002329';
          ctx.lineWidth = s * 0.13;
          ctx.textAlign = 'center';
          ctx.font = '700 ' + Math.round(s * 0.69) + 'px Fredoka';
          const x = Math.min(w - 1.5 * s, Math.max(s * 1.5, p.x * s));
          ctx.strokeText(p.text, x, p.y * s);
          ctx.fillText(p.text, x, p.y * s);
        } else {
          p.dy += 7 * dt;
          disc(ctx, p.x * s, p.y * s, 0.075 * s, p.color);
        }
      }
      this.particles = this.particles.filter((p) => p.age < p.duration);
      ctx.restore();
    }
  }

  function fireflies(ctx, t) {
    const { width: w, height: h } = ctx.canvas;
    ctx.clearRect(0, 0, w, h);
    for (let i = 0; i < 54; i++) {
      const phase = t * (0.35 + (i % 5) * 0.075) + i * 2.4;
      const x = w * (((i * 0.61803) % 1) + 0.035 * Math.cos(phase * 0.6));
      const y = h * (((i * 0.75488) % 1) + 0.044 * Math.sin(phase));
      const r = (1.6 + Math.sin(i * 1.5)) * Math.max(0.74, Math.min(w, h) / 800);
      ctx.globalAlpha = 0.3 + 0.29 * Math.sin(phase * 2.5);
      light(ctx, x, y, r * 6, '#ffc536');
      disc(ctx, x, y, r, '#fffbb7');
    }
    ctx.globalAlpha = 1;
  }

  // Multiplayer powers retain their original colors. Their symbols also
  // distinguish them from fruit and from one another on small screens.
  function powerSeed(ctx, type, x, y, s, t) {
    const hue = ['', '#ffd539', '#ff5346', '#73ef55', '#5dbaff'][type];
    ctx.save();
    ctx.translate(x, y);
    const r = s * (0.49 + 0.044 * Math.sin(4 * t + x));
    ctx.globalAlpha = 0.62;
    light(ctx, 0, 0, r * 3.5, hue);
    ctx.globalAlpha = 1;
    disc(ctx, 0, s * 0.08, r * 1.08, '#092631');
    disc(ctx, 0, 0, r, hue);
    disc(ctx, -r * 0.49, -r * 0.54, r * 0.17, '#fffff6');
    ctx.fillStyle = '#102e33';
    ctx.font = '700 ' + s * 0.78 + 'px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(['', 'ϟ', '↓', '↔', '❄'][type], 0, s * 0.04);
    ctx.restore();
  }
  globalThis.GardenScene = {
    Scene,
    biomes,
    fireflies,
    stamp,
    terrain,
    fruit,
    powerSeed,
    segments,
    items,
    shades,
  };
})();
