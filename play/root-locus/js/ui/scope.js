// Scope view (design.md section 9, "Scope"): a strip chart of one plant, the pinned tile or else the bot's.
// the plant's output (green, named by the species' outputName), the setpoint r (cyan, dashed, with the band
// shaded), the drive u (pink, right-hand axis spanning the actuator range) and any trace() series, a small
// legend naming each line, and a header with growth and grade.

import { readPalette } from './glyphs.js';
import { getPin } from './plotview.js';

const WINDOWS = [15, 60, 240];
const TICK_STEP = { 15: 5, 60: 10, 240: 60 }; // seconds between time ticks
const HEAD = 62;
const PAD = { left: 48, right: 48, bottom: 24 };
const TRACE_COLOURS = ['#8fb8ff', '#e6e66b', '#c4a8ff', '#f0f0f0', '#ff8f8f']; // none of them the drive pink
const MONO = '12px Consolas, ui-monospace, monospace';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** A tick step of 1, 2 or 5 times a power of ten giving about `target` ticks over `range`. */
function niceStep(range, target) {
  const raw = range / target;
  const p = 10 ** Math.floor(Math.log10(raw));
  const f = raw / p;
  return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p;
}

function fmt(v, step) {
  const d = step >= 1 ? 0 : Math.min(3, Math.ceil(-Math.log10(step)));
  return v.toFixed(d);
}

