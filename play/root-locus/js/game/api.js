// The script API: host functions acting on the tile under the bot (design.md section 6).
// DOM-free and deterministic. The extra tick costs are data in FUNCTIONS below.

import { LangError, Builtin, Sym, Tuple } from '../lang/index.js';
import { SPECIES } from '../sim/species.js';
import { measure, actuate } from '../sim/plant.js';

/** One Sym per species, plus HUSK. Identity matters: `==` on a Sym compares identity. */
export const SYMS = Object.freeze(Object.fromEntries(
  [...Object.keys(SPECIES), 'HUSK'].map((name) => [name, new Sym(name)]),
));

/**
 * Host functions and their `extra` tick cost on top of the 1 tick every call pays (design.md section 6).
 * "time" calls cost nothing extra; they block with a sleep instead. `print` is the language builtin of the
 * same name (language.md section 5.8), so it has no entry here.
 */
export const FUNCTIONS = Object.freeze({
  sow: 10, reap: 10, uproot: 10, drive: 2, sense: 2, target: 0, ripe: 0, wait: 0,
  goto: 0, size: 0, look: 0, growth: 0, band: 0, held: 0, random: 0,
  time: 0, stock: 0, primes: 0, trace: 0, here: 0, limits: 0,
});

/** Samples kept per trace() series, as for a plant's history. */
export const TRACE_MAX = 4800;

const err = (kind, message) => new LangError(kind, message);

function typeName(v) {
  if (v === null || v === undefined) return 'NoneType';
  if (typeof v === 'number') return 'number';
  if (typeof v === 'boolean') return 'bool';
  if (typeof v === 'string') return 'str';
  if (Array.isArray(v)) return 'list';
  if (v instanceof Tuple) return 'tuple';
  if (v instanceof Sym) return 'symbol';
  return v && v.constructor ? v.constructor.name.toLowerCase() : 'object';
}

function arity(name, args, n) {
  if (args.length !== n) {
    const want = `${n} argument${n === 1 ? '' : 's'}`;
    throw err('TypeError', `${name}() takes ${want} but ${args.length} ${args.length === 1 ? 'was' : 'were'} given`);
  }
}

/** A number argument (bools count as numbers, as in arithmetic). */
function number(name, v) {
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  throw err('TypeError', `${name}() needs a number, not '${typeName(v)}'`);
}

/** A species argument: one of the species Syms. Returns the species id. */
function speciesArg(name, v) {
  if (v instanceof Sym && SPECIES[v.name] && SYMS[v.name] === v) return v.name;
  throw err('TypeError', `${name}() needs a species such as LAGWORT, not '${typeName(v)}'`);
}

/** Inventory key of a species' produce. */
export function produceKey(speciesId) {
  return speciesId.toLowerCase();
}

/** Inventory key of a species' primes. */
export function primeKey(speciesId) {
  return `${speciesId.toLowerCase()}_prime`;
}

/**
 * Builds the host for lang.Process (language.md section 8), implementing design.md section 6.
 * The `globals` and `locked` maps are refreshed in place by `refreshHost` after a purchase, so a running
 * script sees new names at once. Features stay those the script was compiled with.
 * @param {object} game a Game
 * @returns {{ features: Set<string>, globals: Map<string, any>, locked: Map<string, string>,
 *             print: (text: string) => void }}
 */
