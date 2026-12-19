// Values of the scripting language and the operations on them (docs/language.md section 5).
// DOM-free and deterministic. JavaScript numbers, booleans, null, strings and arrays stand for number,
// bool, None, str and list; the classes below stand for the other types.

import { LangError } from './errors.js';
import { LIMITS } from './costs.js';

/** An immutable sequence. */
export class Tuple {
  /** @param {Array} items */
  constructor(items = []) {
    this.items = items;
  }
}

/** An insertion-ordered dict. Keys are language values; see keyOf. */
export class Dict {
  /** @param {Array<[any, any]>} [entries] */
  constructor(entries = []) {
    this.map = new Map(); // keyOf(key) -> [key, value]
    for (const [k, v] of entries) this.set(k, v);
  }

  get size() { return this.map.size; }

  has(key) { return this.map.has(keyOf(key)); }

  /** The value for key, or undefined when absent. */
  get(key) {
    const e = this.map.get(keyOf(key));
    return e === undefined ? undefined : e[1];
  }

  set(key, value) {
    const id = keyOf(key);
    const e = this.map.get(id);
    if (e !== undefined) {
      e[1] = value;
      return;
    }
    checkSize(this.map.size + 1);
    this.map.set(id, [key, value]);
  }

  /** Removes key; returns whether it was present. */
  delete(key) { return this.map.delete(keyOf(key)); }

  clear() { this.map.clear(); }

  keys() { return [...this.map.values()].map((e) => e[0]); }

  values() { return [...this.map.values()].map((e) => e[1]); }

  /** @returns {Array<[any, any]>} */
  entries() { return [...this.map.values()].map((e) => [e[0], e[1]]); }
}

/** A lazy integer range. */
export class Range {
  constructor(start, stop, step = 1) {
    this.start = start;
    this.stop = stop;
    this.step = step;
  }

  get length() {
    const n = Math.ceil((this.stop - this.start) / this.step);
    return n > 0 ? n : 0;
  }

  /** Item i, 0 <= i < length. */
  at(i) { return this.start + i * this.step; }

  includes(v) {
    if (typeof v === 'boolean') v = +v;
    if (typeof v !== 'number' || !Number.isInteger(v)) return false;
    const k = (v - this.start) / this.step;
    return Number.isInteger(k) && k >= 0 && k < this.length;
  }
}

/** A user function, bound by `def`. `defaults` holds the values of the trailing parameters that have one. */
export class Func {
  constructor(name, params, defaults, body, locals) {
    this.name = name;
    this.params = params; // array of names
    this.defaults = defaults; // values for the last defaults.length params
    this.body = body;
    this.locals = locals; // Set of local names, parameters included
  }
}

/** A language builtin or a host function. */
export class Builtin {
  /**
   * @param {string} name
   * @param {(args: Array) => any} call returns a value, or `{ value, sleep: seconds }`
   * @param {{ extra?: number, sync?: boolean }} [options]
   */
  constructor(name, call, { extra = 0, sync = true } = {}) {
    this.name = name;
    this.call = call;
    this.extra = extra;
    this.sync = sync;
  }
}

/** An opaque named constant from the host, such as a species. */
export class Sym {
  constructor(name) {
    this.name = name;
  }
}

// ---- errors ----

const err = (kind, message) => new LangError(kind, message);

/** Throws MemoryError when a container or str would hold more than LIMITS.maxItems items. */
export function checkSize(n) {
  if (n > LIMITS.maxItems) throw err('MemoryError', `more than ${LIMITS.maxItems} items`);
}

// ---- types, truth, equality ----

/** The type name used in error messages. */
export function typeName(v) {
  if (v === null) return 'NoneType';
  switch (typeof v) {
    case 'number': return 'number';
    case 'boolean': return 'bool';
    case 'string': return 'str';
    default: break;
  }
  if (Array.isArray(v)) return 'list';
  if (v instanceof Tuple) return 'tuple';
  if (v instanceof Dict) return 'dict';
  if (v instanceof Range) return 'range';
  if (v instanceof Func) return 'function';
  if (v instanceof Builtin) return 'builtin';
  if (v instanceof Sym) return 'symbol';
  return 'object';
}

const isNum = (v) => typeof v === 'number' || typeof v === 'boolean';

