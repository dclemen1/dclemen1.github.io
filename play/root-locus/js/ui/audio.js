// Sound for Root Locus (plan.md WP-12, part 1). Everything is synthesized with the Web Audio API: no files.
// The setting is a dark, quiet place. Every sound is short, soft and sine/triangle based, with an attack of
// at least a few milliseconds and an exponential release, so nothing clicks or bites. Nothing here runs until
// start() is called from a user gesture, and no AudioContext is ever made in tests.

/** Bus gains before the user's sliders: effects are the loudest thing, ambience and music sit well under. */
export const BUS_DEFAULTS = Object.freeze({
  master: { volume: 0.8, muted: false },
  effects: { volume: 0.7, muted: false },
  ambience: { volume: 0.5, muted: false },
  music: { volume: 0.5, muted: true }, // off by default; unmuting it starts the pad
});

/** The buses, in the order Settings lists them. */
export const BUS_NAMES = Object.freeze(['master', 'effects', 'ambience', 'music']);

/**
 * Fills a saved `settings.audio` out to every bus, from BUS_DEFAULTS where a value is missing or invalid, so
 * old saves load. Returns a new object `{ master: { volume, muted }, ... }`.
 */
export function audioSettings(saved) {
  const out = {};
  for (const k of BUS_NAMES) {
    const v = saved && typeof saved === 'object' && saved[k] && typeof saved[k] === 'object' ? saved[k] : {};
    out[k] = {
      volume: typeof v.volume === 'number' && Number.isFinite(v.volume) ? Math.min(1, Math.max(0, v.volume)) : BUS_DEFAULTS[k].volume,
      muted: typeof v.muted === 'boolean' ? v.muted : BUS_DEFAULTS[k].muted,
    };
  }
  return out;
}

/** A bus's slider value 0..1 becomes a gain on a squared curve, so the low end of the slider is usable. */
const BUS_SCALE = Object.freeze({ master: 1, effects: 0.9, ambience: 0.35, music: 0.4 });

/** Minimum real seconds between two plays of the same sound (so 20x warp does not become noise). */
export const RATE_LIMIT = 0.08;

/** Drive ticks only when the held value changes by more than this share of the actuator's range. */
export const DRIVE_TICK_SHARE = 0.05;

/**
 * The effects. Each is a list of layers; a layer is one voice:
 *   wave: 'sine' | 'triangle' | 'noise'; f: start Hz (noise: filter centre); to: end Hz (glide, optional);
 *   at: start delay in s; dur: length in s; atk: attack in s (at least 0.006); peak: level (0..~0.2);
 *   filter: [type, Hz, Q] for noise voices.
 * The envelope is a linear rise over `atk`, then an exponential fall to silence at `dur`.
 */
