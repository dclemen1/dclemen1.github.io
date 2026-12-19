// Species data and dynamics (design.md section 5). Every tunable number is in the DATA table below;
// the step functions only hold the update rules. Explicit Euler, in the order written in the design.

const TWO_PI = 2 * Math.PI;

// name -> { nominal params, spreadKeys (get p * (1 + spread * U(-1, 1))), draws (name -> [a, b], drawn as U(a, b)) }
// Drawing order: spreadKeys in the order listed, then draws in the order listed.
const DATA = {
  LAGWORT: {
    title: 'Lagwort', output: 'warmth', uMin: 0, uMax: 100,
    target: 50, targetSpread: 0, band: 8, growTime: 20,
    hazard: { kind: 'above', margin: 25 }, wiltTime: 3, noise: 0.3,
    baseYield: 10, primeGrade: 0.78, seedCost: null, spread: 0.15,
    nominal: { tau: 6, K: 1, amb0: 10, phi: Math.PI, ambAmp: 3 },
    spreadKeys: ['tau'],
    draws: { K: [0.65, 1.35], amb0: [8, 12], phi: [0, TWO_PI] },
  },
  BRIMCUP: {
    title: 'Brimcup', output: 'stored warmth', uMin: 0, uMax: 100,
    target: 60, targetSpread: 0.1, band: 5, growTime: 25,
    hazard: { kind: 'above', margin: 15 }, wiltTime: 2, noise: 0.3,
    baseYield: 12, primeGrade: 0.70, seedCost: { species: 'LAGWORT', count: 2 }, spread: 0.15,
    nominal: { kin: 0.2, d0: 4, phi: Math.PI, loadAmp: 0.4 },
    spreadKeys: ['kin', 'd0'],
    draws: { phi: [0, TWO_PI] },
  },
  DROOPBELL: {
    title: 'Droopbell', output: 'root warmth', uMin: 0, uMax: 100,
    target: 50, targetSpread: 0, band: 6, growTime: 40,
    hazard: { kind: 'above', margin: 20 }, wiltTime: 3, noise: 0.3,
    baseYield: 15, primeGrade: 0.56, seedCost: { species: 'BRIMCUP', count: 3 }, spread: 0.15,
    nominal: { tau: 2, K: 1, amb0: 10, phi: Math.PI, ambAmp: 3 },
    spreadKeys: ['tau'],
    draws: { K: [0.6, 1.4], amb0: [8, 12], phi: [0, TWO_PI] },
  },
  SPRINGBEAN: {
    title: 'Springbean', output: 'height', uMin: 0, uMax: 100,
    target: 40, targetSpread: 0.1, band: 5, growTime: 30,
    hazard: { kind: 'above', margin: 40 }, wiltTime: 0.5, noise: 0.3,
    baseYield: 18, primeGrade: 0.75, seedCost: { species: 'DROOPBELL', count: 3 }, spread: 0.15,
    nominal: { wn: 0.8, zeta: 0.2, K: 1 },
    spreadKeys: ['wn', 'zeta', 'K'],
    draws: {},
  },
  ECHOVINE: {
    title: 'Echovine', output: 'sap warmth', uMin: 0, uMax: 100,
    target: 50, targetSpread: 0.1, band: 6, growTime: 30,
    hazard: { kind: 'above', margin: 20 }, wiltTime: 1, noise: 0.3,
    baseYield: 22, primeGrade: 0.72, seedCost: { species: 'SPRINGBEAN', count: 3 }, spread: 0.15,
    nominal: { tau: 2, L: 4, K: 1 },
    spreadKeys: ['tau', 'K'],
    draws: {},
  },
  TEETERSTALK: {
    title: 'Teeterstalk', output: 'lean (degrees)', uMin: -100, uMax: 100,
    target: 0, targetSpread: 0, band: 4, growTime: 30,
    hazard: { kind: 'abs', margin: 25 }, wiltTime: 0, noise: 0.1,
    baseYield: 30, primeGrade: 0.85, seedCost: { species: 'ECHOVINE', count: 3 }, spread: 0.15,
    nominal: { a: 2, k: 1, gust: 6 },
    spreadKeys: ['a', 'k'],
    draws: {},
    gustPeriod: 1.0, initLean: 2,
  },
};