/** Python truthiness. */
export function truthy(v) {
  if (v === null || v === false) return false;
  if (v === true) return true;
  if (typeof v === 'number') return v !== 0;
  if (typeof v === 'string') return v.length > 0;
  if (Array.isArray(v)) return v.length > 0;
  if (v instanceof Tuple) return v.items.length > 0;
  if (v instanceof Dict) return v.size > 0;
  if (v instanceof Range) return v.length > 0;
  return true;
}

function seqEqual(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) if (!equals(a[i], b[i])) return false;
  return true;
}

/** `==` (language.md 5.2). Never throws for differing types. */
export function equals(a, b) {
  if (isNum(a) && isNum(b)) return +a === +b;
  if (typeof a === 'string' || typeof b === 'string') return a === b;
  if (a === null || b === null) return a === b;
  if (Array.isArray(a)) return Array.isArray(b) && seqEqual(a, b);
  if (a instanceof Tuple) return b instanceof Tuple && seqEqual(a.items, b.items);
  if (a instanceof Dict) {
    if (!(b instanceof Dict) || a.size !== b.size) return false;
    for (const [id, [, v]] of a.map) {
      const e = b.map.get(id);
      if (e === undefined || !equals(v, e[1])) return false;
    }
    return true;
  }
  if (a instanceof Range) {
    if (!(b instanceof Range)) return false;
    const n = a.length;
    if (n !== b.length) return false;
    if (n === 0) return true;
    return a.start === b.start && (n === 1 || a.step === b.step);
  }
  return a === b;
}

/** Maps a dict key to a string (language.md 5.5). TypeError for unhashable values. */
export function keyOf(v) {
  if (typeof v === 'number') return `n:${v === 0 ? 0 : v}`;
  if (typeof v === 'boolean') return v ? 'n:1' : 'n:0';
  if (typeof v === 'string') return `s:${v}`;
  if (v === null) return 'N';
  if (v instanceof Sym) return `y:${v.name}`;
  if (v instanceof Tuple) return `t:(${v.items.map(keyOf).join(',')})`;
  throw err('TypeError', `unhashable type: '${typeName(v)}'`);
}

// ---- text form ----

function numText(x) {
  if (Number.isNaN(x)) return 'nan';
  if (x === Infinity) return 'inf';
  if (x === -Infinity) return '-inf';
  if (Number.isInteger(x)) return String(x);
  return String(parseFloat(x.toPrecision(12)));
}

function quote(s) {
  return `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n').replace(/\t/g, '\\t')}'`;
}

function form(v, inside, seen) {
  if (v === null) return 'None';
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (typeof v === 'number') return numText(v);
  if (typeof v === 'string') return inside ? quote(v) : v;
  if (v instanceof Sym) return v.name;
  if (v instanceof Func) return `<function ${v.name}>`;
  if (v instanceof Builtin) return `<built-in function ${v.name}>`;
  if (v instanceof Range) {
    return v.step === 1 ? `range(${v.start}, ${v.stop})` : `range(${v.start}, ${v.stop}, ${v.step})`;
  }
  if (seen.has(v)) return Array.isArray(v) ? '[...]' : '{...}';
  seen.add(v);
  let out;
  if (Array.isArray(v)) {
    out = `[${v.map((x) => form(x, true, seen)).join(', ')}]`;
  } else if (v instanceof Tuple) {
    const parts = v.items.map((x) => form(x, true, seen));
    out = parts.length === 1 ? `(${parts[0]},)` : `(${parts.join(', ')})`;
  } else if (v instanceof Dict) {
    out = `{${v.entries().map(([k, x]) => `${form(k, true, seen)}: ${form(x, true, seen)}`).join(', ')}}`;
  } else {
    out = String(v);
  }
  seen.delete(v);
  return out;
}

/** The text form of `str(x)` and `print` (language.md 5.4). */
export function textOf(v) {
  return form(v, false, new Set());
}

/** The text form inside a container (strings quoted). */
export function reprOf(v) {
  return form(v, true, new Set());
}

// ---- ordering ----

function orderError(op, a, b) {
  return err('TypeError', `'${op}' not supported between '${typeName(a)}' and '${typeName(b)}'`);
}