export const SOUNDS = Object.freeze({
  click: [{ wave: 'triangle', f: 880, to: 700, dur: 0.06, atk: 0.006, peak: 0.07 }],
  run: [
    { wave: 'sine', f: 392, to: 440, dur: 0.16, atk: 0.01, peak: 0.1 },
    { wave: 'sine', f: 587, at: 0.07, dur: 0.2, atk: 0.01, peak: 0.08 },
  ],
  stop: [
    { wave: 'sine', f: 523, to: 440, dur: 0.16, atk: 0.01, peak: 0.1 },
    { wave: 'sine', f: 330, at: 0.07, dur: 0.22, atk: 0.01, peak: 0.08 },
  ],
  sow: [
    { wave: 'sine', f: 240, to: 130, dur: 0.2, atk: 0.01, peak: 0.16 },
    { wave: 'noise', f: 500, filter: ['bandpass', 500, 0.8], dur: 0.12, atk: 0.015, peak: 0.07 },
  ],
  reap: [
    { wave: 'sine', f: 392, to: 523, dur: 0.24, atk: 0.012, peak: 0.12 },
    { wave: 'noise', f: 2200, filter: ['bandpass', 2200, 0.7], dur: 0.18, atk: 0.03, peak: 0.04 },
  ],
  prime: [
    { wave: 'sine', f: 1047, at: 0.05, dur: 0.7, atk: 0.01, peak: 0.09 },
    { wave: 'sine', f: 1319, at: 0.13, dur: 0.7, atk: 0.01, peak: 0.08 },
    { wave: 'sine', f: 1568, at: 0.21, dur: 0.9, atk: 0.01, peak: 0.07 },
    { wave: 'triangle', f: 2093, at: 0.21, dur: 0.6, atk: 0.01, peak: 0.02 },
  ],
  uproot: [
    { wave: 'sine', f: 200, to: 90, dur: 0.26, atk: 0.012, peak: 0.14 },
    { wave: 'noise', f: 700, filter: ['lowpass', 700, 0.5], dur: 0.22, atk: 0.03, peak: 0.08 },
  ],
  wilt: [
    { wave: 'sine', f: 294, to: 196, dur: 0.8, atk: 0.03, peak: 0.09 },
    { wave: 'triangle', f: 147, to: 98, dur: 0.8, atk: 0.03, peak: 0.05 },
  ],
  step: [
    { wave: 'sine', f: 150, to: 110, dur: 0.08, atk: 0.008, peak: 0.08 },
    { wave: 'triangle', f: 210, to: 280, dur: 0.12, atk: 0.02, peak: 0.025 },
  ],
  tickUp: [{ wave: 'sine', f: 1900, dur: 0.05, atk: 0.006, peak: 0.05 }],
  tickDown: [{ wave: 'sine', f: 1500, dur: 0.05, atk: 0.006, peak: 0.05 }],
  buy: [
    { wave: 'sine', f: 523, dur: 0.35, atk: 0.01, peak: 0.1 },
    { wave: 'sine', f: 784, at: 0.09, dur: 0.45, atk: 0.01, peak: 0.09 },
    { wave: 'triangle', f: 1568, at: 0.09, dur: 0.3, atk: 0.01, peak: 0.02 },
  ],
  done: [
    { wave: 'sine', f: 392, dur: 0.4, atk: 0.01, peak: 0.09 },
    { wave: 'sine', f: 494, at: 0.1, dur: 0.4, atk: 0.01, peak: 0.09 },
    { wave: 'sine', f: 587, at: 0.2, dur: 0.6, atk: 0.01, peak: 0.09 },
  ],
  error: [
    { wave: 'sine', f: 311, to: 294, dur: 0.3, atk: 0.015, peak: 0.1 },
    { wave: 'triangle', f: 233, to: 220, dur: 0.34, atk: 0.015, peak: 0.07 },
  ],
});

/** Plant hum pitch by species (Hz): a low pentatonic scale, so any mix of plants is consonant. */
export const HUM_PITCH = Object.freeze({
  LAGWORT: 110, BRIMCUP: 130.81, DROOPBELL: 146.83, SPRINGBEAN: 164.81, ECHOVINE: 196, TEETERSTALK: 220,
});
const HUM_LEVEL = 0.05; // the loudest a single hum gets, before the 1/sqrt(count) mix-down and the bus
const HUM_MIN_GLOW = 0.03;

/** Ambience: air bed level, drip level and gap (real seconds) range. */
const AIR_LEVEL = 0.05;
const DRIP = Object.freeze({ level: 0.05, gapMin: 5, gapMax: 12 });

/** Music: fixed original progressions in MIDI notes, one chord each CHORD_SECONDS. A pad voice is quiet. */
export const PROGRESSIONS = Object.freeze([
  [[57, 60, 64, 67], [53, 57, 60, 64], [48, 55, 60, 64], [55, 59, 62, 66]],
  [[50, 57, 62, 65], [46, 53, 58, 62], [48, 55, 60, 64], [45, 52, 57, 61]],
  [[52, 59, 64, 67], [48, 55, 59, 64], [50, 57, 62, 66], [47, 54, 59, 62]],
]);
const CHORD_SECONDS = 9;
const PAD_PEAK = 0.03;

const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

/**
 * Creates the audio engine. Nothing is made until start().
 * @returns {{ start: () => void, play: (name: string) => boolean, setVolume: (bus: string, v: number) => void,
 *   setMuted: (bus: string, on: boolean) => void, attach: (game: object) => () => void,
 *   update: (game: object, realDt: number) => void, getBus: (bus: string) => { volume: number, muted: boolean },
 *   meter: () => number, setMusicFiles: (urls: string[]) => void, started: boolean }}
 */
