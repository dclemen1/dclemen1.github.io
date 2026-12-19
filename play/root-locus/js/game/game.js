// The game: world, bot, inventory, unlocks, scripts and the scheduler (design.md sections 2, 3, 7, 8, 11).
// DOM-free, synchronous and deterministic. The interface drives it with advance() once per frame.

import { compile, Process, LangError } from '../lang/index.js';
import { World, DT } from '../sim/world.js';
import { SPECIES } from '../sim/species.js';
import { makeRng } from '../sim/rng.js';
import { CATALOG, BY_ID, derive, exerciseDone } from './catalog.js';
import { LESSONS, LESSON_BY_ID } from '../content/lessons.js';
import { makeHost, refreshHost, produceKey, primeKey } from './api.js';

/** Scheduler and buffer limits (design.md sections 2, 9 and 11). */
export const LIMITS = Object.freeze({
  eventsPerStep: 5000, // more events than this for one process in one step is a RuntimeError
  stepsPerAdvance: 3000, // at most this many steps per advance() call (one frame); the excess is dropped
  stepsPerStatement: 3000, // stepStatement() gives up after this many steps
  logLines: 500,
});

// Times are compared with this slack so that sums of tick durations land on the step they name.
const EPS = 1e-9;

/** The script a new game holds (design.md section 11). */
export const DEFAULT_SCRIPT = 'sow(LAGWORT)\ndrive(40)\nwait(60)\n';

function emptyInventory() {
  const inv = {};
  for (const id of Object.keys(SPECIES)) {
    inv[produceKey(id)] = 0;
    inv[primeKey(id)] = 0;
  }
  return inv;
}

function emptyStats() {
  const stats = {};
  for (const id of Object.keys(SPECIES)) stats[id] = { harvests: 0, primes: 0, best: 0, last: null };
  return stats;
}

function emptyLesson() {
  return { harvests: 0, primes: 0, best: 0, answer: false, done: false };
}

