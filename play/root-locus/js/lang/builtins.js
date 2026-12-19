// Language builtins and their feature gates (docs/language.md section 5.8). DOM-free and deterministic.

import { LangError } from './errors.js';
import { FEATURE_TITLES } from './parser.js';
import {
  Builtin, Dict, Range, Tuple, arity, binary, checkSize, isNum, lessThan, reprOf, sortItems, textOf, toArray,
  truthy, typeName,
} from './values.js';

/** Builtin name -> the feature that unlocks it (null: always available). */
export const BUILTIN_FEATURES = Object.freeze({
  print: null,
  str: null,
  bool: null,
  abs: 'arithmetic',
  min: 'arithmetic',
  max: 'arithmetic',
  round: 'arithmetic',
  int: 'arithmetic',
  float: 'arithmetic',
  sqrt: 'arithmetic',
  exp: 'arithmetic',
  log: 'arithmetic',
  sin: 'arithmetic',
  cos: 'arithmetic',
  tan: 'arithmetic',
  atan2: 'arithmetic',
  floor: 'arithmetic',
  ceil: 'arithmetic',
  PI: 'arithmetic',
  range: 'forloops',
  len: 'sequences',
  list: 'sequences',
  tuple: 'sequences',
  sorted: 'sequences',
  sum: 'sequences',
});

const err = (kind, message) => new LangError(kind, message);

/** A LockedError for a construct that needs `feature` (line filled in by the interpreter). */
export function lockedError(construct, feature) {
  return new LangError('LockedError', `\`${construct}\` needs the ${FEATURE_TITLES[feature]} unlock`, 0, { feature });
}

function num(name, v) {
  if (!isNum(v)) throw err('TypeError', `${name}() must be a real number, not '${typeName(v)}'`);
  return +v;
}

function int(name, v) {
  const x = num(name, v);
  if (!Number.isInteger(x)) throw err('TypeError', `${name}() arguments must be integers`);
  return x;
}

const NUMERIC = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

function parseNumber(name, s) {
  const t = s.trim();
  if (NUMERIC.test(t)) return Number(t);
  if (name === 'float') {
    const low = t.toLowerCase().replace(/^\+/, '');
    if (low === 'inf' || low === 'infinity') return Infinity;
    if (low === '-inf' || low === '-infinity') return -Infinity;
    if (low === 'nan' || low === '-nan') return NaN;
    throw err('ValueError', `could not convert string to float: ${reprOf(s)}`);
  }
  throw err('ValueError', `invalid literal for int(): ${reprOf(s)}`);
}

/**
 * Builds the language builtins for one process.
 * @param {{ print: (text: string) => void, hasFeature: (id: string) => boolean }} ctx
 * @returns {Map<string, any>} name -> Builtin (or number, for PI)
 */
