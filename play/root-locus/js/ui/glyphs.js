// Canvas glyphs: one drawing function per species plus the bot (design.md section 9, "Plot").
// Glyphs show the plant's physical state (its true output and internal states, not the noisy sensor), so the
// plot reads like an instrument. Everything is drawn in tile units: the tile is the square -0.5..0.5, y down.
// The game is set in the dark: every plant is its own light, and drawPlant tints the glyph by how lit it is.
// Only ui/ may use this module; it touches the canvas but never the game state.

const TAU = Math.PI * 2;

// One hue per species, in degrees. Today's glyph colours, spread so the six stay apart in the dark.
const HUES = { LAGWORT: 44, BRIMCUP: 212, DROOPBELL: 186, SPRINGBEAN: 140, ECHOVINE: 84, TEETERSTALK: 326 };
const HAZARD_HUE = 4;
const LAMP_HUE = 46;
const EDGE = 'rgba(0, 0, 0, 0.55)';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/**
 * Reads the colour variables of design.md section 9 from the page.
 * @returns {{ bg: string, panel: string, grid: string, text: string, muted: string, ok: string,
 *             warn: string, hazard: string, setpoint: string, drive: string }}
 */
export function readPalette() {
  const cs = getComputedStyle(document.documentElement);
  const v = (name, fallback) => cs.getPropertyValue(name).trim() || fallback;
  return {
    bg: v('--bg', '#0b1418'),
    panel: v('--panel', '#101c22'),
    grid: v('--grid', '#1d3138'),
    text: v('--text', '#d7e6e0'),
    muted: v('--muted', '#7e958f'),
    ok: v('--ok', '#7dffb0'),
    warn: v('--warn', '#ffc857'),
    hazard: v('--hazard', '#ff5d5d'),
    setpoint: v('--setpoint', '#6bd6ff'),
    drive: v('--drive', '#ff6ec7'),
  };
}

/**
 * The state of a plant (design.md section 9): husk, ripe, hazard, in band or out of band.
 * @returns {{ state: 'husk'|'ripe'|'hazard'|'in'|'out' }}
 */
export function plantTint(plant) {
  if (plant.phase === 'husk') return { state: 'husk' };
  if (plant.phase === 'ripe') return { state: 'ripe' };
  const y = plant.species.output(plant.state);
  if (plant.species.hazard(y, plant.r)) return { state: 'hazard' };
  if (Math.abs(plant.r - y) <= plant.species.band) return { state: 'in' };
  return { state: 'out' };
}

/** The droopbell's pose: the shade hangs below the setpoint, stands level at it, and tips back above it. */
function droopPose(y, r, band) {
  const k = clamp((y - r) / (3 * band), -1, 1);
  return { phi: (k >= 0 ? -k * 60 : -k * 90) * Math.PI / 180, tip: { x: 0.05, y: -0.19 } };
}

// ---- shared geometry: the glyphs and the light point read the same numbers, so a bulb and its halo never drift ----

/** The spring bean: the stalk's height follows y, and the bulb rides its top. */
function springGeom(y, r, sp) {
  const base = 0.2;
  const span = 0.5;
  const full = r + sp.hazardMargin;
  const hh = clamp(y / full, 0, 1.15) * span;
  const topY = base - hh;
  return { base, span, full, hh, topY, bulb: { x: 0, y: topY - 0.035 } };
}

/** A point on the echovine, s = 0 at the root and 1 at the tip. */
function vinePoint(s) {
  return { x: 0.13 * Math.sin(TAU * s), y: 0.26 - 0.54 * s };
}

/** The echovine's bulb at the vine's tip. */
function vineBulb() {
  const tip = vinePoint(1);
  return { x: tip.x, y: tip.y - 0.045 };
}

/** The teeterstalk: it leans y degrees from upright about its base, and the pendulum bulb is at its tip. */
function teeterGeom(y) {
  const base = { x: 0, y: 0.24 };
  const a = (-90 + y) * Math.PI / 180; // positive y leans to the right
  return { base, a, tx: base.x + Math.cos(a) * 0.5, ty: base.y + Math.sin(a) * 0.5 };
}

const PIVOT_Y = 0.3; // plants grow from, and sway about, the soil at the foot of the tile

/**
 * How a plant stands: grown from a sprout to full size by growth, and swaying about its foot, a little in
 * the band and more outside it. Pure in the plant, its state and the view clock, so a fixed clock repeats.
 * @param {object} plant
 * @param {string} state from plantTint
 * @param {number} now view clock in seconds
 * @param {number} phase per-tile offset
 * @returns {{ scale: number, sway: number }} scale of the glyph, sway in radians
 */
export function plantPose(plant, state, now, phase) {
  const growth = state === 'ripe' ? 1 : clamp(plant.growth, 0, 1);
  const amp = { in: 0.03, out: 0.075, hazard: 0.11, ripe: 0.025, husk: 0 }[state];
  const wave = (Math.sin(now * 1.4 + phase) + 0.5 * Math.sin(now * 2.3 + phase * 1.3)) / 1.5;
  return { scale: 0.3 + 0.7 * Math.pow(growth, 0.6), sway: amp * wave };
}

/** A tile-space point of the unposed glyph, moved to where the posed glyph has it. */
function posed(pose, x, y) {
  const vx = (x) * pose.scale;
  const vy = (y - PIVOT_Y) * pose.scale;
  const c = Math.cos(pose.sway);
  const s = Math.sin(pose.sway);
  return { x: vx * c - vy * s, y: PIVOT_Y + vx * s + vy * c };
}

/**
 * Where a plant's light comes from, in tile units (x right, y down, tile centre at 0, 0), from its state and
 * pose, so the halo and the bloom always agree with the glyph. The droopbell shines from inside its shade and
 * spills out of the open end: `dx, dy` is the way the shade points and `mx, my` the middle of its mouth.
 * @param {object} plant
 * @param {{ scale: number, sway: number }} pose from plantPose
 * @returns {{ x: number, y: number, dx?: number, dy?: number, mx?: number, my?: number }}
 */
export function lightPoint(plant, pose = { scale: 1, sway: 0 }) {
  const sp = plant.species;
  const y = sp.output(plant.state);
  if (sp.id === 'DROOPBELL') {
    const { phi, tip } = droopPose(y, plant.r, sp.band);
    const dx0 = Math.cos(phi);
    const dy0 = Math.sin(phi);
    const k = 1.4; // the shade is drawn at 1.4 times its own units
    const c = posed(pose, tip.x + dx0 * 0.08 * k, tip.y + dy0 * 0.08 * k);
    const m = posed(pose, tip.x + dx0 * 0.15 * k, tip.y + dy0 * 0.15 * k);
    const ca = Math.cos(pose.sway);
    const sa = Math.sin(pose.sway);
    return { x: c.x, y: c.y, dx: dx0 * ca - dy0 * sa, dy: dx0 * sa + dy0 * ca, mx: m.x, my: m.y };
  }
  let p = { x: 0, y: -0.03 };
  if (sp.id === 'SPRINGBEAN') p = springGeom(y, plant.r, sp).bulb;
  else if (sp.id === 'ECHOVINE') p = vineBulb();
  else if (sp.id === 'TEETERSTALK') {
    const t = teeterGeom(y);
    p = { x: t.tx, y: t.ty };
  }
  return posed(pose, p.x, p.y);
}

/**
 * How a plant shines: its glow follows the held drive as a share of the actuator range, and the state
 * decides how steady it is. Pure function of the plant and the view clock.
 * @param {object} plant a sim plant
 * @param {number} now view clock in seconds (the only source of flicker and pulse)
 * @param {number} lamp 0..1, how much of the bot's lamp reaches this tile
 * @param {number} phase per-tile offset so neighbours do not flicker together
 * @param {number} [wilt] 1 at the moment a plant wilts, fading to 0: a husk's last light going out
 * @returns {{ state: string, glow: number, lit: number, hue: number, drive: number, pose: object, pt: object }}
 *   pose is plantPose, pt is lightPoint (already moved by the pose)
 */
export function plantLight(plant, now, lamp, phase, wilt = 0) {
  const sp = plant.species;
  const { state } = plantTint(plant);
  const drive = clamp(Math.abs(plant.u) / Math.max(Math.abs(sp.uMin), Math.abs(sp.uMax)), 0, 1);
  let glow = drive;
  let hue = HUES[sp.id];
  if (state === 'husk') {
    glow = wilt > 0 ? drive * 0.8 * wilt : 0;
  } else if (state === 'out') {
    const f = 0.5 + 0.5 * Math.sin(now * 1.7 + phase) * Math.sin(now * 2.9 + phase * 1.7);
    glow = drive * (0.45 + 0.4 * f);
  } else if (state === 'hazard') {
    const f = 0.5 + 0.5 * Math.sin(now * 6 + phase);
    glow = drive * (0.4 + 0.6 * f);
    hue = HAZARD_HUE;
  } else if (state === 'ripe') {
    glow = Math.max(drive, 0.55) * (0.82 + 0.18 * Math.sin(now * 2.4 + phase));
  }
  const lit = clamp(0.12 + 0.88 * glow + 0.6 * lamp, 0, 1);
  const pose = plantPose(plant, state, now, phase);
  return { state, glow, lit, hue, drive, pose, pt: lightPoint(plant, pose) };
}

