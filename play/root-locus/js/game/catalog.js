// The catalog of unlocks and the lesson ladder's checks (design.md sections 8.1 and 8.2).
// Prices, grants and the new-game values are data here; the functions below only read them.

/** What a new game has before any purchase (design.md section 8.2, last line; section 6 "start"). */
export const START = Object.freeze({
  plotSize: 1,
  clock: 20,
  moveTime: 0.5,
  species: Object.freeze(['LAGWORT']),
  // Host names available from the start. Species constants are added from `species`.
  api: Object.freeze(['sow', 'reap', 'uproot', 'drive', 'sense', 'target', 'ripe', 'wait', 'print']),
});

/** Catalog groups, in the order the Catalog shows them (design.md section 9). */
export const GROUPS = Object.freeze(['Language', 'Species', 'Plot', 'Hardware', 'Goal']);

const ALL_PRIMES = {
  lagwort_prime: 5, brimcup_prime: 5, droopbell_prime: 5,
  springbean_prime: 5, echovine_prime: 5, teeterstalk_prime: 5,
};

// design.md section 8.2, in rank order. Prices are keyed by inventory item (section 7).
// grants: { feature?, api?: [names], plotSize?, clock?, moveTime?, species?, win? }
const ROWS = [
  ['loops', 'Loops', 'Language', { lagwort: 5 }, [],
    { feature: 'loops' }, '`while` loops, with `break` and `continue`.'],
  ['branches', 'Branches', 'Language', { lagwort: 12 }, ['loops'],
    { feature: 'branches', api: ['look', 'growth', 'HUSK'] },
    '`if`, `elif` and `else`, comparisons and `and`, `or`, `not`. Adds `look()`, `growth()` and `HUSK`.'],
  ['plot2', 'Plot 2×2', 'Plot', { lagwort: 25 }, ['branches'],
    { plotSize: 2, api: ['goto', 'size'] }, 'The plot grows to 2 by 2 tiles. Adds `goto(x, y)` and `size()`.'],
  ['arithmetic', 'Arithmetic', 'Language', { lagwort: 40 }, ['branches'],
    { feature: 'arithmetic', api: ['band', 'held', 'random'] },
    'Arithmetic operators and the maths builtins. Adds `band()`, `held()` and `random()`.'],
  ['brimcup', 'Brimcup seeds', 'Species', { lagwort: 60, lagwort_prime: 2 }, ['arithmetic'],
    { species: 'BRIMCUP' }, 'The `BRIMCUP` species: a cup that fills with warmth.'],
  ['cpu1', 'Clock 40 Hz', 'Hardware', { brimcup: 40, brimcup_prime: 3 }, ['brimcup'],
    { clock: 40 }, 'Lumen runs 40 ticks per second.'],
  ['droopbell', 'Droopbell seeds', 'Species', { brimcup: 60, brimcup_prime: 2 }, ['cpu1'],
    { species: 'DROOPBELL' }, 'The `DROOPBELL` species: slow to answer, and its gain is unknown.'],
  ['variables', 'Variables', 'Language', { lagwort: 80, brimcup: 20, droopbell: 10 }, ['droopbell'],
    { feature: 'variables', api: ['time', 'stock', 'primes', 'trace'] },
    'Assignment to names. Adds `time()`, `stock(S)`, `primes(S)` and `trace(name, v)`.'],
  ['forloops', 'For loops', 'Language', { lagwort: 100, brimcup: 30 }, ['variables', 'plot2'],
    { feature: 'forloops' }, '`for ... in` loops and `range()`.'],
  ['drive1', 'Drivetrain I', 'Hardware', { lagwort: 100, brimcup: 20 }, ['plot2'],
    { moveTime: 0.35 }, 'Lumen moves one tile in 0.35 s.'],
  ['plot3', 'Plot 3×3', 'Plot', { lagwort: 150, brimcup: 20 }, ['plot2'],
    { plotSize: 3 }, 'The plot grows to 3 by 3 tiles.'],
  ['functions', 'Functions', 'Language', { lagwort: 100, brimcup: 40 }, ['variables'],
    { feature: 'functions' }, '`def`, `return` and `global`.'],
  ['springbean', 'Springbean seeds', 'Species', { droopbell: 60, droopbell_prime: 2 }, ['variables'],
    { species: 'SPRINGBEAN' }, 'The `SPRINGBEAN` species: a stalk on a spring.'],
  ['cpu2', 'Clock 80 Hz', 'Hardware', { brimcup: 110, droopbell_prime: 5 }, ['cpu1'],
    { clock: 80 }, 'Lumen runs 80 ticks per second.'],
  ['sequences', 'Sequences', 'Language', { droopbell: 60, springbean: 35 }, ['forloops'],
    { feature: 'sequences', api: ['here', 'limits'] },
    'Lists and tuples, indexing, slicing and methods. Adds `here()` and `limits()`.'],
  ['echovine', 'Echovine seeds', 'Species', { springbean: 80, springbean_prime: 2 },
    ['springbean', 'sequences', 'cpu2'],
    { species: 'ECHOVINE' }, 'The `ECHOVINE` species: it answers late.'],
  ['plot4', 'Plot 4×4', 'Plot', { lagwort: 170, brimcup: 40, droopbell: 20 }, ['plot3'],
    { plotSize: 4 }, 'The plot grows to 4 by 4 tiles.'],
  ['drive2', 'Drivetrain II', 'Hardware', { brimcup: 90, droopbell: 25 }, ['drive1'],
    { moveTime: 0.25 }, 'Lumen moves one tile in 0.25 s.'],
  ['cpu3', 'Clock 160 Hz', 'Hardware', { droopbell: 20, springbean_prime: 3 }, ['cpu2'],
    { clock: 160 }, 'Lumen runs 160 ticks per second.'],
  ['teeterstalk', 'Teeterstalk seeds', 'Species', { echovine: 100, echovine_prime: 3 }, ['echovine', 'cpu3'],
    { species: 'TEETERSTALK' }, 'The `TEETERSTALK` species: it falls over unless held up.'],
  ['dicts', 'Dictionaries', 'Language', { springbean: 100, echovine: 60 }, ['sequences'],
    { feature: 'dicts' }, 'Dict displays and dict methods.'],
  ['plot5', 'Plot 5×5', 'Plot', { lagwort: 190, brimcup: 50, droopbell: 25, springbean: 10 }, ['plot4'],
    { plotSize: 5 }, 'The plot grows to 5 by 5 tiles.'],
  ['cpu4', 'Clock 320 Hz', 'Hardware', { springbean: 25, echovine_prime: 3 }, ['cpu3'],
    { clock: 320 }, 'Lumen runs 320 ticks per second.'],
  ['drive3', 'Drivetrain III', 'Hardware', { droopbell: 50, springbean: 25 }, ['drive2'],
    { moveTime: 0.18 }, 'Lumen moves one tile in 0.18 s.'],
  ['plot6', 'Plot 6×6', 'Plot', { lagwort: 220, brimcup: 60, droopbell: 30, springbean: 15, echovine: 5 },
    ['plot5'], { plotSize: 6 }, 'The plot grows to 6 by 6 tiles.'],
  ['cpu5', 'Clock 640 Hz', 'Hardware', { echovine: 300, teeterstalk_prime: 5 }, ['cpu4'],
    { clock: 640 }, 'Lumen runs 640 ticks per second.'],
  ['rootlocus', 'The Root Locus', 'Goal', ALL_PRIMES, ['teeterstalk'],
    { win: true }, 'The end of the course. Play continues.'],
];