// Dynamics. Each species: init(params, rng, t) -> state; step(state, params, u, t, dt, rng); output(state) -> y.
const DYNAMICS = {
  LAGWORT: {
    init(p, rng, t) {
      return { x: ambient(p, t) };
    },
    step(s, p, u, t, dt) {
      s.x += (ambient(p, t) - s.x + p.K * u) / p.tau * dt;
    },
    output: (s) => s.x,
  },
  BRIMCUP: {
    init() {
      return { x: 0 };
    },
    step(s, p, u, t, dt) {
      const d = p.d0 * (1 + p.loadAmp * Math.sin(TWO_PI * t / 20 + p.phi));
      s.x = Math.max(0, s.x + (p.kin * u - d) * dt);
    },
    output: (s) => s.x,
  },
  DROOPBELL: {
    init(p, rng, t) {
      const a = ambient(p, t);
      return { x1: a, x2: a, x3: a };
    },
    step(s, p, u, t, dt) {
      s.x1 += (ambient(p, t) - s.x1 + p.K * u) / p.tau * dt;
      s.x2 += (s.x1 - s.x2) / p.tau * dt;
      s.x3 += (s.x2 - s.x3) / p.tau * dt;
    },
    output: (s) => s.x3,
  },
  SPRINGBEAN: {
    init() {
      return { x: 0, v: 0 };
    },
    step(s, p, u, t, dt) {
      s.v += (p.wn * p.wn * (p.K * u - s.x) - 2 * p.zeta * p.wn * s.v) * dt;
      s.x += s.v * dt;
    },
    output: (s) => s.x,
  },
  ECHOVINE: {
    init(p) {
      const n = Math.round(p.L / DT_REF);
      return { x: 0, buf: new Array(n).fill(0), i: 0 };
    },
    step(s, p, u, t, dt) {
      // The delay line holds round(L / dt) inputs: push u, pop the oldest.
      const n = s.buf.length;
      let ud = u;
      if (n > 0) {
        ud = s.buf[s.i];
        s.buf[s.i] = u;
        s.i = (s.i + 1) % n;
      }
      s.x += (p.K * ud - s.x) / p.tau * dt;
    },
    output: (s) => s.x,
  },
  TEETERSTALK: {
    init(p, rng) {
      const x = rng.uniform(-DATA.TEETERSTALK.initLean, DATA.TEETERSTALK.initLean);
      return { x, v: 0, w: p.gust * rng.uniform(-1, 1), n: 0 };
    },
    step(s, p, u, t, dt, rng) {
      // A new gust at sowing and every gustPeriod seconds after (counted in steps).
      const every = Math.round(DATA.TEETERSTALK.gustPeriod / dt);
      if (s.n > 0 && s.n % every === 0) s.w = p.gust * rng.uniform(-1, 1);
      s.n += 1;
      s.v += (p.a * p.a * s.x + p.k * u + s.w) * dt;
      s.x += s.v * dt;
    },
    output: (s) => s.x,
  },
};

// The fixed step the delay line is sized with. Mirrors world.js DT (kept here so species.js has no imports
// and the data stays in one place); a test checks the two agree.
export const SPECIES_DT = 0.01;
const DT_REF = SPECIES_DT;

function ambient(p, t) {
  return p.amb0 + p.ambAmp * Math.sin(TWO_PI * t / 45 + p.phi);
}

function makeHazard(h) {
  if (h.kind === 'abs') return (y) => Math.abs(y) > h.margin;
  return (y, r) => y > r + h.margin;
}

function makeSpecies(id) {
  const d = DATA[id];
  const dyn = DYNAMICS[id];
  return {
    id,
    title: d.title,
    outputName: d.output, // the word for what sense() reads, such as 'warmth' (`output` is the function below)
    uMin: d.uMin,
    uMax: d.uMax,
    target: d.target,
    targetSpread: d.targetSpread,
    band: d.band,
    growTime: d.growTime,
    hazard: makeHazard(d.hazard),
    hazardKind: d.hazard.kind,
    hazardMargin: d.hazard.margin,
    wiltTime: d.wiltTime,
    noise: d.noise,
    baseYield: d.baseYield,
    primeGrade: d.primeGrade,
    seedCost: d.seedCost,
    spread: d.spread,
    nominal: { ...d.nominal },
    spreadKeys: [...d.spreadKeys],
    /** Draws a parameter set: spread parameters first, then the U(a, b) ones. */
    draw(rng) {
      const params = { ...d.nominal };
      for (const k of d.spreadKeys) params[k] = d.nominal[k] * (1 + d.spread * rng.uniform(-1, 1));
      for (const k of Object.keys(d.draws)) params[k] = rng.uniform(d.draws[k][0], d.draws[k][1]);
      return params;
    },
    init: dyn.init,
    step: dyn.step,
    output: dyn.output,
  };
}

/** The six species in design.md section 5 order. */
export const SPECIES = {};
for (const id of Object.keys(DATA)) SPECIES[id] = makeSpecies(id);