// How strongly a plant shines at full glow. The heater rods are the brightest thing on a tile, and the plant only
// answers them, so its light stays soft. Its own colours follow `lit`, which these leave alone.
const SHINE = { halo: 0.38, reach: 0.5, bloom: 0.2, core: 0.55 };

// ---- colour helpers: everything goes through col so the light level and the husk grey apply everywhere ----

/** hsla string for a species colour at the plant's light level (a husk is grey ash). */
function col(c, h, s, l, a = 1) {
  if (c.husk) return `hsla(170, 5%, ${(l * (0.3 + 0.5 * c.lit)).toFixed(1)}%, ${a})`;
  const f = 0.22 + 0.78 * c.lit;
  return `hsla(${h.toFixed(0)}, ${(s * (0.55 + 0.45 * c.lit)).toFixed(0)}%, ${(l * f).toFixed(1)}%, ${a})`;
}

/** A radial gradient that reads as a lit ball: highlight up and left, dark rim down and right. */
function ball(c, x, y, r, h, s, l) {
  const gr = c.g.createRadialGradient(x - 0.35 * r, y - 0.4 * r, 0.05 * r, x, y, r * 1.1);
  gr.addColorStop(0, col(c, h, s * 0.8, l + 22));
  gr.addColorStop(0.55, col(c, h, s, l));
  gr.addColorStop(1, col(c, h, s, l * 0.45));
  return gr;
}

function ellipse(g, x, y, rx, ry, rot = 0) {
  g.beginPath();
  g.ellipse(x, y, rx, ry, rot, 0, TAU);
}

/** A soft drop shadow on the soil, down and to the right of whatever stands on it. */
function shadow(c, x, y, rx, ry) {
  const { g } = c;
  g.save();
  g.translate(x, y);
  g.scale(1, ry / rx);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx);
  gr.addColorStop(0, 'rgba(0, 0, 0, 0.5)');
  gr.addColorStop(1, 'rgba(0, 0, 0, 0)');
  g.fillStyle = gr;
  g.beginPath();
  g.arc(0, 0, rx, 0, TAU);
  g.fill();
  g.restore();
}

function stem(c) {
  return col(c, c.h, 38, 34);
}

/** A bulb that is a light source: a shaded ball with a bright core over it that grows with the glow. */
function bulb(c, x, y, rx, ry, rot = 0) {
  const { g, h, glow } = c;
  ellipse(g, x, y, rx, ry, rot);
  g.fillStyle = ball(c, x, y, Math.max(rx, ry) * 1.2, h, 80, 48);
  g.fill();
  g.lineWidth = c.px;
  g.strokeStyle = EDGE;
  g.stroke();
  if (c.husk || glow <= 0.02) return;
  const rr = Math.max(rx, ry);
  g.globalCompositeOperation = 'lighter';
  const gr = g.createRadialGradient(x, y, 0, x, y, rr * 1.7);
  gr.addColorStop(0, `hsla(${h}, 100%, ${78 + 20 * glow}%, ${0.3 + 0.7 * glow})`);
  gr.addColorStop(0.5, `hsla(${h}, 100%, 62%, ${0.6 * glow})`);
  gr.addColorStop(1, `hsla(${h}, 100%, 55%, 0)`);
  g.fillStyle = gr;
  g.fillRect(x - rr * 1.7, y - rr * 1.7, rr * 3.4, rr * 3.4);
  g.globalCompositeOperation = 'source-over';
}

// ---- the species glyphs; each takes the context object built by drawPlant ----

function lagwort(c) {
  const { g, px, h } = c;
  shadow(c, 0.05, 0.15, 0.26, 0.1);
  g.save();
  g.translate(0, -0.03);
  for (let i = 0; i < 6; i += 1) {
    g.save();
    g.rotate(i * Math.PI / 3 + 0.2);
    const gr = g.createLinearGradient(0, 0, 0, -0.26);
    gr.addColorStop(0, col(c, h, 70, 26));
    gr.addColorStop(1, col(c, h, 90, 62));
    ellipse(g, 0, -0.13, 0.065, 0.135);
    g.fillStyle = gr;
    g.fill();
    g.lineWidth = 1 * px;
    g.strokeStyle = EDGE;
    g.stroke();
    // the midrib catches the light
    g.beginPath();
    g.moveTo(0, -0.03);
    g.lineTo(0, -0.22);
    g.strokeStyle = col(c, h, 80, 78, 0.5);
    g.stroke();
    g.restore();
  }
  ellipse(g, 0, 0, 0.045, 0.045);
  g.fillStyle = ball(c, 0, 0, 0.045, h, 60, 60);
  g.fill();
  g.restore();
}

function brimcup(c) {
  const { g, px, y, r, sp, h } = c;
  const top = -0.27;
  const bottom = 0.16;
  const full = r + sp.hazardMargin; // a cup holds up to the hazard level
  const level = bottom - clamp(y / full, 0, 1) * (bottom - top);
  shadow(c, 0.06, 0.19, 0.26, 0.08);
  const cup = new Path2D();
  cup.moveTo(-0.2, top);
  cup.lineTo(-0.135, 0.12);
  cup.quadraticCurveTo(-0.125, bottom, -0.085, bottom);
  cup.lineTo(0.085, bottom);
  cup.quadraticCurveTo(0.125, bottom, 0.135, 0.12);
  cup.lineTo(0.2, top);
  g.fillStyle = col(c, h, 30, 12, 0.7); // the glass
  g.fill(cup);
  g.save();
  g.clip(cup); // the open top is closed by the clip region itself
  // the fill is stored light, not liquid. Its body is lit like the other plants' bulbs, so it is dull at zero
  // heat (and grey on a husk); the light in it grows with the plant's glow, brightest at the surface.
  const wg = g.createLinearGradient(0, level, 0, bottom);
  wg.addColorStop(0, col(c, h, 85, 62, 0.95));
  wg.addColorStop(1, col(c, h, 85, 44, 0.95));
  g.fillStyle = wg;
  g.fillRect(-0.3, level, 0.6, 0.5);
  if (!c.husk && c.glow > 0.02 && level < bottom) {
    g.globalCompositeOperation = 'lighter';
    const fg = g.createLinearGradient(0, level, 0, bottom);
    fg.addColorStop(0, `hsla(${h}, 100%, ${66 + 22 * c.glow}%, ${0.8 * c.glow})`);
    fg.addColorStop(1, `hsla(${h}, 95%, 55%, ${0.35 * c.glow})`);
    g.fillStyle = fg;
    g.fillRect(-0.3, level, 0.6, 0.5);
    const sg = g.createLinearGradient(0, level - 0.09, 0, level + 0.1); // a bloom along the surface
    sg.addColorStop(0, `hsla(${h}, 100%, 60%, 0)`);
    sg.addColorStop(0.45, `hsla(${h}, 100%, ${70 + 20 * c.glow}%, ${0.55 * c.glow})`);
    sg.addColorStop(1, `hsla(${h}, 100%, 60%, 0)`);
    g.fillStyle = sg;
    g.fillRect(-0.3, level - 0.09, 0.6, 0.19);
    g.globalCompositeOperation = 'source-over';
  }
  g.fillStyle = 'rgba(255, 255, 255, 0.10)'; // a glint down the left wall
  g.fillRect(-0.17, top, 0.025, 0.45);
  g.restore();
  g.lineWidth = 2.2 * px;
  g.strokeStyle = col(c, h, 40, 52);
  g.stroke(cup);
}

