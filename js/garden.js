(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const { Scene, biomes, fireflies } = GardenScene;
  const panel = $('panel'),
    canvas = $('arena'),
    scene = new Scene(canvas);
  const audio = GardenAudio;
  const modes = { tour: 'Garden Quest', daily: 'Daily Dash', endless: 'Endless', zen: 'Zen Garden' };
  const icons = {
    camera: 'M3 7h4l2-3h6l2 3h4v13H3z M15.5 13a3.5 3.5 0 1 1-7 0a3.5 3.5 0 1 1 7 0',
    help: 'M9 8a3.2 3.2 0 1 1 5 2.7C12.2 12 12 12.6 12 14m0 4v.15 M22 12a10 10 0 1 1-20 0a10 10 0 1 1 20 0',
    sound: 'M3 9h4l5-5v16l-5-5H3z M16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14',
    mute: 'M3 9h4l5-5v16l-5-5H3z M16 9l6 6m0-6-6 6',
    full: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5',
    settings:
      'M9.6 2h4.8l.7 2.7 2 .95 2.7-.55 2.3 4.1-2 2v2l2 2-2.4 4.1-2.6-.6-2 1-.7 2.3H9.6l-.8-2.4-2-1-2.6.6-2.3-4 1.9-2v-2l-2-2L4.3 5l2.5.65 2-1z M15.3 12a3.3 3.3 0 1 1-6.6 0a3.3 3.3 0 1 1 6.6 0',
    play: 'M5 4Q5 1 8 3L20 10.5Q22 12 20 13.5L8 21Q5 23 5 20Z',
    heart: 'M12 21S2 15 2 8.5C2 3 8 1 12 6 16 1 22 3 22 8.5 22 15 12 21 12 21Z',
    close: 'M6 6l12 12M18 6 6 18',
    pause: 'M7 5v14h2V5zM15 5v14h2V5z',
    up: 'M5 15l7-7 7 7',
    down: 'M5 9l7 7 7-7',
    left: 'M15 5l-7 7 7 7',
    right: 'M9 5l7 7-7 7',
    zap: 'M14 2 4 14h7l-1 8 10-12h-7z',
    clock: 'M22 12a10 10 0 1 1-20 0a10 10 0 1 1 20 0M12 6v6l4 2',
    leaf: 'M21 3C10 3 0 6 5 18c12 5 16-6 16-15zM3 21l11-11',
    infinity: 'M12 12C6 1 2 8 2 12s4 11 10 0 10-4 10 0-4 11-10 0Z',
    home: 'M2 11l10-9 10 9m-3-3v13h-5v-7h-4v7H5V8',
    retry: 'M4 10a8.4 8.4 0 1 1 2 8m-2-14v6h6',
    lock: 'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3',
    online: 'M2 12a10 10 0 1 1 20 0a10 10 0 1 1-20 0M2 12h20M12 2q-8 10 0 20 8-10 0-20',
    local: 'M2 5h20v14H2zM6 9h.1m4 0h.1m4 0h.1m4 0h.1M7 14h10',
  };
  const icon = (name, cls = '') =>
    '<svg class="' +
    cls +
    '" aria-hidden="true" viewBox="0 0 24 24"><path d="' +
    icons[name] +
    '"/></svg>';
  document.querySelectorAll('[data-icon]').forEach((el) => (el.innerHTML = icon(el.dataset.icon)));

  // Persist a small progression record per browser, including a daily personal best.
  const data = {
    skin: 0,
    sound: true,
    music: true,
    grid: true,
    depth: true,
    camera: 'follow',
    reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
    stage: 1,
    cleared: {},
    best: {},
  };
  const key = 'wormy:garden:1';
  try {
    Object.assign(data, JSON.parse(localStorage.getItem(key)));
  } catch {}
  let view;
  function renderer() {
    if (!data.depth) return null;
    if (view === undefined) view = window.Garden3D?.create(resize) || null;
    return view?.available ? view : null;
  }
  function following() {
    return data.camera === 'follow' && !data.reduced;
  }
  function save() {
    try {
      localStorage.setItem(key, JSON.stringify(data));
    } catch {}
  }
  const touch = () => matchMedia('(pointer:coarse)').matches || innerWidth <= 680;
  const day = () => Number(new Date().toISOString().slice(0, 10).replaceAll('-', ''));
  const biome = (level) => Math.floor((level - 1) / 10) % 6;
  const worldArt = (i) =>
    '<div class="world w' + i + '"><img alt="" src="gfx/world' + (i < 3 ? 'A' : 'B') + '.webp"></div>';
  let g = null,
    world = 0,
    page = '',
    last = performance.now(),
    endAt = 0,
    seed,
    levelAtStart,
    preset;
  function updateOptions() {
    document.body.classList.toggle('reduced', data.reduced);
    const mute = document.querySelector('[data-action="mute"]');
    mute.innerHTML = icon(data.sound ? 'sound' : 'mute');
    mute.title = data.sound ? 'Mute sound' : 'Enable sound';
    mute.setAttribute('aria-label', mute.title);
    audio.update(data.sound, data.music, false);
  }
  function resize() {
    $('flies').width = innerWidth;
    $('flies').height = innerHeight;
    if (!g) return;
    const wrap = $('run'),
      style = getComputedStyle(wrap);
    const w = wrap.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const header = wrap.querySelector('header'),
      footer = wrap.querySelector('footer');
    header.style.width = footer.style.width = w + 'px';
    const h =
      wrap.clientHeight -
      parseFloat(style.paddingTop) -
      parseFloat(style.paddingBottom) -
      2 * parseFloat(style.gap) -
      header.offsetHeight -
      footer.offsetHeight;
    const size = Math.max(2, Math.floor(Math.min(w / g.w, h / g.h) * 4) / 4);
    const depth = renderer();
    $('camera').hidden = !depth || data.reduced;
    $('camera').querySelector('span').textContent = following() ? 'Follow' : 'Board';
    $('camera').title = following() ? 'Show full board (C)' : 'Follow your worm (C)';
    $('camera').setAttribute('aria-label', $('camera').title);
    $('field').classList.toggle('play3d', !!depth);
    $('field').classList.toggle('follow', following());
    if (depth) {
      const width = Math.floor(Math.min(w, h * 2.5));
      const height = Math.floor(Math.min(h, w * 1.8));
      const ratio = Math.min(devicePixelRatio, 2, Math.sqrt(2500000 / (width * height)));
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      header.style.width = footer.style.width = canvas.style.width = width + 'px';
      canvas.style.height = height + 'px';
      depth.attach(canvas);
    } else {
      view?.detach();
      const pixels = Math.max(2, Math.round(size * Math.min(devicePixelRatio, 2)));
      canvas.width = g.w * pixels;
      canvas.height = g.h * pixels;
      header.style.width = footer.style.width = canvas.style.width = g.w * size + 'px';
      canvas.style.height = g.h * size + 'px';
    }
  }
  addEventListener('resize', resize);
  function show(name, heading, html) {
    page = name;
    $('heading').textContent = heading;
    $('content').innerHTML = html;
    if (!panel.open) panel.showModal();
    panel.scrollTop = 0;
  }
  function dismiss() {
    page = '';
    panel.close();
    last = performance.now();
  }
  function close() {
    if (g && endAt) home();
    else if (g && page !== 'pause') pause();
    else dismiss();
  }
  function home() {
    view?.detach();
    g = null;
    endAt = 0;
    dismiss();
    $('home').hidden = false;
    $('run').hidden = true;
  }
  function option(action, title, text, mark, href) {
    const tag = href ? 'a' : 'button';
    return (
      '<' +
      tag +
      (href ? ' href="' + href + '"' : ' data-action="' + action + '"') +
      ' class="option">' +
      (icons[mark] ? icon(mark) : '<i class="art ' + mark + '"></i>') +
      '<span>' +
      title +
      '<small>' +
      text +
      '</small></span>' +
      icon('right') +
      '</' +
      tag +
      '>'
    );
  }
  const mini = (name, label, mark) =>
    '<button class="mini" data-action="' + name + '">' + (mark ? icon(mark) : '') + label + '</button>';
  const primary = (name, label) =>
    '<button class="primary" data-action="' + name + '">' + label + '</button>';
  function worlds(index = biome(data.stage)) {
    world = index;
    let stages = '';
    for (let i = 1; i <= 10; i++) {
      const n = world * 10 + i,
        done = !!data.cleared[n],
        open = done || i === 1 || !!data.cleared[n - 1];
      const { label, target } = GardenGame.goalFor(n);
      const title = 'Stage ' + n + ' · ' + (open ? label + ' · ' + target : 'Locked');
      stages +=
        '<button class="stage ' +
        (done ? 'done' : open ? 'next' : '') +
        '" title="' +
        title +
        '" aria-label="' +
        title +
        '" data-level="' +
        n +
        '"' +
        (open ? '> ' + n : ' disabled>' + icon('lock')) +
        '</button>';
    }
    show(
      'worlds',
      'Worlds',
      '<div id="worldBanner">' +
        worldArt(index) +
        '<button class="round" data-action="prev" aria-label="Previous world">' +
        icon('left') +
        '</button>' +
        '<div>World ' +
        (world + 1) +
        ' of 6<strong>' +
        biomes[world][0] +
        '</strong></div>' +
        '<button class="round" data-action="next" aria-label="Next world">' +
        icon('right') +
        '</button></div>' +
        '<div id="stages">' +
        stages +
        '</div><p class="center">Start in any world. Clear a stage to unlock the next.</p>',
    );
  }
  function chooseMode() {
    const best = data.best.dailyDate === day() ? data.best.daily : 0;
    show(
      'modes',
      'Game modes',
      option(
        'play',
        'Garden Quest',
        'Stage ' + data.stage + ' · ' + biomes[biome(data.stage)][0],
        'map',
      ) +
        option('daily', 'Daily Dash', 'Two minutes on today’s map · Best ' + (best || 0), 'clock') +
        option(
          'endless',
          'Endless',
          'One life, ever faster rivals · Best ' + (data.best.endless || 0),
          'infinity',
        ) +
        option('zen', 'Zen Garden', 'Wrap around the garden with no lives to lose.', 'leaf') +
        option('friends', 'Friends', 'Online rooms or a shared keyboard.', 'friends'),
    );
  }
  function chooseSkin() {
    show(
      'worms',
      'Pick your worm',
      '<canvas id="preview" width="900" height="350"></canvas><div id="swatches">' +
        GardenWorm.skins
          .map(
            (s, i) =>
              '<button class="swatch" aria-pressed="' +
              (data.skin === i) +
              '" data-skin="' +
              i +
              '"><b></b>' +
              s.name +
              '</button>',
          )
          .join('') +
        '</div>' +
        primary('close', 'Done'),
    );
    document
      .querySelectorAll('.swatch b')
      .forEach((el, i) => (el.style.backgroundColor = GardenWorm.skins[i].color));
  }
  function preview(t) {
    const c = $('preview').getContext('2d');
    c.clearRect(0, 0, 900, 350);
    if (renderer()) {
      view.preview(c, t, data);
      return;
    }
    const points = Array.from({ length: 12 }, (_, i) => ({
      x: 752 - i * 56,
      y: 185 + 55 * Math.sin(i * 0.65 + t * 2 - 1.25),
    }));
    GardenWorm.draw(c, points, 104, t, { skin: data.skin, dir: 1, reduced: data.reduced });
  }
  function settings() {
    const list = {
      sound: 'Sound',
      music: 'Music',
      depth: '3D graphics',
      grid: 'Show grid',
      reduced: 'Reduce motion',
    };
    show(
      'settings',
      'Settings',
      Object.keys(list)
        .map(
          (k) =>
            '<button class="option toggle" aria-pressed="' +
            data[k] +
            '" data-toggle="' +
            k +
            '"><span>' +
            list[k] +
            '</span><b></b></button>',
        )
        .join('') +
        (data.depth && !renderer() ? '<p>WebGL is unavailable. Playing in 2D.</p>' : '') +
        mini('help', 'How to play', 'help') +
        '<a class="center muted" href="https://github.com/n30nex/wormy" rel="noopener" target="_blank">Wormy on GitHub · Based on Robert Flack’s Wormy</a>',
    );
  }
  function help() {
    show(
      'help',
      'How to play',
      '<p><strong>Swipe or use the arrows or WASD.</strong> Hold Boost or Space to sprint. Pause with Esc. Avoid rocks, edges, rivals and your own tail.</p>' +
        '<p>Tap the camera or press C to switch between following your worm and seeing the whole board. Reduce motion locks the camera to the board.</p>' +
        '<p>Meet the goal at the top of the board. Eat again within four seconds to multiply points up to 5×. Purple portals carry you across the map.</p>' +
        [
          ['gold', 'Gold fruit gives 100 points and three extra segments.'],
          ['shield', 'A shield saves you from one crash.'],
          ['magnet', 'A magnet pulls nearby fruit to you for eight seconds.'],
        ]
          .map(([item, desc]) => '<p class="guide"><i class="item ' + item + '"></i>' + desc + '</p>')
          .join('') +
        primary('close', 'Got it'),
    );
  }
  function friends() {
    show(
      'friends',
      'Play with friends',
      option('', 'Online rooms', 'Create a room or join with a code.', 'online', 'arena.html') +
        option('', 'Shared keyboard', 'Play together on one device.', 'local', 'arena.html?local') +
        '<p>Classic arena rules apply. The longest worm wins when it reaches 100 segments and triples the runner-up’s length.</p>' +
        '<p>Up to three players per keyboard. Join with <strong>Enter</strong>, <strong>E</strong> or <strong>O</strong>.</p>',
    );
  }

  function setStage() {
    world =
      g.mode === 'tour' ? biome(g.level) : g.mode === 'endless' ? (g.level - 1) % 6 : Math.abs(seed) % 6;
    $('scenery').innerHTML = worldArt(world);
    $('modeName').textContent = g.mode === 'tour' ? 'Stage ' + g.level : modes[g.mode];
    $('stageName').textContent = biomes[world][0];
    $('goalLabel').textContent = g.goal ? g.goal.label : g.mode === 'daily' ? 'Time' : 'Fruit';
  }
  function start(mode = 'tour', level = data.stage, repeat = false) {
    if (!repeat) {
      levelAtStart = mode === 'tour' ? level : 1;
      seed =
        mode === 'daily' ? day() : mode === 'tour' ? 609975 : Math.floor(Math.random() * 2147483647);
      const tall = innerHeight > innerWidth;
      preset = tall ? { cols: 19, rows: 26 } : { cols: 32, rows: 19 };
    }
    g = new GardenGame({ mode, level: levelAtStart, seed, ...preset });
    scene.hurt = scene.eat = 0;
    scene.particles.length = 0;
    endAt = 0;
    dismiss();
    $('home').hidden = true;
    $('run').hidden = false;
    setStage();
    hud();
    resize();
    audio.fx('start');
  }
  function pause() {
    if (!g || endAt) return;
    g.boost = false;
    show(
      'pause',
      'Paused',
      '<p class="center">' +
        biomes[world][0] +
        ' · ' +
        g.score +
        ' points</p>' +
        primary('close', 'Resume') +
        '<div class="row">' +
        mini('retry', 'Restart', 'retry') +
        mini('home', 'Home', 'home') +
        '</div>' +
        mini('settings', 'Settings', 'settings'),
    );
  }
  function record() {
    if (g.mode === 'tour' && g.status === 'won') {
      data.cleared[g.level] = Math.max(1, g.score, data.cleared[g.level] || 0);
      data.stage = g.level < 60 ? g.level + 1 : 60;
      if (g.level === 60) {
        for (let n = 1; n <= 60; n++)
          if (!data.cleared[n]) {
            data.stage = n;
            break;
          }
      }
    }
    if (g.mode === 'daily' && data.best.dailyDate !== seed) {
      data.best.dailyDate = seed;
      data.best.daily = 0;
    }
    data.best[g.mode] = Math.max(data.best[g.mode] || 0, g.score);
    save();
  }
  function finish() {
    const won = g.status === 'won';
    const heading = won
      ? Object.keys(data.cleared).length === 60
        ? 'All 60 stages clear!'
        : 'Stage clear!'
      : g.status === 'done'
        ? 'Time’s up!'
        : 'Game over';
    const again =
      won && g.level < 60 ? primary('advance', 'Next stage') : primary('retry', 'Play again');
    show(
      'result',
      heading,
      '<div class="result">' +
        g.score +
        '</div><p class="center">' +
        g.eaten +
        ' fruit · ' +
        (g.mode === 'tour'
          ? 'Stage ' + g.level + ' · Best ' + (data.cleared[g.level] || '—')
          : 'Best ' + data.best[g.mode]) +
        '</p>' +
        again +
        '<div class="row">' +
        (won && g.level < 60 ? mini('retry', 'Replay', 'retry') : '') +
        mini('home', 'Home', 'home') +
        '</div>',
    );
  }
  function write(id, text) {
    if ($(id).textContent !== String(text)) $(id).textContent = text;
  }
  function hud() {
    write('score', g.score);
    const secs = Math.ceil(g.timeLeft);
    write(
      'goal',
      g.goal
        ? g.goal.value + ' / ' + g.goal.target
        : g.mode === 'daily'
          ? Math.floor(secs / 60) + ':' + String(secs % 60).padStart(2, '0')
          : g.eaten,
    );
    if ($('life').dataset.lives !== g.mode + g.lives) {
      $('life').dataset.lives = g.mode + g.lives;
      $('life').setAttribute('aria-label', g.lives + ' lives');
      $('life').innerHTML =
        g.mode === 'zen'
          ? icon('infinity')
          : Array.from({ length: g.mode === 'endless' ? 1 : 3 }, (_, i) =>
              icon('heart', g.lives <= i ? 'empty' : ''),
            ).join('');
    }
    const bonus = [];
    if (g.combo > 1) bonus.push(g.combo + '× combo');
    if (g.shield) bonus.push('Shield');
    if (g.magnet > 0) bonus.push('Magnet ' + Math.ceil(g.magnet) + 's');
    write('bonus', bonus.join(' · '));
    $('boost').querySelector('b').style.width = g.energy + '%';
    $('ready').hidden = g.status !== 'ready';
    if (g.status === 'ready') {
      const title = g.goal
        ? g.goal.label + ' · ' + g.goal.target
        : g.mode === 'daily'
          ? 'Score big in two minutes'
          : 'No crashes · No timer';
      const msg =
        '<strong>' +
        title +
        '</strong>' +
        (touch() ? 'Swipe or tap to start' : 'Use arrows or WASD to start');
      if ($('ready').innerHTML !== msg) $('ready').innerHTML = msg;
    }
  }

  const actions = {
    camera: () => {
      if (!g || !renderer() || data.reduced) return;
      data.camera = following() ? 'board' : 'follow';
      save();
      resize();
    },
    play: () => start(),
    worlds: () => worlds(),
    worms: chooseSkin,
    modes: chooseMode,
    friends,
    next: () => worlds((world + 1) % 6),
    prev: () => worlds((world + 5) % 6),
    settings,
    help,
    close,
    pause,
    home,
    retry: () => start(g.mode, levelAtStart, true),
    advance: () => start('tour', g.level + 1),
    daily: () => start('daily'),
    zen: () => start('zen'),
    endless: () => start('endless'),
    mute: () => {
      data.sound = !data.sound;
      save();
      updateOptions();
    },
    full: async () => {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else await document.documentElement.requestFullscreen();
      } catch {
        document.querySelector('.expand').hidden = true;
      }
    },
  };
  if (!document.fullscreenEnabled) document.querySelector('.expand').hidden = true;
  panel.addEventListener('cancel', (event) => {
    event.preventDefault();
    close();
  });
  panel.addEventListener('click', (e) => {
    if (e.target !== panel) return;
    const rect = panel.getBoundingClientRect();
    if (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    )
      close();
  });
  document.addEventListener('click', (e) => {
    const el = e.target.closest('button');
    if (!el || el.disabled) return;
    const { action, level, skin, toggle } = el.dataset;
    if (action) actions[action]();
    if (level) start('tour', Number(level));
    if (skin) {
      data.skin = Number(skin);
      document.querySelectorAll('.swatch').forEach((b) => b.setAttribute('aria-pressed', b === el));
      save();
    }
    if (toggle) {
      data[toggle] = !data[toggle];
      el.setAttribute('aria-pressed', data[toggle]);
      if (['depth', 'grid', 'reduced'].includes(toggle)) {
        resize();
        if (g) paint(performance.now() / 1000, 0);
        if (toggle === 'depth' && !view) settings();
      }
      updateOptions();
      save();
    }
    if (!level && !['play', 'retry', 'advance', 'zen', 'endless', 'daily'].includes(action))
      audio.fx('click');
  });
  const keys = {
    ArrowUp: 0,
    ArrowRight: 1,
    ArrowDown: 2,
    ArrowLeft: 3,
    KeyW: 0,
    KeyD: 1,
    KeyS: 2,
    KeyA: 3,
  };
  function steer(dir) {
    if (!panel.open && g && !endAt) g.turn(dir);
  }
  addEventListener('keydown', (e) => {
    if (e.repeat) return;
    audio.open();
    if (panel.open) return;
    if (!g) {
      if (e.code === 'Enter' && document.activeElement === document.body) start();
      return;
    }
    if (e.code in keys) steer(keys[e.code]);
    else if (e.code === 'KeyC') actions.camera();
    else if (e.code === 'Escape' || e.code === 'KeyP') pause();
    else if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      g.start();
      g.boost = true;
    } else if (e.code === 'Enter') g.start();
    else return;
    e.preventDefault();
  });
  addEventListener('keyup', (e) => {
    if (g && ['Space', 'ShiftLeft', 'ShiftRight'].includes(e.code)) g.boost = false;
  });
  addEventListener('pointerdown', () => audio.open(), { capture: true });
  let swipe;
  canvas.addEventListener('pointerdown', (e) => {
    swipe = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: false };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!swipe || swipe.id !== e.pointerId) return;
    const x = e.clientX - swipe.x,
      y = e.clientY - swipe.y;
    if (Math.max(Math.abs(x), Math.abs(y)) < 16) return;
    steer(Math.abs(x) > Math.abs(y) ? (x > 0 ? 1 : 3) : y > 0 ? 2 : 0);
    swipe = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: true };
  });
  canvas.addEventListener('pointerup', (e) => {
    if (swipe && !swipe.moved && swipe.id === e.pointerId && g && !panel.open) g.start();
    swipe = null;
  });
  canvas.addEventListener('pointercancel', () => {
    swipe = null;
  });
  $('dpad')
    .querySelectorAll('button')
    .forEach((b) => {
      b.onpointerdown = () => steer(Number(b.dataset.dir));
      b.onclick = (e) => {
        if (!e.detail) steer(Number(b.dataset.dir));
      };
    });
  $('boost').onpointerdown = (e) => {
    $('boost').setPointerCapture(e.pointerId);
    g.start();
    g.boost = true;
  };
  $('boost').onlostpointercapture = () => {
    if (g) g.boost = false;
  };
  function suspend() {
    if (g && !panel.open && !endAt) pause();
    audio.update(false, false, false);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) suspend();
  });
  addEventListener('blur', suspend);

  function paint(t, dt) {
    if (renderer()) view.play(scene, g, world, data, following(), t, dt);
    else scene.paint(g, world, data, t, dt);
  }
  function frame(now) {
    const t = now / 1000,
      dt = Math.min(0.15, (now - last) / 1000);
    last = now;
    audio.update(data.sound, data.music, !!g && !panel.open);
    if (!g) {
      if (page === 'worms') preview(data.reduced ? 0 : t);
      if (!panel.open) fireflies($('flies').getContext('2d'), data.reduced ? 0 : t);
    } else if (!panel.open) {
      if (!endAt) {
        g.tick(dt);
        for (const event of g.events.splice(0)) {
          scene.burst(event, data.reduced);
          audio.fx(event.type, event.combo);
          if (event.type === 'level') setStage();
          if (['win', 'lost', 'done'].includes(event.type)) {
            endAt = now + (data.reduced ? 100 : 800);
            record();
          }
        }
      }
      paint(t, dt);
      hud();
      if (endAt && now >= endAt) finish();
    }
    requestAnimationFrame(frame);
  }
  updateOptions();
  resize();
  requestAnimationFrame(frame);
})();
