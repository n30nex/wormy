/* Garden Quest. One instanced spine, one instanced face and one soft
   contact-shadow pass per worm, regardless of tail length. */
(function (T) {
  'use strict';

  const up = T && new T.Vector3(0, 1, 0);
  const vertex = `
    varying vec3 vNormal, vColor, vPoint;
    varying float vRing;
    void main() {
      // Scale the normal by the inverse transpose of each ellipsoid.
      mat3 m = mat3(instanceMatrix);
      vec3 squared = vec3(dot(m[0], m[0]), dot(m[1], m[1]), dot(m[2], m[2]));
      vNormal = normalMatrix * (m * (normal / squared));
      vPoint = position;
      vRing = float(gl_InstanceID);
      vColor = instanceColor;
      gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
    }
  `;

  // Warm key and cool edge light in camera space keep tiny players readable
  // from the arena camera as well as in the close-up wardrobe view.
  const fragment = `
    varying vec3 vNormal, vColor, vPoint;
    varying float vRing;
    uniform float time, boost, hurt, ghost, shield;
    uniform vec3 cream;
    void main() {
      vec3 n = normalize(vNormal);
      vec3 albedo = vColor;
      vec3 key = normalize(vec3(-0.55, 0.86, 0.62));
      float diffuse = max(0., dot(n, key) * .7 + .39);
      float edge = pow(1. - clamp(n.z, 0., 1.), 2.7);
      float occlusion = 1.;
      float sheen = 1.;
      #ifdef FACE
        if (vRing < .5) {
          float belly = smoothstep(.30, .36, -vPoint.y + vPoint.x * vPoint.x * .31);
          albedo = mix(albedo, cream, belly * .87);
        } else {
          sheen = .32;
        }
      #else
        float band = abs(vPoint.x);
        occlusion = (1. - smoothstep(.14, .7, band) * .50) *
                    (.66 + .34 * smoothstep(-.6, .5, vPoint.y));
        albedo = mix(albedo, cream, smoothstep(.26, .49, -vPoint.y) * .74);
        if (mod(vRing + .1, 3.) < 1.) {
          vec3 p = vec3(vPoint.xy, abs(vPoint.z));
          float dots = min(length(p - vec3(-.12,.81,.57)) - .126,
                           length(p - vec3(.13,.64,.76)) - .075);
          albedo = mix(albedo, cream, (1. - smoothstep(-.02, .02, dots)) * .82);
        }
        float pulse = pow(max(0., cos(vRing * .52 - time * 8.)), 6.);
        albedo = mix(albedo, vec3(1., .58, .06), boost * pulse * .56);
        albedo = mix(albedo, vec3(.18, .87, 1.), shield * (.18 + .36 * pulse));
      #endif
      vec3 color = albedo * (vec3(.10,.21,.32) + vec3(1.05,.98,.82) * diffuse);
      vec3 bounce = mix(vec3(.24,.77,1.), vec3(1.,.94,.46), diffuse);
      color += bounce * edge * (.19 + .65 * max(0., dot(n, vec3(.81,.57,.08)))) * sheen;
      vec3 halfVec = normalize(key + vec3(0., 0., 1.));
      float spec = max(0., dot(n, halfVec));
      color += sheen * vec3(1., .99, .87) * (.19 * pow(spec, 20.) + .87 * pow(spec, 102.));
      color = mix(color * occlusion, vec3(1.,.145,.13), hurt * .48);
      color = mix(color, vec3(.57,.94,1.), ghost * .23);
      gl_FragColor = vec4(color, 1. - .43 * ghost);
      #include <colorspace_fragment>
    }
  `;

  function material(uniforms, face) {
    return new T.ShaderMaterial({
      defines: face ? { FACE: 1 } : {},
      uniforms,
      vertexShader: vertex,
      fragmentShader: fragment,
      toneMapped: false,
    });
  }

  function shadowMaterial() {
    return new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `
        varying vec2 offset;
        void main() {
          offset = uv * 2. - 1.;
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
        }
      `,
      fragmentShader: `
        varying vec2 offset;
        void main() {
          float d = dot(offset, offset);
          gl_FragColor = vec4(.002, .009, .019, .56 * (1. - smoothstep(.02, 1., d)));
          #include <colorspace_fragment>
        }
      `,
    });
  }

  function tipLights() {
    const mat = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      blending: T.AdditiveBlending,
      vertexShader: `
        varying vec2 p;
        void main() {
          p = uv * 2. - 1.;
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.);
        }
      `,
      fragmentShader: `
        varying vec2 p;
        void main() {
          float d = dot(p,p);
          float ray = exp(-abs(p.x*p.y)*115.) * exp(-d*9.);
          float bloom = .43 * exp(-d*5.5) + .53 * ray;
          gl_FragColor = vec4(1., .78, .27, bloom);
        }
      `,
    });
    return batch(new T.PlaneGeometry(2, 2), mat, 2);
  }

  function bubble() {
    const mat = new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      vertexShader: `
        varying vec3 n;
        void main() {
          n = normalMatrix * normal;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        }
      `,
      fragmentShader: `
        varying vec3 n;
        void main() {
          vec3 v = normalize(n);
          float rim = pow(1. - max(0., v.z), 2.);
          float reflection = pow(max(0., dot(v, normalize(vec3(-.6, .64, .38)))), 54.);
          gl_FragColor = vec4(vec3(.14, .83, 1.) + rim + reflection, .08 + rim + reflection);
          #include <colorspace_fragment>
        }
      `,
    });
    return new T.Mesh(new T.SphereGeometry(1, 32, 24), mat);
  }

  function batch(geometry, mat, count) {
    const m = new T.InstancedMesh(geometry, mat, count);
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(T.DynamicDrawUsage);
    m.count = 0;
    return m;
  }

  function flush(mesh) {
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  function remove(mesh) {
    while (mesh.children.length) remove(mesh.children[0]);
    mesh.removeFromParent();
    if (mesh.isInstancedMesh) mesh.dispose();
    mesh.geometry.dispose();
    mesh.material.dispose();
  }

  // A portal or wrap splits the spine. Never interpolate across the board.
  function adjacent(a, b) {
    if (!a || !b) return false;
    return (a.x - b.x) ** 2 + (a.y - b.y) ** 2 <= 2.56;
  }

  class GardenWorm3D {
    constructor(scene) {
      this.root = new T.Group();
      scene.add(this.root);
      this.uniforms = {
        time: { value: 0 },
        boost: { value: 0 },
        shield: { value: 0 },
        ghost: { value: 0 },
        hurt: { value: 0 },
        cream: { value: new T.Color() },
      };
      this.part = new T.Object3D();
      this.axis = new T.Vector3();
      this.eye = new T.Vector3();
      this.tint = new T.Color();
      this.capacity = 0;
    }

    allocate(count, tiny) {
      if (this.capacity >= count && this.tiny === tiny) return;
      if (this.capacity) [this.face, this.body, this.shadows].forEach(remove);
      this.capacity = 32;
      while (this.capacity < count) this.capacity *= 2;
      this.tiny = tiny;
      this.body = batch(
        new T.SphereGeometry(1, tiny ? 10 : 18, tiny ? 7 : 13),
        material(this.uniforms, false),
        this.capacity,
      );
      // Allocate the GPU colour attribute even for a one-cell spawn.
      this.body.setColorAt(0, this.tint);
      this.face = batch(
        new T.SphereGeometry(1, tiny ? 14 : 28, tiny ? 10 : 20),
        material(this.uniforms, true),
        56,
      );
      this.lights = tiny ? null : tipLights();
      this.body.castShadow = this.face.castShadow = !tiny;
      if (this.lights) this.face.add(this.lights);
      this.shadows = batch(
        new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
        shadowMaterial(),
        this.capacity,
      );
      this.root.add(this.body, this.face, this.shadows);
      // Tilt the sculpted face up toward the viewer. The body stays planted
      // on the floor even when the camera zooms in or changes elevation.
      this.face.onBeforeRender = (_, scene, camera) => {
        if (camera.isPerspectiveCamera) {
          // At the edge of a wide frame the local viewing ray and the
          // camera's forward axis differ enough to hide the far eye.
          this.face.up.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
          this.face.lookAt(this.eye.setFromMatrixPosition(camera.matrixWorld));
        } else {
          camera.getWorldQuaternion(this.face.quaternion);
        }
        this.face.rotateZ(this.roll);
        this.face.rotateY(this.look);
        this.face.updateMatrixWorld();
      };
    }

    place(mesh, color, x, y, z, w, h, d) {
      const p = this.part;
      p.position.set(x, y, z);
      p.scale.set(w, h, d);
      p.updateMatrix();
      mesh.setMatrixAt(mesh.count, p.matrix);
      if (color !== null) mesh.setColorAt(mesh.count, this.tint.set(color));
      mesh.count++;
    }

    // The spine is a quadratic spline sampled at whole and half cells.
    spine(points, s, t, meal, color, lift) {
      this.body.count = this.shadows.count = 0;
      const rot = this.part.rotation;
      rot.set(0, 0, 0);
      this.place(this.shadows, null, points[0].x, 0.015, points[0].y, 0.82 * s, 1, 0.76 * s);
      const step = this.tiny ? 1 : 0.5;
      for (let k = step; k < points.length; k += step) {
        const i = Math.ceil(k);
        const a = points[i - 1],
          b = points[i],
          c = points[i + 1];
        if (!b) break;
        const before = adjacent(a, b),
          after = adjacent(b, c);
        let x = b.x,
          z = b.y;
        if (k !== i) {
          if (!before) continue;
          x = (a.x + b.x) / 2;
          z = (a.y + b.y) / 2;
        } else if (before && after) {
          x = (a.x + 6 * b.x + c.x) / 8;
          z = (a.y + 6 * b.y + c.y) / 8;
        }
        const from = before ? a : b;
        const to = k === i && after ? c : b;
        const taper = 1 - 0.34 * Math.max(0, 1 - (points.length - 1 - k) / 2) ** 2;
        const wave = meal * Math.max(0, 1 - Math.abs(k - (1 - meal) * 5));
        const neck = 1 - lift * Math.max(0, 1.3 - k) * 0.17;
        const radius = s * taper * neck * (0.479 + 0.016 * Math.sin(t * 8 - k * 2.6) + wave * 0.09);
        const along = radius * (this.tiny ? 1.33 : 0.91);
        rot.y = -Math.atan2(to.y - from.y, to.x - from.x);
        this.place(this.body, color, x, radius * 0.91, z, along, radius * 0.94, radius);
        this.place(
          this.shadows,
          null,
          x + 0.045 * s,
          0.015,
          z + 0.07 * s,
          along * 1.6,
          1,
          radius * 1.52,
        );
      }
      this.body.visible = this.body.count > 0;
      flush(this.body);
      flush(this.shadows);
    }

    expression(skin, dx, dy, t, meal, hurt, o) {
      const face = this.face;
      face.count = 0;
      if (this.lights) this.lights.count = 0;
      const ball = (color, x, y, z, w, h = w, d = w) => {
        this.part.quaternion.identity();
        this.place(face, color, x, y, z, w, h, d);
      };
      const link = (color, x, y, z, a, b, c, r) => {
        this.axis.set(a - x, b - y, c - z);
        const length = this.axis.length();
        this.part.quaternion.setFromUnitVectors(up, this.axis.normalize());
        this.place(face, color, (x + a) / 2, (y + b) / 2, (z + c) / 2, r, length / 2 + r * 0.76, r);
      };
      const blink = o.reduced ? 1 : Math.min(1, Math.abs(((t + 1.4) % 3.95) - 2.9) * 12);
      const ink = '#12172f';
      ball(skin, 0, 0, 0, 0.655, 0.61, 0.595);
      for (const sign of [-1, 1]) {
        const x = 0.227 * sign;
        const tipX = sign * 0.418 - dx * (o.boost ? 0.25 : 0.1) + 0.052 * Math.sin(t * 6 + sign);
        const tipY = 0.91 + 0.046 * Math.sin(t * 9 + sign * 1.7);
        const bend = sign * 0.298 - dx * 0.072;
        link(skin, x, 0.485, 0.03, bend, 0.746, 0.09, 0.037);
        link(skin, bend, 0.733, 0.09, tipX, tipY, 0.12, 0.03);
        ball('#ffbb27', tipX, tipY, 0.12, 0.103 + 0.008 * Math.sin(t * 5 + sign));
        ball('#fffbb0', tipX - 0.016, tipY + 0.03, 0.168, 0.068);
        if (this.lights) {
          const glow = 0.34 + 0.045 * Math.sin(t * 5 + sign);
          this.place(this.lights, null, tipX - 0.018, tipY + 0.02, 0.24, glow, glow, 1);
        }

        if (blink < 0.24 || hurt > 0.33) {
          link(ink, x - 0.122, 0.015, 0.55, x, 0.09, 0.58, 0.024);
          link(ink, x, 0.09, 0.58, x + 0.122, 0.015, 0.55, 0.024);
        } else {
          const px = x + dx * 0.028 - sign * 0.014,
            py = 0.056 - dy * 0.032;
          ball(ink, x, 0.06, 0.5, 0.198, 0.245 * blink, 0.131);
          ball('#fffbea', x, 0.05, 0.524, 0.184, 0.224 * blink, 0.133);
          ball(ink, px, py, 0.619, 0.137, 0.173 * blink, 0.089);
          ball('#ffffff', px - 0.041, py + 0.07 * blink, 0.696, 0.043, 0.043 * blink, 0.028);
          if (!this.tiny) ball('#a7ecff', px + 0.058, py - 0.028 * blink, 0.7, 0.019);
        }
        ball('#ff8594', sign * 0.37, -0.174, 0.464, 0.101, 0.054, 0.046);
      }
      if (meal > 0.08) {
        ball('#491329', 0, -0.228, 0.562, 0.147, 0.064 + meal * 0.067, 0.05);
        ball('#ff6988', 0, -0.26 - meal * 0.033, 0.597, 0.093, 0.025 + meal * 0.023, 0.017);
      } else {
        const smile = hurt > 0.33 ? -0.058 : 0.065;
        for (let i = -5; i < 5; i++) {
          link(
            '#3d1424',
            i * 0.03,
            -0.226 + smile * ((i * i) / 25 - 0.5),
            0.557,
            (i + 1) * 0.03,
            -0.226 + smile * ((i + 1) ** 2 / 25 - 0.5),
            0.557,
            0.022,
          );
        }
      }
      flush(face);
      if (this.lights) flush(this.lights);
    }

    update(points, timeSec, opts = {}) {
      if (!points || !points.length) return this.hide();
      this.allocate(points.length * 2, !!opts.tiny);
      this.root.visible = true;
      const skin = window.GardenWorm.skins[opts.skin] || window.GardenWorm.skins[0];
      const color = opts.color || skin.color;
      const t = opts.reduced ? 0 : timeSec + (Number(opts.skin) || 0) * 0.73;
      const s = opts.scale || 1;
      const meal = Math.min(1, Math.max(0, opts.eat || 0));
      const hurt = Math.min(1, Math.max(0, opts.hurt || 0));
      const head = points[0];
      let dx = [0, 1, 0, -1][opts.dir] || 0,
        dy = [-1, 0, 1, 0][opts.dir] || 0;
      if (adjacent(head, points[1])) {
        const vx = head.x - points[1].x,
          vy = head.y - points[1].y;
        const length = Math.hypot(vx, vy);
        if (length > 0.01) {
          dx = dx * 0.33 + (vx / length) * 0.67;
          dy = dy * 0.33 + (vy / length) * 0.67;
        }
      }
      const u = this.uniforms;
      u.time.value = t;
      u.cream.value.set(opts.color ? '#ffefac' : skin.light);
      u.boost.value = opts.boost ? 1 : 0;
      u.shield.value = opts.shield ? 1 : 0;
      u.hurt.value = hurt;
      u.ghost.value = opts.ghost ? 1 : 0;
      this.body.material.transparent = this.face.material.transparent = !!opts.ghost;
      // On an uphill turn lift the chin clear of the first body ring.
      const lift = Math.max(0, -dy);
      this.spine(points, s, t, opts.reduced ? 0 : meal, color, lift);
      this.roll = -0.114 * dx + 0.044 * Math.sin(t * 5);
      this.look = 0.085 * dx;
      const squash = opts.reduced ? 0 : 0.018 * Math.cos(t * 7) + 0.071 * meal;
      this.face.scale.set(s * (1 + squash), s * (1 - squash * 0.48), s);
      this.face.position.set(head.x, (0.643 + lift * 0.113 + 0.036 * Math.sin(t * 7)) * s, head.y);
      this.expression(color, dx, dy, t, meal, hurt, opts);
      if (opts.shield && !this.shield) {
        this.shield = bubble();
        this.root.add(this.shield);
      }
      if (this.shield) {
        this.shield.visible = !!opts.shield;
        this.shield.position.copy(this.face.position);
        this.shield.scale.setScalar(s * (0.822 + 0.024 * Math.sin(t * 4)));
      }
    }

    hide() {
      this.root.visible = false;
    }

    dispose() {
      this.root.removeFromParent();
      while (this.root.children.length) remove(this.root.children[0]);
    }
  }

  window.GardenWorm3D = GardenWorm3D;
})(window.THREE);