function droopbell(c) {
  const { g, px, y, r, sp, pal, state, h } = c;
  const { phi, tip } = droopPose(y, r, sp.band);
  shadow(c, 0.06, 0.3, 0.24, 0.07);
  g.lineWidth = 2.6 * px;
  g.strokeStyle = stem(c);
  g.beginPath();
  g.moveTo(0, 0.12);
  g.quadraticCurveTo(-0.09, -0.04, tip.x, tip.y);
  g.stroke();
  g.save();
  g.translate(tip.x, tip.y);
  g.rotate(phi);
  g.scale(1.4, 1.4);
  const shade = () => {
    g.beginPath();
    g.moveTo(0, -0.025);
    g.bezierCurveTo(0.06, -0.03, 0.1, -0.07, 0.15, -0.085);
    g.lineTo(0.15, 0.085);
    g.bezierCurveTo(0.1, 0.07, 0.06, 0.03, 0, 0.025);
    g.closePath();
  };
  shade();
  const bg = g.createLinearGradient(0, -0.08, 0, 0.08);
  bg.addColorStop(0, col(c, h, 85, 64));
  bg.addColorStop(1, col(c, h, 85, 28));
  g.fillStyle = bg;
  g.fill();
  g.lineWidth = 1.2 * px / 1.4;
  g.strokeStyle = EDGE;
  g.stroke();
  if (!c.husk && c.glow > 0.02) { // the light is inside the shade
    g.save();
    shade();
    g.clip();
    g.globalCompositeOperation = 'lighter';
    const eg = g.createRadialGradient(0.07, 0, 0, 0.07, 0, 0.13);
    eg.addColorStop(0, `hsla(${h}, 100%, ${80 + 15 * c.glow}%, ${0.35 + 0.65 * c.glow})`);
    eg.addColorStop(0.55, `hsla(${h}, 100%, 62%, ${0.55 * c.glow})`);
    eg.addColorStop(1, `hsla(${h}, 100%, 55%, 0)`);
    g.fillStyle = eg;
    g.fillRect(-0.02, -0.1, 0.2, 0.2);
    g.restore();
  }
  g.restore();
  // three soil bands, shaded by x1, x2 and x3: the lags show
  const xs = [state.x1, state.x2, state.x3];
  g.fillStyle = 'rgba(0, 0, 0, 0.45)';
  g.fillRect(-0.17, 0.175, 0.34, 0.155);
  for (let i = 0; i < 3; i += 1) {
    const frac = clamp(xs[i] / (r * 1.6), 0, 1);
    g.fillStyle = col(c, h, 80, 55, 0.12 + 0.8 * frac);
    g.fillRect(-0.17, 0.175 + i * 0.055, 0.34, 0.045);
  }
  g.lineWidth = 1 * px;
  g.strokeStyle = pal.grid;
  g.strokeRect(-0.17, 0.175, 0.34, 0.155);
}

function springbean(c) {
  const { g, px, y, r, sp, h } = c;
  const { base, hh, bulb: bp } = springGeom(y, r, sp);
  shadow(c, 0.05, base + 0.04, 0.16, 0.05);
  // a coil spring seen from the side: the same number of turns at any height, so it stretches and squeezes.
  // Each turn is one loop of a helix. Its back half (the upper arc) is drawn first, darker and thinner, then
  // its front half over it, lighter.
  const turns = 7;
  const rad = 0.06;
  const tilt = 0.03; // how far the loop opens, which makes the coil look round
  const pitch = hh / turns;
  const rim = (t, a0, a1) => {
    g.beginPath();
    for (let k = 0; k <= 10; k += 1) {
      const a = a0 + (a1 - a0) * k / 10;
      const yy = base - pitch * (t + a / (2 * Math.PI)) - Math.sin(a) * tilt;
      if (k === 0) g.moveTo(Math.cos(a) * rad, yy);
      else g.lineTo(Math.cos(a) * rad, yy);
    }
    g.stroke();
  };
  g.lineCap = 'round';
  g.lineWidth = 1.7 * px;
  g.strokeStyle = col(c, h, 38, 12);
  for (let t = 0; t < turns; t += 1) rim(t, 0, Math.PI);
  g.lineWidth = 2.8 * px;
  g.strokeStyle = stem(c);
  for (let t = 0; t < turns; t += 1) rim(t, Math.PI, 2 * Math.PI);
  g.lineWidth = 2.2 * px; // short end wires join the coil to the ground and to the bulb
  g.beginPath();
  g.moveTo(0, base);
  g.lineTo(rad, base);
  g.moveTo(rad, base - hh);
  g.lineTo(0, base - hh);
  g.stroke();
  bulb(c, bp.x, bp.y, 0.055, 0.08);
}

function echovine(c) {
  const { g, px, sp, state, h } = c;
  const at = vinePoint;
  shadow(c, 0.05, 0.3, 0.17, 0.05);
  g.beginPath();
  for (let i = 0; i <= 24; i += 1) {
    const p = at(i / 24);
    if (i === 0) g.moveTo(p.x, p.y);
    else g.lineTo(p.x, p.y);
  }
  g.lineWidth = 2.8 * px;
  g.strokeStyle = stem(c);
  g.stroke();
  // eight dots from root to tip; brightness is the input that entered the delay line that long ago
  const buf = state.buf;
  const n = buf.length;
  for (let k = 0; k < 8; k += 1) {
    const s = (k + 0.5) / 8;
    const p = at(s);
    const idx = (((state.i - 1 - Math.floor(s * n)) % n) + n) % n;
    const val = n ? clamp((buf[idx] - sp.uMin) / (sp.uMax - sp.uMin), 0, 1) : 0;
    ellipse(g, p.x, p.y, 0.032, 0.032);
    g.fillStyle = col(c, h, 95, 30 + 40 * val, 0.25 + 0.75 * val);
    g.fill();
  }
  const vb = vineBulb();
  bulb(c, vb.x, vb.y, 0.062, 0.095, 0.2);
}

function teeterstalk(c) {
  const { g, px, y, h } = c;
  const { base, a, tx, ty } = teeterGeom(y); // y degrees of lean, positive to the right
  shadow(c, 0.06, 0.3, 0.2, 0.06);
  g.beginPath();
  g.moveTo(base.x, base.y);
  g.lineTo(tx, ty);
  g.lineWidth = 4.5 * px;
  g.strokeStyle = EDGE;
  g.stroke();
  g.lineWidth = 3.2 * px;
  g.strokeStyle = stem(c);
  g.stroke();
  bulb(c, tx, ty, 0.06, 0.06);
  ellipse(g, base.x, base.y, 0.035, 0.035);
  g.fillStyle = col(c, h, 20, 70);
  g.fill();
}

const GLYPHS = { LAGWORT: lagwort, BRIMCUP: brimcup, DROOPBELL: droopbell, SPRINGBEAN: springbean,
  ECHOVINE: echovine, TEETERSTALK: teeterstalk };

/**
 * A sunken bed: a raised frame lit from the top left, and a darker soil square inside it.
 * @param {CanvasRenderingContext2D} g
 * @param {number} x left edge, in CSS pixels
 * @param {number} y top edge
 * @param {number} s tile side
 * @param {number} seed per-tile number for the soil grain
 */
export function drawBed(g, x, y, s, seed) {
  const gap = Math.max(1, s * 0.035);
  const x0 = x + gap;
  const y0 = y + gap;
  const w = s - 2 * gap;
  const e = Math.max(1, s * 0.03); // frame thickness
  g.fillStyle = '#16232a';
  g.fillRect(x0, y0, w, w);
  g.fillStyle = 'rgba(160, 205, 220, 0.2)'; // lit top and left
  g.beginPath();
  g.moveTo(x0, y0 + w);
  g.lineTo(x0, y0);
  g.lineTo(x0 + w, y0);
  g.lineTo(x0 + w - e, y0 + e);
  g.lineTo(x0 + e, y0 + e);
  g.lineTo(x0 + e, y0 + w - e);
  g.closePath();
  g.fill();
  g.fillStyle = 'rgba(0, 0, 0, 0.55)'; // shadowed bottom and right
  g.beginPath();
  g.moveTo(x0 + w, y0);
  g.lineTo(x0 + w, y0 + w);
  g.lineTo(x0, y0 + w);
  g.lineTo(x0 + e, y0 + w - e);
  g.lineTo(x0 + w - e, y0 + w - e);
  g.lineTo(x0 + w - e, y0 + e);
  g.closePath();
  g.fill();
  // soil, darkest in the corner the frame shades
  const ix = x0 + e;
  const iy = y0 + e;
  const iw = w - 2 * e;
  const gr = g.createLinearGradient(ix, iy, ix + iw, iy + iw);
  gr.addColorStop(0, '#04080a');
  gr.addColorStop(1, '#0b1317');
  g.fillStyle = gr;
  g.fillRect(ix, iy, iw, iw);
  // rocky, dirty texture: grit, pebbles and patchy colour, cached per tile size and seed
  g.drawImage(soilTexture(iw, g.getTransform().a, seed), ix, iy, iw, iw);
}

const soilCache = new Map();

/**
 * The soil texture of one tile, drawn once into an offscreen canvas. Low contrast on purpose: it must never
 * compete with plant glow, band colours or the progress bar. Deterministic in `seed` (the tile's coordinates).
 * @param {number} size tile interior in CSS pixels
 * @param {number} scale device pixels per CSS pixel
 * @param {number} seed
 */
