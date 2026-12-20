// Plucked notes with a soft second harmonic. Advance the score from the visible
// game loop so no background timers or network requests are needed.
(function () {
  'use strict';
  let ctx,
    master,
    beat = 0,
    next = 0;
  const chords = [
    [48, 55, 64, 71, 74],
    [45, 52, 60, 67, 71],
    [41, 48, 57, 64, 67],
    [43, 50, 59, 62, 69],
  ];
  const melody = [2, 3, 4, 3, 1, 2, 4, 2, 3, 1, 3, 2, 4, 3, 2, 1];
  function open() {
    if (!window.AudioContext) return;
    if (!ctx) {
      ctx = new AudioContext();
      master = ctx.createGain();
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  }
  function note(midi, offset, length, volume, type = 'sine', slide = 0) {
    const at = ctx.currentTime + offset,
      tone = ctx.createOscillator(),
      env = ctx.createGain();
    const hz = 440 * Math.pow(2, (midi - 69) / 12);
    tone.type = type;
    tone.frequency.setValueAtTime(hz, at);
    if (slide) tone.frequency.exponentialRampToValueAtTime(hz * Math.pow(2, slide / 12), at + length);
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(volume, at + Math.min(0.027, length * 0.15));
    env.gain.exponentialRampToValueAtTime(0.0001, at + length);
    tone.connect(env).connect(master);
    tone.start(at);
    tone.stop(at + length + 0.01);
  }
  function fx(name, combo = 1) {
    if (!ctx) return;
    if (name === 'crash') return note(58, 0, 0.44, 0.11, 'triangle', -24);
    const sounds = {
      click: [74, 79],
      start: [60, 67, 72],
      spawn: [88],
      shield: [72, 81, 88],
      warp: [60, 64, 67, 71, 76],
      win: [67, 72, 76, 79, 84, 88],
      level: [72, 76, 79, 84],
      lost: [67, 63, 60, 55],
      done: [60, 64, 67, 72],
      eat: [69 + combo * 2, 76 + combo * 2],
    };
    const tune = sounds[name];
    if (!tune) return;
    const quick = name === 'click' || name === 'eat';
    tune.forEach((m, i) => {
      note(
        m,
        i * (quick ? 0.043 : 0.092),
        quick ? 0.21 : 0.74,
        quick ? 0.062 : 0.083,
        'sine',
        quick ? 2 : 0,
      );
      note(m + 12, i * (quick ? 0.043 : 0.092), 0.16, 0.012);
    });
  }
  function update(enabled, music, active) {
    if (!ctx) return;
    const volume = enabled && !document.hidden ? 1 : 0;
    if (master.gain.value !== volume) master.gain.value = volume;
    if (!music || !active || !volume || ctx.currentTime < next) return;
    const chord = chords[Math.floor(beat / 8) % 4];
    if (beat % 8 === 0) {
      note(chord[0] - 12, 0, 3.7, 0.044);
      note(chord[1], 0, 2.9, 0.026);
    }
    if (beat % 8 !== 7) {
      const pitch = chord[melody[beat % 16]];
      note(pitch, 0, 1.7, 0.023);
      note(pitch + 12, 0, 0.56, 0.006);
    }
    beat++;
    next = ctx.currentTime + 0.405;
  }
  globalThis.GardenAudio = { open, fx, update };
})();