export function createAudio() {
  let ctx = null;
  const buses = {};
  const state = {};
  for (const k of Object.keys(BUS_DEFAULTS)) state[k] = { ...BUS_DEFAULTS[k] };
  const lastPlayed = new Map(); // sound name -> ctx time of its last play
  let analyser = null;
  let meterBuf = null;
  let noiseBuf = null;
  const hums = new Map(); // 'x,y' -> { osc, gain, species }
  let dripIn = 3;
  let chordIn = 0;
  let progression = null;
  let chordIdx = 0;
  let padVoices = [];
  let musicFiles = [];
  let musicEl = null;
  let musicTrack = 0;

  const busGain = (k) => (state[k].muted ? 0 : state[k].volume * state[k].volume * BUS_SCALE[k]);

  function applyBus(k) {
    if (!ctx) return;
    buses[k].gain.setTargetAtTime(busGain(k), ctx.currentTime, 0.05);
  }

  function makeNoise() {
    // Two seconds of brown-ish noise (a leaky integral of white noise), normalised, so it is soft and dark.
    const n = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    let peak = 0;
    for (let i = 0; i < n; i += 1) {
      last = (last + 0.04 * (Math.random() * 2 - 1)) / 1.04;
      d[i] = last;
      peak = Math.max(peak, Math.abs(last));
    }
    for (let i = 0; i < n; i += 1) d[i] /= peak || 1;
    // Fade the ends so the loop has no seam click.
    const f = Math.floor(ctx.sampleRate * 0.05);
    for (let i = 0; i < f; i += 1) {
      d[i] *= i / f;
      d[n - 1 - i] *= i / f;
    }
    return buf;
  }

  /** One voice of a sound or a pad: oscillator or noise, through an envelope gain, into `dest`. */
  function voice(layer, t0, dest, rate = 1) {
    const at = t0 + (layer.at || 0);
    const atk = Math.max(0.006, layer.atk || 0.01);
    const end = at + layer.dur;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(layer.peak, at + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, end);
    g.gain.linearRampToValueAtTime(0, end + 0.02);
    let src;
    if (layer.wave === 'noise') {
      src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      src.loop = true;
      const [type, hz, q] = layer.filter || ['lowpass', 800, 0.7];
      const flt = ctx.createBiquadFilter();
      flt.type = type;
      flt.frequency.value = hz * rate;
      flt.Q.value = q;
      src.connect(flt);
      flt.connect(g);
    } else {
      src = ctx.createOscillator();
      src.type = layer.wave;
      src.frequency.setValueAtTime(layer.f * rate, at);
      if (layer.to) src.frequency.exponentialRampToValueAtTime(layer.to * rate, end);
      src.connect(g);
    }
    g.connect(dest);
    src.start(at);
    src.stop(end + 0.05);
    src.onended = () => {
      src.disconnect();
      g.disconnect();
    };
  }

  function start() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return;
    }
    const AC = typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null;
    if (!AC) return;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor(); // a safety net against stacked sounds, not an effect
    comp.threshold.value = -18;
    comp.ratio.value = 4;
    analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    meterBuf = new Float32Array(analyser.fftSize);
    buses.master = ctx.createGain();
    buses.master.connect(comp);
    comp.connect(analyser);
    comp.connect(ctx.destination);
    for (const k of ['effects', 'ambience', 'music']) {
      buses[k] = ctx.createGain();
      buses[k].connect(buses.master);
    }
    for (const k of Object.keys(buses)) buses[k].gain.value = busGain(k);
    noiseBuf = makeNoise();
    startAir();
    if (musicFiles.length && !state.music.muted) startMusicFile();
  }

  // ---- ambience ----

  function startAir() {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.value = 320;
    flt.Q.value = 0.6;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, ctx.currentTime);
    g.gain.linearRampToValueAtTime(AIR_LEVEL, ctx.currentTime + 3); // fades in
    // Slow movement: two very slow oscillators breathe the filter cutoff and the level.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = 110;
    lfo.connect(lfoDepth);
    lfoDepth.connect(flt.frequency);
    const lfo2 = ctx.createOscillator();
    lfo2.frequency.value = 0.11;
    const lfo2Depth = ctx.createGain();
    lfo2Depth.gain.value = AIR_LEVEL * 0.3;
    lfo2.connect(lfo2Depth);
    lfo2Depth.connect(g.gain);
    src.connect(flt);
    flt.connect(g);
    g.connect(buses.ambience);
    src.start();
    lfo.start();
    lfo2.start();
  }

  function drip() {
    const t = ctx.currentTime;
    const f = 1100 + Math.random() * 700;
    voice({ wave: 'sine', f, to: f * 0.6, dur: 0.14, atk: 0.006, peak: DRIP.level }, t, buses.ambience);
    voice({ wave: 'sine', f: f * 1.5, to: f * 0.9, at: 0.12, dur: 0.2, atk: 0.008, peak: DRIP.level * 0.3 }, t, buses.ambience);
  }

  function updateHums(game) {
    const w = game.world;
    const seen = new Set();
    const live = [];
    for (let y = 0; y < w.size; y += 1) {
      for (let x = 0; x < w.size; x += 1) {
        const p = w.tile(x, y);
        if (p === null || p.phase === 'husk') continue;
        const range = Math.max(Math.abs(p.species.uMin), Math.abs(p.species.uMax)) || 1;
        live.push({ key: `${x},${y}`, species: p.species.id, glow: Math.min(1, Math.abs(p.u) / range) });
      }
    }
    // Mix down: the loudest possible sum grows with sqrt(count), not count.
    const mix = HUM_LEVEL / Math.sqrt(Math.max(1, live.length));
    const smooth = 0.4;
    for (const pl of live) {
      seen.add(pl.key);
      let h = hums.get(pl.key);
      if (!h && pl.glow < HUM_MIN_GLOW) continue;
      if (!h) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = HUM_PITCH[pl.species] || 130;
        const gain = ctx.createGain();
        gain.gain.value = 0;
        osc.connect(gain);
        gain.connect(buses.ambience);
        osc.start();
        h = { osc, gain };
        hums.set(pl.key, h);
      }
      h.gain.gain.setTargetAtTime(pl.glow < HUM_MIN_GLOW ? 0 : mix * pl.glow, ctx.currentTime, smooth);
    }
    for (const [key, h] of hums) {
      if (seen.has(key)) continue;
      hums.delete(key);
      h.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.4); // a fade, never a cut
      h.osc.stop(ctx.currentTime + 3);
      h.osc.onended = () => {
        h.osc.disconnect();
        h.gain.disconnect();
      };
    }
  }

  // ---- music ----

  function chord() {
    if (!progression) progression = PROGRESSIONS[Math.floor(Math.random() * PROGRESSIONS.length)];
    const notes = progression[chordIdx % progression.length];
    chordIdx += 1;
    const t = ctx.currentTime;
    const dur = CHORD_SECONDS + 3;
    const flt = ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.value = 900;
    flt.connect(buses.music);
    for (const m of notes) {
      const hz = midiHz(m);
      voice({ wave: 'triangle', f: hz, dur, atk: 2.5, peak: PAD_PEAK }, t, flt);
      voice({ wave: 'sine', f: hz * 2.003, dur, atk: 3.5, peak: PAD_PEAK * 0.3 }, t, flt);
    }
    padVoices.push({ flt, until: t + dur + 0.2 });
    padVoices = padVoices.filter((p) => {
      if (p.until > t) return true;
      p.flt.disconnect();
      return false;
    });
  }

  function startMusicFile() {
    // Hook for CC0 files in app/audio/music/ (list them in Credits with source and licence).
    if (typeof Audio === 'undefined' || !musicFiles.length) return;
    if (!musicEl) {
      musicEl = new Audio();
      musicEl.crossOrigin = 'anonymous';
      ctx.createMediaElementSource(musicEl).connect(buses.music);
      musicEl.addEventListener('ended', () => {
        musicTrack = (musicTrack + 1) % musicFiles.length;
        musicEl.src = musicFiles[musicTrack];
        musicEl.play();
      });
    }
    if (!musicEl.src) musicEl.src = musicFiles[musicTrack];
    musicEl.play();
  }

  function updateMusic(realDt) {
    if (state.music.muted) {
      if (musicEl && !musicEl.paused) musicEl.pause();
      chordIn = 0;
      return;
    }
    if (musicFiles.length) {
      if (musicEl && musicEl.paused) musicEl.play();
      return;
    }
    chordIn -= realDt;
    if (chordIn <= 0) {
      chord();
      chordIn = CHORD_SECONDS;
    }
  }

  // ---- effects ----

  /** Plays a named effect (a key of SOUNDS). Returns false if audio is not started, unknown or rate-limited. */
  function play(name, rate = 1) {
    if (!ctx || !SOUNDS[name]) return false;
    const t = ctx.currentTime;
    const last = lastPlayed.get(name);
    if (last !== undefined && t - last < RATE_LIMIT) return false;
    lastPlayed.set(name, t);
    for (const layer of SOUNDS[name]) voice(layer, t, buses.effects, rate);
    return true;
  }

  /** A footstep or whirr per tile moved, spaced like the bot's own movement (capped at 6). */
  function steps(ev, warp) {
    if (!ctx) return;
    const gap = Math.max(0.09, ev.seconds / Math.max(1, ev.tiles) / Math.max(1, warp));
    const n = Math.min(6, ev.tiles);
    const t = ctx.currentTime;
    for (let i = 0; i < n; i += 1) {
      const rate = 0.95 + Math.random() * 0.1;
      for (const layer of SOUNDS.step) voice(layer, t + i * gap, buses.effects, rate);
    }
  }

  /** Subscribes to the game's events. Returns a function that detaches. */
  function attach(game) {
    const offs = [
      game.on('sow', () => play('sow')),
      game.on('reap', () => play('reap')),
      game.on('harvest', (e) => { if (e.prime) play('prime'); }),
      game.on('uproot', () => play('uproot')),
      game.on('wilt', () => play('wilt')),
      game.on('move', (e) => {
        const last = lastPlayed.get('move');
        if (ctx && last !== undefined && ctx.currentTime - last < RATE_LIMIT) return;
        if (ctx) lastPlayed.set('move', ctx.currentTime);
        steps(e, game.settings ? game.settings.warp : 1);
      }),
      game.on('drive', (e) => {
        if (Math.abs(e.new - e.old) > DRIVE_TICK_SHARE * e.range) play(e.new > e.old ? 'tickUp' : 'tickDown');
      }),
      game.on('unlock', () => play('buy')),
      game.on('lesson', (id) => play(game.lessons && game.lessons[id] && game.lessons[id].done ? 'done' : 'buy')),
      game.on('status', (s) => {
        if (s === 'running') play('run');
        else if (s === 'idle') play('stop');
        else if (s === 'error') play('error');
      }),
    ];
    return () => offs.forEach((off) => off());
  }

  /** Once per frame: the dark place's drips, the plants' hum and the music pad. */
  function update(game, realDt) {
    if (!ctx) return;
    if (ctx.state === 'suspended') return;
    dripIn -= realDt;
    if (dripIn <= 0) {
      drip();
      dripIn = DRIP.gapMin + Math.random() * (DRIP.gapMax - DRIP.gapMin);
    }
    if (game && game.world) updateHums(game);
    updateMusic(realDt);
  }

  function setVolume(bus, v) {
    if (!state[bus]) return;
    state[bus].volume = Math.min(1, Math.max(0, Number(v) || 0));
    applyBus(bus);
  }

  function setMuted(bus, on) {
    if (!state[bus]) return;
    state[bus].muted = !!on;
    applyBus(bus);
  }

  /** Applies a saved `settings.audio` (missing values fall back to BUS_DEFAULTS). */
  function applySettings(saved) {
    const full = audioSettings(saved);
    for (const k of BUS_NAMES) {
      state[k] = { ...full[k] };
      applyBus(k);
    }
  }

  /** The peak level (0..1) at the output, for the sound board's meter. */
  function meter() {
    if (!analyser) return 0;
    analyser.getFloatTimeDomainData(meterBuf);
    let m = 0;
    for (let i = 0; i < meterBuf.length; i += 1) m = Math.max(m, Math.abs(meterBuf[i]));
    return m;
  }

  /** The hook for music files: pass URLs (under app/audio/music/) to play them instead of the pad. */
  function setMusicFiles(urls) {
    musicFiles = Array.isArray(urls) ? urls.slice() : [];
    musicTrack = 0;
  }

  return {
    start, play, setVolume, setMuted, applySettings, attach, update, meter, setMusicFiles,
    getBus: (bus) => ({ ...state[bus] }),
    get started() { return ctx !== null; },
  };
}