function soilTexture(size, scale, seed) {
  const px = Math.max(8, Math.round(size * scale));
  const key = `${px}:${seed}`;
  const hit = soilCache.get(key);
  if (hit) return hit;
  if (soilCache.size > 240) soilCache.clear();
  const cv = document.createElement('canvas');
  cv.width = px;
  cv.height = px;
  const t = cv.getContext('2d');
  let q = ((seed + 1) * 2654435761) >>> 0;
  const next = () => {
    q = (Math.imul(q, 1664525) + 1013904223) >>> 0;
    return q / 4294967296;
  };
  // patchy colour: a few big soft blotches, warmer or cooler
  for (let i = 0; i < 6; i += 1) {
    const x = next() * px;
    const y = next() * px;
    const r = px * (0.18 + 0.25 * next());
    const warm = next() > 0.5;
    const gr = t.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, warm ? 'rgba(46, 38, 30, 0.22)' : 'rgba(26, 44, 54, 0.22)');
    gr.addColorStop(1, 'rgba(0, 0, 0, 0)');
    t.fillStyle = gr;
    t.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  // grit: tiny light and dark specks
  const n = Math.round(px * px / 28);
  for (let i = 0; i < n; i += 1) {
    const light = next() > 0.45;
    t.fillStyle = light ? `rgba(150, 175, 180, ${0.04 + 0.06 * next()})` : `rgba(0, 0, 0, ${0.1 + 0.15 * next()})`;
    const sz = Math.max(1, Math.round(px * (0.004 + 0.008 * next())));
    t.fillRect(next() * px, next() * px, sz, sz);
  }
  // a few pebbles with a lit top-left and a shaded bottom-right, and a small shadow
  const pebbles = 3 + Math.floor(next() * 3);
  for (let i = 0; i < pebbles; i += 1) {
    const x = px * (0.08 + 0.84 * next());
    const y = px * (0.08 + 0.84 * next());
    const rx = px * (0.012 + 0.028 * next());
    const ry = rx * (0.6 + 0.4 * next());
    const rot = next() * Math.PI;
    t.fillStyle = 'rgba(0, 0, 0, 0.35)';
    t.beginPath();
    t.ellipse(x + rx * 0.5, y + ry * 0.6, rx * 1.1, ry * 1.1, rot, 0, TAU);
    t.fill();
    const pg = t.createRadialGradient(x - rx * 0.4, y - ry * 0.4, 0, x, y, rx * 1.2);
    pg.addColorStop(0, 'rgba(104, 124, 132, 0.38)');
    pg.addColorStop(1, 'rgba(26, 36, 42, 0.4)');
    t.fillStyle = pg;
    t.beginPath();
    t.ellipse(x, y, rx, ry, rot, 0, TAU);
    t.fill();
  }
  soilCache.set(key, cv);
  return cv;
}

/**
 * The additive light a plant throws on the soil around it. Call with 'lighter' compositing already set.
 * @param {CanvasRenderingContext2D} g
 * @param {{ glow: number, hue: number, state: string }} light from plantLight
 * @param {number} cx tile centre, in CSS pixels
 * @param {number} cy
 * @param {number} s tile side
 */
export function drawHalo(g, light, cx, cy, s) {
  if (light.glow <= 0.01) return;
  const k = light.glow;
  const R = s * (0.28 + SHINE.reach * k);
  const a = SHINE.halo * Math.pow(k, 1.1);
  const lum = light.state === 'ripe' ? 68 : 55;
  const px = cx + light.pt.x * s; // the light comes from the part of the plant that shines
  const py = cy + light.pt.y * s;
  const gr = g.createRadialGradient(px, py, 0, px, py, R);
  gr.addColorStop(0, `hsla(${light.hue}, 95%, ${lum}%, ${a})`);
  gr.addColorStop(0.35, `hsla(${light.hue}, 90%, ${lum - 8}%, ${a * 0.4})`);
  gr.addColorStop(1, `hsla(${light.hue}, 90%, 40%, 0)`);
  g.fillStyle = gr;
  g.fillRect(px - R, py - R, 2 * R, 2 * R);
  if (light.pt.dx !== undefined) {
    // a droopbell also spills light out of the open end of its shade, the way the shade points
    const mx = cx + light.pt.mx * s;
    const my = cy + light.pt.my * s;
    const L = R * 0.7;
    g.save();
    g.translate(mx + light.pt.dx * L * 0.45, my + light.pt.dy * L * 0.45);
    g.rotate(Math.atan2(light.pt.dy, light.pt.dx));
    g.scale(1, 0.55); // an elongated soft pool, pointing the way the shade points
    const lg = g.createRadialGradient(0, 0, 0, 0, 0, L * 0.7);
    lg.addColorStop(0, `hsla(${light.hue}, 95%, ${lum + 6}%, ${a * 0.55})`);
    lg.addColorStop(1, `hsla(${light.hue}, 90%, 45%, 0)`);
    g.fillStyle = lg;
    g.fillRect(-L * 0.7, -L * 0.7, L * 1.4, L * 1.4);
    g.restore();
  }
}

// The heater: a slim quartz rod set into each side wall of the planter box, warming the bed from the sides. It is
// part of the box, so it neither grows nor sways with the plant. Like the soil, each level is drawn once into an
// offscreen canvas and reused; the right side is the left one mirrored.
const ROD = { wall: 0.435, x: 0.412, half: 0.33, pw: 0.12, ph: 0.8 }; // wall: the box's inner face; pw, ph: the picture
const ROD_LEVELS = 32; // steps from off to full
const HEATER_CANVAS = { willReadFrequently: true }; // kept in main memory: measured faster to draw from each frame
const rodCache = new Map();
const glowCache = new Map();

/**
 * How hard each rod of a tile's heater works, 0 to 1. Most species run both alike. One whose drive goes both ways
 * (the Teeterstalk) runs one at a time: a positive drive lights the left rod, a negative one the right.
 * @param {object|null} plant a sim plant, or null for an empty tile
 * @returns {{ left: number, right: number }}
 */
export function heaterLevels(plant) {
  if (!plant || plant.phase === 'husk') return { left: 0, right: 0 };
  const { uMin, uMax } = plant.species;
  const k = clamp(Math.abs(plant.u) / Math.max(Math.abs(uMin), Math.abs(uMax)), 0, 1);
  if (uMin >= 0) return { left: k, right: k };
  return plant.u >= 0 ? { left: k, right: 0 } : { left: 0, right: k };
}

/** The heater's colour at a level: deep red when low, orange when full. */
const ember = (k, l, a) => `hsla(${(12 + 20 * k).toFixed(0)}, 95%, ${l.toFixed(0)}%, ${a.toFixed(3)})`;

/** The left rod at one level, `px` device pixels to a tile side: a recess in the wall, a glass tube, its filament. */
function rodPicture(level, px) {
  const key = `${px}:${level}`;
  const hit = rodCache.get(key);
  if (hit) return hit;
  if (rodCache.size > 4 * ROD_LEVELS) rodCache.clear();
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(px * ROD.pw));
  cv.height = Math.max(1, Math.round(px * ROD.ph));
  const t = cv.getContext('2d', HEATER_CANVAS);
  t.scale(px, px);
  t.translate(ROD.wall - ROD.x, ROD.ph / 2); // x = 0 on the rod's axis, the wall's face at the left edge
  const H = ROD.half;
  const k = level / ROD_LEVELS;
  const bar = (w, h, style) => {
    t.fillStyle = style;
    t.beginPath();
    t.roundRect(-w / 2, -h, w, 2 * h, w / 2);
    t.fill();
  };
  bar(0.036, H + 0.022, 'rgba(0, 0, 0, 0.6)'); // the recess
  const glass = t.createLinearGradient(-0.009, 0, 0.009, 0);
  glass.addColorStop(0, '#1b262b');
  glass.addColorStop(0.35, '#3a4a51');
  glass.addColorStop(1, '#11191d');
  bar(0.018, H, glass);
  if (level > 0) {
    // hottest in the middle, cooler toward the ends, as a real element is
    const along = (l, a) => {
      const gr = t.createLinearGradient(0, -H, 0, H);
      for (const [at, f] of [[0, 0], [0.12, 0.55], [0.35, 0.95], [0.5, 1], [0.65, 0.95], [0.88, 0.55], [1, 0]]) {
        gr.addColorStop(at, ember(k * f, l * (0.7 + 0.3 * f), a * f));
      }
      return gr;
    };
    const a = 0.35 + 0.65 * Math.pow(k, 0.6);
    for (const w of [0.062, 0.05, 0.04, 0.031, 0.023]) bar(w, H, along(46, 0.14 * a)); // a soft bloom, in layers
    bar(0.015, H, along(40 + 10 * k, 0.9 * a));
    bar(0.005, H * 0.97, along(58 + 24 * k, a));
  }
  t.fillStyle = '#46555c'; // metal caps where the tube meets its holders
  for (const y of [-H - 0.012, H - 0.012]) {
    t.beginPath();
    t.roundRect(-0.013, y, 0.026, 0.024, 0.005);
    t.fill();
  }
  rodCache.set(key, cv);
  return cv;
}

/** The warm light the left rod throws across the bed at one level, stretched to size when it is drawn. */
function glowPicture(level) {
  const hit = glowCache.get(level);
  if (hit) return hit;
  const k = level / ROD_LEVELS;
  const cv = document.createElement('canvas');
  cv.width = 128;
  cv.height = 256;
  const t = cv.getContext('2d', HEATER_CANVAS);
  const gr = t.createRadialGradient(0, 128, 0, 0, 128, 128);
  const a = 0.62 * Math.pow(k, 0.7);
  for (const [at, f] of [[0, 1], [0.15, 0.7], [0.35, 0.4], [0.6, 0.16], [0.8, 0.045], [1, 0]]) {
    gr.addColorStop(at, ember(k, 46, a * f));
  }
  t.fillStyle = gr;
  t.fillRect(0, 0, 128, 256);
  glowCache.set(level, cv);
  return cv;
}