/** -1, 0 or 1 for an ordered pair (numbers, strings, lists, tuples); TypeError otherwise. */
function order(a, b, op) {
  if (isNum(a) && isNum(b)) {
    const x = +a;
    const y = +b;
    return x < y ? -1 : x > y ? 1 : x === y ? 0 : NaN;
  }
  if (typeof a === 'string' && typeof b === 'string') return a < b ? -1 : a > b ? 1 : 0;
  let xs = null;
  let ys = null;
  if (Array.isArray(a) && Array.isArray(b)) {
    xs = a;
    ys = b;
  } else if (a instanceof Tuple && b instanceof Tuple) {
    xs = a.items;
    ys = b.items;
  } else {
    throw orderError(op, a, b);
  }
  const n = Math.min(xs.length, ys.length);
  for (let i = 0; i < n; i += 1) {
    if (!equals(xs[i], ys[i])) return order(xs[i], ys[i], op);
  }
  return xs.length < ys.length ? -1 : xs.length > ys.length ? 1 : 0;
}

/** Evaluates one comparison link `a op b`. */
export function compare(op, a, b) {
  switch (op) {
    case '==': return equals(a, b);
    case '!=': return !equals(a, b);
    case '<': return order(a, b, op) < 0;
    case '<=': return order(a, b, op) <= 0;
    case '>': return order(a, b, op) > 0;
    case '>=': return order(a, b, op) >= 0;
    case 'in': return contains(b, a);
    case 'not in': return !contains(b, a);
    case 'is': return a === b;
    case 'is not': return a !== b;
    default: throw err('SyntaxError', `unknown comparison '${op}'`);
  }
}

/** `x in c`. */
export function contains(c, x) {
  if (Array.isArray(c)) return c.some((v) => equals(v, x));
  if (c instanceof Tuple) return c.items.some((v) => equals(v, x));
  if (c instanceof Range) return c.includes(x);
  if (c instanceof Dict) return c.has(x);
  if (typeof c === 'string') {
    if (typeof x !== 'string') {
      throw err('TypeError', `'in <string>' requires string as left operand, not ${typeName(x)}`);
    }
    return c.includes(x);
  }
  throw err('TypeError', `argument of type '${typeName(c)}' is not iterable`);
}

// ---- arithmetic ----

function operandError(op, a, b) {
  return err('TypeError', `unsupported operand type(s) for ${op}: '${typeName(a)}' and '${typeName(b)}'`);
}

/** Repeats a str, list or tuple n times. */
function repeat(seq, n, op, a, b) {
  if (!isNum(n)) throw operandError(op, a, b);
  n = +n;
  if (!Number.isInteger(n)) throw err('TypeError', `can't multiply sequence by non-int of type 'number'`);
  if (n < 0) throw err('TypeError', "can't multiply sequence by a negative number");
  if (typeof seq === 'string') {
    checkSize(seq.length * n);
    return seq.repeat(n);
  }
  const items = Array.isArray(seq) ? seq : seq.items;
  checkSize(items.length * n);
  const out = [];
  for (let i = 0; i < n; i += 1) for (const x of items) out.push(x);
  return Array.isArray(seq) ? out : new Tuple(out);
}

const isSeq = (v) => typeof v === 'string' || Array.isArray(v) || v instanceof Tuple;

/** A binary operator `+ - * / // % **`. */
export function binary(op, a, b) {
  if (isNum(a) && isNum(b)) {
    const x = +a;
    const y = +b;
    switch (op) {
      case '+': return x + y;
      case '-': return x - y;
      case '*': return x * y;
      case '/':
        if (y === 0) throw err('ZeroDivisionError', 'division by zero');
        return x / y;
      case '//':
        if (y === 0) throw err('ZeroDivisionError', 'integer division or modulo by zero');
        return Math.floor(x / y);
      case '%':
        if (y === 0) throw err('ZeroDivisionError', 'integer modulo by zero');
        return x - Math.floor(x / y) * y;
      case '**':
        if (x < 0 && !Number.isInteger(y)) {
          throw err('ValueError', 'negative number cannot be raised to a fractional power');
        }
        return x ** y;
      default: break;
    }
  }
  if (op === '+') {
    if (typeof a === 'string' && typeof b === 'string') {
      checkSize(a.length + b.length);
      return a + b;
    }
    if (Array.isArray(a) && Array.isArray(b)) {
      checkSize(a.length + b.length);
      return a.concat(b);
    }
    if (a instanceof Tuple && b instanceof Tuple) {
      checkSize(a.items.length + b.items.length);
      return new Tuple(a.items.concat(b.items));
    }
  }
  if (op === '*') {
    if (isSeq(a)) return repeat(a, b, op, a, b);
    if (isSeq(b)) return repeat(b, a, op, a, b);
  }
  throw operandError(op, a, b);
}