function count(v) {
  return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

/** The console line for a plant that has just wilted: where, the rule it broke, and what clears the husk. */
function wiltLine(plant, x, y) {
  const sp = plant.species;
  const what = sp.outputName.replace(/\s*\(.*\)$/, ''); // 'lean (degrees)' reads as 'lean'
  const why = sp.hazardKind === 'abs'
    ? `its ${what} went past ${sp.hazardMargin} either way`
    : `its ${what} stayed more than ${sp.hazardMargin} above the setpoint for ${sp.wiltTime} s`;
  return `${sp.id} at (${x}, ${y}) wilted: ${why}. uproot() clears the husk.`;
}

export class Game {
  /**
   * @param {object|null} save a save object (design.md section 11), or null for a new game
   * @param {{ seed?: number }} [options] the world seed of a new game
   */
  constructor(save = null, { seed = 1 } = {}) {
    const s = save || {};
    this.seed = Number.isFinite(s.seed) ? s.seed >>> 0 : seed >>> 0;
    this.unlocked = new Set((Array.isArray(s.unlocked) ? s.unlocked : []).filter((id) => BY_ID[id]));
    this.derived = derive(this.unlocked);

    this.world = new World({ size: this.derived.plotSize, seed: this.seed });
    if (Number.isFinite(s.t) && s.t > 0) this.world.steps = Math.round(s.t / DT);
    this.bot = {
      x: 0, y: 0, clock: this.derived.clock, moveTime: this.derived.moveTime, motion: null, lastIo: null,
    };

    this.inventory = emptyInventory();
    if (s.inventory) for (const k of Object.keys(this.inventory)) this.inventory[k] = count(s.inventory[k]);

    this.stats = emptyStats();
    if (s.stats) {
      for (const id of Object.keys(this.stats)) {
        const v = s.stats[id];
        if (!v) continue;
        const st = this.stats[id];
        st.harvests = count(v.harvests);
        st.primes = count(v.primes);
        st.best = Number.isFinite(v.best) ? v.best : 0;
        st.last = Number.isFinite(v.last) ? v.last : null;
      }
    }

    const scripts = Array.isArray(s.scripts)
      ? s.scripts.filter((x) => x && typeof x.name === 'string' && typeof x.source === 'string')
      : [];
    this.scripts = scripts.length ? scripts.map((x) => ({ name: x.name, source: x.source }))
      : [{ name: 'main', source: DEFAULT_SCRIPT }];
    this.activeScript = this.scripts.some((x) => x.name === s.activeScript) ? s.activeScript : this.scripts[0].name;
    this.shown = new Set(Array.isArray(s.shown) ? s.shown : []);
    this.lessons = {};
    if (s.lessons && typeof s.lessons === 'object') {
      for (const id of Object.keys(LESSON_BY_ID)) {
        const v = s.lessons[id];
        if (!v || typeof v !== 'object') continue;
        this.lessons[id] = {
          harvests: count(v.harvests),
          primes: count(v.primes),
          best: Number.isFinite(v.best) ? v.best : 0,
          answer: v.answer === true,
          done: v.done === true,
        };
      }
    } else {
      // A save made before WP-09: an empty record for every lesson that has been shown.
      for (const id of this.shown) if (LESSON_BY_ID[id]) this.lessons[id] = emptyLesson();
    }
    // The lessons of a new game, and of every entry already owned (a shared entry opens both its lessons).
    this.openLessons(null);
    for (const id of this.unlocked) this.openLessons(id);
    this.settings = { warp: 1, ...(s.settings || {}) };

    this.rng = makeRng(this.seed).fork(0); // random() in scripts (design.md section 2)
    this.proc = null;
    this.host = null;
    this.status = 'idle';
    this.error = null;
    this.log = [];
    this.traces = new Map();
    this.remainder = 0; // seconds asked of advance() but not yet stepped
    this.listeners = new Map();
    this.wilted = new WeakSet(); // plants already announced by a 'wilt' event
    this.huskHinted = new WeakSet(); // husks that reap() has already told the player about
  }

  // ---- events and log ----

  /**
   * Subscribes to 'print' (text), 'harvest' ({ species, grade, produce, prime, x, y, t }), 'unlock' (entry),
   * 'lesson' (lesson id: a worked answer bought or a lesson marked done) or 'status' (status). Sound
   * events, from api.js: 'sow' ({ species, x, y, t }), 'reap' ({ species, grade, x, y,
   * t }), 'uproot' ({ species, x, y, t }), 'move' ({ x0, y0, x1, y1, tiles, seconds, t }) and 'drive' ({ species,
   * x, y, old, new, range, t }); from game.js, 'wilt' ({ species, x, y, t }) when a plant becomes a husk.
   * Returns a function that unsubscribes.
   */
  on(event, fn) {
    if (!this.listeners.has(event)) this.listeners.set(event, []);
    this.listeners.get(event).push(fn);
    return () => {
      const list = this.listeners.get(event);
      const i = list.indexOf(fn);
      if (i >= 0) list.splice(i, 1);
    };
  }

  emit(event, data) {
    const list = this.listeners.get(event);
    if (list) for (const fn of list.slice()) fn(data);
  }

  /** Appends a console line: kind 'print' | 'error' | 'info'. Keeps the last LIMITS.logLines. */
  addLog(kind, text) {
    this.log.push({ t: this.world.t, kind, text });
    if (this.log.length > LIMITS.logLines) this.log.splice(0, this.log.length - LIMITS.logLines);
    if (kind === 'print') this.emit('print', text);
  }

  setStatus(status) {
    if (this.status === status) return;
    this.status = status;
    this.emit('status', status);
  }

  // ---- scripts ----

  /**
   * Compiles the named script and starts it, replacing any running one.
   * @returns {{ ok: true } | { ok: false, error: LangError }}
   */
  run(name) {
    if (this.status === 'running') this.stop();
    this.proc = null;
    this.host = null;
    this.error = null;
    this.traces = new Map();
    const script = this.scripts.find((x) => x.name === name);
    if (!script) {
      const error = new LangError('RuntimeError', `there is no script named '${name}'`, 0);
      return this.fail(error);
    }
    let program;
    try {
      program = compile(script.source, this.derived.features);
    } catch (e) {
      if (!(e instanceof LangError)) throw e;
      return this.fail(e);
    }
    this.host = makeHost(this);
    this.proc = new Process(program, this.host);
    this.proc.readyAt = this.world.t;
    this.setStatus('running');
    return { ok: true };
  }

  /** Ends the running script. The world keeps running. */
  stop() {
    if (this.status !== 'running') return;
    this.addLog('info', 'Script stopped.');
    this.setStatus('idle');
  }

  /**
   * Stops on an error: status 'error', the error kept, and a `Line n: Kind: message` console line, followed
   * by a line saying why, when the error is about None and no living plant is under the bot.
   */
  fail(error) {
    this.error = error;
    this.addLog('error', `Line ${error.line || 0}: ${error.kind}: ${error.message}`);
    this.explainNone(error);
    this.setStatus('error');
    return { ok: false, error };
  }

  /**
   * After a TypeError about None with no living plant under the bot, says that sense() and target() give None
   * there and what to do about the tile. A husk or an empty tile is the usual cause of such an error.
   */
  explainNone(error) {
    if (error.kind !== 'TypeError' || !String(error.message).includes('NoneType')) return;
    const { x, y } = this.bot;
    const p = this.world.tile(x, y);
    if (p !== null && p.phase !== 'husk') return;
    const tile = p === null
      ? `tile (${x}, ${y}) is empty: sow() plants a seed`
      : `tile (${x}, ${y}) holds a ${p.species.id} husk: uproot() clears it`;
    this.addLog('info', `sense() and target() give None when no living plant is under Lumen, and ${tile}.`);
  }

  /** Runs the process's events due at time t (design.md section 2, step 1). Returns the last event type. */
  runScripts(t) {
    const proc = this.proc;
    let last = null;
    let events = 0;
    while (this.status === 'running' && proc.readyAt <= t + EPS) {
      if (events >= LIMITS.eventsPerStep) {
        this.fail(new LangError('RuntimeError', 'script is not advancing time', proc.line));
        break;
      }
      events += 1;
      let ev;
      try {
        ev = proc.next();
      } catch (e) {
        // A bug in a host function, not the script's fault: stop with an error of our own.
        const msg = e && e.message ? e.message : String(e);
        this.fail(new LangError('RuntimeError', `internal error: ${msg}`, proc.line));
        break;
      }
      last = ev.type;
      if (ev.type === 'ticks') {
        proc.readyAt += ev.ticks / this.bot.clock;
      } else if (ev.type === 'sleep') {
        proc.readyAt += ev.seconds;
      } else if (ev.type === 'done') {
        this.addLog('info', 'Script finished.');
        this.setStatus('idle');
      } else if (ev.type === 'error') {
        this.fail(ev.error);
      }
    }
    return last;
  }

  /** One DT: scripts, then physics, then the step count (design.md section 2). */
  step() {
    const t = this.world.t;
    let last = null;
    if (this.status === 'running') last = this.runScripts(t);
    this.world.step();
    this.announceWilt();
    return last;
  }

  /**
   * Once for each plant that has become a husk: a console line saying why and what clears it, and a 'wilt'
   * event. Changes nothing in the world.
   */
  announceWilt() {
    const w = this.world;
    for (let y = 0; y < w.size; y += 1) {
      for (let x = 0; x < w.size; x += 1) {
        const p = w.tile(x, y);
        if (p !== null && p.phase === 'husk' && !this.wilted.has(p)) {
          this.wilted.add(p);
          this.addLog('info', wiltLine(p, x, y));
          this.emit('wilt', { species: p.species.id, x, y, t: w.t });
        }
      }
    }
  }

  /**
   * Advances by whole steps; the remainder is kept for the next call. At most LIMITS.stepsPerAdvance steps
   * run per call and the excess is dropped (design.md section 2).
   * @param {number} seconds
   * @returns {number} steps done
   */
  advance(seconds) {
    if (!(seconds > 0)) return 0;
    this.remainder += seconds;
    let n = Math.floor(this.remainder / DT + 1e-6);
    if (n > LIMITS.stepsPerAdvance) {
      n = LIMITS.stepsPerAdvance;
      this.remainder = 0;
    } else {
      this.remainder = Math.max(0, this.remainder - n * DT);
    }
    for (let i = 0; i < n; i += 1) this.step();
    return n;
  }

  /**
   * Steps until the script's line changes, it blocks (a sleep), or it ends.
   * @returns {number} steps done
   */
  stepStatement() {
    if (this.status !== 'running') return 0;
    const line = this.proc.line;
    let n = 0;
    while (n < LIMITS.stepsPerStatement) {
      const last = this.step();
      n += 1;
      if (this.status !== 'running' || this.proc.line !== line || last === 'sleep') break;
    }
    return n;
  }

  // ---- harvest ----

  /** Books a reaped ripe plant: produce, prime, stats, a console line and a 'harvest' event. */
  harvest(plant, x, y) {
    const sp = plant.species;
    const grade = plant.grade;
    const produce = Math.max(1, Math.round(sp.baseYield * grade));
    const prime = grade >= sp.primeGrade;
    this.inventory[produceKey(sp.id)] += produce;
    if (prime) this.inventory[primeKey(sp.id)] += 1;
    const st = this.stats[sp.id];
    st.harvests += 1;
    if (prime) st.primes += 1;
    st.best = Math.max(st.best, grade);
    st.last = grade;
    for (const lesson of LESSONS) {
      const rec = this.lessons[lesson.id];
      if (!rec || rec.done || !lesson.exercise || lesson.exercise.species !== sp.id) continue;
      rec.harvests += 1;
      if (prime) rec.primes += 1;
      rec.best = Math.max(rec.best, grade);
    }
    this.addLog('info', `${sp.id} grade ${grade.toFixed(2)} -> ${produce}${prime ? ' + prime' : ''}`);
    this.emit('harvest', { species: sp.id, grade, produce, prime, x, y, t: this.world.t });
  }

  // ---- catalog ----

  /** @returns {{ ok: true } | { ok: false, reason: string }} */
  canBuy(id) {
    const e = BY_ID[id];
    if (!e) return { ok: false, reason: `there is no catalog entry '${id}'` };
    if (this.unlocked.has(id)) return { ok: false, reason: 'already owned' };
    const missing = e.requires.filter((r) => !this.unlocked.has(r));
    if (missing.length) return { ok: false, reason: `needs ${missing.map((r) => BY_ID[r].title).join(', ')}` };
    const short = Object.keys(e.price).filter((k) => (this.inventory[k] || 0) < e.price[k]);
    if (short.length) {
      return { ok: false, reason: `not enough ${short.map((k) => `${k} (${this.inventory[k] || 0} of ${e.price[k]})`).join(', ')}` };
    }
    return { ok: true };
  }

  /** Buys an entry: pays the price and applies what it grants. */
  buy(id) {
    const c = this.canBuy(id);
    if (!c.ok) return c;
    const e = BY_ID[id];
    for (const k of Object.keys(e.price)) this.inventory[k] -= e.price[k];
    this.unlocked.add(id);
    this.applyUnlocks();
    this.openLessons(id);
    this.addLog('info', `Unlocked ${e.title}.`);
    this.emit('unlock', e);
    return { ok: true };
  }

  /** Recomputes what the unlocks give and applies it to the bot, the plot and a running script's host. */
  applyUnlocks() {
    this.derived = derive(this.unlocked);
    this.bot.clock = this.derived.clock;
    this.bot.moveTime = this.derived.moveTime;
    if (this.derived.plotSize > this.world.size) this.world.resize(this.derived.plotSize);
    if (this.host) refreshHost(this.host, this.derived);
  }

  // ---- lessons (design.md sections 10 and 11) ----

  /** Opens the lessons an entry brings (null: the lessons of a new game): an empty record, if none yet. */
  openLessons(entryId) {
    for (const lesson of LESSONS) {
      if (lesson.requires === entryId && !this.lessons[lesson.id]) this.lessons[lesson.id] = emptyLesson();
    }
  }

  /**
   * Where a lesson stands: `open` (its entry is owned), `met` (its exercise is done since it opened; true
   * for a lesson without an exercise), `done` (marked), `answer` (the worked answer is bought) and
   * `progress`, the text for the exercise box ("3 / 5 harvests", "best 0.54 of 0.60", "0 / 1 prime", "").
   * @param {string} id
   * @returns {{ open: boolean, met: boolean, done: boolean, answer: boolean, progress: string }}
   */
  lessonStatus(id) {
    const lesson = LESSON_BY_ID[id];
    const rec = this.lessons[id];
    if (!lesson || !rec) return { open: false, met: false, done: false, answer: false, progress: '' };
    const ex = lesson.exercise;
    let progress = '';
    if (ex) {
      if (ex.harvests !== undefined) progress = `${Math.min(rec.harvests, ex.harvests)} / ${ex.harvests} harvests`;
      else if (ex.primes !== undefined) progress = `${Math.min(rec.primes, ex.primes)} / ${ex.primes} prime${ex.primes === 1 ? '' : 's'}`;
      else if (ex.grade !== undefined) progress = `best ${rec.best.toFixed(2)} of ${ex.grade.toFixed(2)}`;
    }
    return {
      open: true,
      met: !ex || exerciseDone(ex, { [ex.species]: rec }),
      done: rec.done,
      answer: rec.answer,
      progress,
    };
  }

  /** @returns {{ ok: true } | { ok: false, reason: string }} whether the worked answer can be bought now */
  canBuyAnswer(id) {
    const lesson = LESSON_BY_ID[id];
    if (!lesson) return { ok: false, reason: `there is no lesson '${id}'` };
    const rec = this.lessons[id];
    if (!rec) return { ok: false, reason: 'the lesson is not open yet' };
    if (rec.answer) return { ok: false, reason: 'already bought' };
    const price = lesson.answer.price;
    const short = Object.keys(price).filter((k) => (this.inventory[k] || 0) < price[k]);
    if (short.length) {
      return { ok: false, reason: `not enough ${short.map((k) => `${k} (${this.inventory[k] || 0} of ${price[k]})`).join(', ')}` };
    }
    return { ok: true };
  }

  /** Buys a lesson's worked answer: pays the price and records it. Autosaves through the 'lesson' event. */
  buyAnswer(id) {
    const c = this.canBuyAnswer(id);
    if (!c.ok) return c;
    const price = LESSON_BY_ID[id].answer.price;
    for (const k of Object.keys(price)) this.inventory[k] -= price[k];
    this.lessons[id].answer = true;
    this.emit('lesson', id);
    return { ok: true };
  }

  /** Marks a lesson done; refused unless it is open and its exercise is met. */
  markDone(id) {
    const st = this.lessonStatus(id);
    if (!st.open) return { ok: false, reason: 'the lesson is not open yet' };
    if (st.done) return { ok: false, reason: 'already done' };
    if (!st.met) return { ok: false, reason: 'the exercise is not met yet' };
    this.lessons[id].done = true;
    this.emit('lesson', id);
    return { ok: true };
  }

  // ---- save ----

  /** The save object of design.md section 11. Plants and the running script are not saved. */
  toSave() {
    const stats = {};
    for (const id of Object.keys(this.stats)) stats[id] = { ...this.stats[id] };
    const lessons = {};
    for (const id of Object.keys(this.lessons)) lessons[id] = { ...this.lessons[id] };
    return {
      version: 1,
      seed: this.seed,
      t: this.world.t,
      inventory: { ...this.inventory },
      unlocked: CATALOG.filter((e) => this.unlocked.has(e.id)).map((e) => e.id),
      scripts: this.scripts.map((x) => ({ name: x.name, source: x.source })),
      activeScript: this.activeScript,
      settings: { ...this.settings },
      stats,
      shown: [...this.shown],
      lessons,
    };
  }
}
