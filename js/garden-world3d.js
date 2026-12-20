// The board is built once per layout. Only the border pollen moves per frame.
(function () {
  'use strict';

  const TAU = Math.PI * 2;
  // Ground, shade, turf, new leaves, earth, stone, sunlit stone, blooms, pollen.
  const palettes = [
    ['#297961', '#0e393b', '#368651', '#a9da53', '#85534a', '#72949b', '#9fbcb4', '#fff1ac', '#c2ff85'],
    ['#905b75', '#492b50', '#93608e', '#f5a9cd', '#80404e', '#b384a2', '#edb8bf', '#fff1ea', '#ffc1ce'],
    ['#226c8d', '#132e54', '#23759a', '#55e6e0', '#394675', '#6586bd', '#94cdeb', '#78fff4', '#99eeff'],
    ['#167d7c', '#064250', '#299d79', '#b7e770', '#aa6c49', '#c79266', '#f1d9a0', '#ff9977', '#83ffef'],
    ['#975938', '#502e31', '#b75827', '#ffb43a', '#753e36', '#aa7264', '#efbd7b', '#ff7040', '#ffe37f'],
    ['#634589', '#292450', '#624d9c', '#be86f6', '#51395c', '#837ab8', '#baabea', '#82e7ff', '#ffbfff'],
  ];

  function randomSource(seed) {
    return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  }

  function glow(c, x, z, r, color) {
    const fill = c.createRadialGradient(x, z, 0, x, z, r);
    fill.addColorStop(0, color);
    fill.addColorStop(1, color.slice(0, 7) + '00');
    c.fillStyle = fill;
    c.fillRect(x - r, z - r, 2 * r, 2 * r);
  }

  function texture(T, canvas) {
    const map = new T.CanvasTexture(canvas);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    return map;
  }

  // Work in cell units. The top left of the canvas is the outer corner of
  // square (0, 0). All illumination here stays visible without shadow maps.
  function lawn(T, { w, h, walls }, biome, grid, rand) {
    const [light, shade, , leaf, , , , petal, accent] = palettes[biome];
    const canvas = document.createElement('canvas');
    const scale = Math.min(64, Math.floor(2048 / Math.max(w, h)));
    canvas.width = w * scale;
    canvas.height = h * scale;
    const c = canvas.getContext('2d');
    c.scale(scale, scale);
    const gradient = c.createRadialGradient(
      w * 0.4,
      h * 0.32,
      0,
      w * 0.5,
      h * 0.5,
      Math.hypot(w, h) * 0.56,
    );
    gradient.addColorStop(0, light);
    gradient.addColorStop(1, shade);
    c.fillStyle = gradient;
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < (w * h) / 12; i++) {
      const x = rand() * w,
        z = rand() * h;
      glow(c, x, z, 1.3 + rand() * 4.5, i % 3 ? '#00102723' : leaf + '21');
      if (i % 3 === 0) {
        for (let j = 0; j < 6; j++) {
          glow(c, x + rand() * 2 - 1, z + rand() * 2 - 1, 0.15 + rand() * 0.7, '#fffbd512');
        }
      }
    }
    for (let z = 0; z < h; z++) {
      for (let x = 0; x < w; x++) {
        if (grid) {
          c.fillStyle = (x + z) % 2 ? '#e5fff910' : '#0719320d';
          c.fillRect(x, z, 1, 1);
          c.strokeStyle = '#cafade0a';
          c.lineWidth = 0.023;
          c.strokeRect(x, z, 1, 1);
        }
        // Fine flecks, low blades, petals, glints and ripples in the turf.
        for (let i = 0; i < 8; i++) {
          c.fillStyle = i % 2 ? '#fbffda1b' : '#000a231e';
          c.fillRect(x + rand(), z + rand(), 0.02 + rand() * 0.04, 0.026);
        }
        if (scale > 30 && rand() < 0.105) {
          // A scattering of tiny clover and fallen leaves. Keep the middle
          // of each cell clear for fruit, powerups and heads.
          c.save();
          c.translate(x + (rand() < 0.5 ? 0.19 : 0.81), z + (rand() < 0.5 ? 0.19 : 0.81));
          c.rotate(rand() * TAU);
          const clover = biome === 0 || biome === 3;
          const size = 0.72 + rand() * 0.52;
          c.scale(size, size);
          for (let k = 0; k < (clover ? 3 : 2); k++) {
            c.rotate(clover ? TAU / 3 : 1.24);
            c.fillStyle = '#08223231';
            c.beginPath();
            c.ellipse(0, -0.056, 0.061, 0.084, 0, 0, TAU);
            c.fill();
            c.fillStyle = (k ? leaf : petal) + '43';
            c.beginPath();
            c.moveTo(0, 0);
            c.bezierCurveTo(-0.125, -0.1, -0.035, -0.19, 0, -0.14);
            c.bezierCurveTo(0.035, -0.19, 0.125, -0.1, 0, 0);
            c.fill();
            c.fillStyle = '#fffcbd3b';
            c.fillRect(-0.007, -0.11, 0.014, 0.11);
          }
          c.restore();
        }
        if (rand() > 0.2) continue;
        c.save();
        c.translate(x + rand(), z + rand());
        c.rotate((rand() - 0.5) * 1.4);
        if (biome === 3) {
          c.strokeStyle = '#e5ffff22';
          c.lineWidth = 0.028;
          c.beginPath();
          c.arc(0, 0, 0.28, 0.3 * Math.PI, 0.7 * Math.PI);
          c.stroke();
        } else {
          const star = biome === 2 || biome === 5;
          c.fillStyle = (biome === 1 || biome === 4 ? petal : accent) + '24';
          for (let j = -1; j <= 1; j++) {
            c.beginPath();
            c.ellipse(
              j * (star ? 0 : 0.063),
              0,
              0.027,
              j ? 0.076 : 0.12,
              j * (star ? 1.05 : 0.72),
              0,
              TAU,
            );
            c.fill();
          }
        }
        c.restore();
      }
    }
    for (let i = 0; i < 16; i++) {
      c.strokeStyle = '#02152707';
      c.lineWidth = 0.084;
      const inset = i * 0.046;
      c.strokeRect(inset, inset, w - inset * 2, h - inset * 2);
    }
    for (const { x, y } of walls) {
      glow(c, x + 0.72, y + 0.78, 0.9, '#061023b0');
      glow(c, x + 0.5, y + 0.53, 0.73, '#00081fea');
    }
    c.strokeStyle = accent + 'ad';
    c.lineWidth = 0.085;
    c.strokeRect(0, 0, w, h);
    return texture(T, canvas);
  }

  // Successive horizontal rings form the ledges of the island and the
  // differently sloped facets of the boulders. Winding is clockwise in X/Z.
  function solid(T, rings, cap, rand) {
    const vertices = [],
      shades = [];
    function face(a, b, c, color) {
      vertices.push(...a, ...b, ...c);
      for (let i = 0; i < 3; i++) shades.push(color.r, color.g, color.b);
    }
    for (let j = 1; j < rings.length; j++) {
      const lo = rings[j - 1].points,
        hi = rings[j].points;
      for (let i = 0; i < lo.length; i++) {
        const k = (i + 1) % lo.length;
        const color = new T.Color(rings[j].color).multiplyScalar(0.83 + rand() * 0.3);
        face(lo[i], hi[i], lo[k], color);
        face(lo[k], hi[i], hi[k], color);
      }
    }
    const top = rings[rings.length - 1].points,
      lid = new T.Color(cap);
    for (let i = 0; i < top.length; i++) {
      face([0, top[0][1], 0], top[(i + 1) % top.length], top[i], lid);
    }
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
    geometry.setAttribute('color', new T.Float32BufferAttribute(shades, 3));
    geometry.computeVertexNormals();
    return geometry;
  }

  function island(T, w, h, palette, rand) {
    const [, shade, turf, leaf, earth] = palette;
    const a = w / 2 + 0.6,
      b = h / 2 + 0.6,
      r = 0.48;
    const corners = [
      [-a + r, -b],
      [a - r, -b],
      [a, -b + r],
      [a, b - r],
      [a - r, b],
      [-a + r, b],
      [-a, b - r],
      [-a, -b + r],
    ];
    const rim = [];
    corners.forEach(([x, z], i) => {
      const [u, v] = corners[(i + 1) % corners.length];
      const n = Math.ceil(Math.hypot(u - x, v - z));
      for (let k = 0; k < n; k++) rim.push([x + ((u - x) * k) / n, z + ((v - z) * k) / n, rand() - 0.5]);
    });
    const layers = [
      [-1.15, 0.48, 0.33, shade],
      [-0.87, 0.2, 0.26, '#35263c'],
      [-0.61, 0.14, 0.19, earth],
      [-0.54, 0.12, 0.17, '#c1855f'],
      [-0.24, 0.07, 0.085, earth],
      [-0.21, 0.015, 0.08, shade],
      [-0.095, 0, 0.025, turf],
      [-0.015, 0.055, 0, leaf],
    ];
    return solid(
      T,
      layers.map(([y, inset, jitter, color]) => ({
        color,
        points: rim.map(([x, z, noise]) => [
          x * (1 - inset / a),
          y + jitter * noise,
          z * (1 - inset / b),
        ]),
      })),
      turf,
      rand,
    );
  }

  function mineral(T, kind, rand) {
    const crystal = kind === 'crystal',
      crag = kind === 'crag';
    const sides = crystal ? 5 : crag ? 6 : 8;
    const outline = Array.from({ length: sides }, (_, i) => {
      const theta = (TAU * (i + 0.5)) / sides;
      const radius = crystal ? 1 : 0.91 + rand() * 0.18;
      return [Math.cos(theta) * radius, Math.sin(theta) * radius];
    });
    const profile = crystal
      ? [
          [0, 0.4, 0],
          [0.62, 0.5, 0xbbdafa],
          [1, 0.016, 0xffffff],
        ]
      : crag
        ? [
            [-0.04, 0.48, 0],
            [0.29, 0.57, 0x928199],
            [0.8, 0.49, 0xc7c7d8],
            [1, 0.29, 0xffffff],
          ]
        : [
            [-0.04, 0.43, 0],
            [0.15, 0.53, 0x70647e],
            [0.67, 0.52, 0xb1b2c9],
            [0.93, 0.42, 0xe6e2e7],
            [1, 0.33, 0xffffff],
          ];
    return solid(
      T,
      profile.map(([y, scale, color]) => ({
        color,
        points: outline.map(([x, z]) => [
          x * scale + (crag ? y * 0.08 : 0),
          y + (crystal ? 0 : (crag ? 0.12 : 0.052) * z),
          z * scale,
        ]),
      })),
      0xfffbee,
      rand,
    );
  }

  class GardenWorld3D {
    constructor(scene, g, options = {}) {
      const T = window.THREE;
      const { w, h, walls } = g;
      const biome = (options.biome ?? g.world ?? 0) % palettes.length;
      const palette = palettes[biome];
      const [, , turf, leaf, , rock, stone, petal, accent] = palette;
      const tiny = !!options.tiny;
      const rand = randomSource((g.seed || 593) ^ w ^ (biome << 8) ^ (g.level || 1));
      const root = (this.root = new T.Group());
      root.name = 'Garden terrain';
      scene.add(root);
      const faceted = new T.MeshLambertMaterial({ vertexColors: true });
      const earth = new T.Mesh(island(T, w, h, palette, rand), faceted);
      earth.position.set((w - 1) / 2, 0, (h - 1) / 2);
      root.add(earth);
      const ground = new T.Mesh(
        new T.PlaneGeometry(w, h),
        new T.MeshLambertMaterial({
          map: lawn(T, g, biome, options.grid !== false, rand),
        }),
      );
      ground.rotation.x = -Math.PI / 2;
      ground.position.copy(earth.position);
      ground.receiveShadow = true;
      root.add(ground);

      // Consolidate every prop of a given shape into a single draw call.
      const batches = { rock: [], crag: [], crystal: [], bead: [], blade: [], spark: [] };
      const temp = new T.Object3D();
      function put(kind, color, x, y, z, sx, sy, sz, yaw = 0, tilt = 0) {
        temp.position.set(x, y, z);
        temp.scale.set(sx, sy, sz);
        temp.rotation.set(0, yaw, tilt, 'YXZ');
        temp.updateMatrix();
        batches[kind].push([temp.matrix.clone(), new T.Color(color)]);
      }
      function tuft(x, y, z, s) {
        const exotic = biome === 2 || biome === 5;
        const count = exotic ? 3 : 5;
        for (let i = 0; i < count; i++) {
          const theta = i * 2.4,
            tall = s * (0.22 + rand() * 0.26);
          const dx = -Math.cos(theta),
            dz = Math.sin(theta);
          if (exotic) {
            put(
              'crystal',
              i === 1 ? petal : leaf,
              x + dx * s * 0.08,
              y - 0.02,
              z + dz * s * 0.08,
              s * 0.17,
              tall * 1.3,
              s * 0.17,
              theta,
              i ? 0.5 : 0.1,
            );
          } else {
            put(
              'blade',
              i % 2 ? leaf : turf,
              x + dx * s * 0.09,
              y + tall * 0.28,
              z + dz * s * 0.09,
              s * 0.065,
              tall * 0.64,
              s * 0.1,
              theta,
              0.3 + i * 0.21,
            );
          }
        }
      }
      function flower(x, y, z, s) {
        const r = 0.09 * s;
        for (let k = 0; k < 5; k++) {
          const t = (k * TAU) / 5;
          put('bead', petal, x + Math.cos(t) * r, y, z + Math.sin(t) * r, r, r * 0.52, r * 0.68, -t);
        }
        put('bead', '#ffd463', x, y + r * 0.38, z, r * 0.8, r * 0.68, r * 0.8);
      }
      // Place small, identifiable clusters on the lip. Their long axis runs
      // along the bank, so no prop hangs over a playable square.
      function vignette(x, z, angle, s) {
        const dx = Math.cos(angle),
          dz = Math.sin(angle);
        const at = (d) => [x + dx * d * s, z + dz * d * s];
        if (biome === 0) {
          for (const [offset, k] of [
            [-0.09, 1],
            [0.22, 0.64],
          ]) {
            const [u, v] = at(offset),
              r = s * k;
            put('blade', '#ffebc0', u, 0.23 * r, v, 0.068 * r, 0.22 * r, 0.068 * r);
            put('spark', '#ffe592', u, 0.39 * r, v, 0.19 * r, 0.058 * r, 0.19 * r);
            put(
              'bead',
              k === 1 ? '#ff6753' : '#ff994e',
              u,
              0.47 * r,
              v,
              0.214 * r,
              0.136 * r,
              0.214 * r,
            );
            put('spark', '#fff5cc', u + 0.05 * r, 0.593 * r, v, 0.048 * r, 0.023 * r, 0.048 * r);
            put(
              'spark',
              '#fff1ba',
              u - 0.1 * r,
              0.553 * r,
              v + 0.078 * r,
              0.031 * r,
              0.024 * r,
              0.031 * r,
            );
          }
        } else if (biome === 1) {
          for (const offset of [-0.21, 0.21, 0]) {
            const [u, v] = at(offset),
              y = (offset ? 0.19 : 0.33) * s;
            put('bead', offset ? '#cf548b' : '#fb89b4', u, y, v, 0.21 * s, 0.19 * s, 0.21 * s);
            if (!offset || rand() < 0.5) flower(u, y + 0.17 * s, v, s * 0.91);
          }
        } else if (biome === 2) {
          for (let i = -1; i <= 1; i++) {
            const [u, v] = at(i * 0.14);
            put(
              'crystal',
              i ? '#7bbffa' : '#89ffea',
              u,
              0,
              v,
              0.29 * s,
              (i ? 0.46 : 0.74) * s,
              0.29 * s,
              -angle,
              -i * 0.5,
            );
          }
          put('spark', '#aafffe', x, 0.715 * s, z, 0.035, 0.054, 0.035);
        } else if (biome === 3) {
          const [u, v] = at(-0.24);
          tuft(u, 0.03, v, 1.23 * s);
          for (let i = -2; i <= 2; i++) {
            const [a, b] = at(0.1 + i * 0.066);
            put(
              'blade',
              i % 2 ? '#ffb280' : '#fff0c0',
              a,
              0.27 * s,
              b,
              0.056 * s,
              0.21 * s,
              0.071 * s,
              -angle,
              -i * 0.34,
            );
          }
          put('bead', '#ff965a', x, 0.11, z, 0.14, 0.074, 0.086, -angle);
        } else if (biome === 4) {
          const [u, v] = at(0.19);
          put('bead', '#e99642', u, 0.22 * s, v, 0.147 * s, 0.189 * s, 0.147 * s);
          put('bead', '#72342b', u, 0.338 * s, v, 0.17 * s, 0.088 * s, 0.17 * s);
          put('blade', '#703521', u, 0.446 * s, v, 0.032, 0.078, 0.032, -angle, 0.21);
          for (let i = -2; i <= 2; i++) {
            const [a, b] = at(-0.15 + i * 0.056);
            put(
              'blade',
              i % 2 ? '#ffad23' : '#fe5d20',
              a,
              0.24 * s,
              b,
              0.079 * s,
              (0.28 - 0.046 * Math.abs(i)) * s,
              0.049,
              -angle,
              -i * 0.54,
            );
          }
        } else {
          put('blade', '#a283e4', x, 0.24 * s, z, 0.032, 0.23 * s, 0.032);
          for (let k = 0; k < 5; k++) {
            const t = (k * TAU) / 5;
            put(
              'spark',
              k % 2 ? '#c697ff' : '#87eaff',
              x + 0.12 * Math.cos(t) * s,
              0.45 * s,
              z + 0.12 * Math.sin(t) * s,
              0.142 * s,
              0.041,
              0.064,
              -t,
              0.35,
            );
          }
          put('spark', '#ffefae', x, 0.49 * s, z, 0.081, 0.082, 0.081);
        }
      }
      for (const { x, y: z } of walls) {
        const tall = tiny ? 0.56 + rand() * 0.22 : 0.57 + rand() * 0.41;
        const shape = tiny || rand() < 0.48 ? 'crag' : 'rock';
        const yaw = rand() * TAU;
        put(
          shape,
          rand() < 0.4 ? stone : rock,
          x,
          0,
          z,
          0.92 + rand() * 0.18,
          tall,
          0.96 + rand() * 0.14,
          yaw,
        );
        if (tiny) continue;
        const u = x + 0.1 * Math.cos(yaw),
          v = z - 0.1 * Math.sin(yaw);
        if (rand() < 0.42) {
          put('bead', turf, u, tall - 0.013, v, 0.26 + rand() * 0.08, 0.08, 0.24, yaw);
          if (rand() < 0.74) tuft(u, tall, v, 0.48 + rand() * 0.47);
          if (rand() < 0.36) flower(x - 0.08, tall + 0.09, z + 0.06, 0.65);
        } else if (rand() < 0.6) {
          put('crag', stone, u, tall - 0.06, v, 0.33, 0.15, 0.26, yaw);
        }
        if (rand() < 0.53) {
          put(
            'crag',
            stone,
            x + Math.sign(u - x) * 0.34,
            0,
            z + Math.sign(v - z) * 0.32,
            0.22 + rand() * 0.17,
            0.15 + rand() * 0.17,
            0.27,
            yaw,
          );
        }
      }
      const motes = [];
      function border(x, z) {
        const s = (tiny ? 0.54 : 0.72) + rand() * 0.38;
        put('bead', rand() < 0.7 ? turf : leaf, x, -0.04, z, 0.25, 0.14 * s, 0.24);
        if (rand() < 0.42) tuft(x, 0, z, s);
        if (!tiny && rand() < 0.18) flower(x, 0.14 * s, z, s);
        if (rand() < 0.26) motes.push([x, z, rand() * TAU, rand()]);
      }
      for (let x = -0.33; x < w; x += 0.38) {
        border(x, -0.78);
        border(x, h - 0.22);
      }
      for (let z = 0; z < h - 0.4; z += 0.38) {
        border(-0.78, z);
        border(w - 0.22, z);
      }
      if (!tiny) {
        for (const z of [-0.82, h - 0.18]) {
          for (let x = rand(); x < w - 0.5; x += 2.3 + rand() * 2.1)
            vignette(x, z, 0, 0.77 + rand() * 0.31);
        }
        for (const x of [-0.82, w - 0.18]) {
          for (let z = rand(); z < h - 0.5; z += 2.3 + rand() * 2.1)
            vignette(x, z, Math.PI / 2, 0.76 + rand() * 0.3);
        }
      }
      const diffuse = new T.MeshLambertMaterial();
      for (const [kind, parts] of Object.entries(batches)) {
        if (!parts.length) continue;
        const round = kind === 'bead' || kind === 'blade' || kind === 'spark';
        const shape = round
          ? new T.SphereGeometry(1, kind === 'bead' ? 7 : 5, tiny ? 3 : 4)
          : mineral(T, kind, rand);
        const material =
          kind === 'spark' ? new T.MeshBasicMaterial({ toneMapped: false }) : round ? diffuse : faceted;
        const mesh = new T.InstancedMesh(shape, material, parts.length);
        parts.forEach(([matrix, color], i) => {
          mesh.setMatrixAt(i, matrix);
          mesh.setColorAt(i, color);
        });
        mesh.name = 'Garden ' + kind;
        mesh.castShadow = !tiny && kind !== 'spark';
        root.add(mesh);
      }

      const spark = document.createElement('canvas');
      spark.width = spark.height = 32;
      const c = spark.getContext('2d');
      glow(c, 16, 16, 16, '#ffffffa0');
      glow(c, 16, 16, 7, '#ffffffff');
      const dots = new T.BufferGeometry();
      dots.setAttribute(
        'position',
        new T.BufferAttribute(new Float32Array(motes.length * 3), 3).setUsage(T.DynamicDrawUsage),
      );
      this.motes = motes;
      this.pollen = new T.Points(
        dots,
        new T.PointsMaterial({
          map: texture(T, spark),
          color: accent,
          size: tiny ? 5 : 10,
          sizeAttenuation: false,
          blending: T.AdditiveBlending,
          transparent: true,
          depthWrite: false,
        }),
      );
      this.pollen.frustumCulled = false;
      root.add(this.pollen);
      this.update(0, false);
    }

    update(time, reduced) {
      if (reduced && this.still) return;
      this.still = reduced;
      const p = this.pollen.geometry.attributes.position;
      this.motes.forEach(([x, z, phase, drift], i) => {
        const t = (reduced ? 0 : time) * (0.55 + drift) + phase;
        p.setXYZ(
          i,
          x + 0.16 * Math.cos(t),
          0.55 + drift * 0.52 + 0.24 * Math.sin(t),
          z + 0.18 * Math.sin(t),
        );
      });
      p.needsUpdate = true;
    }

    dispose() {
      this.root.removeFromParent();
      const materials = new Set();
      for (const mesh of this.root.children) {
        if (mesh.isInstancedMesh) mesh.dispose();
        mesh.geometry.dispose();
        materials.add(mesh.material);
      }
      for (const material of materials) {
        if (material.map) material.map.dispose();
        material.dispose();
      }
      this.root.clear();
    }
  }

  window.GardenWorld3D = GardenWorld3D;
})();