/** A level as a whole step; anything above zero shows at least the first. */
const rodStep = (k) => (k > 0 ? Math.max(1, Math.round(k * ROD_LEVELS)) : 0);

/** Calls `draw(level)` for each rod with x = 0 on that side's wall and x growing into the bed, in tile units. */
function eachRod(g, levels, cx, cy, s, draw) {
  for (const [k, side] of [[levels.left, 1], [levels.right, -1]]) {
    g.save();
    g.translate(cx - side * ROD.wall * s, cy);
    g.scale(side * s, s);
    draw(rodStep(k));
    g.restore();
  }
}

/**
 * The additive glow the rods throw on the soil. It stays inside the box. Call with 'lighter' compositing set.
 * @param {CanvasRenderingContext2D} g
 * @param {{ left: number, right: number }} levels from heaterLevels
 * @param {number} cx tile centre, in CSS pixels
 * @param {number} cy
 * @param {number} s tile side
 */
export function drawHeaterGlow(g, levels, cx, cy, s) {
  if (!levels.left && !levels.right) return;
  eachRod(g, levels, cx, cy, s, (level) => {
    if (level > 0) g.drawImage(glowPicture(level), 0, -ROD.wall, 0.72, 2 * ROD.wall);
  });
}

/**
 * Draws a tile's two heater rods: dark glass when off, glowing with their level when on. Goes under the plant.
 * @param {CanvasRenderingContext2D} g
 * @param {{ left: number, right: number }} levels from heaterLevels
 * @param {number} cx tile centre, in CSS pixels
 * @param {number} cy
 * @param {number} s tile side
 */
export function drawHeater(g, levels, cx, cy, s) {
  const px = Math.max(8, Math.round(s * g.getTransform().a));
  eachRod(g, levels, cx, cy, s, (level) => {
    g.drawImage(rodPicture(level, px), 0, -ROD.ph / 2, ROD.pw, ROD.ph);
  });
}

/**
 * Draws one plant on its tile: the species glyph lit by its own glow, a bloom at its heart, a progress bar
 * above it and a small error bar under it.
 * @param {CanvasRenderingContext2D} g
 * @param {object} plant a sim plant
 * @param {{ state: string, glow: number, lit: number, hue: number }} light from plantLight
 * @param {number} cx tile centre, in CSS pixels
 * @param {number} cy
 * @param {number} s tile side, in CSS pixels
 * @param {object} pal from readPalette
 * @param {number} now view clock in seconds, for the ripe pulse
 */
export function drawPlant(g, plant, light, cx, cy, s, pal, now) {
  const sp = plant.species;
  const y = sp.output(plant.state);
  const husk = light.state === 'husk';
  const c = {
    g, px: 1 / s, plant, sp, y, r: plant.r, u: plant.u, state: plant.state, pal, husk,
    lit: light.lit, h: light.hue, glow: SHINE.core * light.glow,
  };
  g.save();
  g.translate(cx, cy);
  g.scale(s, s);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.save();
  g.translate(0, PIVOT_Y); // grown and swayed about the foot of the tile
  g.rotate(light.pose.sway);
  g.scale(light.pose.scale, light.pose.scale);
  g.translate(0, -PIVOT_Y);
  GLYPHS[sp.id](c);
  g.restore();
  // the bloom at the heart of a bright plant
  if (light.glow > 0.3) {
    g.globalCompositeOperation = 'lighter';
    const { x: bx0, y: by0 } = light.pt;
    const gr = g.createRadialGradient(bx0, by0, 0, bx0, by0, 0.3);
    const a = SHINE.bloom * (light.glow - 0.3);
    gr.addColorStop(0, `hsla(${light.hue}, 95%, 70%, ${a})`);
    gr.addColorStop(1, `hsla(${light.hue}, 95%, 60%, 0)`);
    g.fillStyle = gr;
    g.fillRect(bx0 - 0.3, by0 - 0.3, 0.6, 0.6);
    g.globalCompositeOperation = 'source-over';
  }
  // progress bar above the glyph, filling with growth
  const bx = -0.36;
  const bw = 0.72;
  const by = -0.445;
  const bh = 0.03;
  g.fillStyle = 'rgba(0, 0, 0, 0.6)';
  g.fillRect(bx, by, bw, bh);
  const frac = light.state === 'ripe' ? 1 : clamp(plant.growth, 0, 1);
  if (frac > 0) {
    g.fillStyle = husk ? col(c, 0, 0, 55) : `hsl(${light.hue}, 85%, ${light.state === 'ripe' ? 66 : 52}%)`;
    g.globalAlpha = light.state === 'ripe' ? 0.7 + 0.3 * Math.sin(now * 4) : 1;
    g.fillRect(bx, by, bw * frac, bh);
    g.globalAlpha = 1;
  }
  g.lineWidth = c.px;
  g.strokeStyle = 'rgba(160, 205, 220, 0.18)';
  g.strokeRect(bx, by, bw, bh);
  // error bar under the glyph: spans -b..+b, marker at e = r - y, clamped
  if (!husk) {
    const half = 0.17;
    const ey = 0.4;
    g.fillStyle = 'rgba(0, 0, 0, 0.55)';
    g.fillRect(-half, ey - 0.014, half * 2, 0.028);
    g.beginPath();
    g.moveTo(0, ey - 0.03);
    g.lineTo(0, ey + 0.03);
    g.lineWidth = 1.5 * c.px;
    g.strokeStyle = pal.setpoint;
    g.stroke();
    const e = clamp((plant.r - y) / sp.band, -1, 1);
    g.fillStyle = light.state === 'hazard' ? pal.hazard : light.state === 'out' ? pal.warn : pal.ok;
    g.fillRect(e * half - 0.014, ey - 0.034, 0.028, 0.068);
  }
  g.restore();
}

/**
 * A harvest burst on a tile: motes of the species' hue rise and fade; a prime adds a brighter star burst.
 * Additive, and a pure function of the age, so a fixed clock repeats. Call with 'lighter' compositing set.
 * @param {CanvasRenderingContext2D} g
 * @param {number} cx tile centre, in CSS pixels
 * @param {number} cy
 * @param {number} s tile side
 * @param {number} age seconds since the harvest, in view time
 * @param {number} hue the species' hue
 * @param {boolean} prime
 */
export function drawBurst(g, cx, cy, s, age, hue, prime) {
  const life = prime ? 1.3 : 0.95;
  if (age < 0 || age > life) return;
  const u = age / life;
  const n = prime ? 22 : 14;
  for (let i = 0; i < n; i += 1) {
    const a = i * 2.399963; // golden angle: an even spread that never changes
    const f = ((i * 0.618) % 1);
    const reach = (0.2 + 0.32 * f) * (1 - Math.pow(1 - u, 2));
    const x = cx + Math.cos(a) * reach * s;
    const y = cy - 0.05 * s + Math.sin(a) * reach * s * 0.6 - u * (0.15 + 0.25 * f) * s;
    const r = (0.016 + 0.014 * f) * s * (1 - 0.5 * u);
    g.fillStyle = `hsla(${hue}, 95%, ${68 + 12 * f}%, ${Math.pow(1 - u, 1.2) * 0.9})`;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
  }
  if (prime) {
    const k = Math.min(1, age / 0.45);
    const len = (0.06 + 0.2 * (1 - Math.pow(1 - k, 2))) * s;
    const fade = Math.pow(1 - u, 1.5);
    g.strokeStyle = `hsla(48, 100%, 82%, ${fade})`;
    g.lineCap = 'round';
    g.lineWidth = Math.max(2, s * 0.028);
    g.beginPath();
    for (let i = 0; i < 8; i += 1) {
      const a = i * Math.PI / 4 + 0.2;
      const r0 = len * 0.25;
      g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      g.lineTo(cx + Math.cos(a) * len * (i % 2 ? 0.7 : 1), cy + Math.sin(a) * len * (i % 2 ? 0.7 : 1));
    }
    g.stroke();
    const gr = g.createRadialGradient(cx, cy, 0, cx, cy, s * 0.3);
    gr.addColorStop(0, `hsla(48, 100%, 85%, ${0.55 * Math.pow(1 - k, 1.5)})`);
    gr.addColorStop(1, 'hsla(48, 100%, 70%, 0)');
    g.fillStyle = gr;
    g.fillRect(cx - s * 0.3, cy - s * 0.3, s * 0.6, s * 0.6);
  }
}

// ---- Lumen: a rolling smoked-glass ball with a glowing core inside, and a gyro ring ----
// Drawn in local units: +x is forward, the ball is one unit across, y down. The shell rolls about the axle (the
// local y axis); the core and the ring hang from it and do not. `o` carries px (one pixel in local units), lx
// and ly (the key light in the bot's frame), dist (distance rolled, in body sizes), swing (the pendulum, -1..1),
// the lamp flash, the view time, the heading, and `act`, the act in progress (or null). The plant is straight
// ahead at `reach` body sizes. Nothing here changes game state.