export function makeBuiltins({ print, hasFeature }) {
  const m = new Map();
  const def = (name, call) => m.set(name, new Builtin(name, call, { extra: 0, sync: false }));
  const math1 = (name, f, domain) => def(name, (a) => {
    arity(name, a, 1);
    const x = num(name, a[0]);
    if (domain && !domain(x)) throw err('ValueError', 'math domain error');
    return f(x);
  });

  function extreme(name, args, pickLater) {
    if (args.length === 0) throw err('TypeError', `${name} expected at least 1 argument, got 0`);
    let items = args;
    if (args.length === 1) {
      if (!hasFeature('sequences')) throw lockedError(`${name}(iterable)`, 'sequences');
      items = toArray(args[0]);
      if (items.length === 0) throw err('ValueError', `${name}() arg is an empty sequence`);
    }
    let best = items[0];
    for (let i = 1; i < items.length; i += 1) if (pickLater(items[i], best)) best = items[i];
    return best;
  }

  // always
  def('print', (a) => {
    print(a.map(textOf).join(' '));
    return null;
  });
  def('str', (a) => {
    arity('str', a, 0, 1);
    const s = a.length ? textOf(a[0]) : '';
    checkSize(s.length);
    return s;
  });
  def('bool', (a) => {
    arity('bool', a, 0, 1);
    return a.length ? truthy(a[0]) : false;
  });

  // arithmetic
  def('abs', (a) => {
    arity('abs', a, 1);
    if (!isNum(a[0])) throw err('TypeError', `bad operand type for abs(): '${typeName(a[0])}'`);
    return Math.abs(a[0]);
  });
  def('min', (a) => extreme('min', a, (x, best) => lessThan(x, best)));
  def('max', (a) => extreme('max', a, (x, best) => lessThan(best, x)));
  def('round', (a) => {
    arity('round', a, 1, 2);
    const x = num('round', a[0]);
    if (a.length === 1 || a[1] === null) return Math.round(x);
    const p = 10 ** int('round', a[1]);
    return Math.round(x * p) / p;
  });
  def('int', (a) => {
    arity('int', a, 0, 1);
    if (a.length === 0) return 0;
    const v = a[0];
    let x;
    if (typeof v === 'string') x = parseNumber('int', v);
    else if (isNum(v)) x = +v;
    else throw err('TypeError', `int() argument must be a string or a number, not '${typeName(v)}'`);
    if (Number.isNaN(x)) throw err('ValueError', 'cannot convert float NaN to integer');
    if (!Number.isFinite(x)) throw err('ValueError', 'cannot convert float infinity to integer');
    return Math.trunc(x) + 0; // + 0 turns -0 into 0
  });
  def('float', (a) => {
    arity('float', a, 0, 1);
    if (a.length === 0) return 0;
    const v = a[0];
    if (typeof v === 'string') return parseNumber('float', v);
    if (isNum(v)) return +v;
    throw err('TypeError', `float() argument must be a string or a number, not '${typeName(v)}'`);
  });
  math1('sqrt', Math.sqrt, (x) => x >= 0);
  math1('exp', Math.exp);
  def('log', (a) => {
    arity('log', a, 1, 2);
    const x = num('log', a[0]);
    if (!(x > 0)) throw err('ValueError', 'math domain error');
    if (a.length === 1) return Math.log(x);
    const b = num('log', a[1]);
    if (!(b > 0) || b === 1) throw err('ValueError', 'math domain error');
    return Math.log(x) / Math.log(b);
  });
  math1('sin', Math.sin);
  math1('cos', Math.cos);
  math1('tan', Math.tan);
  def('atan2', (a) => {
    arity('atan2', a, 2);
    return Math.atan2(num('atan2', a[0]), num('atan2', a[1]));
  });
  math1('floor', Math.floor);
  math1('ceil', Math.ceil);
  m.set('PI', Math.PI);

  // forloops
  def('range', (a) => {
    arity('range', a, 1, 3);
    const xs = a.map((v) => int('range', v));
    if (xs.length === 1) return new Range(0, xs[0], 1);
    const step = xs.length === 3 ? xs[2] : 1;
    if (step === 0) throw err('ValueError', 'range() arg 3 must not be zero');
    return new Range(xs[0], xs[1], step);
  });

  // sequences
  def('len', (a) => {
    arity('len', a, 1);
    const v = a[0];
    if (typeof v === 'string' || Array.isArray(v) || v instanceof Range) return v.length;
    if (v instanceof Tuple) return v.items.length;
    if (v instanceof Dict) return v.size;
    throw err('TypeError', `object of type '${typeName(v)}' has no len()`);
  });
  def('list', (a) => {
    arity('list', a, 0, 1);
    return a.length ? toArray(a[0]) : [];
  });
  def('tuple', (a) => {
    arity('tuple', a, 0, 1);
    return new Tuple(a.length ? toArray(a[0]) : []);
  });
  def('sorted', (a) => {
    arity('sorted', a, 1);
    return sortItems(toArray(a[0]), 'sorted');
  });
  def('sum', (a) => {
    arity('sum', a, 1);
    let total = 0;
    for (const x of toArray(a[0])) {
      if (!isNum(x)) throw err('TypeError', `unsupported operand type(s) for +: 'number' and '${typeName(x)}'`);
      total = binary('+', total, x);
    }
    return total;
  });

  return m;
}
