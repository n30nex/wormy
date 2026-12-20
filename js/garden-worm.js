/* Garden worms. Coordinates are cell centers in canvas pixels, head first. */
(function () {
  'use strict';

  var TAU = Math.PI * 2;
  var skins = [
    {
      name: 'Pip',
      color: '#a0e937',
      light: '#f7ff94',
      shade: '#46b723',
      deep: '#087548',
      rim: '#94ffe5',
    },
    {
      name: 'Ripple',
      color: '#47e6f3',
      light: '#c6fff6',
      shade: '#278bdb',
      deep: '#354392',
      rim: '#efbdff',
    },
    {
      name: 'Mochi',
      color: '#ff84ab',
      light: '#fff2bc',
      shade: '#e23f79',
      deep: '#922668',
      rim: '#ffd1f8',
    },
    {
      name: 'Ember',
      color: '#ffad36',
      light: '#fff994',
      shade: '#ed5b27',
      deep: '#aa2441',
      rim: '#ffbd81',
    },
    {
      name: 'Dusk',
      color: '#b695ff',
      light: '#ffe5ff',
      shade: '#8247df',
      deep: '#432494',
      rim: '#64e8ff',
    },
    {
      name: 'Mint',
      color: '#55edac',
      light: '#e1ffac',
      shade: '#10b791',
      deep: '#01617a',
      rim: '#a0fbff',
    },
  ];

  function customSkin(hex) {
    if (hex.length === 4) hex = hex.replace(/[^#]/g, '$&$&');
    var rgb = [1, 3, 5].map(function (i) {
      return parseInt(hex.slice(i, i + 2), 16);
    });
    function tint(to, amount) {
      return (
        'rgb(' +
        rgb
          .map(function (v, i) {
            return Math.round(v + (to[i] - v) * amount);
          })
          .join(',') +
        ')'
      );
    }
    return {
      color: hex,
      light: tint([255, 255, 195], 0.7),
      shade: tint([10, 15, 55], 0.3),
      deep: tint([10, 15, 55], 0.63),
      rim: tint([165, 245, 255], 0.6),
    };
  }

  function oval(c, x, y, rx, ry, color, angle) {
    c.fillStyle = color;
    c.beginPath();
    c.ellipse(x, y, rx, ry, angle || 0, 0, TAU);
    c.fill();
  }

  function line(c, x, y, cx, cy, endX, endY, width, color) {
    c.beginPath();
    c.moveTo(x, y);
    c.quadraticCurveTo(cx, cy, endX, endY);
    c.lineWidth = width;
    c.strokeStyle = color;
    c.stroke();
  }

  function star(c, x, y, r, color) {
    c.fillStyle = color;
    c.beginPath();
    c.moveTo(x, y - r);
    c.quadraticCurveTo(x, y, x + r * 0.8, y);
    c.quadraticCurveTo(x, y, x, y + r);
    c.quadraticCurveTo(x, y, x - r * 0.8, y);
    c.quadraticCurveTo(x, y, x, y - r);
    c.fill();
  }

  // All cached art uses the same [-1, 1] coordinate system. Keep expensive
  // gradient construction out of the render loop, including for long worms.
  function paint(res, draw) {
    var img = document.createElement('canvas');
    res = Math.max(6, Math.ceil(res));
    img.width = img.height = res;
    var c = img.getContext('2d');
    c.scale(res / 2, res / 2);
    c.translate(1, 1);
    c.lineCap = 'round';
    draw(c);
    return img;
  }

  function stamp(c, img, x, y, rx, ry) {
    ry = ry || rx;
    c.drawImage(img, x - rx, y - ry, rx * 2, ry * 2);
  }

  function halo(color) {
    return paint(96, function (c) {
      var g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, color);
      g.addColorStop(1, color + '00');
      oval(c, 0, 0, 1, 1, g);
    });
  }

  // The light and cool bounce stay in world space as the body turns. The
  // broad key, translucent rim, wet surface reflections and contact shadow
  // belong to each individual ring.
  function shell(s, size, head, marked) {
    return paint(size * (head ? 1.7 : 1.2), function (c) {
      c.scale(0.8, 0.8);
      var contact = c.createRadialGradient(0, 0.02, 0.9, 0, 0.02, 1.21);
      contact.addColorStop(0, 'rgba(6,18,33,0.74)');
      contact.addColorStop(0.5, 'rgba(6,18,33,0.23)');
      contact.addColorStop(1, 'rgba(6,18,33,0)');
      oval(c, 0, 0.02, 1.21, 1.21, contact);
      oval(c, 0, 0, 1, 1, '#142b32');

      var key = c.createRadialGradient(-0.34, -0.65, 0, -0.13, -0.22, 1.22);
      key.addColorStop(0, s.light);
      key.addColorStop(0.47, s.color);
      key.addColorStop(0.72, s.shade);
      key.addColorStop(0.92, s.deep);
      key.addColorStop(1, s.rim);
      oval(c, 0, 0, 0.97, 0.97, key);
      c.clip();

      if (head) {
        var belly = c.createLinearGradient(0, 0.24, 0, 0.98);
        belly.addColorStop(0, '#ffffbb');
        belly.addColorStop(0.62, s.light);
        belly.addColorStop(1, s.shade);
        c.globalAlpha = 0.75;
        oval(c, 0, 0.81, 0.88, 0.56, belly);
        c.globalAlpha = 1;
      }

      var edge = c.createRadialGradient(0, 0, 0.77, 0, 0, 0.98);
      edge.addColorStop(0, 'transparent');
      edge.addColorStop(1, s.rim);
      c.globalAlpha = 0.58;
      oval(c, 0, 0, 1, 1, edge);
      c.globalAlpha = 1;
      c.beginPath();
      c.arc(0, 0, 0.92, 3.38, 5.1);
      c.strokeStyle = s.light;
      c.lineWidth = 0.067;
      c.stroke();
      oval(c, -0.41, -0.66, 0.225, 0.075, '#ffffffab', -0.47);
      oval(c, -0.67, -0.46, 0.063, 0.049, '#fffdeaaa', -0.82);
      oval(c, 0.72, 0.44, 0.16, 0.038, '#ffffff63', -0.98);
      if (marked) {
        c.globalAlpha = 0.86;
        oval(c, 0.35, -0.53, 0.126, 0.11, s.light, 0.5);
        oval(c, 0.57, -0.34, 0.065, 0.075, s.light);
        oval(c, -0.33, 0.38, 0.081, 0.077, s.light);
      }
    });
  }

  function eye(c) {
    oval(c, 0, 0, 1, 1, '#243039');
    var g = c.createLinearGradient(0, -1, 0, 1);
    g.addColorStop(0, '#e0fbff');
    g.addColorStop(0.47, '#ffffff');
    g.addColorStop(1, '#ffedc0');
    oval(c, 0, 0.03, 0.91, 0.91, g);
  }

  function iris(c) {
    var g = c.createLinearGradient(0, -1, 0, 1);
    g.addColorStop(0, '#080f25');
    g.addColorStop(0.58, '#141634');
    g.addColorStop(0.86, '#405881');
    g.addColorStop(1, '#132235');
    oval(c, 0, 0, 1, 1, g);
    oval(c, 0, -0.1, 0.77, 0.82, '#0a1026');
    oval(c, -0.31, -0.39, 0.335, 0.274, 'white');
    oval(c, 0.43, 0.2, 0.146, 0.12, '#fffdea');
    line(c, -0.42, 0.75, -0.26, 0.84, 0.03, 0.82, 0.066, '#9deaff');
  }

  function lamp(c) {
    var g = c.createRadialGradient(-0.3, -0.5, 0, 0, 0, 1);
    g.addColorStop(0, '#fffffa');
    g.addColorStop(0.5, '#fff970');
    g.addColorStop(0.82, '#ffad1c');
    g.addColorStop(1, '#ffe27a');
    oval(c, 0, 0, 1, 1, g);
    oval(c, -0.35, -0.45, 0.27, 0.19, '#fff', -0.44);
  }

  var shared = {};
  var cache = new Map();
  function getArt(options, size) {
    if (!shared[size]) {
      shared[size] = {
        shadow: halo('#021123'),
        spark: halo('#ffd43a'),
        blush: halo('#ff4469'),
        shield: halo('#43eeff'),
        eye: paint(size * 0.46, eye),
        iris: paint(size * 0.35, iris),
        lamp: paint(size * 0.21, lamp),
      };
    }
    var s = skins[Number(options.skin)] || skins[0];
    var hex = options.color;
    var color = /^#([\da-f]{3}|[\da-f]{6})$/i.test(hex) ? hex : s.color;
    var key = color + ':' + size;
    var art = cache.get(key);
    if (!art) {
      if (cache.size >= 16) cache.delete(cache.keys().next().value);
      if (s.color !== color) {
        s =
          skins.find(function (skin) {
            return skin.color === color;
          }) || customSkin(color);
      }
      art = {
        common: shared[size],
        skin: s,
        head: shell(s, size, true),
        plain: shell(s, size),
        dotted: shell(s, size, false, true),
      };
      cache.set(key, art);
    }
    return art;
  }

  // Keep a stable two rings per cell as the interpolated spine stretches
  // through corners. A gap from wrapping or teleporting splits the spline.
  function spine(body, size, time, meal) {
    var points = [];
    function close(a, b) {
      if (!a || !b) return false;
      var x = a.x - b.x,
        y = a.y - b.y;
      return x * x + y * y < size * size * 2.56;
    }
    function add(x, y, index) {
      var remaining = body.length - index - 1;
      var taper = 1 - 0.42 * Math.pow(Math.max(0, 1 - remaining / 1.8), 2);
      var ripple = meal ? Math.max(0, 1 - Math.abs(index - (1 - meal) * 5)) * meal : 0;
      var r = 0.466 * taper * (1 + Math.sin(time * 8 - index * 2.5) * 0.027 + ripple * 0.26);
      points.push({ x: x / size, y: y / size, r: r, index: index });
    }
    for (var i = 0; i < body.length; i++) {
      var p = body[i],
        prev = body[i - 1],
        next = body[i + 1];
      var before = close(prev, p),
        after = close(p, next);
      if (before) add((p.x + prev.x) / 2, (p.y + prev.y) / 2, i - 0.5);
      if (before && after) {
        add((prev.x + p.x * 6 + next.x) / 8, (prev.y + p.y * 6 + next.y) / 8, i);
      } else {
        add(p.x, p.y, i);
      }
    }
    return points;
  }

  function feelers(c, art, t, dx, boost) {
    for (var side = -1; side <= 1; side += 2) {
      var x = side * 0.67 - dx * (boost ? 0.44 : 0.17) + Math.sin(t * 6 + side) * 0.09;
      var y = -1.39 + 0.078 * Math.sin(t * 9 + side * 1.5);
      var start = side * 0.36,
        bend = side * 0.41 - dx * 0.1;
      line(c, start, -0.71, bend, -1.22, x, y, 0.138, '#163d3c');
      line(c, start, -0.71, bend, -1.22, x, y, 0.07, art.skin.light);
      stamp(c, art.common.spark, x, y, 0.43);
      stamp(c, art.common.lamp, x, y, 0.154 + 0.012 * Math.sin(t * 5 + side));
    }
  }

  function face(c, common, dx, dy, t, eat, hurt, reduced) {
    var blink = reduced ? 1 : Math.min(1, Math.abs(((t + 1.4) % 3.95) - 2.9) * 12);
    c.translate(dx * 0.117, dy * 0.103);
    for (var side = -1; side <= 1; side += 2) {
      var x = 0.357 * side;
      stamp(c, common.blush, side * 0.556, 0.295, 0.281, 0.158);
      oval(c, side * 0.556, 0.295, 0.14, 0.073, '#ff838ac9', -side * 0.26);
      oval(c, side * 0.59, 0.261, 0.032, 0.021, '#fff8ea');
      if (blink < 0.19 || hurt > 0.33) {
        line(c, x - 0.202, -0.033, x, -0.215, x + 0.202, -0.033, 0.07, '#161936');
      } else {
        stamp(c, common.eye, x, -0.09, 0.292, 0.366 * blink);
        stamp(
          c,
          common.iris,
          x + dx * 0.057 - side * 0.025,
          -0.084 + dy * 0.054 * blink,
          0.207,
          0.273 * blink,
        );
      }
    }
    if (hurt > 0.33) {
      line(c, -0.15, 0.46, 0, 0.24, 0.15, 0.46, 0.061, '#3c1830');
      return;
    }
    var w = 0.202 + eat * 0.048;
    var bottom = 0.599 + eat * 0.335;
    c.beginPath();
    c.moveTo(-w, 0.34);
    c.quadraticCurveTo(0, 0.445 - eat * 0.2, w, 0.34);
    c.quadraticCurveTo(0, bottom, -w, 0.34);
    c.fillStyle = '#551937';
    c.fill();
    c.lineWidth = 0.046;
    c.strokeStyle = '#34162e';
    c.stroke();
    c.clip();
    oval(c, 0.03, (bottom + 0.34) / 2, 0.128 + 0.06 * eat, 0.05 + eat * 0.104, '#ff7793');
  }

  function draw(ctx, body, size, time, options) {
    if (!body || !body.length || !(size > 0)) return;
    var o = options || {};
    var t = o.reduced ? 0 : (time || 0) + (Number(o.skin) || 0) * 0.73;
    var meal = Math.min(1, Math.max(0, o.eat || 0));
    var hurt = Math.min(1, Math.max(0, o.hurt || 0));
    // Match the texture resolution to the physical pixel footprint. Large
    // source images shimmer when the eyes are only a handful of pixels wide.
    var matrix = ctx.getTransform && ctx.getTransform();
    var pixels = size * (matrix ? Math.hypot(matrix.a, matrix.b) : 1);
    var resolution = 16;
    while (resolution < pixels && resolution < 128) resolution *= 2;
    var art = getArt(o, resolution);
    var common = art.common;
    var rings = spine(body, size, t, o.reduced ? 0 : meal);
    var head = rings[0];
    var dx = [0, 1, 0, -1][o.dir] || 0,
      dy = [-1, 0, 1, 0][o.dir] || 0;
    if (rings[1] && rings[1].index === 0.5) {
      var vx = head.x - rings[1].x,
        vy = head.y - rings[1].y;
      var d = Math.sqrt(vx * vx + vy * vy);
      if (d > 0.01) {
        dx = dx * 0.33 + (vx / d) * 0.67;
        dy = dy * 0.33 + (vy / d) * 0.67;
      }
    }
    ctx.save();
    ctx.scale(size, size);
    ctx.lineCap = 'round';
    ctx.imageSmoothingEnabled = true;
    var opacity = ctx.globalAlpha * (o.ghost ? 0.55 : 1);
    var i, p;
    ctx.globalAlpha = opacity * 0.82;
    for (i = rings.length - 1; i >= 0; i--) {
      p = rings[i];
      var r = i ? p.r : 0.66;
      stamp(ctx, common.shadow, p.x + 0.066, p.y + 0.194, r * 1.54, r * 1.4);
      if (o.shield || o.boost) {
        stamp(ctx, o.shield ? common.shield : common.spark, p.x, p.y, r * 1.89);
      }
    }
    ctx.globalAlpha = opacity;
    for (i = rings.length - 1; i > 0; i--) {
      p = rings[i];
      stamp(ctx, p.index % 1.5 ? art.plain : art.dotted, p.x, p.y, p.r * 1.25);
      if (hurt > 0 && i % 3 === 1) {
        ctx.globalAlpha = opacity * hurt;
        stamp(ctx, common.blush, p.x, p.y, p.r);
        ctx.globalAlpha = opacity;
      }
      if (o.boost && i % 3 === 0 && !o.reduced) {
        var f = (t * 3 + i * 0.37) % 1;
        var a = i * 2.4 + t;
        var reach = p.r * (1 + f);
        star(ctx, p.x + Math.cos(a) * reach, p.y + Math.sin(a) * reach, (1 - f) * 0.187, '#fff598');
      }
    }
    ctx.translate(head.x, head.y - 0.03 * Math.sin(t * 7));
    ctx.rotate(dx * 0.154 + Math.sin(t * 5) * 0.043);
    if (o.shield) {
      ctx.beginPath();
      ctx.arc(0, 0, 0.814, 0, TAU);
      ctx.fillStyle = '#78deff20';
      ctx.fill();
      ctx.lineWidth = 0.041;
      ctx.strokeStyle = '#acffff';
      ctx.stroke();
      star(ctx, Math.cos(t * 3) * 0.814, Math.sin(t * 3) * 0.814, 0.183, '#fff');
    }
    var squash = o.reduced ? 0 : 0.018 * Math.cos(t * 7) + 0.08 * meal;
    ctx.scale(0.665 * (1 + squash), 0.626 * (1 - squash * 0.48));
    feelers(ctx, art, t, dx, o.boost);
    stamp(ctx, art.head, 0, 0, 1.25);
    face(ctx, common, dx, dy, t, meal, hurt, o.reduced);
    ctx.restore();
  }

  globalThis.GardenWorm = { draw: draw, skins: skins };
})();
