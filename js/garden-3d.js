// Both games use the same renderer. World x/z are board columns/rows.
// Keep the HUD and arena effects on a transparent canvas, above the depth buffer.
(function (T) {
  'use strict';

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const radians = Math.PI / 180;
  const { segments, items, shades, biomes } = GardenScene;
  const rimColors = [0xbafff3, 0xffcce0, 0x86eaff, 0x85ffdc, 0xffbf76, 0xcfc1ff];

  function create(onChange) {
    if (!T || !window.GardenWorm3D || !window.GardenWorld3D || !window.GardenProps3D) return null;
    const canvas = document.createElement('canvas');
    canvas.className = 'stage3d';
    canvas.setAttribute('aria-hidden', 'true');
    try {
      const context = canvas.getContext('webgl2', {
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance',
      });
      if (!context) return null;
      const renderer = new T.WebGLRenderer({ canvas, context, alpha: true, antialias: true });
      const view = new View(renderer);
      canvas.addEventListener('webglcontextlost', (e) => {
        e.preventDefault();
        view.available = false;
        onChange();
      });
      canvas.addEventListener('webglcontextrestored', () => {
        view.available = true;
        onChange();
      });
      return view;
    } catch (err) {
      console.warn('3D graphics unavailable. Using Canvas.', err);
      return null;
    }
  }

  function landscape() {
    const scene = new T.Scene();
    const sky = new T.HemisphereLight(0xe8f6ff, 0xa279a1, 1.65);
    const sun = new T.DirectionalLight(0xffefd1, 2.06);
    sun.position.set(-6, 10, -5);
    const rim = new T.DirectionalLight(0xbafff3, 1);
    rim.position.set(4, 4, -7);
    scene.add(sky, sun, rim);
    return { scene, rim, sun };
  }

  class View {
    constructor(renderer) {
      this.renderer = renderer;
      this.canvas = renderer.domElement;
      this.available = true;
      Object.assign(this, landscape());
      this.scene.add(this.sun.target);
      this.worms = [];
      this.camera = new T.PerspectiveCamera(35, 1, 0.15, 220);
      this.fixed = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 220);
      this.target = new T.Vector3();
      this.point = new T.Vector3();
    }

    size(w, h) {
      if (w !== this.canvas.width || h !== this.canvas.height) this.renderer.setSize(w, h, false);
    }

    attach(overlay) {
      this.size(overlay.width, overlay.height);
      const frame = overlay.parentElement;
      if (this.canvas.parentElement !== frame) frame.insertBefore(this.canvas, overlay);
      frame.classList.add('play3d');
    }

    detach() {
      this.canvas.parentElement?.classList.remove('play3d');
      this.canvas.remove();
    }

    preview(ctx, t, data) {
      if (!this.showcase) {
        const { scene } = landscape();
        const worm = new GardenWorm3D(scene);
        const camera = new T.PerspectiveCamera(23, 900 / 350, 0.1, 50);
        this.showcase = { scene, worm, camera };
      }
      const { scene, worm, camera } = this.showcase;
      this.size(ctx.canvas.width, ctx.canvas.height);
      const body = Array.from({ length: 10 }, (_, i) => ({
        x: 3.04 - i * 0.73,
        y: Math.sin(i * 0.79 + t * 2.1 + 1) * 0.83,
      }));
      worm.update(body, t, { skin: data.skin, dir: 1, reduced: data.reduced, scale: 1.14 });
      camera.position.set(2.65 + Math.sin(t * 0.63) * 0.65, 5.75, 7.6);
      camera.lookAt(0, 0.61, 0);
      this.renderer.render(scene, camera);
      ctx.drawImage(this.canvas, 0, 0);
    }

    prepare(g, biome, grid, t, reduced, tiny) {
      if (!this.props) this.props = new GardenProps3D(this.scene);
      if (this.layout !== g.walls || this.grid !== grid || this.biome !== biome) {
        this.world?.dispose();
        this.world = new GardenWorld3D(this.scene, g, { biome, grid, tiny });
        // Anchor the shadow frustum to the island so the penumbra stays
        // steady as the camera moves. The arena uses baked contact shadows.
        if (!tiny) {
          this.renderer.shadowMap.enabled = this.sun.castShadow = true;
          this.renderer.shadowMap.type = T.PCFShadowMap;
          this.sun.target.position.set((g.w - 1) / 2, 0, (g.h - 1) / 2);
          this.sun.position.set(-12, 23, -10).add(this.sun.target.position);
          const shadow = this.sun.shadow;
          const span = Math.ceil(Math.hypot(g.w, g.h) * 0.5) + 2;
          const resolution = matchMedia('(pointer: coarse)').matches ? 1024 : 2048;
          shadow.mapSize.setScalar(resolution);
          shadow.radius = resolution / 500;
          shadow.bias = -0.0005;
          Object.assign(shadow.camera, {
            left: -span,
            right: span,
            bottom: -span,
            top: span,
            near: 1,
            far: 60,
          });
          shadow.camera.updateProjectionMatrix();
        }
        this.rim.color.setHex(rimColors[biome]);
        this.layout = g.walls;
        this.grid = grid;
        this.biome = biome;
        this.resetCamera = true;
      }
      this.world.update(t, reduced);
      this.props.update(g, t, reduced, tiny);
      this.used = 0;
    }

    worm(body, t, options) {
      const i = this.used++;
      if (!this.worms[i]) this.worms[i] = new GardenWorm3D(this.scene);
      this.worms[i].update(body, t, options);
    }

    render(camera) {
      for (let i = this.used; i < this.worms.length; i++) this.worms[i].hide();
      this.renderer.render(this.scene, camera);
    }

    // Move closer for the idle pose. Once steering starts, line the camera
    // up with the axes and look slightly ahead of the player. Snap across
    // warps so the camera never takes a trip through the intervening walls.
    aim(g, head, follow, dt, t) {
      const camera = this.camera;
      const aspect = (camera.aspect = this.canvas.width / this.canvas.height);
      const cx = (g.w - 1) / 2,
        cz = (g.h - 1) / 2;
      let pitch,
        yaw = 0,
        distance;
      if (follow) {
        const ready = g.status === 'ready';
        const instant = this.resetCamera || (this.wasReady !== ready && ready);
        const amount = instant ? 1 : 1 - Math.exp(-dt * 8);
        this.intro = instant ? +ready : this.intro + (+ready - this.intro) * amount;
        this.speed = instant ? 0 : this.speed + (+g.boosting - this.speed) * amount;
        const intro = this.intro;
        const portrait = aspect < 1;
        pitch = (55 - intro * 26 + this.speed * 3) * radians;
        yaw = intro * (0.49 + Math.sin(t * 0.38) * 0.095);
        camera.fov = 36 + intro * 5 + this.speed * 3;
        const halfHeight = Math.max(4.8, Math.min(7.6, 9.6 / aspect), 5.3 / aspect);
        const close = Math.max(2.8, (portrait ? 4.15 : 6.8) / aspect);
        distance = (halfHeight + (close - halfHeight) * intro) / Math.tan(camera.fov * radians * 0.5);
        const dir = g.player.dir;
        const lead = 1.55 + this.speed * 0.75;
        const x = clamp(head.x + [0, lead, 0, -lead][dir], 2.6, g.w - 3.6);
        const z = clamp(head.y + [-lead, 0, lead, 0][dir], 2.6, g.h - 3.6);
        const focus = this.point.set(
          x + (head.x - (portrait ? 0.1 : 1.4) - x) * intro,
          0.26 + 0.24 * intro,
          z + (head.y - z) * intro,
        );
        if (instant || this.target.distanceToSquared(focus) > 64) this.target.copy(focus);
        else this.target.lerp(focus, amount);
      } else {
        pitch = (aspect < 1 ? 67 : 61) * radians;
        camera.fov = 17;
        const halfDepth = g.h / 2 + 1;
        const visible = Math.max((g.w / 2 + 0.84) / aspect, halfDepth * Math.sin(pitch) + 0.46);
        distance = visible / Math.tan(camera.fov * radians * 0.5) + halfDepth * Math.cos(pitch);
        this.target.set(cx, 0.19, cz + (halfDepth ** 2 * Math.cos(pitch)) / distance);
      }
      this.wasReady = g.status === 'ready';
      this.resetCamera = false;
      const radius = distance * Math.cos(pitch);
      camera.position
        .set(Math.sin(yaw) * radius, Math.sin(pitch) * distance, Math.cos(yaw) * radius)
        .add(this.target);
      camera.lookAt(this.target);
      camera.updateProjectionMatrix();
    }

    play(fx, g, biome, data, follow, time, dt) {
      const t = data.reduced ? 0 : time;
      this.prepare(g, biome, data.grid, t, data.reduced, false);
      const body = segments(g.player, 1, g.alpha, 0);
      const head = body[0];
      if (follow !== this.follow) this.resetCamera = true;
      this.follow = follow;
      this.aim(g, head, follow, dt, t);
      this.worm(body, t, {
        skin: data.skin,
        dir: g.player.dir,
        boost: g.boosting,
        eat: fx.eat,
        hurt: fx.hurt,
        shield: g.shield || g.grace > 0,
        reduced: data.reduced,
      });
      for (const bot of g.bots)
        this.worm(segments(bot, 1, bot.alpha, 0), t, {
          skin: (data.skin + bot.id + 1) % 6,
          dir: bot.dir,
          reduced: data.reduced,
        });
      if (!this.effects) this.effects = new Effects(this.scene);
      this.effects.update(g, head, fx, t, dt, biome, data.reduced);
      this.render(this.camera);
      this.overlay(fx, g, data, head, t);
    }

    // Project labels from the same cell coordinates as their 3D subjects.
    overlay(fx, g, data, head, t) {
      const ctx = fx.ctx;
      const { width: w, height: h } = ctx.canvas;
      ctx.clearRect(0, 0, w, h);
      if (this.follow) map(ctx, g, data.skin);
      const project = (x, y, z) => this.point.set(x, y, z).project(this.camera);
      const s = Math.min(w, h) * 0.042;
      ctx.save();
      if (g.status === 'ready' || g.bots.length) {
        const p = project(head.x, 0.66, head.y);
        const offset =
          this.camera.position.distanceTo(this.target) * Math.tan(this.camera.fov * radians * 0.5);
        const x = (p.x + 1) * w * 0.5;
        const y = (1 - p.y) * h * 0.5 - ((1.18 + 0.05 * Math.sin(t * 4)) * h * 0.5) / offset;
        const r = s * 0.36;
        ctx.fillStyle = '#fffaad';
        ctx.strokeStyle = '#273f2e';
        ctx.lineWidth = s * 0.08;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - r, y - r);
        ctx.lineTo(x + r, y - r);
        ctx.closePath();
        ctx.stroke();
        ctx.fill();
      }
      ctx.font = '700 ' + Math.round(s) + 'px Fredoka';
      ctx.textAlign = 'center';
      ctx.lineWidth = s * 0.18;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#002329';
      for (const p of fx.particles) {
        if (!p.text) continue;
        const v = project(p.x - 0.5, 1.6 + p.age * 1.6, p.y - 0.5);
        const x = clamp(((1 + v.x) * w) / 2, s * 2, w - 2 * s);
        const y = clamp(((1 - v.y) * h) / 2, s * 1.2, h - s * 0.2);
        ctx.globalAlpha = clamp((p.duration - p.age) * 4, 0, 1);
        ctx.fillStyle = p.color;
        ctx.strokeText(p.text, x, y);
        ctx.fillText(p.text, x, y);
      }
      ctx.restore();
    }

    // The entire shared arena must remain visible to all local players.
    // Orthographic projection also lets the existing burrow and lightning
    // effects use the exact projected grid, including at fractional DPR.
    arena(ctx, client, colors) {
      const overlay = ctx.canvas;
      const { width, height } = overlay;
      this.attach(overlay);
      const style = this.canvas.style;
      for (const name of ['width', 'height', 'marginLeft']) {
        if (style[name] !== overlay.style[name]) style[name] = overlay.style[name];
      }
      const state = client.state_,
        w = state.l[0].length,
        h = state.l.length;
      const level = client.level || 0;
      if (!this.board || this.board.level !== level) {
        const walls = [];
        for (let y = 0; y < h; y++)
          for (let x = 0; x < w; x++) if (state.l[y][x][1] === 1) walls.push({ x, y });
        this.board = { w, h, level, walls };
      }
      const g = this.board;
      g.food = state.food.map(([y, x, power]) => ({ x, y, type: power || items[(x + y) % 3] }));
      const reduced = !client.settings_.visualEffects;
      const t = reduced ? 0 : performance.now() / 1000;
      this.prepare(g, level % 6, client.settings_.gridLines, t, reduced, true);
      const camera = this.fixed,
        pitch = 68 * radians;
      const size = Math.min(width / (w + 1.4), height / (h + 2));
      const cx = (w - 1) * 0.5,
        cz = (h - 1) * 0.5;
      camera.position.set(cx, 100 * Math.sin(pitch), cz + 100 * Math.cos(pitch));
      camera.lookAt(cx, 0, cz);
      camera.right = width / (2 * size);
      camera.left = -camera.right;
      camera.top = (height * Math.sin(pitch)) / (2 * size);
      camera.bottom = -camera.top;
      camera.updateProjectionMatrix();
      const frame = (client.now() - client.gameStartTime_) / client.gameInterval;
      ctx.clearRect(0, 0, width, height);
      ctx.save();
      ctx.translate((width - w * size) / 2, (height - h * size) / 2);
      for (const [i, p] of state.p.entries()) {
        if (!p.t.length) continue;
        const boost = p.p === 1 && p.f,
          freeze = p.p === 4 && p.f;
        const interval = boost ? 1 : client.moveInterval;
        const a =
          freeze || reduced || p.s || !Number.isFinite(frame)
            ? 1
            : clamp((frame - state.f + (state.f % interval)) / interval, 0, 1);
        const color = colors[i + 3] || '#ffeccc';
        const body = [];
        for (const [j, [y, x, layer]] of p.t.entries()) {
          if (!layer) {
            // Draw the tunnel trace above rock tiles for underground navigation.
            ctx.fillStyle = color;
            ctx.globalAlpha = j === 0 ? 0.89 : 0.41;
            ctx.beginPath();
            ctx.arc((x + 0.5) * size, (y + 0.5) * size, (j === 0 ? 0.51 : 0.37) * size, 0, 2 * Math.PI);
            ctx.fill();
            ctx.globalAlpha = 1;
            continue;
          }
          const [py, px, pl] = p.t[j + 1] || p.t[j];
          const k = !pl || Math.abs(x - px) + Math.abs(y - py) > 1 ? 1 : a;
          body.push({ x: px + (x - px) * k, y: py + (y - py) * k });
        }
        if (!body.length) continue;
        this.worm(body, t, {
          color,
          tiny: true,
          dir: p.t[0][3],
          boost,
          shield: freeze,
          ghost: !!p.s || !p.t[0][2],
          hurt: p.s ? 1 : 0,
          reduced,
        });
        if (p.p === 3 && !p.s && body.length > 1 && p.t.at(-1)[2]) {
          const charged = p.e >= client.powers[3].activation;
          this.worm([body.at(-1)], t, {
            color,
            tiny: true,
            scale: 0.85,
            shield: charged,
            ghost: !charged,
            reduced: true,
          });
        }
      }
      this.render(camera);
      if (client.fx_) {
        client.fx_.drawGroundEffects(ctx, state, size);
        client.fx_.drawBurrowRoofs(ctx, state, size);
        client.fx_.drawExtraEffects(ctx, state, size, !reduced);
      }
      ctx.restore();
    }
  }

  class Effects {
    constructor(scene) {
      this.temp = new T.Object3D();
      this.color = new T.Color();
      this.sparks = new T.InstancedMesh(new T.OctahedronGeometry(1), new T.MeshBasicMaterial(), 240);
      this.sparks.frustumCulled = false;
      this.magnet = new T.Mesh(
        new T.TorusGeometry(2, 0.031, 6, 72),
        new T.MeshBasicMaterial({
          color: 0xffafc3,
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
        }),
      );
      this.magnet.rotation.x = -Math.PI / 2;
      scene.add(this.sparks, this.magnet);
    }

    update(g, head, fx, t, dt, biome, reduced) {
      this.magnet.visible = g.magnet > 0;
      this.magnet.position.set(head.x, 0.11, head.y);
      this.magnet.scale.setScalar(1 + Math.sin(t * 6) * 0.045);
      const batch = this.sparks;
      batch.count = 0;
      const put = (x, y, z, s, spin, color, stretch = 1) => {
        if (batch.count === batch.instanceMatrix.count) return;
        this.temp.position.set(x, y, z);
        this.temp.rotation.set(spin * 0.21, spin * 0.78, spin);
        this.temp.scale.set(s, s * stretch, s);
        this.temp.updateMatrix();
        batch.setMatrixAt(batch.count, this.temp.matrix);
        batch.setColorAt(batch.count++, this.color.set(color));
      };
      fx.eat = Math.max(0, fx.eat - dt * 3.5);
      fx.hurt = Math.max(0, fx.hurt - dt * 2);
      for (const p of fx.particles) {
        p.age += dt;
        if (p.text || reduced) continue;
        const a = p.age / p.duration;
        put(
          p.x - 0.5 + p.dx * p.age,
          0.32 + 6 * a * (1 - a),
          p.y - 0.5 + p.dy * p.age,
          0.106 * (1 - a),
          p.age * 8,
          p.color,
          1.6,
        );
      }
      fx.particles = fx.particles.filter((p) => p.age < p.duration && !reduced);
      if (!reduced) {
        const accent = biomes[biome][3];
        for (let i = 1; i <= 48; i++) {
          const phase = i * 2.4 + t * (0.5 + (i % 4) * 0.14);
          put(
            ((i * 0.618) % 1) * g.w + Math.sin(phase) * 0.5,
            1.1 + 0.8 * Math.cos(phase),
            ((i * 0.439) % 1) * g.h,
            0.022 * (1 + Math.sin(phase * 1.7)),
            phase,
            accent,
            biome === 1 || biome === 4 ? 2.6 : 1.2,
          );
        }
      }
      batch.visible = batch.count > 0;
      if (batch.visible) {
        batch.instanceMatrix.needsUpdate = true;
        batch.instanceColor.needsUpdate = true;
      }
    }
  }

  function map(ctx, g, skin) {
    const { width: w, height: h } = ctx.canvas;
    const unit = Math.min((w * 0.222) / g.w, (h * 0.173) / g.h);
    const pad = 1.4 * unit;
    ctx.save();
    ctx.translate(w - g.w * unit - pad * 2.5, 2.5 * pad);
    ctx.beginPath();
    ctx.roundRect(-pad, -pad, g.w * unit + 2 * pad, g.h * unit + 2 * pad, pad * 1.5);
    ctx.fillStyle = '#032629df';
    ctx.fill();
    ctx.strokeStyle = '#d5ffcc94';
    ctx.lineWidth = 0.32 * unit;
    ctx.stroke();
    ctx.scale(unit, unit);
    ctx.fillStyle = '#2d595a';
    ctx.fillRect(0, 0, g.w, g.h);
    ctx.fillStyle = '#091d29';
    for (const p of g.walls) ctx.fillRect(p.x, p.y, 1, 1);
    function dot(p, r, color) {
      ctx.beginPath();
      ctx.arc(p.x + 0.5, p.y + 0.5, r, 0, 2 * Math.PI);
      ctx.fillStyle = color;
      ctx.fill();
    }
    for (const f of g.food) dot(f, 0.52, shades[items.indexOf(f.type)]);
    for (const p of g.portals) {
      dot(p, 0.8, '#eea6ff');
      dot(p, 0.41, '#59238d');
    }
    for (const bot of g.bots) for (const p of bot.body) dot(p, 0.56, '#ff7666');
    for (const p of g.player.body) dot(p, 0.62, GardenWorm.skins[skin].color);
    dot(g.player.body[0], 1.13, '#154132');
    dot(g.player.body[0], 0.91, '#fffde6');
    ctx.restore();
  }

  window.Garden3D = { create };
})(window.THREE);
