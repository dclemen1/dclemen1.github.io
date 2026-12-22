// Plot view (design.md section 9, "Plot"): a dark ground of sunken beds, one lit glyph per plant, Lumen
// rolling about on its lamp, tile pinning.
// Tile (0, 0) is the bottom left, so y grows upward like a graph.
// Everything that moves here is animation in view time (the clock option), driven by the game's events. It
// never touches game state. An event's world time only orders events; how long an animation plays is view
// time, so 20x warp does not turn every act into a blink.

import {
  speciesHue, drawBed, drawBurst, drawHalo, drawHeater, drawHeaterGlow, drawLampBeam, drawPlant, drawBot,
  heaterLevels, lampOn, plantLight, readPalette,
} from './glyphs.js';

const MARGIN = { left: 30, right: 12, top: 12, bottom: 26 };
const MAX_CELL = 150; // a 1x1 plot should not blow one glyph up to the whole panel
const FLASH_SECONDS = 0.3; // how long the lamp's core stays brighter after a sense or drive
const ACT_SECONDS = 1.2; // how long a sow, reap or uproot animation plays
const DRIVE_RISE = 0.36; // the ring takes this long to light on a drive
const DRIVE_HOLD = 0.25; // a drive lights the ring for this long, and every drive that follows renews it
const DRIVE_FALL = 0.5; // once the drives stop, the ring fades over this long
const WILT_SECONDS = 1.2; // a wilting plant's last light goes out over this long
const BURST_LIMIT = 40;
const BOT_SIZE = 0.4; // Lumen is about 40% of a tile across
const LAMP_DRIVE_HUE = 46; // the warm colour of a drive (the lamp's own)
const IDLE_HEADING = Math.atan2(-0.29, -0.29); // the lamp faces the plant on Lumen's own tile
// How Lumen rolls (design.md section 9). A move is a turn on the spot, then a straight roll; both are pure
// functions of world time inside the move.
const TURN_SHARE = 0.4; // share of a move spent turning, for a half turn (it grows with the angle)
const RAMP_MAX = 0.22; // seconds of world time to speed up (and to slow down) ...
const RAMP_SHARE = 0.3; // ... but never more than this share of the roll
const REST_TURN = 0.6; // view seconds of rest before Lumen turns to its plant
const FACE_TURN = [0.12, 0.18]; // a turn to the plant on an act: base + share of a half turn, in view seconds
const IDLE_TURN = [0.18, 0.32]; // the same, after a rest
// The pendulum: the core and the ring hang from the axle. A damped spring on the swing angle, driven by Lumen's
// acceleration along its heading in view time, in fixed substeps.
const SUBSTEP = 1 / 240;
const PEND_OMEGA = 2 * Math.PI * 2; // 2 Hz: a wobble every half second
const PEND_ZETA = 0.18; // damping ratio: two or three wobbles, then still
const PEND_GAIN = 0.9; // swing (0..1) the spring settles at under a full push
const ACC_REF = 12; // body sizes per second squared that give a push of tanh(1); soft-clips the input
const RATE_TAU = 0.2; // the world-to-view clock rate is smoothed over this long (frame times are uneven)
// Balancing corrections at rest: a quick roll out and a slower roll back
const CORR_GAP = [3, 7]; // seconds of view time between corrections
const CORR_SIZE = [0.07, 0.12]; // body sizes rolled
const CORR_OUT = 0.3;
const CORR_DUR = 1.0;

const smooth = (x) => {
  const v = Math.min(1, Math.max(0, x));
  return v * v * (3 - 2 * v);
};

const wrapPi = (a) => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;

/** Share of a straight roll done at progress u (0..1): smooth speed up over c, cruise, smooth slow down. */
function rollFrac(u, c) {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  const vp = 1 / (1 - c); // cruise speed that covers the whole path
  const ramp = (x) => vp * c * (x * x * x - x * x * x * x / 2); // integral of a smoothstep speed ramp
  if (u < c) return ramp(u / c);
  if (u > 1 - c) return 1 - ramp((1 - u) / c);
  return vp * c / 2 + vp * (u - c);
}

/** Second derivative of f at x by central differences. */
const d2 = (f, x, e) => (f(x + e) - 2 * f(x) + f(x - e)) / (e * e);

const pin = { x: null, y: null };

/** The pinned tile, or null. The scope follows it (design.md section 9). */
export function getPin() {
  return pin.x === null ? null : { x: pin.x, y: pin.y };
}