function freezeDeep(o) {
  for (const v of Object.values(o)) if (v && typeof v === 'object') freezeDeep(v);
  return Object.freeze(o);
}

/** design.md section 8.2 as data, in rank order: { id, rank, title, group, price, requires, grants, text }. */
export const CATALOG = freezeDeep(ROWS.map(([id, title, group, price, requires, grants, text], i) => ({
  id, rank: i + 1, title, group, price: { ...price }, requires: [...requires], grants: { ...grants }, text,
})));

/** Catalog entries by id. */
export const BY_ID = Object.freeze(Object.fromEntries(CATALOG.map((e) => [e.id, e])));

/**
 * What a set of unlocks gives the player.
 * @param {Set<string>|string[]} unlocked owned catalog ids
 * @returns {{ features: Set<string>, plotSize: number, clock: number, moveTime: number, species: Set<string>,
 *             api: Set<string>, locked: Map<string, string> }} `api` holds every host function and constant
 *   name now available (species constants included); `locked` maps every other one to the title of the entry
 *   that grants it.
 */
export function derive(unlocked) {
  const owned = unlocked instanceof Set ? unlocked : new Set(unlocked);
  const features = new Set();
  const species = new Set(START.species);
  const api = new Set(START.api);
  const locked = new Map();
  let { plotSize, clock, moveTime } = START;
  for (const e of CATALOG) {
    const g = e.grants;
    if (!owned.has(e.id)) {
      if (g.api) for (const name of g.api) locked.set(name, e.title);
      if (g.species) locked.set(g.species, e.title);
      continue;
    }
    if (g.feature) features.add(g.feature);
    if (g.api) for (const name of g.api) api.add(name);
    if (g.species) species.add(g.species);
    if (g.plotSize !== undefined) plotSize = Math.max(plotSize, g.plotSize);
    if (g.clock !== undefined) clock = Math.max(clock, g.clock);
    if (g.moveTime !== undefined) moveTime = Math.min(moveTime, g.moveTime);
  }
  for (const s of species) {
    api.add(s);
    locked.delete(s);
  }
  return { features, plotSize, clock, moveTime, species, api, locked };
}

/**
 * The next step: the lowest-rank entry not owned whose `requires` are all owned (design.md section 8.2).
 * @param {Set<string>|string[]} unlocked
 * @returns {object|null} a CATALOG entry, or null when every entry is owned
 */
export function nextStep(unlocked) {
  const owned = unlocked instanceof Set ? unlocked : new Set(unlocked);
  for (const e of CATALOG) {
    if (!owned.has(e.id) && e.requires.every((r) => owned.has(r))) return e;
  }
  return null;
}

/**
 * Whether a lesson exercise is complete (design.md section 8.1).
 * @param {{ species: string, harvests?: number, grade?: number, primes?: number } | null} exercise
 *   null for a lesson without an exercise
 * @param {object} stats game.stats: species id -> { harvests, primes, best, last }
 * @returns {boolean} false for a lesson without an exercise
 */
export function exerciseDone(exercise, stats) {
  if (!exercise) return false;
  const s = stats && stats[exercise.species];
  if (!s) return false;
  if (exercise.harvests !== undefined) return s.harvests >= exercise.harvests;
  if (exercise.grade !== undefined) return s.best >= exercise.grade;
  if (exercise.primes !== undefined) return s.primes >= exercise.primes;
  return false;
}
