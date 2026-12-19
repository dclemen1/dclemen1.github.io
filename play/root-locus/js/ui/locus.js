// Root-locus figures for the Field Guide's Theory pages (design.md section 10): where the closed-loop poles of
// a species go as the loop gain rises, drawn as SVG text. A page asks for one with a fenced block whose only
// line is `# figure <name>`. The plant numbers are the species' nominal values from sim/species.js; each
// figure states its characteristic polynomial as coefficients (highest power first) of the loop gain g.
// The figures are continuous-time: sampling and dead time are left out, as the pages say.

import { SPECIES } from '../sim/species.js';

// ---- complex arithmetic: [re, im] ----
const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const mul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
function div(a, b) {
  const d = b[0] * b[0] + b[1] * b[1];
  return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d];
}

/**
 * The roots of a polynomial with real coefficients, highest power first (Durand–Kerner).
 * @param {number[]} coeffs leading coefficient non-zero
 * @param {number[][]} [guess] starting points [re, im], one per root (a previous gain's roots keep branches in order)
 * @returns {number[][]} roots as [re, im]
 */
export function roots(coeffs, guess = null) {
  const n = coeffs.length - 1;
  const c = coeffs.map((x) => x / coeffs[0]);
  const p = (z) => c.reduce((acc, k) => add(mul(acc, z), [k, 0]), [0, 0]);
  let z = guess ? guess.map((r) => [r[0] + 1e-7, r[1] + 1e-7]) : Array.from({ length: n }, (_, k) => {
    const s = 0.4 + 0.9 * k;
    return [Math.cos(s) * (1 + k * 0.1), Math.sin(s) * (1 + k * 0.1)];
  });
  for (let it = 0; it < 500; it += 1) {
    let moved = 0;
    z = z.map((zi, i) => {
      let den = [1, 0];
      for (let j = 0; j < n; j += 1) if (j !== i) den = mul(den, sub(zi, z[j]));
      const step = div(p(zi), den);
      moved = Math.max(moved, Math.hypot(step[0], step[1]));
      return sub(zi, step);
    });
    if (moved < 1e-13) break;
  }
  return z.map((r) => [r[0], Math.abs(r[1]) < 1e-9 ? 0 : r[1]]);
}

/**
 * The figures: { title, poly(g), gMax, marks: [{ g, label }] }. `poly(g)` gives the closed-loop
 * characteristic polynomial at loop gain g; `marks` are gains whose poles get a dot.
 */
export const FIGURES = Object.freeze({
  droopbell: {
    title: 'Droopbell under proportional control: (τs + 1)³ + KKp = 0',
    poly: (g) => {
      const t = SPECIES.DROOPBELL.nominal.tau;
      return [t * t * t, 3 * t * t, 3 * t, 1 + g];
    },
    gMax: 20,
    marks: [{ g: 8, label: 'KKp = 8' }],
  },
  springbean: {
    title: 'Springbean under proportional control: s² + 2ζωn s + ωn²(1 + KKp) = 0',
    poly: (g) => {
      const { wn, zeta } = SPECIES.SPRINGBEAN.nominal;
      return [1, 2 * zeta * wn, wn * wn * (1 + g)];
    },
    gMax: 8,
    marks: [],
  },
  teeterstalk: {
    title: 'Teeterstalk under proportional control: s² + (kKp − a²) = 0',
    poly: (g) => {
      const { a } = SPECIES.TEETERSTALK.nominal;
      return [1, 0, g - a * a];
    },
    gMax: 12,
    marks: [{ g: 4, label: 'kKp = a²' }],
  },
});

/**
 * The branches of a figure: one array of points per pole, from g = 0 to gMax.
 * @param {string} name a key of FIGURES
 * @param {number} [steps]
 * @returns {{ branches: number[][][], open: number[][], marks: { label: string, at: number[][] }[] }}
 */
export function locus(name, steps = 400) {
  const f = FIGURES[name];
  if (!f) throw new Error(`no figure '${name}'`);
  let prev = roots(f.poly(0));
  const open = prev;
  const branches = prev.map((r) => [r]);
  for (let k = 1; k <= steps; k += 1) {
    // Squared spacing puts more points near g = 0, where repeated poles split apart quickly.
    const g = f.gMax * (k / steps) ** 2;
    const next = roots(f.poly(g), prev);
    next.forEach((r, i) => branches[i].push(r));
    prev = next;
  }
  const marks = f.marks.map((m) => ({ label: m.label, at: roots(f.poly(m.g), roots(f.poly(m.g * 0.999))) }));
  return { branches, open, marks };
}

const fmt = (x) => (Math.abs(x) < 1e-9 ? '0' : String(Math.round(x * 100) / 100));