const SEED_HUE = 96;
const BEZEL = '#323a41'; // dark grey rings around the lamp
// the soil's own earth tones: dirt on the bot matches the tiles. The lighter tone (the tiles' warm patches and
// pebbles) shows on dark steel; the darker one (the tiles' soil) shows against the lit core under the glass.
const SOIL_RGB = '62, 54, 42';
const SOIL_DARK = '16, 13, 10';
const RING_RADIUS = 0.55;
const WINDOW = 0.4; // radius of the glass window in the ball
const SWING_SHIFT = 0.12; // the core's glow moves this far (body sizes) along the heading at a full swing
const SWING_TILT = 0.55; // and the ring tilts this far (radians) about the axle
const smooth = (x) => {
  const v = clamp(x, 0, 1);
  return v * v * (3 - 2 * v);
};
/** 0 at rest, rises over the first 30% of an act, holds to 60%, falls back by the end. */
const envelope = (k) => (k < 0.3 ? smooth(k / 0.3) : k < 0.6 ? 1 : 1 - smooth((k - 0.6) / 0.4));

/** hsla for what an act carries: warm light for drive, green for a seed, the plant's hue for reap, grey dust. */
function actColor(o, l, a = 1) {
  const kind = o.act ? o.act.kind : 'drive';
  if (kind === 'uproot') return `hsla(200, 10%, ${l}%, ${a})`;
  const h = kind === 'sow' ? SEED_HUE : kind === 'reap' ? o.act.hue : LAMP_HUE;
  return `hsla(${h}, 95%, ${l}%, ${a})`;
}

/** Meridians of a sphere rolling about the local y axis; calls fn(phi, k) for each one on the near side. */
function meridians(count, theta, fn) {
  for (let k = 0; k < count; k += 1) {
    const phi = (((k * TAU / count - theta) % TAU) + TAU) % TAU;
    if (phi > 0 && phi < Math.PI) fn(phi, k);
  }
}