/** A unary operator `-`, `+` or `not`. */
export function unary(op, v) {
  if (op === 'not') return !truthy(v);
  if (!isNum(v)) throw err('TypeError', `bad operand type for unary ${op}: '${typeName(v)}'`);
  return op === '-' ? -v : +v;
}

// ---- indexing ----

/** The integer value of an index, or TypeError. */
function indexInt(obj, i) {
  if (isNum(i) && Number.isInteger(+i)) return +i;
  throw err('TypeError', `${typeName(obj)} indices must be integers, not '${typeName(i)}'`);
}

function seqItems(obj) {
  if (Array.isArray(obj)) return obj;
  if (obj instanceof Tuple) return obj.items;
  return null;
}

/** `obj[i]`. */
export function getIndex(obj, i) {
  if (obj instanceof Dict) {
    const v = obj.get(i);
    if (v === undefined) throw err('KeyError', reprOf(i));
    return v;
  }
  const items = seqItems(obj);
  if (items !== null || typeof obj === 'string' || obj instanceof Range) {
    const n = obj instanceof Range ? obj.length : (items || obj).length;
    let k = indexInt(obj, i);
    if (k < 0) k += n;
    if (k < 0 || k >= n) throw err('IndexError', `${typeName(obj)} index out of range`);
    if (obj instanceof Range) return obj.at(k);
    return items !== null ? items[k] : obj[k];
  }
  throw err('TypeError', `'${typeName(obj)}' object is not subscriptable`);
}

/** `obj[i] = v`. */
export function setIndex(obj, i, v) {
  if (obj instanceof Dict) {
    obj.set(i, v);
    return;
  }
  if (Array.isArray(obj)) {
    let k = indexInt(obj, i);
    if (k < 0) k += obj.length;
    if (k < 0 || k >= obj.length) throw err('IndexError', 'list assignment index out of range');
    obj[k] = v;
    return;
  }
  throw err('TypeError', `'${typeName(obj)}' object does not support item assignment`);
}

function sliceBound(b, n, dflt) {
  if (b === null) return dflt;
  if (!isNum(b) || !Number.isInteger(+b)) throw err('TypeError', 'slice indices must be integers or None');
  let k = +b;
  if (k < 0) k += n;
  return k < 0 ? 0 : k > n ? n : k;
}

/** `obj[lo:hi]` for a list, tuple or str; lo and hi may be null. */
export function getSlice(obj, lo, hi) {
  const items = seqItems(obj);
  if (items === null && typeof obj !== 'string') {
    throw err('TypeError', `'${typeName(obj)}' object is not sliceable`);
  }
  const src = items !== null ? items : obj;
  const n = src.length;
  const a = sliceBound(lo, n, 0);
  const b = Math.max(a, sliceBound(hi, n, n));
  const out = src.slice(a, b);
  return obj instanceof Tuple ? new Tuple(out) : out;
}

// ---- iteration ----

/**
 * An iterator over a value, as `for` sees it: a function returning the next item or ITER_END. Lists are
 * read by live index; dicts iterate a snapshot of their keys.
 */
export const ITER_END = Symbol('end');

export function iterate(v) {
  let i = 0;
  if (Array.isArray(v)) return () => (i < v.length ? v[i++] : ITER_END);
  if (typeof v === 'string') return () => (i < v.length ? v[i++] : ITER_END);
  if (v instanceof Tuple) return () => (i < v.items.length ? v.items[i++] : ITER_END);
  if (v instanceof Range) {
    const n = v.length;
    return () => (i < n ? v.at(i++) : ITER_END);
  }
  if (v instanceof Dict) {
    const keys = v.keys();
    return () => (i < keys.length ? keys[i++] : ITER_END);
  }
  throw err('TypeError', `'${typeName(v)}' is not iterable`);
}

/** All items of an iterable as a new array (MemoryError past the limit). */
export function toArray(v) {
  if (Array.isArray(v)) return v.slice();
  if (v instanceof Tuple) return v.items.slice();
  if (typeof v === 'string') return v.split('');
  if (v instanceof Dict) return v.keys();
  if (v instanceof Range) {
    const n = v.length;
    checkSize(n);
    const out = new Array(n);
    for (let i = 0; i < n; i += 1) out[i] = v.at(i);
    return out;
  }
  throw err('TypeError', `'${typeName(v)}' is not iterable`);
}

