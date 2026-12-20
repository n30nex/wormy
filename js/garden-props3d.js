// Garden collectibles. Each sculpt is assembled once with vertex colours, then
// every copy shares one draw call. The model's local +Z faces the camera.
(function () {
  'use strict';
  const PI = Math.PI,
    TAU = 2 * PI;
  const fruit = ['apple', 'berry', 'pear'];
  const powers = ['apple', 'speed', 'burrow', 'reverse', 'freeze'];
  const hues = {
    apple: 0xff3e24,
    berry: 0xff2081,
    pear: 0xffac24,
    gold: 0xffda2b,
    shield: 0x19dfff,
    magnet: 0xff609b,
    speed: 0xffda26,
    burrow: 0xff4531,
    reverse: 0x6bf04e,
    freeze: 0x46bdff,
    warp: 0xd479ff,
    exit: 0x95ff84,
  };

  function sculpt(T, name, tiny) {
    const pos = [],
      norm = [],
      rgb = [],
      indices = [];
    const a = new T.Color(),
      b = new T.Color(),
      c = new T.Color();
    const sides = tiny ? 10 : 24;
    // Combine transformed parts into one indexed mesh. Vertical colour ramps
    // give each fruit a dark base and a warmer sunlit shoulder.
    function part(geo, lo, hi = lo, x = 0, y = 0, z = 0, spin = 0, tilt = 0) {
      geo.rotateX(tilt).rotateZ(spin).translate(x, y, z);
      geo.computeBoundingBox();
      const box = geo.boundingBox,
        offset = pos.length / 3;
      const { position: p, normal: n } = geo.attributes;
      a.setHex(lo);
      b.setHex(hi);
      for (let i = 0; i < p.count; i++) {
        const u = (p.getY(i) - box.min.y) / (box.max.y - box.min.y || 1);
        c.lerpColors(a, b, u * u * (3 - 2 * u));
        pos.push(p.getX(i), p.getY(i), p.getZ(i));
        norm.push(n.getX(i), n.getY(i), n.getZ(i));
        rgb.push(c.r, c.g, c.b);
      }
      if (geo.index) {
        for (const index of geo.index.array) indices.push(offset + index);
      } else {
        for (let i = 0; i < p.count; i++) indices.push(offset + i);
      }
      geo.dispose();
    }
    function oval(x, y, z, w, h, d, lo, hi, spin = 0, tilt = 0, n = tiny ? 6 : 10) {
      part(new T.SphereGeometry(1, n, Math.max(4, n / 2)).scale(w, h, d), lo, hi, x, y, z, spin, tilt);
    }
    function outline(shape, z, depth, radius, lo, hi) {
      const geo = new T.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: radius > 0,
        bevelSegments: tiny ? 1 : 3,
        bevelThickness: radius,
        bevelSize: radius,
        curveSegments: tiny ? 4 : 9,
      });
      part(geo, lo, hi, 0, 0, z);
    }
    function polygon(points) {
      const shape = new T.Shape();
      shape.moveTo(points[0], points[1]);
      for (let i = 2; i < points.length; i += 2) shape.lineTo(points[i], points[i + 1]);
      shape.closePath();
      return shape;
    }
    function gleam(x, y, z, r, spin = -0.5) {
      oval(x, y, z, r * 0.62, r, 0.016, 0xffeed8, 0xffffff, spin, -0.45, 8);
    }
    function stem(y, size) {
      part(
        new T.CylinderGeometry(0.032, 0.022, 0.21 * size, 7),
        0x601c10,
        0xcd7733,
        -0.032,
        y + 0.066 * size,
        0,
        0.34,
      );
      // A pinched leaf end and raised central vein read at both zoom levels.
      const leaf = new T.SphereGeometry(1, tiny ? 6 : 12, 6);
      const points = leaf.attributes.position;
      for (let i = 0; i < points.count; i++) {
        const u = points.getX(i);
        points.setXYZ(
          i,
          u * 0.19 * size,
          points.getY(i) * (0.09 - 0.056 * u * u) * size,
          points.getZ(i) * 0.055 - u * u * 0.05,
        );
      }
      leaf.computeVertexNormals();
      part(leaf, 0x14831e, 0xcfff25, 0.136 * size, y + 0.13 * size, 0.045, 0.48);
      if (!tiny)
        oval(0.13 * size, y + 0.127 * size, 0.096, 0.148 * size, 0.009, 0.009, 0x8dd927, 0xe1ff6a, 0.48);
    }

    if (name === 'apple' || name === 'pear') {
      const apple = name === 'apple';
      const profile = apple
        ? [
            [0, -0.26],
            [0.12, -0.324],
            [0.218, -0.3],
            [0.295, -0.21],
            [0.35, -0.08],
            [0.37, 0.08],
            [0.35, 0.185],
            [0.296, 0.265],
            [0.21, 0.307],
            [0.12, 0.3],
            [0.053, 0.253],
            [0, 0.238],
          ]
        : [
            [0, -0.322],
            [0.13, -0.352],
            [0.24, -0.315],
            [0.323, -0.24],
            [0.35, -0.13],
            [0.34, -0.03],
            [0.29, 0.066],
            [0.205, 0.169],
            [0.176, 0.286],
            [0.144, 0.35],
            [0.08, 0.386],
            [0, 0.375],
          ];
      const body = new T.LatheGeometry(
        profile.map(([r, y]) => new T.Vector2(r, y)),
        sides,
      );
      const p = body.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i),
          z = p.getZ(i),
          y = p.getY(i);
        const flute = Math.cos(5 * Math.atan2(x, z)) * Math.min(1, Math.hypot(x, z) * 8);
        const k = 1 + flute * (apple ? 0.043 : 0.025);
        p.setXYZ(i, x * k + (apple ? 0 : 0.16 * y * y), y * (1 + 0.04 * flute), z * k);
      }
      body.computeVertexNormals();
      // The two ends of a lathe share a position but not a vertex. Average
      // their normals again after adding the lobes, across the front seam.
      const normals = body.attributes.normal;
      const left = new T.Vector3(),
        right = new T.Vector3();
      for (let i = 0; i < profile.length; i++) {
        const other = i + profile.length * sides;
        left.fromBufferAttribute(normals, i);
        right.fromBufferAttribute(normals, other);
        left.add(right).normalize();
        normals.setXYZ(i, left.x, left.y, left.z);
        normals.setXYZ(other, left.x, left.y, left.z);
      }
      part(body, apple ? 0x9b0021 : 0xee5900, apple ? 0xff3525 : 0xffdf36);
      stem(apple ? 0.24 : 0.35, apple ? 1 : 0.75);
      if (!tiny) {
        gleam(-0.15, apple ? 0.196 : -0.038, apple ? 0.277 : 0.302, 0.061);
        gleam(-0.074, apple ? 0.217 : 0.023, apple ? 0.309 : 0.31, 0.023);
      }
    } else if (name === 'berry') {
      // Staggered rings of individual juicy drupelets, with a flared calyx.
      for (const [y, r, count, size] of [
        [-0.235, 0.087, 3, 0.126],
        [-0.085, 0.179, 6, 0.137],
        [0.083, 0.222, 7, 0.142],
        [0.216, 0.15, 5, 0.127],
      ]) {
        for (let i = 0; i < count; i++) {
          const u = (TAU * i) / count + 5 * y;
          const x = Math.sin(u) * r,
            z = Math.cos(u) * r;
          oval(x, y, z, size, size * 1.05, size, 0x990036, 0xff207d, 0, 0, tiny ? 5 : 10);
          if (!tiny && z > 0.055) gleam(x - 0.044, y + 0.06, z + size * 0.82, 0.027);
        }
      }
      oval(-0.113, 0.302, 0.09, 0.156, 0.053, 0.078, 0x378618, 0xcded32, 0.3);
      stem(0.274, 0.94);
    } else if (name === 'gold') {
      const star = new T.Shape();
      const vertices = [];
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 0.216 : 0.462;
        vertices.push(new T.Vector2(Math.sin((i * PI) / 5) * r, Math.cos((i * PI) / 5) * r));
      }
      const start = vertices[9].clone().lerp(vertices[0], 0.77);
      star.moveTo(start.x, start.y);
      for (let i = 0; i < 10; i++) {
        const point = vertices[i],
          next = vertices[(i + 1) % 10];
        const end = point.clone().lerp(next, 0.23);
        star.quadraticCurveTo(point.x, point.y, end.x, end.y);
        const edge = point.clone().lerp(next, 0.77);
        star.lineTo(edge.x, edge.y);
      }
      outline(star, -0.074, 0.15, 0.055, 0xff8000, 0xffef49);
      // Facets radiate from a raised central point.
      for (let i = 0; i < 10; i++) {
        const p = vertices[i],
          q = vertices[(i + 1) % 10];
        const face = new T.BufferGeometry().setFromPoints([
          new T.Vector3(0, 0, 0.234),
          new T.Vector3(q.x * 0.86, q.y * 0.86, 0.13),
          new T.Vector3(p.x * 0.86, p.y * 0.86, 0.13),
        ]);
        face.computeVertexNormals();
        part(face, i % 2 ? 0xff9d00 : 0xffcc00, i % 2 ? 0xffdb2f : 0xfffa84);
      }
      stem(0.36, 0.65);
    } else if (name === 'shield') {
      function crest(s) {
        const shape = new T.Shape();
        shape.moveTo(0, 0.42 * s);
        shape.quadraticCurveTo(0.19 * s, 0.3 * s, 0.373 * s, 0.285 * s);
        shape.bezierCurveTo(0.4 * s, -0.14 * s, 0.24 * s, -0.31 * s, 0, -0.46 * s);
        shape.bezierCurveTo(-0.24 * s, -0.31 * s, -0.4 * s, -0.14 * s, -0.373 * s, 0.285 * s);
        shape.quadraticCurveTo(-0.19 * s, 0.3 * s, 0, 0.42 * s);
        return shape;
      }
      outline(crest(1), -0.07, 0.105, 0.032, 0x506890, 0xf0ffff);
      outline(crest(0.8), 0.064, 0.03, 0.025, 0x003fee, 0x0af4ff);
      outline(
        polygon([
          0, 0.24, 0.055, 0.06, 0.204, 0.013, 0.055, -0.04, 0, -0.25, -0.055, -0.04, -0.204, 0.013,
          -0.055, 0.06,
        ]),
        0.121,
        0.036,
        0.012,
        0xbdffff,
        0xffffff,
      );
    } else if (name === 'magnet') {
      const magnet = new T.Shape();
      magnet.moveTo(-0.349, -0.158);
      magnet.lineTo(-0.349, 0.066);
      magnet.absarc(0, 0.066, 0.349, PI, 0, true);
      magnet.lineTo(0.349, -0.158);
      magnet.lineTo(0.181, -0.158);
      magnet.lineTo(0.181, 0.066);
      magnet.absarc(0, 0.066, 0.181, 0, PI, false);
      magnet.lineTo(-0.181, -0.158);
      magnet.closePath();
      outline(magnet, -0.083, 0.166, 0.035, 0xbc0026, 0xff3b28);
      for (const x of [-0.265, 0.265]) {
        outline(
          polygon([x - 0.095, -0.216, x + 0.095, -0.216, x + 0.095, -0.377, x - 0.095, -0.377]),
          -0.096,
          0.192,
          0.024,
          0x98abcf,
          0xffffff,
        );
      }
      gleam(-0.175, 0.275, 0.13, 0.061);
    } else if (powers.includes(name)) {
      // Arena power tokens retain the four colour and symbol combinations.
      const hue = hues[name];
      part(
        new T.CylinderGeometry(0.452, 0.405, 0.18, sides + 6),
        0x263338,
        0x416470,
        0,
        0,
        0,
        0,
        PI / 2,
      );
      part(new T.CylinderGeometry(0.376, 0.431, 0.065, sides + 6), hue, hue, 0, 0, 0.12, 0, PI / 2);
      const symbol = {
        speed: [
          0.06, 0.31, -0.215, -0.04, -0.028, -0.04, -0.089, -0.31, 0.212, 0.05, 0.028, 0.05, 0.17, 0.31,
        ],
        burrow: [
          -0.07, 0.253, 0.07, 0.253, 0.07, -0.026, 0.26, -0.026, 0, -0.28, -0.26, -0.026, -0.07, -0.026,
        ],
        reverse: [
          -0.32, 0, -0.119, 0.207, -0.119, 0.057, 0.119, 0.057, 0.119, 0.207, 0.32, 0, 0.119, -0.207,
          0.119, -0.057, -0.119, -0.057, -0.119, -0.207,
        ],
      }[name];
      if (symbol) outline(polygon(symbol), 0.152, 0.019, 0.007, 0x001c2d, 0x072339);
      else
        for (let i = 0; i < 6; i++) {
          const angle = (i * PI) / 3;
          if (i < 3) part(new T.BoxGeometry(0.06, 0.578, 0.025), 0x062139, 0x062139, 0, 0, 0.166, angle);
          for (const side of [-1, 1]) {
            const x = side * 0.043,
              y = 0.191;
            part(
              new T.BoxGeometry(0.044, 0.14, 0.024),
              0x062139,
              0x062139,
              x * Math.cos(angle) - y * Math.sin(angle),
              x * Math.sin(angle) + y * Math.cos(angle),
              0.166,
              angle - 0.87 * side,
            );
          }
        }
    } else if (name === 'warp' || name === 'exit') {
      const exit = name === 'exit';
      part(
        new T.CylinderGeometry(0.51, 0.44, 0.073, 40),
        0x131820,
        exit ? 0x07643c : 0x32105a,
        0,
        0,
        0.033,
        0,
        PI / 2,
      );
      part(
        new T.TorusGeometry(0.496, 0.056, 9, 48),
        exit ? 0xff9d00 : 0x9d31ff,
        exit ? 0xffff69 : 0xffbbff,
        0,
        0,
        0.086,
      );
      if (exit) {
        for (const y of [-0.118, 0.122]) {
          outline(
            polygon([
              -0.237,
              y - 0.144,
              0,
              y + 0.015,
              0.237,
              y - 0.144,
              0.237,
              y - 0.011,
              0,
              y + 0.157,
              -0.237,
              y - 0.011,
            ]),
            0.087,
            0.025,
            0.012,
            0x95ff86,
            0xffffcc,
          );
        }
      } else {
        for (let i = 0; i < 4; i++) {
          const points = [];
          for (let j = 0; j <= 18; j++) {
            const u = j / 18,
              r = 0.061 + u * 0.348,
              angle = u * 3.04 + (i * PI) / 2;
            points.push(new T.Vector3(Math.cos(angle) * r, Math.sin(angle) * r, 0.078 + u * 0.04));
          }
          part(
            new T.TubeGeometry(new T.CatmullRomCurve3(points), 18, 0.033, 6, false),
            i % 2 ? 0xff80fe : 0x67e8ff,
            i % 2 ? 0xffddff : 0xac96ff,
          );
        }
      }
    }
    const result = new T.BufferGeometry();
    result.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    result.setAttribute('normal', new T.Float32BufferAttribute(norm, 3));
    result.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
    result.setIndex(indices);
    return result;
  }

  function falloff(T) {
    const bytes = new Uint8Array(64 * 64 * 4);
    for (let i = 0; i < 4096; i++) {
      const x = ((i % 64) - 31.5) / 32,
        y = (Math.floor(i / 64) - 31.5) / 32;
      bytes.fill(255, i * 4, i * 4 + 3);
      bytes[i * 4 + 3] = 255 * Math.max(0, 1 - x * x - y * y) ** 2.8;
    }
    const texture = new T.DataTexture(bytes, 64, 64);
    texture.magFilter = texture.minFilter = T.LinearFilter;
    texture.needsUpdate = true;
    return texture;
  }

  window.GardenProps3D = class {
    constructor(scene) {
      const T = window.THREE;
      this.group = new T.Group();
      this.group.name = 'Garden collectibles';
      this.batches = new Map();
      this.transform = new T.Object3D();
      this.colour = new T.Color();
      this.texture = falloff(T);
      this.materials = {
        body: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.31, metalness: 0.035 }),
        jewel: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.23, metalness: 0.115 }),
        shadow: new T.MeshBasicMaterial({
          map: this.texture,
          color: 0x07101b,
          transparent: true,
          depthWrite: false,
          opacity: 0.75,
        }),
        light: new T.MeshBasicMaterial({
          map: this.texture,
          transparent: true,
          depthWrite: false,
          blending: T.AdditiveBlending,
          opacity: 0.48,
          toneMapped: false,
        }),
        spark: new T.MeshBasicMaterial({ toneMapped: false }),
      };
      scene.add(this.group);
    }

    batch(key, tiny = false) {
      const id = tiny ? key + '-small' : key;
      if (this.batches.has(id)) return this.batches.get(id);
      const T = window.THREE;
      let geo,
        mat,
        capacity = 256;
      if (key === 'shadow' || key === 'light') {
        geo = new T.PlaneGeometry(1, 1);
        mat = this.materials[key];
      } else if (key === 'spark') {
        geo = new T.OctahedronGeometry(1);
        mat = this.materials.spark;
        capacity = 1024;
      } else {
        geo = sculpt(T, key, tiny);
        mat = this.materials[fruit.includes(key) ? 'body' : 'jewel'];
      }
      const mesh = new T.InstancedMesh(geo, mat, capacity);
      mesh.name = id;
      mesh.castShadow = !tiny && (mat === this.materials.body || mat === this.materials.jewel);
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      mesh.count = 0;
      if (key === 'light') mesh.renderOrder = 1;
      this.group.add(mesh);
      this.batches.set(id, mesh);
      return mesh;
    }

    place(batch, x, y, z, scale, tilt, turn, spin, tint, stretch = 1) {
      const m = this.transform;
      m.position.set(x, y, z);
      m.rotation.set(tilt, turn, spin);
      m.scale.set(scale, scale * stretch, scale);
      m.updateMatrix();
      if (batch.count >= batch.instanceMatrix.count) return;
      if (tint !== undefined) batch.setColorAt(batch.count, this.colour.setHex(tint));
      batch.setMatrixAt(batch.count++, m.matrix);
    }

    gate(point, exit, t) {
      const key = exit ? 'exit' : 'warp';
      const x = point.x,
        z = point.y;
      this.place(this.batch('light'), x, 0.013, z, 2.38, -PI / 2, 0, 0, hues[key]);
      this.place(
        this.batch(key),
        x,
        0.019,
        z,
        1 + 0.032 * Math.sin(3 * t),
        -PI / 2,
        0,
        exit ? 0 : -t * 1.75,
      );
      for (let i = 0; i < 8; i++) {
        const angle = (i * PI) / 4 + t * 0.85;
        const rise = Math.sin(3 * t + i * 2);
        this.place(
          this.batch('spark'),
          x + 0.56 * Math.cos(angle),
          0.154 + rise * 0.086,
          z + 0.56 * Math.sin(angle),
          0.044 + 0.009 * rise,
          -1,
          0,
          angle,
          exit ? 0xfffa8c : 0xffcbff,
          1.75,
        );
      }
    }

    update(g, timeSec, reduced, tiny = false) {
      const t = reduced ? 0 : timeSec;
      for (const mesh of this.batches.values()) mesh.count = 0;
      const shadow = this.batch('shadow'),
        light = this.batch('light');
      for (const f of g.food) {
        const x = f.x,
          z = f.y;
        let key = f.type;
        if (key === 0) key = fruit[(x + z) % 3];
        if (key === 'power' || typeof key === 'number' || f.power) key = powers[f.power || key];
        if (!Object.hasOwn(hues, key)) key = fruit[(x + z) % 3] || 'apple';
        const special = !fruit.includes(key);
        const phase = x * 2.37 + z * 0.91;
        const wave = Math.sin(t * 3.3 + phase);
        const expires = f.ttl < 2 ? 0.94 + 0.1 * Math.cos(t * 12) : 1;
        const size = (tiny ? 1.08 : 1) * expires * (1 + wave * 0.026);
        this.place(shadow, x, 0.014, z + 0.043, 1.36 - wave * 0.083, -PI / 2, 0, 0);
        this.place(light, x, 0.02, z, (special ? 2.02 : 1.32) * size, -PI / 2, 0, 0, hues[key]);
        this.place(
          this.batch(key, tiny),
          x,
          0.429 + wave * 0.045,
          z,
          size,
          special ? -1.12 : -0.87,
          0.26 * Math.sin(t * 1.78 + phase),
          (key === 'magnet' ? -0.48 : 0) + wave * 0.086,
        );
        if (special && !tiny) {
          for (let j = 0; j < 3; j++) {
            const u = t * 1.82 + phase + (j * TAU) / 3;
            const s = 0.043 + 0.018 * Math.sin(u * 4);
            this.place(
              this.batch('spark'),
              x + Math.cos(u) * 0.547,
              0.456 + 0.124 * Math.sin(u * 2),
              z + Math.sin(u) * 0.532,
              s,
              -1.2,
              0,
              t + j,
              0xfffce3,
              1.6,
            );
          }
        }
      }
      for (const gate of g.portals || []) this.gate(gate, false, t);
      if (g.exit) this.gate(g.exit, true, t);
      for (const mesh of this.batches.values()) {
        mesh.visible = mesh.count > 0;
        if (!mesh.visible) continue;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
    }

    dispose() {
      this.group.removeFromParent();
      for (const mesh of this.batches.values()) {
        mesh.geometry.dispose();
        mesh.dispose();
      }
      this.batches.clear();
      for (const mat of Object.values(this.materials)) mat.dispose();
      this.texture.dispose();
    }
  };
})();