export function makeHost(game) {
  const here = () => game.world.tile(game.bot.x, game.bot.y);
  const living = () => {
    const p = here();
    return p !== null && p.phase !== 'husk' ? p : null;
  };

  const impl = {
    sow(a) {
      arity('sow', a, 1);
      const id = speciesArg('sow', a[0]);
      if (!game.derived.species.has(id)) return false;
      if (here() !== null) return false;
      const cost = SPECIES[id].seedCost;
      if (cost) {
        const key = produceKey(cost.species);
        if ((game.inventory[key] || 0) < cost.count) return false;
        game.inventory[key] -= cost.count;
      }
      game.world.sow(game.bot.x, game.bot.y, id);
      game.emit('sow', { species: id, x: game.bot.x, y: game.bot.y, t: game.world.t });
      return true;
    },
    reap(a) {
      arity('reap', a, 0);
      const p = here();
      if (p === null) return null;
      if (p.phase === 'ripe') {
        game.world.clear(game.bot.x, game.bot.y);
        game.harvest(p, game.bot.x, game.bot.y);
        game.emit('reap', { species: p.species.id, phase: 'ripe', grade: p.grade, x: game.bot.x, y: game.bot.y, t: game.world.t });
        return p.grade;
      }
      if (p.phase === 'husk' && !game.huskHinted.has(p)) {
        game.huskHinted.add(p);
        game.addLog('info', 'reap() does nothing on a husk: uproot() clears it.');
      }
      return null;
    },
    uproot(a) {
      arity('uproot', a, 0);
      const p = game.world.clear(game.bot.x, game.bot.y);
      if (p !== null) game.emit('uproot', { species: p.species.id, x: game.bot.x, y: game.bot.y, t: game.world.t });
      return p !== null;
    },
    drive(a) {
      arity('drive', a, 1);
      const u = number('drive', a[0]);
      if (!Number.isFinite(u)) throw err('ValueError', 'drive() needs a finite number');
      game.bot.lastIo = game.world.t;
      const p = living();
      if (p === null) return null;
      const old = p.u;
      const used = actuate(p, u);
      const range = Math.max(Math.abs(p.species.uMin), Math.abs(p.species.uMax));
      game.emit('drive', { species: p.species.id, x: game.bot.x, y: game.bot.y, old, new: used, range, t: game.world.t });
      return used;
    },
    sense(a) {
      arity('sense', a, 0);
      game.bot.lastIo = game.world.t;
      const p = living();
      return p === null ? null : measure(p);
    },
    target(a) {
      arity('target', a, 0);
      const p = living();
      return p === null ? null : p.r;
    },
    ripe(a) {
      arity('ripe', a, 0);
      const p = here();
      return p !== null && p.phase === 'ripe';
    },
    wait(a) {
      arity('wait', a, 1);
      const s = number('wait', a[0]);
      if (s < 0) throw err('ValueError', 'wait() needs a duration of 0 or more');
      if (!Number.isFinite(s)) throw err('ValueError', 'wait() needs a finite number');
      return { value: null, sleep: s };
    },
    goto(a) {
      arity('goto', a, 2);
      const x = number('goto', a[0]);
      const y = number('goto', a[1]);
      if (!Number.isInteger(x) || !Number.isInteger(y)) throw err('TypeError', 'goto() needs whole numbers');
      const n = game.world.size;
      if (x < 0 || y < 0 || x >= n || y >= n) {
        throw err('RuntimeError', `goto(${x}, ${y}) is outside the plot (size ${n})`);
      }
      const bot = game.bot;
      const seconds = (Math.abs(x - bot.x) + Math.abs(y - bot.y)) * bot.moveTime;
      const t0 = game.world.t;
      bot.motion = { x0: bot.x, y0: bot.y, x1: x, y1: y, t0, t1: t0 + seconds };
      const tiles = Math.abs(x - bot.x) + Math.abs(y - bot.y);
      bot.x = x;
      bot.y = y;
      if (tiles > 0) game.emit('move', { x0: bot.motion.x0, y0: bot.motion.y0, x1: x, y1: y, tiles, seconds, t: t0 });
      return { value: null, sleep: seconds };
    },
    size(a) {
      arity('size', a, 0);
      return game.world.size;
    },
    look(a) {
      arity('look', a, 0);
      const p = here();
      if (p === null) return null;
      return p.phase === 'husk' ? SYMS.HUSK : SYMS[p.species.id];
    },
    growth(a) {
      arity('growth', a, 0);
      const p = living();
      return p === null ? null : Math.min(1, p.growth);
    },
    band(a) {
      arity('band', a, 0);
      const p = living();
      return p === null ? null : p.species.band;
    },
    held(a) {
      arity('held', a, 0);
      const p = living();
      return p === null ? null : p.u;
    },
    random(a) {
      arity('random', a, 0);
      return game.rng.next();
    },
    time(a) {
      arity('time', a, 0);
      // The script's own clock (design.md section 6): the moment this call runs, to the tick. The world's
      // step time moves in 0.01 s steps, so at a fast clock two calls could return the same value and a
      // loop dividing by dt would fail.
      return game.proc ? game.proc.readyAt : game.world.t;
    },
    stock(a) {
      arity('stock', a, 1);
      return game.inventory[produceKey(speciesArg('stock', a[0]))] || 0;
    },
    primes(a) {
      arity('primes', a, 1);
      return game.inventory[primeKey(speciesArg('primes', a[0]))] || 0;
    },
    trace(a) {
      arity('trace', a, 2);
      if (typeof a[0] !== 'string') throw err('TypeError', `trace() needs a name string, not '${typeName(a[0])}'`);
      const v = number('trace', a[1]);
      let s = game.traces.get(a[0]);
      if (!s) {
        s = { t: [], v: [] };
        game.traces.set(a[0], s);
      }
      s.t.push(game.world.t);
      s.v.push(v);
      if (s.t.length > TRACE_MAX) {
        s.t.shift();
        s.v.shift();
      }
      return null;
    },
    here(a) {
      arity('here', a, 0);
      return new Tuple([game.bot.x, game.bot.y]);
    },
    limits(a) {
      arity('limits', a, 0);
      const p = living();
      return p === null ? null : new Tuple([p.species.uMin, p.species.uMax]);
    },
  };

  const builtins = new Map();
  for (const name of Object.keys(FUNCTIONS)) {
    builtins.set(name, new Builtin(name, impl[name], { extra: FUNCTIONS[name], sync: true }));
  }

  const host = {
    features: game.derived.features,
    globals: new Map(),
    locked: new Map(),
    print: (text) => game.addLog('print', text),
    builtins,
  };
  refreshHost(host, game.derived);
  return host;
}

/**
 * Fills a host's `globals` and `locked` from a derive() result, in place.
 * @param {object} host from makeHost
 * @param {{ api: Set<string>, locked: Map<string, string> }} derived
 */
export function refreshHost(host, derived) {
  host.globals.clear();
  host.locked.clear();
  for (const name of derived.api) {
    if (host.builtins.has(name)) host.globals.set(name, host.builtins.get(name));
    else if (SYMS[name]) host.globals.set(name, SYMS[name]);
  }
  for (const [name, title] of derived.locked) host.locked.set(name, title);
}