/** The near half of the meridian at angle phi, projected from above (a half ellipse). */
function halfEllipse(g, R, phi) {
  g.beginPath();
  for (let i = 0; i <= 24; i += 1) {
    const t = -Math.PI / 2 + Math.PI * i / 24;
    const x = R * Math.cos(phi) * Math.cos(t);
    const y = R * Math.sin(t);
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
}

/** A seed, drawn before the body so the ball hides it until it rolls out from under. */
function seed(g, x, y, r, a = 1) {
  ellipse(g, x, y, r * 1.3, r, 0.5);
  g.fillStyle = `hsla(${SEED_HUE}, 55%, 58%, ${a})`;
  g.fill();
  g.lineWidth = r * 0.3;
  g.strokeStyle = `rgba(5, 10, 13, ${0.8 * a})`;
  g.stroke();
}

/** Sow: a seed rolling out from under the ball to the plant, then a ripple in the soil. */
function seedDrop(o) {
  const { g, act, reach } = o;
  if (!act || act.kind !== 'sow') return;
  const p = clamp(act.k / 0.8, 0, 1);
  const x = 0.2 + (reach - 0.2) * smooth(p);
  seed(g, x, 0, 0.045 * (1 + 0.5 * Math.sin(Math.PI * p)), 1);
  if (act.k > 0.8) {
    const q = (act.k - 0.8) / 0.2;
    ellipse(g, reach, 0, 0.14 * q + 0.03, 0.14 * q + 0.03);
    g.lineWidth = 0.012;
    g.strokeStyle = `hsla(${SEED_HUE}, 60%, 70%, ${1 - q})`;
    g.stroke();
  }
}

// A fixed scatter of grime blobs on the unit sphere (a seeded generator, so it never flickers).
const GRIME = (() => {
  let q = 20260717;
  const next = () => {
    q = (Math.imul(q, 1664525) + 1013904223) >>> 0;
    return q / 4294967296;
  };
  const blobs = [];
  for (let i = 0; i < 34; i += 1) {
    const z = 2 * next() - 1;
    const a = TAU * next();
    const rho = Math.sqrt(1 - z * z);
    blobs.push({ x: rho * Math.cos(a), y: rho * Math.sin(a), z, r: 0.035 + 0.07 * next(), a: 0.4 + 0.5 * next() });
  }
  return blobs;
})();

// Dirt on the glass is dirt on the shell: its places are points on the sphere, set in the bot's frame as they
// were drawn at the idle heading, and they roll with the ball like the grime.
const sphere = (x, y) => {
  const ux = x / 0.5;
  const uy = y / 0.5;
  return { x: ux, y: uy, z: Math.sqrt(Math.max(0, 1 - ux * ux - uy * uy)) };
};
const DIRT_ANGLE = -3 * Math.PI / 4; // the idle heading: where round 4 drew the flecks and lumps
const LOW = (u, v) => { // u across, v down, in the screen frame at the idle heading, turned into the bot's frame
  const dx = Math.sin(DIRT_ANGLE);
  const dy = Math.cos(DIRT_ANGLE);
  return [-dy * u + dx * v, dx * u + dy * v];
};
const FLECKS = [[0.12, 0.1, 0.042], [-0.1, 0.19, 0.03], [0.22, 0.0, 0.034], [0.05, 0.27, 0.038],
  [0.27, 0.17, 0.03], [-0.2, 0.06, 0.02], [0.17, 0.3, 0.026], [0.0, 0.02, 0.018]]
  .map(([u, v, r]) => ({ ...sphere(...LOW(u, v)), r }));
// two short, uneven smears: a wiped thumb, not a pattern
const SMEARS = (() => {
  const quad = (a, b, c) => [0, 0.25, 0.5, 0.75, 1].map((s) => [
    (1 - s) * (1 - s) * a[0] + 2 * s * (1 - s) * b[0] + s * s * c[0],
    (1 - s) * (1 - s) * a[1] + 2 * s * (1 - s) * b[1] + s * s * c[1]]);
  const line = (a, b) => [0, 0.5, 1].map((s) => [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s]);
  return [quad([-0.14, 0.2], [0.0, 0.14], [0.2, 0.21]), line([0.25, 0.1], [0.3, -0.06])]
    .map((pts) => pts.map(([u, v]) => sphere(...LOW(u, v))));
})();
// lumps caked on the low rim, uneven in size and spacing
const LUMPS = [[-1.15, 0.45, 0.046], [-0.85, 0.47, 0.034], [-0.6, 0.45, 0.05], [-0.3, 0.47, 0.03], [-0.05, 0.47, 0.055],
  [0.22, 0.46, 0.036], [0.45, 0.46, 0.048], [0.72, 0.47, 0.03], [1.0, 0.44, 0.04]].map(([da, rr, r]) => {
  const psi = Math.atan2(Math.cos(DIRT_ANGLE), Math.sin(DIRT_ANGLE));
  return { ...sphere(Math.cos(psi + da) * rr, Math.sin(psi + da) * rr), r };
});
const INNER = WINDOW + 0.02; // the shell's bands run over the whole top; inside this they are softened

/** Where a point of the shell is after the roll: screen x, y (body sizes) and z, its height (0 is the rim). */
const rolled = (p, c, s, R) => [(p.x * c + p.z * s) * R, p.y * R, p.z * c - p.x * s];

/** Soil-coloured grime: caked on the low edge (the side facing the viewer's down), packed into the seams. */
function grime(o, R, c, s, seams) {
  const { g } = o;
  // the low edge: thick caking on the side the ball's shadow falls, thinning towards the top (it follows the light)
  const dx = Math.sin(o.angle);
  const dy = Math.cos(o.angle);
  const lg = g.createLinearGradient(-dx * 0.2, -dy * 0.2, dx * R, dy * R);
  lg.addColorStop(0, `rgba(${SOIL_RGB}, 0)`);
  lg.addColorStop(0.55, `rgba(${SOIL_RGB}, 0.4)`);
  lg.addColorStop(1, `rgba(${SOIL_RGB}, 0.92)`);
  g.fillStyle = lg;
  g.fillRect(-R, -R, 2 * R, 2 * R);
  seams();
}

/** The blobs and lumps on the shell. Over the window they are darker and fainter, so the core still reads. */
function shellDirt(o, R, c, s) {
  const { g } = o;
  for (const b of GRIME) {
    const [x, y, z] = rolled(b, c, s, R);
    if (z <= 0.02) continue; // on the far side, until it rolls round
    const low = Math.pow(1 - z, 1.4);
    const a = Math.min(0.95, b.a * (0.3 + 0.9 * low));
    const r = b.r * (0.8 + 0.9 * low);
    const glass = x * x + y * y < INNER * INNER;
    g.fillStyle = glass ? `rgba(${SOIL_DARK}, ${a * 0.45})` : `rgba(${SOIL_RGB}, ${a * 0.8})`; // a plain fill: cheap
    g.beginPath();
    g.arc(x, y, r * 0.8, 0, TAU);
    g.fill();
  }
  g.fillStyle = `rgba(${SOIL_RGB}, 0.9)`;
  for (const b of LUMPS) {
    const [x, y, z] = rolled(b, c, s, R);
    if (z <= 0.02) continue;
    g.beginPath();
    g.arc(x, y, b.r * 0.9 * (0.6 + 0.4 * z), 0, TAU);
    g.fill();
  }
}

/** Flecks and smears on the glass: dark soil, drawn over the lit core, rolling with the shell. */
function glassDirt(o, R, c, s) {
  const { g } = o;
  for (const f of FLECKS) {
    const [x, y, z] = rolled(f, c, s, R);
    if (z <= 0.02) continue;
    g.fillStyle = x * x + y * y < INNER * INNER ? `rgba(${SOIL_DARK}, 0.9)` : `rgba(${SOIL_RGB}, 0.8)`;
    g.beginPath();
    g.arc(x, y, f.r * 0.9 * (0.5 + 0.5 * z), 0, TAU);
    g.fill();
  }
  g.lineCap = 'round';
  g.lineWidth = 0.045;
  g.strokeStyle = `rgba(${SOIL_DARK}, 0.5)`;
  g.beginPath();
  for (const pts of SMEARS) {
    let pen = false;
    for (const p of pts) {
      const [x, y, z] = rolled(p, c, s, R);
      if (z <= 0.02) {
        pen = false;
        continue;
      }
      if (pen) g.lineTo(x, y);
      else g.moveTo(x, y);
      pen = true;
    }
  }
  g.stroke();
}

/** The sphere under the shell: key-lit steel. It does not roll. */
function steelBase(o) {
  const { g, lx, ly } = o;
  const R = 0.5;
  const bg = g.createRadialGradient(lx * 0.3, ly * 0.3, 0.02, 0, 0, R * 1.15);
  bg.addColorStop(0, '#b4ccd3');
  bg.addColorStop(0.5, '#4a6670');
  bg.addColorStop(1, '#0c171c');
  ellipse(g, 0, 0, R, R);
  g.fillStyle = bg;
  g.fill();
}

/**
 * The glowing core below smoked glass, in its dark housing. It hangs from the axle and does not roll: it is
 * drawn under the shell. The pendulum shifts the glow a little along the heading.
 */
function lampCore(o) {
  const { g, px, lx, ly } = o;
  const r = WINDOW;
  const f = clamp(o.flash, 0, 1);
  ellipse(g, 0, 0, r, r);
  g.fillStyle = '#04080a';
  g.fill();
  g.save();
  ellipse(g, 0, 0, r, r);
  g.clip();
  g.globalCompositeOperation = 'lighter';
  const cx = -lx * 0.05 + SWING_SHIFT * (o.swing || 0); // below the surface: shifted away from the light, and swung
  const cy = -ly * 0.05;
  const cg = g.createRadialGradient(cx, cy, 0, cx, cy, 0.3);
  cg.addColorStop(0, `hsla(${LAMP_HUE}, 100%, ${90 - 8 * (1 - f)}%, 1)`);
  cg.addColorStop(0.45, `hsla(${LAMP_HUE}, 100%, 62%, 0.85)`);
  cg.addColorStop(1, `hsla(${LAMP_HUE}, 95%, 45%, 0)`);
  g.fillStyle = cg;
  g.fillRect(-r, -r, 2 * r, 2 * r);
  g.globalCompositeOperation = 'source-over';
  const sm = g.createRadialGradient(0, 0, 0, 0, 0, r); // the smoke
  sm.addColorStop(0, 'rgba(10, 15, 18, 0.28)');
  sm.addColorStop(0.7, 'rgba(10, 15, 18, 0.42)');
  sm.addColorStop(1, 'rgba(10, 15, 18, 0.75)');
  g.fillStyle = sm;
  g.fillRect(-r, -r, 2 * r, 2 * r);
  g.restore();
  ellipse(g, 0, 0, r, r);
  g.lineWidth = 2.4 * px;
  g.strokeStyle = BEZEL;
  g.stroke();
  g.globalCompositeOperation = 'lighter';
  const bl = g.createRadialGradient(0, 0, r * 0.7, 0, 0, r * 1.7);
  bl.addColorStop(0, `hsla(${LAMP_HUE}, 100%, 66%, ${0.12 + 0.2 * f})`);
  bl.addColorStop(1, `hsla(${LAMP_HUE}, 100%, 60%, 0)`);
  g.fillStyle = bl;
  g.fillRect(-r * 1.7, -r * 1.7, r * 3.4, r * 3.4);
  g.globalCompositeOperation = 'source-over';
}

/**
 * The shell: smoked glass with steel bands and seams, and all the dirt. It rolls about the axle (the local y
 * axis) and its bands run over the whole top, across the window too, where they are thinner and fainter so the
 * lamp still reads. Lighting stays with the key light: the refraction highlight and the dark low edge.
 */
function shell(o) {
  const { g, px } = o;
  const R = 0.5;
  const theta = o.dist / R;
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  g.save();
  g.beginPath();
  g.arc(0, 0, R, 0, TAU);
  g.clip();
  // the bands and seams, in full on the steel and softened over the window
  const lines = (soft) => {
    const bands = [];
    meridians(12, theta, (phi, k) => {
      const band = k % 3 === 0;
      halfEllipse(g, R, phi);
      const k0 = 0.4 + 0.6 * Math.sin(phi);
      g.lineWidth = band ? 0.07 * k0 * (soft ? 0.6 : 1) : (soft ? 1.2 : 1.6) * px * k0;
      g.strokeStyle = band ? `rgba(28, 62, 72, ${soft ? 0.55 : 0.85})` : `rgba(5, 10, 13, ${soft ? 0.42 : 0.7})`;
      g.stroke();
      if (band) bands.push(phi);
    });
    return bands;
  };
  g.save();
  g.beginPath();
  g.arc(0, 0, R, 0, TAU);
  g.moveTo(INNER, 0);
  g.arc(0, 0, INNER, 0, TAU);
  g.clip('evenodd');
  const bands = lines(false);
  grime(o, R, c, s, () => {
    for (const phi of bands) { // dirt packs into the band grooves
      halfEllipse(g, R, phi);
      g.lineWidth = 0.05 * (0.4 + 0.6 * Math.sin(phi));
      g.strokeStyle = `rgba(${SOIL_RGB}, 0.55)`;
      g.stroke();
    }
  });
  g.restore();
  g.save();
  ellipse(g, 0, 0, INNER, INNER);
  g.clip();
  lines(true);
  g.restore();
  shellDirt(o, R, c, s);
  glassDirt(o, R, c, s);
  // the refraction highlight, hugging the lit rim of the window (the light, not the shell)
  const { lx, ly } = o;
  const ang = Math.atan2(ly, lx);
  g.save();
  ellipse(g, 0, 0, WINDOW, WINDOW);
  g.clip();
  g.beginPath();
  g.arc(0, 0, WINDOW * 0.8, ang - 0.75, ang + 0.75);
  g.lineWidth = 0.04;
  g.strokeStyle = 'rgba(235, 245, 250, 0.38)';
  g.stroke();
  ellipse(g, lx * 0.2, ly * 0.2, 0.06, 0.03, ang);
  g.fillStyle = 'rgba(255, 255, 255, 0.5)';
  g.fill();
  g.restore();
  g.restore();
  ellipse(g, 0, 0, R, R);
  g.lineWidth = 1.4 * px;
  g.strokeStyle = '#05090b';
  g.stroke();
}

/** How far the ring has tilted towards the plant, and how strongly the act colours it (0..1). */
function ringState(o) {
  const { act } = o;
  const k = act ? act.k : 0;
  const e = act ? (act.e !== undefined ? act.e : envelope(k)) : 0; // the view may drive e itself (a drive that repeats)
  const shake = act && act.kind === 'uproot' ? 0.12 * Math.sin(k * 40) * e : 0;
  // the act tips the ring towards the plant; the pendulum swings it about the axle (forward is positive)
  const tilt = (act && act.kind === 'uproot' ? 0.95 : 0.7) * e + shake + SWING_TILT * (o.swing || 0);
  return { e, tilt };
}

/**
 * One half of the gyro ring: a dark outline, a steel band and a highlight, then one continuous stroke of
 * action colour over it. The far half is drawn before the ball (it passes under it) and the near half after.
 * Butt caps, and a colour stroke that overlaps at the joins, keep the two halves joined with no notch.
 */
function ringHalf(o, st, front) {
  const { g, px } = o;
  const a0 = front ? -Math.PI / 2 : Math.PI / 2;
  const at = (a) => [RING_RADIUS * Math.cos(a) * Math.cos(st.tilt), RING_RADIUS * Math.sin(a)];
  const path = (from, to) => {
    g.beginPath();
    const n = 32;
    for (let i = 0; i <= n; i += 1) {
      const [x, y] = at(from + (to - from) * i / n);
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
  };
  g.lineCap = 'butt';
  path(a0, a0 + Math.PI);
  g.lineWidth = 6.4 * px;
  g.strokeStyle = '#05090b';
  g.stroke();
  g.lineWidth = 4 * px;
  g.strokeStyle = '#7f9fa9';
  g.stroke();
  g.lineWidth = 1.4 * px;
  g.strokeStyle = '#c9dde2';
  g.stroke();
  if (st.e > 0.01) {
    path(a0 - 0.006, a0 + Math.PI + 0.006); // the colour runs a hair past each join, so the halves overlap
    g.globalCompositeOperation = 'lighter';
    g.lineWidth = 7 * px;
    g.strokeStyle = actColor(o, 65, 0.8 * st.e);
    g.stroke();
    g.globalCompositeOperation = 'source-over';
  }
  g.lineCap = 'round';
}

/** A small hub on the ring at one end of the axle: the ring holds the axle's ends. */
function hub(o, side) {
  const { g, px } = o;
  const y = side * RING_RADIUS;
  g.lineCap = 'butt';
  g.beginPath(); // the axle stub, from the ball to the hub
  g.moveTo(0, side * 0.47);
  g.lineTo(0, y);
  g.lineWidth = 0.045;
  g.strokeStyle = '#05090b';
  g.stroke();
  g.lineWidth = 0.03;
  g.strokeStyle = '#59686f';
  g.stroke();
  g.lineCap = 'round';
  ellipse(g, 0, y, 0.062, 0.062);
  g.fillStyle = BEZEL;
  g.fill();
  g.lineWidth = 1.3 * px;
  g.strokeStyle = '#05090b';
  g.stroke();
  ellipse(g, -0.01, y - 0.012 * side, 0.032, 0.032);
  g.fillStyle = '#161d22';
  g.fill();
  g.beginPath();
  g.arc(0, y, 0.062 * 0.78, Math.PI * 1.1, Math.PI * 1.65);
  g.lineWidth = 1 * px;
  g.strokeStyle = 'rgba(190, 210, 218, 0.35)';
  g.stroke();
}

/**
 * Lumen: ring (far half), the ball's steel, the core and its housing (they hang from the axle and do not roll),
 * the rolling shell over them, then the ring (near half) and the hubs at the ends of the axle.
 */
function lumen(o) {
  const st = ringState(o);
  seedDrop(o);
  ringHalf(o, st, false);
  steelBase(o);
  lampCore(o);
  shell(o);
  ringHalf(o, st, true);
  hub(o, -1);
  hub(o, 1);
}

/** The hue of a species, for effects that carry the plant's colour. */
export function speciesHue(id) {
  return HUES[id];
}

/**
 * Draws Lumen from above.
 * @param {CanvasRenderingContext2D} g
 * @param {number} cx bot centre, in CSS pixels
 * @param {number} cy
 * @param {number} size across the ball, in CSS pixels (about 0.4 of a tile in the game)
 * @param {number} angle heading in radians (0 faces right, y down)
 * @param {number} flash 0..1, how bright the core burns above its resting glow
 * @param {{ dist?: number, time?: number, act?: object, reach?: number, swing?: number }} [opts] dist is the
 *   distance rolled in body sizes (turns the shell: bands, seams and every bit of dirt); time is the view clock;
 *   swing -1..1 is the pendulum (forward positive: the core's glow shifts and the ring tilts); act is
 *   { kind: 'drive'|'sow'|'reap'|'uproot', k: 0..1, hue, e? } while Lumen acts on
 *   the plant `reach` body sizes ahead (e, 0..1, overrides the ring's strength)
 */
export function drawBot(g, cx, cy, size, angle, flash, opts = {}) {
  const px = 1 / size;
  // the key light comes from the top left of the screen; rotate it into the bot's frame
  const ca = Math.cos(-angle);
  const sa = Math.sin(-angle);
  const lx = -0.5 * ca + 0.7 * sa;
  const ly = -0.5 * sa - 0.7 * ca;
  g.save();
  g.translate(cx, cy);
  // soft drop shadow, in screen space
  g.save();
  g.translate(size * 0.08, size * 0.14);
  g.scale(1, 0.72);
  const sh = g.createRadialGradient(0, 0, 0, 0, 0, size * 0.62);
  sh.addColorStop(0, 'rgba(0, 0, 0, 0.55)');
  sh.addColorStop(1, 'rgba(0, 0, 0, 0)');
  g.fillStyle = sh;
  g.beginPath();
  g.arc(0, 0, size * 0.62, 0, TAU);
  g.fill();
  g.restore();
  g.rotate(angle);
  g.scale(size, size);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  lumen({
    g, px, lx, ly, dist: opts.dist || 0, flash, time: opts.time || 0, act: opts.act || null,
    reach: opts.reach || 1.03, angle, swing: opts.swing || 0,
  });
  g.restore();
}

// Lumen's lamp throws a cone of light ahead of it, along its heading. One shape serves both the light drawn on
// the ground and the light that falls on the plants, so a plant is lit exactly while it stands in the beam.
const BEAM_LEN = 1.45; // tiles from Lumen's centre to where the light runs out
const BEAM_HALF = 0.46; // half the cone's angle, in radians (about 26°)
const BEAM_FULL = 0.25; // the light keeps its full strength out to this share of the length
const fade = (x) => 1 - smooth(x);
const beamCache = { key: '', cv: null };

/**
 * How much of the lamp's light falls on a point, 0..1: full on the beam's axis near Lumen, fading towards the
 * cone's edges and its far end, and none behind Lumen.
 * @param {number} dx the point's offset from Lumen's centre, in tiles (screen axes, y down)
 * @param {number} dy
 * @param {number} heading Lumen's heading in radians (0 faces right)
 */
export function lampOn(dx, dy, heading) {
  const along = dx * Math.cos(heading) + dy * Math.sin(heading);
  if (along <= 0) return 0;
  const across = dy * Math.cos(heading) - dx * Math.sin(heading);
  const off = Math.abs(Math.atan2(across, along)) / BEAM_HALF; // 0 on the axis, 1 at the cone's edge
  const r = Math.hypot(dx, dy) / BEAM_LEN;
  if (off >= 1 || r >= 1) return 0;
  return fade(off) * fade((r - BEAM_FULL) / (1 - BEAM_FULL));
}

/** The beam, drawn once per size pointing right from its apex at (0, height / 2), with lampOn's shape as alpha. */
function beamSprite(len, scale) {
  const w = Math.max(8, Math.round(len * scale));
  const key = String(w);
  if (beamCache.key === key) return beamCache.cv;
  const h = Math.max(8, Math.round(2 * w * Math.sin(BEAM_HALF)) + 2);
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const t = cv.getContext('2d');
  const ay = h / 2;
  const colour = (a) => `hsla(${LAMP_HUE}, 45%, 80%, ${a.toFixed(3)})`;
  if (typeof t.createConicGradient === 'function') {
    // across the cone: a conic gradient about the apex, bright on the axis and gone at the edges
    const hf = BEAM_HALF / TAU;
    const cg = t.createConicGradient(0, 0, ay);
    for (const k of [0, 0.25, 0.5, 0.75, 1]) {
      cg.addColorStop(hf * k, colour(fade(k)));
      cg.addColorStop(1 - hf * k, colour(fade(k)));
    }
    t.fillStyle = cg;
    t.fillRect(0, 0, w, h);
  } else { // no conic gradients: a plain wedge
    t.beginPath();
    t.moveTo(0, ay);
    t.arc(0, ay, w, -BEAM_HALF, BEAM_HALF);
    t.closePath();
    t.fillStyle = colour(0.6);
    t.fill();
  }
  // along the cone: full near the apex, fading to nothing at the far end
  t.globalCompositeOperation = 'destination-in';
  const rg = t.createRadialGradient(0, ay, 0, 0, ay, w);
  for (const k of [0, BEAM_FULL, 0.4, 0.55, 0.7, 0.85, 1]) {
    rg.addColorStop(k, `rgba(0, 0, 0, ${fade((k - BEAM_FULL) / (1 - BEAM_FULL)).toFixed(3)})`);
  }
  t.fillStyle = rg;
  t.fillRect(0, 0, w, h);
  beamCache.key = key;
  beamCache.cv = cv;
  return cv;
}

/**
 * The cone of light Lumen's lamp throws on the ground ahead of it. Call with 'lighter' compositing already set.
 * @param {CanvasRenderingContext2D} g
 * @param {number} cx Lumen's centre, in CSS pixels: the cone's apex, hidden under the ball
 * @param {number} cy
 * @param {number} s tile side
 * @param {number} heading radians (0 faces right, y down)
 * @param {number} flash 0..1
 */
export function drawLampBeam(g, cx, cy, s, heading, flash) {
  const len = BEAM_LEN * s;
  const cv = beamSprite(len, Math.abs(g.getTransform().a) || 1);
  const h = len * cv.height / cv.width;
  g.save();
  g.translate(cx, cy);
  g.rotate(heading);
  g.globalAlpha = 0.13 + 0.08 * flash; // faint: it lights the way, and the heater gives the heat
  g.drawImage(cv, 0, -h / 2, len, h);
  g.restore();
}