/** Sorts an array in place: all numbers (bools count) or all strings, ascending. */
export function sortItems(items, who) {
  const nums = items.every(isNum);
  const strs = !nums && items.every((x) => typeof x === 'string');
  if (!nums && !strs) throw err('TypeError', `${who}() needs all numbers or all strings`);
  if (nums) items.sort((a, b) => +a - +b);
  else items.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return items;
}

/** `a < b` by the ordering rules of language.md 5.2 (TypeError for unordered pairs). */
export function lessThan(a, b) {
  return order(a, b, '<') < 0;
}

// ---- methods ----

function arity(name, args, min, max = min) {
  const k = args.length;
  if (k >= min && k <= max) return;
  const want = min === max ? `${min === 0 ? 'no' : 'exactly ' + min} argument${min === 1 ? '' : 's'}`
    : `from ${min} to ${max} arguments`;
  throw err('TypeError', `${name}() takes ${want} (${k} given)`);
}

function listMethod(a, name, args) {
  switch (name) {
    case 'append':
      arity(name, args, 1);
      checkSize(a.length + 1);
      a.push(args[0]);
      return null;
    case 'pop': {
      arity(name, args, 0, 1);
      if (a.length === 0) throw err('IndexError', 'pop from empty list');
      if (args.length === 0) return a.pop();
      let k = indexInt(a, args[0]);
      if (k < 0) k += a.length;
      if (k < 0 || k >= a.length) throw err('IndexError', 'pop index out of range');
      return a.splice(k, 1)[0];
    }
    case 'insert': {
      arity(name, args, 2);
      let k = indexInt(a, args[0]);
      if (k < 0) k = Math.max(0, k + a.length);
      if (k > a.length) k = a.length;
      checkSize(a.length + 1);
      a.splice(k, 0, args[1]);
      return null;
    }
    case 'remove': {
      arity(name, args, 1);
      const k = a.findIndex((v) => equals(v, args[0]));
      if (k < 0) throw err('ValueError', 'list.remove(x): x not in list');
      a.splice(k, 1);
      return null;
    }
    case 'index': {
      arity(name, args, 1);
      const k = a.findIndex((v) => equals(v, args[0]));
      if (k < 0) throw err('ValueError', `${reprOf(args[0])} is not in list`);
      return k;
    }
    case 'count':
      arity(name, args, 1);
      return a.filter((v) => equals(v, args[0])).length;
    case 'clear':
      arity(name, args, 0);
      a.length = 0;
      return null;
    case 'extend': {
      arity(name, args, 1);
      const more = toArray(args[0]);
      checkSize(a.length + more.length);
      for (const x of more) a.push(x);
      return null;
    }
    case 'sort':
      arity(name, args, 0);
      sortItems(a, 'sort');
      return null;
    case 'reverse':
      arity(name, args, 0);
      a.reverse();
      return null;
    case 'copy':
      arity(name, args, 0);
      return a.slice();
    default:
      throw err('AttributeError', `'list' has no method '${name}'`);
  }
}

function dictMethod(d, name, args) {
  switch (name) {
    case 'get': {
      arity(name, args, 1, 2);
      const v = d.get(args[0]);
      return v === undefined ? (args.length > 1 ? args[1] : null) : v;
    }
    case 'keys':
      arity(name, args, 0);
      return d.keys();
    case 'values':
      arity(name, args, 0);
      return d.values();
    case 'items':
      arity(name, args, 0);
      return d.entries().map((e) => new Tuple(e));
    case 'pop': {
      arity(name, args, 1, 2);
      const v = d.get(args[0]);
      if (v === undefined) {
        if (args.length > 1) return args[1];
        throw err('KeyError', reprOf(args[0]));
      }
      d.delete(args[0]);
      return v;
    }
    case 'clear':
      arity(name, args, 0);
      d.clear();
      return null;
    case 'copy':
      arity(name, args, 0);
      return new Dict(d.entries());
    default:
      throw err('AttributeError', `'dict' has no method '${name}'`);
  }
}

/** `obj.name(args)` for the list and dict methods of language.md 5.5. */
export function callMethod(obj, name, args) {
  if (Array.isArray(obj)) return listMethod(obj, name, args);
  if (obj instanceof Dict) return dictMethod(obj, name, args);
  throw err('AttributeError', `'${typeName(obj)}' has no method '${name}'`);
}

export { arity, isNum };