/**
 * @param {HTMLElement} el the panel to fill
 * @param {object} game the Game
 * @param {{ clock?: () => number, maxCell?: number }} [opts] clock gives the view time in seconds (default:
 *   wall time; the look-dev page fixes it so a frame is repeatable); maxCell caps the tile size in pixels
 * @returns {{ update(): void, tick(): object }} update draws a frame; tick settles Lumen's motion for the clock
 *   without drawing and returns where it stands (look-dev steps stills with it)
 */
export function mount(el, game, opts = {}) {
  const clock = opts.clock || (() => performance.now() / 1000);
  const maxCell = opts.maxCell || MAX_CELL;
  el.innerHTML = '';
  const canvas = document.createElement('canvas');
  canvas.className = 'plot-canvas';
  el.appendChild(canvas);
  const g = canvas.getContext('2d');
  const pal = readPalette();
  let W = 0;
  let H = 0;
  let dpr = 0;
  let geom = null;

  // ---- animation state: view only ----
  const anim = {
    act: null, // { kind, t, start, hue, last? }: the ring's act; t is the event's world time, for ordering
    bursts: [], // harvest bursts: { x, y, start, hue, prime }
    wilts: new Map(), // 'x,y' -> view time the plant wilted
    heading: null, // Lumen's heading when it is not in a move or a turn, radians
    turn: null, // a turn on the spot: { from, a, to, t0, dur } in view time
    tPrev: null, // view time of the last frame
    wPrev: 0, // world time of the last frame
    rate: 1, // smoothed world seconds per view second
    seen: null, // the last bot.motion seen
    mv: null, // the move in progress: { m, H0, a, D, dx, dy, turnT, rollT, c, final }
    base: 0, // distance rolled before the move in progress, in body sizes
    restSince: 0, // view time Lumen last moved
    wantFace: false, // an act asks Lumen to face its plant
    swing: 0, // the pendulum: angle (1 = a full swing, forward positive) and its rate
    swingV: 0,
    corr: null, // a balancing correction: { t0, size, dir }
    corrAt: 0, // view time of the next correction
    rng: 20261117, // seeded sequence for the corrections
    lastIo: undefined, // the last bot.lastIo seen, to catch a sense or drive
    flashT: -1,
  };
  const offs = [
    game.on('sow', (e) => startAct('sow', e, 96)),
    game.on('reap', (e) => startAct('reap', e, speciesHue(e.species))),
    game.on('uproot', (e) => startAct('uproot', e, 200)),
    game.on('drive', (e) => driveAct(e)),
    game.on('harvest', (e) => {
      anim.bursts.push({ x: e.x, y: e.y, start: clock(), hue: speciesHue(e.species), prime: !!e.prime });
      if (anim.bursts.length > BURST_LIMIT) anim.bursts.shift();
    }),
    game.on('wilt', (e) => anim.wilts.set(`${e.x},${e.y}`, clock())),
  ];

  /** Starts a sow, reap or uproot. A newer event (by world time) replaces the act; an older one is ignored. */
  function startAct(kind, e, hue) {
    anim.wantFace = true;
    if (anim.act && e.t < anim.act.t) return;
    anim.act = { kind, t: e.t, start: clock(), hue };
  }

  /**
   * A drive. A control loop drives at up to 640 Hz, so a drive that arrives while the ring is lit only renews
   * it: the ring stays lit until the drives stop, then fades. A drive does not cut short a sow or reap.
   */
  function driveAct(e) {
    anim.wantFace = true;
    const now = clock();
    const a = anim.act;
    if (a && a.kind === 'drive') {
      a.last = now;
      a.t = Math.max(a.t, e.t);
      return;
    }
    if (a && (e.t < a.t || now - a.start < ACT_SECONDS * 0.6)) return;
    anim.act = { kind: 'drive', t: e.t, start: now, last: now, hue: LAMP_DRIVE_HUE };
  }

  /** The act to draw at view time `now`, or null. */
  function currentAct(now) {
    const a = anim.act;
    if (!a) return null;
    if (a.kind === 'drive') {
      const lit = (t) => smooth((t - a.start) / DRIVE_RISE);
      if (now - a.last <= DRIVE_HOLD) return { kind: 'drive', k: 0.45, hue: a.hue, e: lit(now) };
      const stop = a.last + DRIVE_HOLD;
      const fall = (now - stop) / DRIVE_FALL;
      if (fall >= 1) {
        anim.act = null;
        return null;
      }
      return { kind: 'drive', k: 0.6, hue: a.hue, e: lit(stop) * (1 - smooth(fall)) };
    }
    const k = (now - a.start) / ACT_SECONDS;
    if (k >= 1) {
      anim.act = null;
      return null;
    }
    return { kind: a.kind, k: Math.max(0, k), hue: a.hue };
  }

  /** Keeps the backing store at CSS size times the device pixel ratio. */
  function fit() {
    const w = el.clientWidth;
    const h = el.clientHeight;
    const d = window.devicePixelRatio || 1;
    if (w === W && h === H && d === dpr) return;
    W = w;
    H = h;
    dpr = d;
    canvas.width = Math.max(1, Math.round(w * d));
    canvas.height = Math.max(1, Math.round(h * d));
  }

  canvas.addEventListener('click', (e) => {
    if (!geom) return;
    const rect = canvas.getBoundingClientRect();
    const col = Math.floor((e.clientX - rect.left - geom.x0) / geom.cell);
    const row = Math.floor((e.clientY - rect.top - geom.y0) / geom.cell);
    const n = game.world.size;
    if (col < 0 || row < 0 || col >= n || row >= n) return;
    const ty = n - 1 - row;
    if (pin.x === col && pin.y === ty) {
      pin.x = null;
      pin.y = null;
    } else {
      pin.x = col;
      pin.y = ty;
    }
    draw();
  });

  const layer = document.createElement('canvas');
  let layerKey = '';

  /** The static ground: dark fog, the board, a sunken bed per tile, and the vignette over them. */
  function paintGround(lg, n, x0, y0, cell) {
    const side = cell * n;
    lg.fillStyle = '#04080b';
    lg.fillRect(0, 0, W, H);
    const cxp = x0 + side / 2;
    const cyp = y0 + side / 2;
    const fog = lg.createRadialGradient(cxp, cyp, 0, cxp, cyp, Math.max(W, H) * 0.7);
    fog.addColorStop(0, 'rgba(70, 110, 130, 0.22)');
    fog.addColorStop(1, 'rgba(70, 110, 130, 0)');
    lg.fillStyle = fog;
    lg.fillRect(0, 0, W, H);
    lg.fillStyle = '#05090c';
    lg.fillRect(x0 - 5, y0 - 5, side + 10, side + 10);
    lg.strokeStyle = 'rgba(160, 205, 220, 0.12)';
    lg.lineWidth = 1;
    lg.strokeRect(x0 - 4.5, y0 - 4.5, side + 9, side + 9);
    for (let ty = 0; ty < n; ty += 1) {
      for (let tx = 0; tx < n; tx += 1) drawBed(lg, x0 + tx * cell, y0 + (n - 1 - ty) * cell, cell, tx * 31 + ty * 17 + 1);
    }
    const vg = lg.createRadialGradient(cxp, cyp, side * 0.25, cxp, cyp, Math.hypot(W, H) * 0.55);
    vg.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vg.addColorStop(1, 'rgba(0, 0, 0, 0.7)');
    lg.fillStyle = vg;
    lg.fillRect(0, 0, W, H);
  }

  // ---- Lumen's motion: all view only ----
  const rand = () => {
    anim.rng = (Math.imul(anim.rng, 1664525) + 1013904223) >>> 0;
    return anim.rng / 4294967296;
  };
  const gap = () => CORR_GAP[0] + (CORR_GAP[1] - CORR_GAP[0]) * rand();
  const headingAt = (now) => {
    const tn = anim.turn;
    return tn ? tn.from + tn.a * smooth((now - tn.t0) / tn.dur) : anim.heading;
  };

  /** Starts a turn on the spot to `to`, over base + share * (angle / half turn) view seconds. */
  function startTurn(to, now, [base, share]) {
    if (anim.turn && anim.turn.to === to) return;
    const from = headingAt(now);
    const a = wrapPi(to - from);
    anim.turn = null;
    anim.heading = from;
    if (Math.abs(a) < 0.01) {
      anim.heading = to;
      return;
    }
    anim.turn = { from, a, to, t0: now, dur: base + share * Math.abs(a) / Math.PI };
  }

  /** Rolled so far on a move, in body sizes, as a function of world time. */
  const moveDist = (mv, w) => mv.final * rollFrac((w - mv.m.t0 - mv.turnT) / mv.rollT, mv.c);

  /** A correction's offset along its direction, in body sizes, at view time `now`. */
  function corrOff(c, now) {
    const k = now - c.t0;
    if (k <= 0 || k >= CORR_DUR) return 0;
    return c.size * (k < CORR_OUT ? smooth(k / CORR_OUT) : 1 - smooth((k - CORR_OUT) / (CORR_DUR - CORR_OUT)));
  }

  /** Takes up a new bot.motion: finishes the move before it and starts a turn, then a roll. */
  function beginMove(m, t, now) {
    const prev = anim.mv;
    if (prev) {
      anim.base += prev.final;
      anim.heading = prev.D;
    }
    anim.mv = null;
    anim.seen = m;
    const dx = m.x1 - m.x0;
    const dy = m.y1 - m.y0;
    const len = Math.hypot(dx, dy);
    if (!(len > 0) || !(m.t1 > m.t0)) return;
    const D = Math.atan2(-dy, dx);
    if (t >= m.t1) { // over before it was first seen (a fast clock)
      anim.base += len / BOT_SIZE;
      anim.heading = D;
      anim.turn = null;
      anim.restSince = now;
      anim.corrAt = now + gap();
      return;
    }
    const H0 = headingAt(now); // the heading Lumen has when the move begins
    const a = wrapPi(D - H0);
    const total = m.t1 - m.t0;
    const turnT = total * TURN_SHARE * Math.abs(a) / Math.PI;
    const rollT = total - turnT;
    const ramp = Math.min(RAMP_MAX, RAMP_SHARE * rollT);
    anim.turn = null;
    anim.heading = H0;
    anim.mv = { m, H0, a, D, dx, dy, turnT, rollT, c: ramp / rollT, final: len / BOT_SIZE };
  }

  /**
   * Settles Lumen at view time `now`: runs the turns, the pendulum and the corrections, and returns what the
   * draw needs. Inside a move, position and heading are pure functions of world time; the rest is view time.
   */
  function simulate(now) {
    const bot = game.bot;
    const t = game.world.t;
    const first = anim.tPrev === null;
    const dt = first ? 0 : Math.min(0.25, Math.max(0, now - anim.tPrev));
    const tPrev = first ? now : anim.tPrev;
    const wPrev = first ? t : anim.wPrev;
    if (first) {
      anim.heading = IDLE_HEADING;
      anim.restSince = now;
      anim.corrAt = now + gap();
    }
    const m = bot.motion;
    if (m && m !== anim.seen) {
      if (first && !(t < m.t1)) {
        anim.seen = m; // a move that ended before the page loaded: Lumen sits on its tile, facing its plant
      } else {
        // a page that loads in the middle of a move has no earlier heading: it starts facing the way it goes
        if (first && m.t1 > m.t0) anim.heading = Math.atan2(-(m.y1 - m.y0), m.x1 - m.x0);
        beginMove(m, t, now);
      }
    }
    if (anim.turn && now - anim.turn.t0 >= anim.turn.dur) {
      anim.heading = anim.turn.to;
      anim.turn = null;
    }

    // a sense or a drive: the core burns brighter for a moment, and Lumen faces its plant
    if (anim.lastIo === undefined) anim.lastIo = bot.lastIo;
    if (bot.lastIo !== anim.lastIo) {
      anim.lastIo = bot.lastIo;
      anim.flashT = now;
      anim.wantFace = true;
    }
    const flash = anim.flashT < 0 ? 0 : Math.max(0, 1 - (now - anim.flashT) / FLASH_SECONDS);
    const act = currentAct(now);

    // where Lumen is: along its move, or on its tile
    let bx = bot.x;
    let by = bot.y;
    let heading;
    let rolled = anim.base;
    const mv = anim.mv;
    const moving = !!mv && t < mv.m.t1;
    if (moving) {
      const el = t - mv.m.t0;
      if (el < mv.turnT) {
        heading = mv.H0 + mv.a * smooth(el / mv.turnT);
        bx = mv.m.x0; // the ball pivots: it has not left its tile
        by = mv.m.y0;
      } else {
        heading = mv.D;
        const f = rollFrac((el - mv.turnT) / mv.rollT, mv.c);
        bx = mv.m.x0 + mv.dx * f;
        by = mv.m.y0 + mv.dy * f;
        rolled += mv.final * f;
      }
      anim.heading = wrapPi(heading);
      anim.restSince = now;
      anim.wantFace = false;
    } else {
      if (mv) { // the move has just ended: its roll joins the base, and Lumen keeps the heading it rolled on
        anim.base += mv.final;
        rolled = anim.base;
        anim.heading = mv.D;
        anim.mv = null;
        anim.restSince = now;
        anim.corrAt = now + gap(); // no balancing correction until Lumen has turned back to its plant
      }
      if (anim.wantFace) {
        startTurn(IDLE_HEADING, now, FACE_TURN);
        anim.wantFace = false;
      } else if (now - anim.restSince >= REST_TURN) {
        startTurn(IDLE_HEADING, now, IDLE_TURN);
      }
      heading = headingAt(now);
    }

    // a balancing correction, now and then, while Lumen sits still
    if (!moving && !anim.turn && !act && !anim.corr && now >= anim.corrAt) {
      const size = (CORR_SIZE[0] + (CORR_SIZE[1] - CORR_SIZE[0]) * rand()) * (rand() < 0.5 ? -1 : 1);
      anim.corr = { t0: now, size, dir: heading };
    }
    if (anim.corr && now - anim.corr.t0 >= CORR_DUR) {
      anim.corr = null;
      anim.corrAt = now + gap();
    }
    const corr = anim.corr;
    const off = corr ? corrOff(corr, now) : 0;
    rolled += corr ? off * Math.cos(heading - corr.dir) : 0;

    // the pendulum, in fixed substeps of view time. The push is Lumen's acceleration along its heading.
    const raw = dt > 0 ? Math.max(0, (t - wPrev) / dt) : anim.rate;
    if (dt > 0) anim.rate += (raw - anim.rate) * (1 - Math.exp(-dt / RATE_TAU));
    const steps = dt > 0 ? Math.ceil(dt / SUBSTEP - 1e-9) : 0;
    const h = steps > 0 ? dt / steps : 0;
    const k2 = PEND_OMEGA * PEND_OMEGA;
    const c1 = 2 * PEND_ZETA * PEND_OMEGA;
    for (let i = 1; i <= steps; i += 1) {
      let acc = 0;
      if (mv) acc += d2((w) => moveDist(mv, w), wPrev + (t - wPrev) * i / steps, 0.01) * anim.rate * anim.rate;
      if (corr) acc += d2((x) => corrOff(corr, x), tPrev + h * i, 0.01) * Math.cos(heading - corr.dir);
      const push = Math.tanh(acc / ACC_REF);
      anim.swingV += (-k2 * (anim.swing + PEND_GAIN * push) - c1 * anim.swingV) * h;
      anim.swing += anim.swingV * h;
      if (anim.swing > 1.2 || anim.swing < -1.2) { // 20x warp cannot fling it
        anim.swing = Math.sign(anim.swing) * 1.2;
        anim.swingV = 0;
      }
    }
    anim.tPrev = now;
    anim.wPrev = t;
    return {
      bx, by, heading: wrapPi(heading), dist: rolled, swing: Math.max(-1, Math.min(1, anim.swing)), flash, act,
      corr: off, corrDir: corr ? corr.dir : 0,
    };
  }

  function draw() {
    fit();
    const n = game.world.size;
    const now = clock();
    g.setTransform(dpr, 0, 0, dpr, 0, 0);

    const availW = W - MARGIN.left - MARGIN.right;
    const availH = H - MARGIN.top - MARGIN.bottom;
    const cell = Math.max(8, Math.min(availW / n, availH / n, maxCell));
    const side = cell * n;
    const x0 = MARGIN.left + (availW - side) / 2;
    const y0 = MARGIN.top + (availH - side) / 2;
    geom = { x0, y0, cell };

    // the ground, fog, board, beds and vignette never change between frames: paint them once per geometry
    const key = `${W}x${H}x${dpr}x${n}x${cell}`;
    if (key !== layerKey) {
      layer.width = canvas.width;
      layer.height = canvas.height;
      const lg = layer.getContext('2d');
      lg.setTransform(dpr, 0, 0, dpr, 0, 0);
      paintGround(lg, n, x0, y0, cell);
      layerKey = key;
    }
    g.drawImage(layer, 0, 0, W, H);

    // the bot: where it is, which way it faces, how far it has rolled and how it swings (settled by simulate)
    const o = simulate(now);
    const flash = o.flash;
    const heading = o.heading;
    const size = cell * BOT_SIZE;
    const botX = x0 + (o.bx + 0.5) * cell + 0.29 * cell + Math.cos(o.corrDir) * o.corr * size;
    const botY = y0 + (n - 1 - o.by + 0.5) * cell + 0.29 * cell + Math.sin(o.corrDir) * o.corr * size;

    // light: every plant throws a halo, and the lamp throws a cone ahead of Lumen, all added to the dark
    const lights = [];
    const heaters = [];
    g.globalCompositeOperation = 'lighter';
    drawLampBeam(g, botX, botY, cell, heading, flash);
    for (let ty = 0; ty < n; ty += 1) {
      for (let tx = 0; tx < n; tx += 1) {
        const p = game.world.tile(tx, ty);
        const cx = x0 + (tx + 0.5) * cell;
        const cy = y0 + (n - 1 - ty + 0.5) * cell;
        const levels = heaterLevels(p); // an empty tile has a heater too, switched off
        drawHeaterGlow(g, levels, cx, cy, cell);
        heaters.push([levels, cx, cy]);
        if (!p) continue;
        const lamp = 0.3 * lampOn((cx - botX) / cell, (cy - botY) / cell, heading); // lit while in the cone
        // a plant that has just wilted keeps its light for a moment, fading out
        let wilt = 0;
        const wk = `${tx},${ty}`;
        if (anim.wilts.has(wk)) {
          wilt = 1 - (now - anim.wilts.get(wk)) / WILT_SECONDS;
          if (wilt <= 0 || p.phase !== 'husk') anim.wilts.delete(wk);
        }
        const light = plantLight(p, now, lamp, tx * 1.9 + ty * 3.1, Math.max(0, wilt));
        drawHalo(g, light, cx, cy, cell);
        lights.push([p, light, cx, cy]);
      }
    }
    g.globalCompositeOperation = 'source-over';

    // heaters, then the plants standing over them
    for (const [levels, cx, cy] of heaters) drawHeater(g, levels, cx, cy, cell);
    for (const [p, light, cx, cy] of lights) drawPlant(g, p, light, cx, cy, cell, pal, now);

    // harvest bursts, added over the plants
    if (anim.bursts.length) {
      g.globalCompositeOperation = 'lighter';
      anim.bursts = anim.bursts.filter((b) => now - b.start <= (b.prime ? 1.3 : 0.95));
      for (const b of anim.bursts) {
        if (b.x >= n || b.y >= n) continue;
        drawBurst(g, x0 + (b.x + 0.5) * cell, y0 + (n - 1 - b.y + 0.5) * cell, cell, now - b.start, b.hue, b.prime);
      }
      g.globalCompositeOperation = 'source-over';
    }

    // tick labels 0..N-1 on the left and bottom
    g.font = '12px Consolas, ui-monospace, monospace';
    g.fillStyle = pal.muted;
    g.globalAlpha = 0.6;
    g.textBaseline = 'middle';
    g.textAlign = 'right';
    for (let i = 0; i < n; i += 1) g.fillText(String(i), x0 - 10, y0 + (n - 1 - i + 0.5) * cell);
    g.textAlign = 'center';
    for (let i = 0; i < n; i += 1) g.fillText(String(i), x0 + (i + 0.5) * cell, y0 + side + 16);
    g.globalAlpha = 1;

    // the pinned tile: corner brackets in the setpoint colour
    if (pin.x !== null && pin.x < n && pin.y < n) {
      const px0 = x0 + pin.x * cell + 2;
      const py0 = y0 + (n - 1 - pin.y) * cell + 2;
      const q = cell - 4;
      const L = Math.min(14, q / 3);
      g.strokeStyle = pal.setpoint;
      g.lineWidth = 2;
      g.beginPath();
      for (const [cx, cy, dx, dy] of [[px0, py0, 1, 1], [px0 + q, py0, -1, 1], [px0, py0 + q, 1, -1], [px0 + q, py0 + q, -1, -1]]) {
        g.moveTo(cx + dx * L, cy);
        g.lineTo(cx, cy);
        g.lineTo(cx, cy + dy * L);
      }
      g.stroke();
    }

    drawBot(g, botX, botY, size, heading, flash, { dist: o.dist, time: now, act: o.act, swing: o.swing });
  }

  return { update: draw, tick: () => simulate(clock()), dispose: () => offs.forEach((off) => off()) };
}