/**
 * A figure as SVG text: the s-plane with the right half shaded, the open-loop poles as crosses, each branch
 * as a line with an arrow towards higher gain, and the marked gains as dots.
 * @param {string} name a key of FIGURES
 * @returns {string} an <svg> element
 */
export function figureSvg(name) {
  const f = FIGURES[name];
  const { branches, open, marks } = locus(name);
  const pts = branches.flat();
  let x0 = Math.min(0, ...pts.map((p) => p[0]));
  let x1 = Math.max(0, ...pts.map((p) => p[0]));
  let y1 = Math.max(0.5, ...pts.map((p) => Math.abs(p[1])));
  const padX = 0.15 * (x1 - x0 || 1);
  x0 -= padX;
  x1 += padX;
  y1 *= 1.15;
  if (x1 - x0 < 1.2 * y1) x0 = x1 - 1.2 * y1; // room on the left, so a branch near the axis reads as near it
  const W = 420;
  const H = 260;
  const m = 26; // margin for labels
  const scale = Math.min((W - 2 * m) / (x1 - x0), (H - 2 * m) / (2 * y1)); // equal axes: angles are true
  const cx = m + ((W - 2 * m) - scale * (x1 - x0)) / 2 - scale * x0;
  const cy = H / 2;
  const X = (re) => (cx + scale * re).toFixed(1);
  const Y = (im) => (cy - scale * im).toFixed(1);
  const left = m;
  const right = W - m;
  const out = [];
  out.push(`<svg class="locus" viewBox="0 0 ${W} ${H}" role="img" aria-label="${f.title}">`);
  out.push(`<title>${f.title}</title>`);
  out.push('<defs><marker id="arrow-' + name + '" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7"'
    + ' markerHeight="7" orient="auto-start-reverse"><path d="M0,1 L9,5 L0,9 z" class="arrow"/></marker></defs>');
  out.push(`<rect class="rhp" x="${X(0)}" y="${m / 2}" width="${(right - +X(0)).toFixed(1)}" height="${H - m}"/>`);
  out.push(`<line class="axis" x1="${left}" y1="${cy}" x2="${right}" y2="${cy}"/>`);
  out.push(`<line class="axis im" x1="${X(0)}" y1="${m / 2}" x2="${X(0)}" y2="${H - m / 2}"/>`);
  out.push(`<text class="label" x="${right}" y="${cy - 5}" text-anchor="end">Re s</text>`);
  out.push(`<text class="label" x="${+X(0) + 5}" y="${m / 2 + 10}">Im s</text>`);
  // Ticks at whole numbers (or halves when the plot is small).
  const unit = (x1 - x0) > 4 || y1 > 2 ? 1 : 0.5;
  for (let v = Math.ceil(x0 / unit) * unit; v <= x1; v += unit) {
    if (Math.abs(v) < 1e-9) continue;
    out.push(`<line class="tick" x1="${X(v)}" y1="${cy - 3}" x2="${X(v)}" y2="${cy + 3}"/>`);
    out.push(`<text class="num" x="${X(v)}" y="${cy + 14}" text-anchor="middle">${fmt(v)}</text>`);
  }
  for (let v = unit; v <= y1; v += unit) {
    for (const s of [1, -1]) {
      out.push(`<line class="tick" x1="${+X(0) - 3}" y1="${Y(s * v)}" x2="${+X(0) + 3}" y2="${Y(s * v)}"/>`);
      out.push(`<text class="num" x="${+X(0) + 6}" y="${+Y(s * v) + 4}">${fmt(s * v)}</text>`);
    }
  }
  for (const b of branches) {
    const d = b.map((p, i) => `${i ? 'L' : 'M'}${X(p[0])},${Y(p[1])}`).join(' ');
    out.push(`<path class="branch" d="${d}" marker-end="url(#arrow-${name})"/>`);
  }
  for (const p of open) {
    const x = +X(p[0]);
    const y = +Y(p[1]);
    out.push(`<path class="pole" d="M${x - 5},${y - 5} L${x + 5},${y + 5} M${x - 5},${y + 5} L${x + 5},${y - 5}"/>`);
  }
  for (const mk of marks) {
    for (const p of mk.at) out.push(`<circle class="mark" cx="${X(p[0])}" cy="${Y(p[1])}" r="4"/>`);
    const top = mk.at.reduce((a, p) => (p[1] > a[1] ? p : a), mk.at[0]);
    out.push(`<text class="label mark" x="${+X(top[0]) + 8}" y="${+Y(top[1]) - 6}">${mk.label}</text>`);
  }
  out.push('</svg>');
  return out.join('');
}