/** Index of the first element of the sorted array `a` that is >= x. */
function lowerBound(a, x) {
  let lo = 0;
  let hi = a.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (a[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * @param {HTMLElement} el the panel to fill
 * @param {object} game the Game
 * @returns {{ update(): void }}
 */
export function mount(el, game) {
  el.innerHTML = '';
  const canvas = document.createElement('canvas');
  canvas.className = 'scope-canvas';
  el.appendChild(canvas);
  const bar = document.createElement('div');
  bar.className = 'scope-win';
  el.appendChild(bar);
  const g = canvas.getContext('2d');
  const pal = readPalette();
  let win = 60;
  let W = 0;
  let H = 0;
  let dpr = 0;
  const lastHarvest = new Map(); // "x,y" -> grade of the last harvest on that tile

  const buttons = WINDOWS.map((w) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn';
    b.textContent = `${w} s`;
    b.addEventListener('click', () => { win = w; draw(); });
    bar.appendChild(b);
    return b;
  });

  game.on('harvest', (h) => { lastHarvest.set(`${h.x},${h.y}`, h.grade); });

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

  function gauge(x, y, w, frac, colour, mark) {
    g.fillStyle = pal.grid;
    g.fillRect(x, y, w, 6);
    g.fillStyle = colour;
    g.fillRect(x, y, w * clamp(frac, 0, 1), 6);
    if (mark !== undefined) {
      g.fillStyle = pal.warn;
      g.fillRect(x + w * mark - 1, y - 3, 2, 12);
    }
  }

  function text(s, x, y, colour, align = 'left', font = MONO) {
    g.font = font;
    g.fillStyle = colour;
    g.textAlign = align;
    g.textBaseline = 'middle';
    g.fillText(s, x, y);
  }

  function draw() {
    fit();
    const world = game.world;
    const tNow = world.t;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = pal.panel;
    g.fillRect(0, 0, W, H);
    buttons.forEach((b, i) => b.classList.toggle('on', WINDOWS[i] === win));

    // which tile
    const pinned = getPin();
    const usePin = pinned !== null && pinned.x < world.size && pinned.y < world.size;
    const tx = usePin ? pinned.x : game.bot.x;
    const ty = usePin ? pinned.y : game.bot.y;
    const plant = world.tile(tx, ty);
    const where = `tile (${tx}, ${ty}) ${usePin ? 'pinned' : 'under the bot'}`;

    const L = PAD.left;
    const R = W - PAD.right;
    const T = HEAD;
    const B = H - PAD.bottom;
    const pw = R - L;
    const ph = B - T;
    if (pw < 40 || ph < 30) return;

    // ---- header ----
    if (!plant) {
      text('EMPTY', 10, 16, pal.muted, 'left', 'bold 13px system-ui, sans-serif');
      text(where, 70, 16, pal.muted, 'left', '12px system-ui, sans-serif');
    } else {
      const sp = plant.species;
      text(sp.title.toUpperCase(), 10, 16, pal.text, 'left', 'bold 13px system-ui, sans-serif');
      const nameW = 10 + g.measureText(sp.title.toUpperCase()).width + 10;
      const phase = plant.phase === 'growing' ? `growing ${Math.round(Math.min(1, plant.growth) * 100)}%`
        : plant.phase === 'ripe' ? 'RIPE' : 'HUSK';
      const phaseColour = plant.phase === 'ripe' ? pal.setpoint : plant.phase === 'husk' ? pal.muted : pal.ok;
      text(`${phase}   ${where}`, nameW, 16, phaseColour, 'left', '12px system-ui, sans-serif');

      // line 2: growth gauge, grade gauge with the prime mark, last harvest on this tile
      const row = 38;
      text('growth', 10, row, pal.muted, 'left', '12px system-ui, sans-serif');
      gauge(56, row - 3, 80, plant.growth, plant.phase === 'husk' ? pal.muted : pal.ok);
      let grade = null;
      if (plant.phase === 'ripe') grade = plant.grade; // already rounded to two decimals
      else if (plant.phase === 'growing') {
        const el = tNow - plant.tSow;
        grade = el > 0 ? Math.round(Math.min(1, sp.growTime * plant.growth / el) * 100) / 100 : 1;
      }
      const gx = 152;
      if (grade === null) {
        text('grade --', gx, row, pal.muted, 'left', '12px system-ui, sans-serif');
      } else {
        text(`grade ${grade.toFixed(2)}`, gx, row, grade >= sp.primeGrade ? pal.ok : pal.warn, 'left', MONO);
        gauge(gx + 80, row - 3, 100, grade, grade >= sp.primeGrade ? pal.ok : pal.warn, sp.primeGrade);
        text(`prime ${sp.primeGrade.toFixed(2)}`, gx + 190, row, pal.warn, 'left', '12px system-ui, sans-serif');
      }
      const lh = lastHarvest.get(`${tx},${ty}`);
      const lhx = gx + 190 + 74;
      if (lhx + 90 < W) {
        text(lh === undefined ? 'last: none' : `last ${lh.toFixed(2)}`, lhx, row, pal.muted, 'left', '12px system-ui, sans-serif');
      }
    }

    // ---- axis ranges ----
    const sp = plant ? plant.species : null;
    const hist = plant ? plant.hist : { t: [], y: [], u: [] };
    const t0 = tNow - win;
    const i0 = lowerBound(hist.t, t0 - 0.1);
    let lo = sp ? plant.r - 3 * sp.band : 0;
    let hi = sp ? plant.r + 3 * sp.band : 100;
    for (let i = i0; i < hist.y.length; i += 1) {
      if (hist.y[i] < lo) lo = hist.y[i];
      if (hist.y[i] > hi) hi = hist.y[i];
    }
    const pad = (hi - lo) * 0.04;
    lo -= pad;
    hi += pad;
    const uLo = sp ? sp.uMin : 0;
    const uHi = sp ? sp.uMax : 100;
    const X = (t) => L + (t - t0) / win * pw;
    const Y = (v) => B - (v - lo) / (hi - lo) * ph;
    const U = (v) => B - (v - uLo) / (uHi - uLo) * ph;

    // ---- grid, ticks, labels ----
    g.lineWidth = 1;
    g.strokeStyle = pal.grid;
    g.fillStyle = pal.bg;
    g.fillRect(L, T, pw, ph);
    const step = niceStep(hi - lo, 5);
    g.beginPath();
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
      const yy = Math.round(Y(v)) + 0.5;
      g.moveTo(L, yy);
      g.lineTo(R, yy);
    }
    const ts = TICK_STEP[win];
    for (let k = 0; k * ts <= win; k += 1) {
      const xx = Math.round(X(tNow - k * ts)) + 0.5;
      g.moveTo(xx, T);
      g.lineTo(xx, B);
    }
    g.stroke();
    g.strokeRect(L + 0.5, T + 0.5, pw, ph);
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
      text(fmt(v, step), L - 6, Y(v), pal.ok, 'right');
    }
    const uStep = (uHi - uLo) / 4;
    for (let k = 0; k <= 4; k += 1) text(fmt(uLo + k * uStep, 1), R + 6, U(uLo + k * uStep), pal.drive, 'left');
    for (let k = 0; k * ts <= win; k += 1) {
      text(k === 0 ? 'now' : `-${k * ts}s`, X(tNow - k * ts), B + 13, pal.muted, 'center');
    }
    text(sp ? sp.outputName : 'y', L, T - 8, pal.ok, 'left', MONO);
    text('heater (drive u)', R, T - 8, pal.drive, 'right', MONO);

    if (!plant) {
      text(`no plant on ${where.split(' ').slice(0, 3).join(' ')}`, L + pw / 2, T + ph / 2, pal.muted, 'center', '13px system-ui, sans-serif');
    } else {
      g.save();
      g.beginPath();
      g.rect(L, T, pw, ph);
      g.clip();

      // band shaded, setpoint dashed, hazard lines
      g.fillStyle = pal.setpoint;
      g.globalAlpha = 0.12;
      g.fillRect(L, Y(plant.r + sp.band), pw, Y(plant.r - sp.band) - Y(plant.r + sp.band));
      g.globalAlpha = 1;
      const hz = sp.hazardMargin;
      const hazardAt = [plant.r + hz];
      if (sp.hazard(plant.r - hz - 1, plant.r)) hazardAt.push(plant.r - hz);
      g.strokeStyle = pal.hazard;
      g.globalAlpha = 0.55;
      g.lineWidth = 1;
      g.setLineDash([2, 4]);
      for (const hv of hazardAt) {
        g.beginPath();
        g.moveTo(L, Y(hv));
        g.lineTo(R, Y(hv));
        g.stroke();
      }
      g.globalAlpha = 1;
      g.setLineDash([7, 4]);
      g.strokeStyle = pal.setpoint;
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(L, Y(plant.r));
      g.lineTo(R, Y(plant.r));
      g.stroke();
      g.setLineDash([]);

      // u, stepped, on the right axis
      g.beginPath();
      for (let i = i0; i < hist.u.length; i += 1) {
        const xx = X(hist.t[i]);
        if (i === i0) g.moveTo(xx, U(hist.u[i]));
        else {
          g.lineTo(xx, U(hist.u[i - 1]));
          g.lineTo(xx, U(hist.u[i]));
        }
      }
      if (hist.u.length > i0) g.lineTo(X(tNow), U(hist.u[hist.u.length - 1]));
      g.lineWidth = 1.4;
      g.strokeStyle = pal.drive;
      g.globalAlpha = 0.9;
      g.stroke();
      g.globalAlpha = 1;

      // trace() series, on the left axis
      let ci = 0;
      for (const [, s] of game.traces) {
        const j0 = lowerBound(s.t, t0 - 0.1);
        g.beginPath();
        for (let i = j0; i < s.t.length; i += 1) {
          if (i === j0) g.moveTo(X(s.t[i]), Y(s.v[i]));
          else g.lineTo(X(s.t[i]), Y(s.v[i]));
        }
        g.lineWidth = 1.2;
        g.strokeStyle = TRACE_COLOURS[ci % TRACE_COLOURS.length];
        g.stroke();
        ci += 1;
      }

      // y, with a glow
      g.beginPath();
      for (let i = i0; i < hist.y.length; i += 1) {
        if (i === i0) g.moveTo(X(hist.t[i]), Y(hist.y[i]));
        else g.lineTo(X(hist.t[i]), Y(hist.y[i]));
      }
      g.lineWidth = 1.8;
      g.strokeStyle = pal.ok;
      g.shadowColor = pal.ok;
      g.shadowBlur = 6;
      g.stroke();
      g.shadowBlur = 0;
      g.restore();

      // legend naming each line: the output (by the species' own word), the setpoint with its band, the drive
      const legend = [[pal.ok, sp.outputName, false], [pal.setpoint, `setpoint ${plant.r.toFixed(1)} ±${sp.band}`, true], [pal.drive, 'heater (drive u)', false]];
      g.font = MONO;
      const legendW = legend.reduce((w, [, label]) => w + 21 + g.measureText(label).width + 16, 0);
      g.fillStyle = 'rgba(11, 20, 24, 0.78)'; // a backing, so the legend reads over the traces
      g.fillRect(L + 3, T + 2, legendW + 6, 16);
      let lgx = L + 8;
      const entry = (colour, label, dashed) => {
        g.save();
        g.strokeStyle = colour;
        g.lineWidth = dashed ? 1.5 : 2;
        g.setLineDash(dashed ? [4, 3] : []);
        g.beginPath();
        g.moveTo(lgx, T + 10);
        g.lineTo(lgx + 16, T + 10);
        g.stroke();
        g.restore();
        text(label, lgx + 21, T + 10, colour, 'left');
        g.font = MONO;
        lgx += 21 + g.measureText(label).width + 16;
      };
      for (const [colour, label, dashed] of legend) entry(colour, label, dashed);

      // legend for trace() series
      let lx = L + 8;
      ci = 0;
      for (const [name] of game.traces) {
        const colour = TRACE_COLOURS[ci % TRACE_COLOURS.length];
        g.fillStyle = colour;
        g.fillRect(lx, T + 25, 14, 3);
        g.font = MONO;
        const w = g.measureText(name).width;
        text(name, lx + 19, T + 26, colour, 'left');
        lx += 19 + w + 14;
        ci += 1;
      }
    }
  }

  return { update: draw };
}
